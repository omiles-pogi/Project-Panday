<?php

namespace App\Services;

use App\Models\ContractorProfile;
use App\Models\ContractorRating;
use App\Models\User;
use App\Support\ProfilePhotoVisibility;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ContractorService
{
    /**
     * @param  array{company_name?: ?string, specialization?: string, years_experience: int, bio?: ?string, skills?: array<int, string>, team_roles?: array<int, string>, availability_status?: ?string}  $data
     */
    public function updateProfile(User $contractor, array $data): ContractorProfile
    {
        $details = [
            'company_name' => $data['company_name'] ?? null,
            'years_experience' => $data['years_experience'],
            'bio' => $data['bio'] ?? null,
        ] + Arr::only($data, ['specialization', 'team_roles', 'availability_status']);

        return DB::transaction(function () use ($contractor, $details, $data) {
            // Keep the legacy column valid for new profiles while preserving older saved values.
            $profile = $contractor->contractorProfile()->firstOrCreate(
                ['user_id' => $contractor->id], $details + ['specialization' => 'General Contractor']
            );
            if (! $profile->wasRecentlyCreated) {
                $profile->update($details);
            }
            // Existing clients can still send service tags. Profile edits in the
            // current app omit them, preserving any tags already stored.
            if (array_key_exists('skills', $data)) {
                $skills = collect($data['skills'])
                    ->map(fn (string $skill) => trim($skill))
                    ->filter()
                    ->unique(fn (string $skill) => Str::lower($skill))
                    ->map(fn (string $skill) => ['skill' => $skill])
                    ->all();
                $profile->skills()->delete();
                $profile->skills()->createMany($skills);
            }

            return $profile->load('skills');
        });
    }

    /**
     * List approved contractors with a profile. Older clients can still request
     * ranking by their saved service tags.
     *
     * @param  array<int, string>  $skills
     * @return Collection<int, array<string, mixed>>
     */
    public function search(array $skills = []): Collection
    {
        $wantedSkills = collect($skills)->map(fn (string $s) => Str::lower(trim($s)))->filter()->values();

        return User::query()
            ->where('role', 'contractor')
            ->where('approval_status', 'approved')
            ->whereHas('contractorProfile')
            ->with(['contractorProfile.skills', 'contractorRatingsReceived'])
            ->get()
            ->map(function (User $contractor) use ($wantedSkills) {
                $profile = $contractor->contractorProfile;
                $contractorSkills = $profile->skills->map(fn ($s) => Str::lower($s->skill));

                $skillScore = 0;
                $matchedSkills = collect();
                if ($wantedSkills->isNotEmpty()) {
                    $matchedSkills = $wantedSkills->intersect($contractorSkills);
                    $skillScore = (int) round(($matchedSkills->count() / $wantedSkills->count()) * 40);
                }

                $ratingCount = $contractor->contractorRatingsReceived->count();
                $avgRating = $ratingCount ? round($contractor->contractorRatingsReceived->avg('score'), 1) : null;
                $ratingScore = $avgRating ? $avgRating * 2 : 0;

                $experienceScore = min($profile->years_experience, 10);

                return [
                    'id' => $contractor->id,
                    'name' => $contractor->name,
                    'photoUrl' => ProfilePhotoVisibility::directoryUrl($contractor),
                    'email' => $contractor->email,
                    'companyName' => $profile->company_name,
                    'specialization' => $profile->specialization,
                    'yearsExperience' => $profile->years_experience,
                    'bio' => $profile->bio,
                    'skills' => $profile->skills->pluck('skill')->values(),
                    'teamRoles' => $profile->team_roles ?? [],
                    'availabilityStatus' => $profile->availability_status,
                    'averageRating' => $avgRating,
                    'ratingCount' => $ratingCount,
                    'matchedSkillCount' => $matchedSkills->count(),
                    'score' => $skillScore + $ratingScore + $experienceScore,
                ];
            })
            ->sortByDesc('score')
            ->values();
    }

    /**
     * @return array<string, mixed>
     */
    public function profile(User $contractor): array
    {
        $contractor->loadMissing(['contractorProfile.skills', 'contractorRatingsReceived.rater']);
        $profile = $contractor->contractorProfile;
        $ratingCount = $contractor->contractorRatingsReceived->count();

        return [
            'id' => $contractor->id,
            'name' => $contractor->name,
            'photoUrl' => ProfilePhotoVisibility::directoryUrl($contractor),
            'companyName' => $profile?->company_name,
            'specialization' => $profile?->specialization,
            'yearsExperience' => $profile?->years_experience,
            'bio' => $profile?->bio,
            'skills' => $profile?->skills->pluck('skill')->values() ?? [],
            'teamRoles' => $profile?->team_roles ?? [],
            'availabilityStatus' => $profile?->availability_status,
            'hasLicenseOnFile' => filled($contractor->license_number),
            'averageRating' => $ratingCount ? round($contractor->contractorRatingsReceived->avg('score'), 1) : null,
            'ratingCount' => $ratingCount,
            'ratings' => $contractor->contractorRatingsReceived->sortByDesc('created_at')->values()->map(fn (ContractorRating $r) => [
                'score' => $r->score,
                'comment' => $r->comment,
                'raterName' => $r->rater->name,
                'createdAt' => $r->created_at->toDateString(),
            ]),
        ];
    }

    /**
     * @param  array{score: int, comment: ?string}  $data
     */
    public function rate(User $contractor, User $rater, array $data): ContractorRating
    {
        if ($contractor->id === $rater->id) {
            throw ValidationException::withMessages(['score' => 'You cannot rate yourself.']);
        }

        if ($contractor->role !== 'contractor') {
            throw ValidationException::withMessages(['score' => 'Only contractors can be rated.']);
        }

        return ContractorRating::create([
            'contractor_id' => $contractor->id,
            'rater_id' => $rater->id,
            'score' => $data['score'],
            'comment' => $data['comment'] ?? null,
        ]);
    }
}
