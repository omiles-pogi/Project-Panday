<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable(['user_id', 'company_name', 'specialization', 'years_experience', 'bio', 'team_roles', 'availability_status'])]
class ContractorProfile extends Model
{
    public const TEAM_ROLES = ['Engineer', 'Architect', 'Foreman', 'Site Supervisor', 'Project Manager'];

    public const AVAILABILITY_STATUSES = ['accepting_projects', 'unavailable'];

    protected function casts(): array
    {
        return ['team_roles' => 'array'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function skills(): HasMany
    {
        return $this->hasMany(ContractorSkill::class);
    }
}
