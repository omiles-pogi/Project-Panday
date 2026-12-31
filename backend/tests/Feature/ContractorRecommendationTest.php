<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ContractorRecommendationTest extends TestCase
{
    use RefreshDatabase;

    private function contractor(array $overrides = []): User
    {
        return User::factory()->create(array_merge([
            'role' => 'contractor',
            'approval_status' => 'approved',
        ], $overrides));
    }

    private function homeowner(array $overrides = []): User
    {
        return User::factory()->create(array_merge([
            'role' => 'homeowner',
            'approval_status' => 'approved',
        ], $overrides));
    }

    public function test_a_contractor_can_create_and_update_their_profile(): void
    {
        $contractor = $this->contractor();
        Sanctum::actingAs($contractor);

        $response = $this->putJson('/api/contractor-profile', [
            'company_name' => 'RCG Construction',
            'specialization' => 'Residential Renovation',
            'years_experience' => 10,
            'bio' => 'Full-service residential contractor.',
            'skills' => ['Project Management', 'Permitting', 'Renovation'],
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('company_name', 'RCG Construction')
            ->assertJsonPath('specialization', 'Residential Renovation')
            ->assertJsonCount(3, 'skills');

        $this->assertDatabaseHas('contractor_profiles', ['user_id' => $contractor->id, 'specialization' => 'Residential Renovation']);
        $this->assertDatabaseCount('contractor_skills', 3);
    }

    public function test_only_a_contractor_role_can_set_a_contractor_profile(): void
    {
        Sanctum::actingAs($this->homeowner());

        $this->putJson('/api/contractor-profile', [
            'specialization' => 'Residential Renovation',
            'years_experience' => 5,
            'skills' => ['Permitting'],
        ])->assertStatus(403);
    }

    public function test_team_roles_are_saved_publicly_and_preserved_when_an_older_client_omits_them(): void
    {
        $contractor = $this->contractor();
        Sanctum::actingAs($contractor);
        $profile = [
            'company_name' => 'Omiles Contractor Team',
            'years_experience' => 5,
        ];

        $this->putJson('/api/contractor-profile', $profile + ['team_roles' => ['Engineer', 'Architect']])
            ->assertOk()->assertJsonPath('team_roles', ['Engineer', 'Architect']);
        $this->putJson('/api/contractor-profile', $profile)
            ->assertOk()->assertJsonPath('team_roles', ['Engineer', 'Architect']);
        $this->putJson('/api/contractor-profile', $profile + ['team_roles' => ['Engineer', 'Engineer', 'Unsupported role']])
            ->assertUnprocessable()->assertJsonValidationErrors(['team_roles.1', 'team_roles.2']);

        Sanctum::actingAs($this->homeowner());
        $this->getJson("/api/contractors/{$contractor->id}")->assertOk()->assertJsonPath('teamRoles', ['Engineer', 'Architect']);
        $this->getJson('/api/contractors')->assertOk()->assertJsonPath('0.teamRoles', ['Engineer', 'Architect']);

        Sanctum::actingAs($contractor);
        $this->putJson('/api/contractor-profile', $profile + ['team_roles' => []])
            ->assertOk()->assertJsonPath('team_roles', []);
    }

    public function test_availability_can_be_saved_or_cleared_without_replacing_legacy_skills(): void
    {
        $contractor = $this->contractor(['license_number' => 'TEST-VERIFICATION-ID']);
        Sanctum::actingAs($contractor);
        $profile = ['company_name' => 'Omiles Contractor Team', 'years_experience' => 5];

        $this->putJson('/api/contractor-profile', $profile + ['skills' => ['Permitting'], 'availability_status' => 'accepting_projects'])
            ->assertOk()->assertJsonPath('availability_status', 'accepting_projects');
        $this->putJson('/api/contractor-profile', $profile + ['availability_status' => 'weekends'])
            ->assertUnprocessable()->assertJsonValidationErrors(['availability_status']);
        $this->putJson('/api/contractor-profile', $profile)->assertOk()
            ->assertJsonPath('availability_status', 'accepting_projects')->assertJsonCount(1, 'skills');

        $homeowner = $this->homeowner();
        Sanctum::actingAs($homeowner);
        $this->getJson("/api/contractors/{$contractor->id}")->assertOk()
            ->assertJsonPath('availabilityStatus', 'accepting_projects')->assertJsonPath('hasLicenseOnFile', true)
            ->assertJsonPath('completedProjectCount', 0)->assertJsonMissingPath('license_number');

        Sanctum::actingAs($contractor);
        $this->putJson('/api/contractor-profile', $profile + ['availability_status' => null])
            ->assertOk()->assertJsonPath('availability_status', null)->assertJsonCount(1, 'skills');
        Sanctum::actingAs($homeowner);
        $this->getJson("/api/contractors/{$contractor->id}")->assertOk()->assertJsonPath('availabilityStatus', null);
    }

    public function test_search_ignores_specialization_and_preserves_legacy_service_ranking(): void
    {
        $residential = $this->contractor(['name' => 'Residential Contractor']);
        Sanctum::actingAs($residential);
        $this->putJson('/api/contractor-profile', [
            'specialization' => 'Residential Renovation',
            'years_experience' => 10,
            'skills' => ['Project Management', 'Permitting', 'Renovation'],
        ])->assertStatus(200);

        $commercial = $this->contractor(['name' => 'Commercial Contractor']);
        Sanctum::actingAs($commercial);
        $this->putJson('/api/contractor-profile', [
            'specialization' => 'Commercial Build',
            'years_experience' => 3,
            'skills' => ['Steel Framing'],
        ])->assertStatus(200);

        Sanctum::actingAs($this->homeowner());
        $this->getJson('/api/contractors?specialization=Commercial+Build')
            ->assertOk()->assertJsonPath('0.id', $residential->id);
        $response = $this->getJson('/api/contractors?specialization=Residential+Renovation&skills[]=Permitting&skills[]=Renovation');

        $response->assertStatus(200)->assertJsonCount(2);
        $names = collect($response->json())->pluck('name');
        $this->assertSame('Residential Contractor', $names->first());
    }

    public function test_search_excludes_contractors_without_a_profile(): void
    {
        $this->contractor();
        Sanctum::actingAs($this->homeowner());

        $this->getJson('/api/contractors')->assertStatus(200)->assertJsonCount(0);
    }

    public function test_a_homeowner_can_rate_a_contractor(): void
    {
        $contractor = $this->contractor();
        Sanctum::actingAs($this->homeowner());

        $response = $this->postJson("/api/contractors/{$contractor->id}/ratings", [
            'score' => 5,
            'comment' => 'Delivered on time.',
        ]);

        $response->assertStatus(201)->assertJsonPath('score', 5);
        $this->assertDatabaseHas('contractor_ratings', ['contractor_id' => $contractor->id, 'score' => 5]);
    }

    public function test_a_contractor_cannot_rate_themselves(): void
    {
        $contractor = $this->contractor();
        Sanctum::actingAs($contractor);

        $this->postJson("/api/contractors/{$contractor->id}/ratings", ['score' => 5])->assertStatus(422);
    }

    public function test_only_contractors_can_be_rated(): void
    {
        $target = $this->homeowner();
        Sanctum::actingAs($this->homeowner());

        $this->postJson("/api/contractors/{$target->id}/ratings", ['score' => 5])->assertStatus(422);
    }

    public function test_contractor_endpoints_require_authentication(): void
    {
        $this->getJson('/api/contractors')->assertStatus(401);
        $this->putJson('/api/contractor-profile', [])->assertStatus(401);
    }
}
