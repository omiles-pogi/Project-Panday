<?php

namespace App\Http\Requests;

use App\Models\ContractorProfile;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateContractorProfileRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'company_name' => ['nullable', 'string', 'max:255'],
            'specialization' => ['sometimes', 'string', 'max:100'],
            'years_experience' => ['required', 'integer', 'min:0', 'max:80'],
            'bio' => ['nullable', 'string', 'max:1000'],
            'skills' => ['sometimes', 'array', 'max:20'],
            'skills.*' => ['required', 'string', 'max:50'],
            'team_roles' => ['sometimes', 'array', 'list', 'max:'.count(ContractorProfile::TEAM_ROLES)],
            'team_roles.*' => ['required', 'string', 'distinct', Rule::in(ContractorProfile::TEAM_ROLES)],
            'availability_status' => ['sometimes', 'nullable', 'string', Rule::in(ContractorProfile::AVAILABILITY_STATUSES)],
        ];
    }
}
