import { apiFetch } from "@/services/api/client";
import type { ContractorAvailability, ContractorProfile, ContractorPublicProfile, ContractorSearchResult, ContractorTeamRole } from "@/types/contractor";

export interface UpdateContractorProfileInput {
  company_name?: string;
  years_experience: number;
  bio?: string;
  team_roles?: ContractorTeamRole[];
  availability_status?: ContractorAvailability | null;
}

export async function updateMyContractorProfile(input: UpdateContractorProfileInput): Promise<ContractorProfile> {
  const data = await apiFetch("/api/contractor-profile", {
    method: "PUT",
    body: JSON.stringify(input),
  });
  return data as ContractorProfile;
}

export async function searchContractors(): Promise<ContractorSearchResult[]> {
  const data = await apiFetch("/api/contractors");
  return data as ContractorSearchResult[];
}

export async function fetchContractorProfile(contractorId: number): Promise<ContractorPublicProfile> {
  const data = await apiFetch(`/api/contractors/${contractorId}`);
  return data as ContractorPublicProfile;
}

export async function rateContractor(contractorId: number, score: number, comment?: string): Promise<void> {
  await apiFetch(`/api/contractors/${contractorId}/ratings`, {
    method: "POST",
    body: JSON.stringify({ score, comment }),
  });
}
