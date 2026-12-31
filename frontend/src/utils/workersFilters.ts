import type { WorkerSearchResult } from "@/types/worker";

export type WorkerFilters = { specialty: string; skills: string[]; minRate: string; maxRate: string };
export const emptyWorkerFilters = (): WorkerFilters => ({ specialty: "", skills: [], minRate: "", maxRate: "" });
const unique = (values: string[]) => [...new Map(values.filter(Boolean).map(value => [value.toLowerCase(), value])).values()];

export function workerFilterOptions(people: WorkerSearchResult[]) {
  return {
    specialties: unique(people.flatMap(person => [person.trade, ...person.skills])
      .map(value => value?.trim() ?? "").filter(value => value.length <= 100)).sort((a, b) => a.localeCompare(b)),
    skills: unique(people.flatMap(person => person.skills).filter(value => value.length <= 50)).sort((a, b) => a.localeCompare(b)),
  };
}

export function normalizeWorkerFilters(filters: WorkerFilters): WorkerFilters {
  return { ...filters, specialty: filters.specialty.trim(), skills: unique(filters.skills.map(value => value.trim())),
    minRate: filters.minRate.trim(), maxRate: filters.maxRate.trim() };
}

export function validateWorkerFilters(filters: WorkerFilters): string | null {
  if (filters.specialty.length > 100 || filters.skills.length > 20 || filters.skills.some(value => !value || value.length > 50)) return "Choose up to 20 supported skills.";
  for (const value of [filters.minRate, filters.maxRate]) {
    if (value && (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) || !Number.isFinite(Number(value)) || Number(value) <= 0 || Number(value) > Number.MAX_SAFE_INTEGER)) return "Enter positive peso amounts, with up to two decimal places.";
  }
  if (filters.minRate && filters.maxRate && Number(filters.minRate) > Number(filters.maxRate)) return "Minimum Rate must not exceed Maximum Rate.";
  return null;
}

/** Existing endpoints accept specialty/skills, not rates or fabricated availability. */
export function workerFilterQuery(filters: WorkerFilters | null) {
  return { trade: filters?.specialty || undefined, skills: filters?.skills ?? [] };
}

export function matchesWorkerFilters(person: WorkerSearchResult, query: string, filters: WorkerFilters | null) {
  const words = [person.name, person.trade, ...person.skills].join(" ").toLowerCase();
  if (!words.includes(query.trim().toLowerCase())) return false;
  if (!filters) return true;
  const wantedSpecialty = filters.specialty.trim().toLowerCase();
  if (!(person.trade ?? "").toLowerCase().includes(wantedSpecialty) &&
    !person.skills.some(skill => skill.trim().toLowerCase() === wantedSpecialty)) return false;
  if (!filters.skills.every(skill => person.skills.some(actual => actual.toLowerCase() === skill.toLowerCase()))) return false;
  if (filters.minRate || filters.maxRate) {
    const rate = person.minDailyWage;
    // Unknown asking rates stay unknown; never treat a missing rate as zero.
    if (rate == null || !Number.isFinite(rate) || filters.minRate && rate < Number(filters.minRate) || filters.maxRate && rate > Number(filters.maxRate)) return false;
  }
  return true;
}

export const workerFilterCount = (filters: WorkerFilters | null) => filters ? Number(!!filters.specialty) + filters.skills.length + Number(!!filters.minRate) + Number(!!filters.maxRate) : 0;
