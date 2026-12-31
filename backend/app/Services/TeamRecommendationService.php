<?php

namespace App\Services;

use App\Models\Project;
use App\Models\User;
use App\Support\Wage;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;

/** Explainable matching against the saved AI plan, not an LLM-generated list of people.
 * Reads only: never schedules phases, assigns people, changes wages or calls the provider.
 */
class TeamRecommendationService
{
    // Trade vocabulary, not project templates. A concept needs positive evidence in an
    // approved activity AND in a real profile. Budget categories never create trades.
    private const TERMS = [
        'Painting' => ['paint', 'painting', 'painter', 'repaint', 'repainting'],
        'Surface preparation' => ['surface preparation', 'surface prep', 'sanding', 'sand surfaces'],
        'Skim coating' => ['skim coat', 'skim coating', 'skimming'],
        'Plumbing' => ['plumb', 'plumbing', 'plumber', 'pipe installation', 'piping', 'sanitary installation'],
        'Waterproofing' => ['waterproof', 'waterproofing'],
        'Tiling' => ['tile', 'tiles', 'tiling', 'tile setter', 'tile installation'],
        'Electrical' => ['electrical', 'electrician', 'wiring', 'electrical installation'],
        'Roofing' => ['roof', 'roofing', 'roofer'],
        'Masonry' => ['mason', 'masonry', 'block laying', 'blockwork', 'brickwork', 'concrete work'],
        'Carpentry' => ['carpenter', 'carpentry', 'formwork', 'framing', 'woodwork'],
        'Excavation' => ['excavation', 'excavate', 'earthworks', 'earthwork'],
        'Foundation' => ['foundation', 'footing', 'footings'],
        'Steel work' => ['welding', 'welder', 'rebar', 'reinforcement', 'steel fabrication'],
        'Plastering' => ['plaster', 'plastering', 'plasterer', 'rendering'],
        'Demolition' => ['demolition', 'demolish', 'dismantling'],
        'Project management' => ['project management', 'construction management', 'site supervision'],
    ];

    public function __construct(private readonly WorkerService $workers, private readonly ContractorService $contractors) {}

    public function forProject(Project $project, User $owner): array
    {
        abort_unless($project->isOwnedBy($owner), 403);
        $plan = is_array($project->approved_plan) ? $project->approved_plan : [];
        $approved = in_array($project->status, ['active', Project::PENDING_CONFIRMATION], true)
            && ! $project->completion_confirmed_at && ! empty($plan);
        $base = ['projectId' => $project->id, 'projectTitle' => $project->title, 'planApproved' => $approved,
            'method' => 'approved_plan_matching', 'workers' => [], 'contractors' => [], 'requirements' => [],
            'laborBudget' => null, 'remainingLaborBudget' => null, 'contractorBudget' => null,
            'notice' => 'Contractor teams are ranked by recorded project overlap, ratings and experience. Confirm availability with the team.'];
        if (! $approved) {
            return array_replace($base, ['notice' => 'Approve an ongoing project plan to see project-specific recommendations.']);
        }
        $project->loadMissing(['phases', 'workers', 'contractors']);
        $requirements = $this->requirements($project, $plan);
        $labor = $this->budget($plan, 'Labor Costs');
        $committed = 0;
        $known = true;
        foreach ($project->workers as $member) {
            $wage = Wage::fromPivot($member->pivot);
            if (! $wage || ($wage['unit'] === Wage::PER_DAY && $wage['days'] === null)) {
                $known = false;
            } else {
                $committed += $wage['total'];
            }
        }
        $remaining = $labor !== null && $known ? max(0, $labor - $committed) : null;
        $base = array_replace($base, ['requirements' => array_values($requirements), 'laborBudget' => $labor,
            'remainingLaborBudget' => $remaining, 'contractorBudget' => $this->budget($plan, 'Contractor and Project Management Fee')]);
        $base['contractors'] = $this->contractorTeams($project);
        if ($requirements) {
            $base['workers'] = $this->workerMatches($project, $owner, $requirements, $remaining);
        }

        return $base;
    }

    private function contractorTeams(Project $project): array
    {
        $people = $this->contractors->search()->whereNotIn('id', $project->contractors->modelKeys());
        $start = $project->started_at;
        $end = $start ? $project->timelineEndDate($start) : null;
        $assignments = $people->isNotEmpty() && $start && $end
            ? Project::whereIn('status', ['active', Project::PENDING_CONFIRMATION])->whereKeyNot($project->id)
                ->whereHas('contractors', fn ($query) => $query->whereIn('users.id', $people->pluck('id')))
                ->with('contractors:id')->get()
            : collect();
        $matches = $people->map(function (array $person) use ($start, $end, $assignments) {
            $otherProjects = $assignments->filter(fn ($other) => $other->contractors->contains('id', $person['id']));
            $overlaps = $otherProjects->filter(fn ($other) => $other->started_at
                && $other->started_at->toDateString() <= $end->toDateString()
                && $other->timelineEndDate($other->started_at)->toDateString() >= $start->toDateString())->count();

            return Arr::except($person, ['email', 'score', 'matchedSkillCount', 'specialization']) + [
                'role' => 'contractor', 'matchedSkillCount' => 0, 'matchedSkills' => [], 'matchedPhases' => [],
                'reason' => 'Approved contractor team for this project. Review the team details and confirm the scope with the contractor.',
                'estimatedDays' => null, 'estimatedWage' => null, 'durationBasis' => null, 'budgetFit' => null,
                'scheduleOverlapCount' => $overlaps,
                'availability' => match (true) {
                    $person['availabilityStatus'] === 'unavailable' => 'Unavailable (self-reported)',
                    $overlaps > 0 => 'Recorded assignment overlap; confirm scheduling',
                    $person['availabilityStatus'] === 'accepting_projects' => 'Accepting projects (self-reported)',
                    default => 'Confirm availability',
                },
                'scheduleChecked' => $start !== null && $otherProjects->every(fn ($other) => $other->started_at !== null),
                'bestMatch' => false,
            ];
        });

        return $matches->sortBy([
            ['scheduleOverlapCount', 'asc'], ['averageRating', 'desc'], ['yearsExperience', 'desc'], ['id', 'asc'],
        ])->values()->all();
    }

    private function workerMatches(Project $project, User $owner, array $requirements, ?int $remaining): array
    {
        $people = $this->workers->search(null, [], $owner);
        $assigned = $project->workers->pluck('id')->all();
        $assignments = Project::whereIn('status', ['active', Project::PENDING_CONFIRMATION])->whereKeyNot($project->id)
            ->whereHas('workers', fn ($q) => $q->whereIn('users.id', $people->pluck('id')))
            ->with('workers:id')->get();
        $matches = [];
        foreach ($people as $person) {
            if (in_array($person['id'], $assigned, true)) {
                continue;
            }
            $profileEvidence = array_merge($person['skills']->all(), [$person['trade'] ?? '']);
            $concepts = $this->concepts(implode('; ', $profileEvidence));
            $matched = array_intersect_key($requirements, array_flip($concepts));
            // Also support literal registered skills beyond the trade vocabulary.
            foreach ($requirements as $key => $requirement) {
                foreach ($profileEvidence as $skill) {
                    if ($this->normal($skill) === $this->normal($requirement['skill'])) {
                        $matched[$key] = $requirement;
                    }
                }
            }
            if (! $matched) {
                continue;
            }
            $phases = [];
            foreach ($matched as $requirement) {
                foreach ($requirement['phases'] as $phase) {
                    $phases[$phase['index']] = $phase;
                }
            }
            $days = $phases && ! collect($matched)->contains(fn ($r) => ! $r['phases'])
                && ! collect($phases)->contains(fn ($p) => $p['workingDays'] === null)
                ? array_sum(array_column($phases, 'workingDays')) : null;
            $rate = ($person['minDailyWage'] ?? 0) > 0 ? $person['minDailyWage'] : null;
            $estimate = $rate !== null && $days !== null ? $rate * $days : null;
            $budgetFit = $remaining !== null && $estimate !== null ? $estimate <= $remaining : null;
            $overlaps = 0;
            $scheduleKnown = $phases && ! collect($phases)->contains(fn ($p) => ! $p['start'] || ! $p['end']);
            foreach ($assignments as $other) {
                if (! $other->workers->contains('id', $person['id'])) {
                    continue;
                }
                if (! $other->started_at) {
                    $scheduleKnown = false;
                    continue;
                }
                foreach ($phases as $phase) {
                    if ($phase['start'] && $phase['end'] && $other->started_at->toDateString() <= $phase['end']
                        && $other->timelineEndDate($other->started_at)->toDateString() >= $phase['start']) {
                        $overlaps++;
                        break;
                    }
                }
            }
            $skills = array_column($matched, 'skill');
            $phaseNames = array_values(array_unique(array_column($phases, 'name')));
            $current = count(array_filter($phases, fn ($p) => $p['start'] && $p['end'] && $p['start'] <= now()->toDateString() && $p['end'] >= now()->toDateString()));
            $matches[] = Arr::except($person, ['email', 'score', 'matchedSkillCount']) + [
                'matchedSkillCount' => count($matched),
                'role' => 'worker', 'matchedSkills' => $skills, 'matchedPhases' => $phaseNames,
                'reason' => 'Recorded trade/skills match '.implode(', ', $skills)
                    .($phaseNames ? ' in the approved activities: '.implode(', ', $phaseNames).'.' : ' explicitly required by the approved plan.'),
                'estimatedDays' => $days, 'estimatedWage' => $estimate,
                'durationBasis' => $days === null ? null : 'Provisional full matching-phase duration; saved dates or approved durationWeeks, using the app working-days/month convention. Not a staffing commitment.',
                'budgetFit' => $budgetFit, 'scheduleOverlapCount' => $overlaps,
                'availability' => $overlaps ? 'Recorded assignment overlap; confirm scheduling' : 'Availability not verified',
                'scheduleChecked' => (bool) $scheduleKnown, 'bestMatch' => false,
                '_rank' => [count($matched), $current, $budgetFit === true ? 1 : 0, -$overlaps, $person['averageRating'] ?? 0],
            ];
        }
        usort($matches, fn ($a, $b) => ($b['_rank'] <=> $a['_rank']) ?: ($a['id'] <=> $b['id']));
        // A best-match claim needs a strictly stronger skills match, not merely a rating tie-break.
        if (count($matches) > 1 && $matches[0]['matchedSkillCount'] > $matches[1]['matchedSkillCount']) {
            $matches[0]['bestMatch'] = true;
        }
        return array_map(fn ($m) => Arr::except($m, ['_rank']), $matches);
    }

    private function requirements(Project $project, array $plan): array
    {
        $result = [];
        foreach ((is_array($plan['phases'] ?? null) ? $plan['phases'] : []) as $index => $phase) {
            if (! is_array($phase) || ! is_string($phase['name'] ?? null)) {
                continue;
            }
            $tasks = array_filter(is_array($phase['tasks'] ?? null) ? $phase['tasks'] : [], 'is_string');
            $concepts = $this->concepts(implode('; ', [$phase['name'], ...$tasks]));
            $saved = $project->phases->first(fn ($p) => $this->normal($p->name) === $this->normal($phase['name']));
            $days = $saved?->planned_start && $saved?->planned_end
                ? (int) $saved->planned_start->diffInDays($saved->planned_end) + 1
                : (is_numeric($phase['durationWeeks'] ?? null) && $phase['durationWeeks'] > 0 ? $phase['durationWeeks'] * 7 : null);
            $workdays = $days !== null && $days > 0 ? max(1, (int) ceil($days * config('wages.working_days_per_month', 26) / 30)) : null;
            foreach ($concepts as $skill) {
                $result[$skill] ??= ['skill' => $skill, 'phases' => []];
                $result[$skill]['phases'][] = ['index' => $index, 'name' => $phase['name'], 'workingDays' => $workdays,
                    'start' => $saved?->planned_start?->toDateString(), 'end' => $saved?->planned_end?->toDateString()];
            }
        }
        // Optional explicit approved requirements can match custom profile skills, without inventing phases/days.
        foreach ((is_array($plan['requiredSkills'] ?? null) ? $plan['requiredSkills'] : []) as $skill) {
            if (is_string($skill) && trim($skill) !== '') {
                $result[trim($skill)] ??= ['skill' => trim($skill), 'phases' => []];
            }
        }

        return $result;
    }

    private function concepts(string $text): array
    {
        $text = $this->normal($text);
        $found = [];
        foreach (self::TERMS as $concept => $terms) {
            foreach ($terms as $term) {
                // Do not turn exclusions such as "no electrical work" into requirements.
                $positive = preg_replace('/\b(?:no|not|without|exclude|excluding)\s+(?:\w+\s+){0,2}'.preg_quote($term, '/').'\b/u', '', $text);
                if (preg_match('/\b'.preg_quote($term, '/').'\b/u', $positive)) {
                    $found[] = $concept;
                    break;
                }
            }
        }

        return $found;
    }

    private function normal(string $text): string
    {
        return trim(preg_replace('/[^\pL\pN]+/u', ' ', Str::lower($text)));
    }

    private function budget(array $plan, string $category): ?int
    {
        $line = collect($plan['budgetBreakdown'] ?? [])->first(fn ($b) => is_array($b) && ($b['category'] ?? null) === $category);

        return $line && is_numeric($line['amount'] ?? null) && $line['amount'] >= 0 ? (int) $line['amount'] : null;
    }
}
