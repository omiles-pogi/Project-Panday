import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Keyboard, Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Screen } from "@/components/ui";
import { ProfileAvatar } from "@/components/ProfilePhoto";
import { useTheme } from "@/context/ThemeContext";
import { useFocusedResource } from "@/hooks/useFocusedResource";
import { searchWorkers } from "@/services/api/workers";
import { searchContractors } from "@/services/api/contractors";
import { matchesWorkerFilters, workerFilterCount, workerFilterQuery, type WorkerFilters } from "@/utils/workersFilters";
import ContractorTeamDetails from "@/components/ContractorTeamDetails";
import { Action, BuildTeamBanner, Identity, Skills, WorkersSectionTitle } from "./WorkersTabUI";
import TeamProfileDetails from "./TeamProfileDetails";
import ProjectHiringPrompt, { useHiringProjectPrompt } from "./ProjectHiringPrompt";
import WorkersFilterDrawer from "./WorkersFilterDrawer";
import type { ContractorSearchResult } from "@/types/contractor";
import type { WorkerSearchResult } from "@/types/worker";

type Person = WorkerSearchResult | ContractorSearchResult;
type Profile = { id: number; name: string; role: "worker" | "contractor" };

type DirectoryProps = {
  teamError?: string | null;
  onRetryTeam?: () => void;
  showBanner?: boolean;
  showProjectPrompt?: boolean;
  beforeBanner?: ReactNode;
  header?: ReactNode;
  children?: ReactNode;
  renderContractor?: (contractor: ContractorSearchResult) => ReactNode;
};

export default function WorkersDirectory(props: DirectoryProps & { renderInvite?: (person: ContractorSearchResult) => ReactNode }) {
  const hiringFlow = useHiringProjectPrompt();
  const { renderInvite, ...directory } = props;
  return <WorkerDirectory {...directory} hiringFlow={hiringFlow} renderInvite={person => "trade" in person ? null : renderInvite?.(person) ?? <Action label="Invite to Project" disabled onPress={hiringFlow.requireProject} />} />;
}

export function WorkerDirectory({ teamError, onRetryTeam, showBanner = true, showProjectPrompt = true, beforeBanner, header, children, renderContractor, renderInvite, hiringFlow }: DirectoryProps & {
  hiringFlow?: ReturnType<typeof useHiringProjectPrompt>;
  renderInvite?: (person: Person) => ReactNode;
}) {
  const { chrome } = useTheme();
  const workersOnly = !hiringFlow;
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<WorkerFilters | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshLock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const workerKey = JSON.stringify(workerFilterQuery(filters));
  const loadWorkers = useCallback(() => searchWorkers(JSON.parse(workerKey)), [workerKey]);
  const workers = useFocusedResource(loadWorkers);
  const contractors = useFocusedResource(searchContractors, !workersOnly);
  const refreshWorkers = () => {
    if (refreshLock.current) return;
    refreshLock.current = true; setRefreshing(true);
    void workers.refresh().finally(() => {
      refreshLock.current = false; if (mounted.current) setRefreshing(false);
    });
  };
  const busy = workers.loading || refreshing;
  const apply = (next: WorkerFilters | null) => {
    if (busy || refreshLock.current) return;
    setFilters(next);
    if (JSON.stringify(workerFilterQuery(next)) === workerKey) refreshWorkers();
  };
  const count = workerFilterCount(filters);
  const section = (title: string, role: Profile["role"], resource: { data: Person[] | null; error: string | null; loading: boolean; refresh: () => Promise<void> }) => {
    const search = role === "worker" && !workersOnly ? "" : query.trim().toLowerCase();
    const people = (resource.data ?? []).filter(person => "trade" in person
      ? matchesWorkerFilters(person, search, filters)
      : [person.companyName, person.name].some(name => name?.toLowerCase().includes(search)));
    const filtered = Boolean(search || (role === "worker" && filters));
    return <View style={{ gap: 10 }}>
      <WorkersSectionTitle>{title}</WorkersSectionTitle>
      {resource.loading && !resource.data && <ActivityIndicator accessibilityLabel={`Loading ${title.toLowerCase()}`} color="#f59e0b" />}
      {resource.error && <View style={{ gap: 6 }}><Text accessibilityRole="alert" style={{ color: "#ef4444", fontSize: 12 }}>Could not load approved {role === "worker" ? "workers" : "contractors"}. {resource.error}</Text><Action label={`Retry ${role === "worker" ? "workers" : "contractors"}`} onPress={() => void resource.refresh()} /></View>}
      {!resource.loading && !resource.error && !people.length && <Text style={{ color: chrome.secondaryForeground, fontSize: 12 }}>No approved {role === "worker" ? "workers" : "contractors"} {filtered ? "match these filters." : "are available yet."}</Text>}
      {people.map(person => {
        if (!("trade" in person) && renderContractor) return <View key={person.id}>{renderContractor(person)}</View>;
        const name = "trade" in person ? person.name : person.companyName || person.name;
        return <View key={person.id} style={{ backgroundColor: chrome.card, borderColor: chrome.border, borderWidth: 1, borderRadius: 18, padding: 12, gap: 10, shadowColor: "#000", shadowOpacity: 0.05, shadowOffset: { width: 0, height: 2 }, shadowRadius: 5, elevation: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ProfileAvatar name={name} url={person.photoUrl} size={46} />
          <Identity person={{ ...person, name }} showSpecialty={"trade" in person} />
        </View>
        {"trade" in person ? <Skills skills={person.skills} /> : <ContractorTeamDetails roles={person.teamRoles} />}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-end" }}>
          <Action label="View Profile" accessibilityLabel={`View ${name}'s profile`} icon="eye-outline" onPress={() => setProfile({ id: person.id, name: person.name, role })} />
          {renderInvite?.(person)}
        </View>
      </View>; })}
    </View>;
  };
  return <Screen topInset={false}>
    {beforeBanner}
    {showBanner && hiringFlow && <BuildTeamBanner canInvite onBrowse={() => router.push("/homeowner/find-team" as never)} />}
    {header}
    {teamError && <View style={{ gap: 6 }}><Text accessibilityRole="alert" style={{ color: "#ef4444" }}>{teamError}</Text>{onRetryTeam && <Action label="Retry team" onPress={onRetryTeam} />}</View>}
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0, height: 44, borderWidth: 1, borderColor: chrome.border, borderRadius: 12, paddingHorizontal: 10, backgroundColor: chrome.card, flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Ionicons name="search-outline" size={18} color={chrome.secondaryForeground} />
        <TextInput accessibilityLabel={workersOnly ? "Search workers" : "Search contractors"} placeholder={workersOnly ? "Search workers..." : "Search contractor teams..."} placeholderTextColor={chrome.secondaryForeground} value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={Keyboard.dismiss} autoCorrect={false}
          style={{ flex: 1, minWidth: 0, color: chrome.foreground, fontSize: 13, paddingVertical: 8 }} />
        {!!query && <Pressable accessibilityRole="button" accessibilityLabel={workersOnly ? "Clear worker search" : "Clear contractor search"} onPress={() => setQuery("")} hitSlop={2} style={{ width: 28, height: 40, alignItems: "center", justifyContent: "center" }}><Ionicons name="close-circle" size={17} color={chrome.secondaryForeground} /></Pressable>}
      </View>
      {workersOnly && <Pressable accessibilityRole="button" accessibilityLabel="Filter workers" accessibilityHint={`${count} active filters`} accessibilityState={{ expanded: filterOpen, disabled: busy }} aria-expanded={filterOpen} disabled={busy}
        onPress={() => { Keyboard.dismiss(); setFilterOpen(true); }} style={{ height: 44, minWidth: 88, flexShrink: 0, paddingHorizontal: 10, borderWidth: 1, borderColor: "#f59e0b", borderRadius: 12, backgroundColor: chrome.card, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, opacity: busy ? 0.6 : 1 }}>
        <Ionicons name="options-outline" size={17} color="#d97706" /><Text numberOfLines={1} style={{ color: chrome.foreground, fontSize: 12, fontWeight: "700" }}>Filter</Text>
        {count > 0 && <Text style={{ color: "#11141c", backgroundColor: "#f59e0b", borderRadius: 8, minWidth: 16, textAlign: "center", fontSize: 10, paddingHorizontal: 3 }}>{count > 9 ? "9+" : count}</Text>}
      </Pressable>}
    </View>
    {!workersOnly && section("Explore Contractors", "contractor", contractors)}
    {children}
    {section("Explore Skilled Workers", "worker", workers)}
    {showProjectPrompt && hiringFlow && <ProjectHiringPrompt flow={hiringFlow} />}
    {profile && <TeamProfileDetails key={`${profile.role}-${profile.id}`} member={profile} onClose={() => setProfile(null)} />}
    {workersOnly && filterOpen && <WorkersFilterDrawer initial={filters} workers={workers.data ?? []} loading={busy} workerError={workers.error}
      onRetry={refreshWorkers} onApply={apply} onClear={() => apply(null)} onClose={() => setFilterOpen(false)} />}
  </Screen>;
}
