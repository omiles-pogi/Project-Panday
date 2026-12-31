export const CONTRACTOR_TEAM_ROLES = ["Engineer", "Architect", "Foreman", "Site Supervisor", "Project Manager"] as const;
export type ContractorTeamRole = typeof CONTRACTOR_TEAM_ROLES[number];

export const CONTRACTOR_AVAILABILITY_LABELS = {
  accepting_projects: "Accepting projects",
  unavailable: "Unavailable",
} as const;
export type ContractorAvailability = keyof typeof CONTRACTOR_AVAILABILITY_LABELS;

export interface ContractorProfile {
  company_name: string | null;
  years_experience: number;
  bio: string | null;
  skills: { skill: string }[];
  team_roles?: ContractorTeamRole[] | null;
  availability_status?: ContractorAvailability | null;
}

export interface ContractorSearchResult {
  photoUrl?: string | null;
  id: number;
  name: string;
  email?: string;
  companyName: string | null;
  yearsExperience: number;
  bio: string | null;
  skills: string[];
  teamRoles?: ContractorTeamRole[];
  availabilityStatus?: ContractorAvailability | null;
  averageRating: number | null;
  ratingCount: number;
  matchedSkillCount: number;
  score?: number;
}

export interface ContractorRatingEntry {
  score: number;
  comment: string | null;
  raterName: string;
  createdAt: string;
}

export interface ContractorPublicProfile {
  photoUrl?: string | null;
  id: number;
  name: string;
  companyName: string | null;
  yearsExperience: number | null;
  bio: string | null;
  teamRoles?: ContractorTeamRole[];
  availabilityStatus?: ContractorAvailability | null;
  hasLicenseOnFile?: boolean;
  completedProjectCount?: number;
  averageRating: number | null;
  ratingCount: number;
  ratings: ContractorRatingEntry[];
}
