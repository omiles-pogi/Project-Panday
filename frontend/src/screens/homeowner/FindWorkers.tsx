import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Text, View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { fetchHomeownerTeam } from "@/services/api/homeownerTeam";
import { rateContractor } from "@/services/api/contractors";
import {
  assignContractorToProject,
  unassignContractorFromProject,
  fetchActiveDashboard,
  fetchHiringWages,
} from "@/services/api/projects";
import { usePlan } from "@/context/PlanContext";
import { useTheme } from "@/context/ThemeContext";
import { ProfileAvatar } from "@/components/ProfilePhoto";
import { wageLine } from "@/utils/wage";
import TeamProfileDetails from "@/components/homeowner/TeamProfileDetails";
import ContractorTeamDetails from "@/components/ContractorTeamDetails";
import { useHiringProjectPrompt } from "@/components/homeowner/ProjectHiringPrompt";
import WorkersDirectory from "@/components/homeowner/WorkersDirectory";
import TeamRecommendations from "@/components/homeowner/TeamRecommendations";
import type { RecommendationEvidence, TeamRecommendations as RecommendationData } from "@/types/teamRecommendations";
import type { HiringWage, HiringWageData } from "@/types/project";
import type { ContractorSearchResult } from "@/types/contractor";

function RatingForm({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (score: number, comment?: string) => Promise<void> }) {
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    setSubmitting(true);
    try {
      await onSubmit(score, comment.trim() || undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View className="flex-row gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable key={n} onPress={() => setScore(n)}>
            <Ionicons name={n <= score ? "star" : "star-outline"} size={22} color="#f59e0b" />
          </Pressable>
        ))}
      </View>
      <Field label="" value={comment} onChangeText={setComment} placeholder="Optional comment" />
      <View className="flex-row gap-2">
        <Pressable onPress={onCancel} className="flex-1 py-2 rounded-xl items-center bg-muted border border-border">
          <Text className="text-xs text-muted-foreground">Cancel</Text>
        </Pressable>
        <Pressable
          onPress={submit}
          disabled={submitting}
          className="flex-1 py-2 rounded-xl items-center bg-primary"
          style={{ opacity: submitting ? 0.6 : 1 }}
        >
          <Text className="text-xs font-semibold text-primary-foreground">{submitting ? "Submitting…" : "Submit Rating"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Both workers and contractors now go through an invite (pending until they respond) rather
 * than being assigned outright — this button has three states: not invited, pending, or on
 * the project.
 */
function AssignButton({
  assigned,
  pending,
  assigning,
  onPress,
}: {
  assigned: boolean;
  pending: boolean;
  assigning: boolean;
  onPress: () => void;
}) {
  const { chrome } = useTheme();
  const color = assigned ? "#10b981" : pending ? chrome.mutedForeground : "#0f1117";
  const label = assigning ? "Sending…" : assigned ? "On Project" : pending ? "Request Pending" : "Invite to Project";
  return (
    <Pressable
      onPress={onPress}
      disabled={assigning || pending}
      className="flex-row items-center justify-center gap-1.5 py-2 rounded-xl mb-2"
      style={{ backgroundColor: assigned ? "#10b98120" : pending ? chrome.muted : "#f59e0b", opacity: assigning ? 0.6 : 1 }}
    >
      <Ionicons name={assigned ? "checkmark-circle" : pending ? "time-outline" : "person-add-outline"} size={15} color={color} />
      <Text className="text-xs font-semibold" style={{ color }}>
        {label}
      </Text>
    </Pressable>
  );
}

function HiringWageInfo({ preview, projectId, loading }: { preview?: HiringWage; projectId: number | null; loading: boolean }) {
  let label = "Project wage";
  let explanation = projectId ? "Wage information is unavailable. Refresh to try again." : "Select an approved project to see its wage or fee estimate.";
  if (preview) {
    switch (preview.source) {
      case "project":
        label = preview.wage?.auto ? "Automatic wage estimate" : "Wage on this project";
        explanation = !preview.wage ? "No wage has been set for this person on the selected project." : preview.wage.auto ? "Calculated for this project; confirm the amount before hiring." : "Saved for this person on the selected project.";
        break;
      case "worker_minimum":
        label = "Estimated project wage";
        explanation = "Based on the worker's asking daily rate and this project's working days.";
        break;
      case "app_default":
        label = "Estimated project wage";
        explanation = "Uses the app's default daily rate. This worker has not provided an asking rate.";
        break;
      case "application_quote":
        label = "Contractor's project quote";
        explanation = "Submitted by this contractor for your project; subject to acceptance.";
        break;
      case "project_estimate":
        label = "Estimated contractor fee";
        explanation = "Based on this project's fee estimate, split across the contractors after this person joins.";
        break;
    }
  }

  return (
    <View className="rounded-xl p-3 mb-3 bg-muted border border-border" style={{ gap: 4 }}>
      <View className="flex-row items-center gap-1.5">
        <Ionicons name="wallet-outline" size={14} color="#10b981" />
        <Text className="text-xs font-semibold text-foreground">{label}</Text>
      </View>
      <Text className="text-sm font-bold" style={{ color: "#10b981" }}>
        {loading ? "Loading wage…" : preview ? preview.wage ? wageLine(preview.wage) : "No wage set" : "Not available"}
      </Text>
      {!loading && <Text className="text-xs leading-4 text-muted-foreground">{explanation}</Text>}
    </View>
  );
}

function ContractorCard({
  contractor,
  projectId,
  assigned,
  onAssignedChange,
  hiringWage,
  wageLoading,
  pending,
  onInvited,
  onView,
  onNeedsProject,
  recommendation,
  requestLocks,
}: {
  contractor: ContractorSearchResult;
  recommendation?: RecommendationEvidence;
  requestLocks: Set<string>;
  projectId: number | null;
  assigned: boolean;
  onAssignedChange: (id: number, assigned: boolean) => void;
  hiringWage?: HiringWage;
  wageLoading: boolean;
  pending: boolean;
  onInvited: () => void;
  onView: () => void;
  onNeedsProject: () => void;
}) {
  const [rating, setRating] = useState(false);
  const [done, setDone] = useState(false);
  const [assigning, setAssigning] = useState(false);
  // Keep immediate feedback while the parent refreshes the persisted pending request.
  const [invited, setInvited] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const displayName = contractor.companyName || contractor.name;

  const toggleAssign = async () => {
    const key = `${projectId}:contractor:${contractor.id}`;
    if (!projectId || assigning || requestLocks.has(key) || (!assigned && (pending || invited))) return;
    requestLocks.add(key);
    setAssigning(true);
    setInviteError(null);
    try {
      if (assigned) {
        await unassignContractorFromProject(projectId, contractor.id);
        onAssignedChange(contractor.id, false);
      } else {
        await assignContractorToProject(projectId, contractor.id);
        setInvited(true);
        onInvited();
      }
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Failed to send invite.");
    } finally {
      requestLocks.delete(key);
      setAssigning(false);
    }
  };

  return (
    <Card>
      <View className="flex-row items-start justify-between gap-2 mb-2">
        <ProfileAvatar name={displayName} url={contractor.photoUrl} size={40} />
        <View className="flex-1">
          <Text className="font-bold text-sm text-foreground">{displayName}</Text>
          <Text className="text-xs text-muted-foreground">{contractor.yearsExperience} yrs experience</Text>
        </View>
        {contractor.averageRating != null ? (
          <View className="flex-row items-center gap-1">
            <Ionicons name="star" size={13} color="#f59e0b" />
            <Text className="text-xs font-semibold" style={{ color: "#f59e0b" }}>
              {contractor.averageRating} ({contractor.ratingCount})
            </Text>
          </View>
        ) : (
          <Text className="text-xs text-muted-foreground">No ratings yet</Text>
        )}
      </View>

      <View className="gap-1 mb-3">
        <ContractorTeamDetails roles={contractor.teamRoles} />
        {recommendation && (
          <Text className="text-xs text-muted-foreground">{recommendation.availability}</Text>
        )}
      </View>
      {!recommendation && projectId && <HiringWageInfo preview={hiringWage} projectId={projectId} loading={wageLoading} />}
      {contractor.bio && <Text className="text-xs text-secondary-foreground mb-2">{contractor.bio}</Text>}

      <Pressable accessibilityRole="button" accessibilityLabel={`View ${displayName}'s profile`} onPress={onView} className="self-start px-3 py-2 rounded-xl bg-muted border border-border mb-2"><Text className="text-xs font-semibold text-foreground">View Profile</Text></Pressable>
      <AssignButton assigned={assigned} pending={(invited || pending) && !assigned} assigning={assigning} onPress={projectId ? toggleAssign : onNeedsProject} />
      {inviteError && <Text className="text-xs text-danger mb-2">{inviteError}</Text>}

      {done ? (
        <Badge label="Rating submitted" color="#10b981" />
      ) : rating ? (
        <RatingForm
          onCancel={() => setRating(false)}
          onSubmit={async (score, comment) => {
            try {
              await rateContractor(contractor.id, score, comment);
              setDone(true);
              setRating(false);
            } catch {
              // Leave the form open so the user can retry.
            }
          }}
        />
      ) : (
        <Pressable onPress={() => setRating(true)} className="self-start px-3 py-1.5 rounded-lg bg-muted border border-border">
          <Text className="text-xs font-medium text-muted-foreground">Rate this contractor</Text>
        </Pressable>
      )}
    </Card>
  );
}

export default function FindWorkers() {
  const { activeProjectKey, ready, refreshProjectSelection } = usePlan();
  const projectFlow = useHiringProjectPrompt();
  const [profile, setProfile] = useState<{ id: number; name: string; role: "worker" | "contractor" } | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [projectTitle, setProjectTitle] = useState<string | null>(null);
  const [assignedContractorIds, setAssignedContractorIds] = useState<Set<number>>(new Set());
  const [pendingContractorIds, setPendingContractorIds] = useState<Set<number>>(new Set());
  const [hiringWages, setHiringWages] = useState<HiringWageData | null>(null);
  const [wageLoading, setWageLoading] = useState(true);
  const [wageError, setWageError] = useState<string | null>(null);
  const [wageVersion, setWageVersion] = useState(0);
  const [recommendations, setRecommendations] = useState<RecommendationData | null>(null);
  const requestLocks = useRef(new Set<string>());

  // The title of a "not started yet" project the team can't join until its plan is approved.
  const [pendingTitle, setPendingTitle] = useState<string | null>(null);

  // Re-checked every time the screen is opened, not once on mount: drawer screens stay mounted, so a
  // project that was deleted, replaced or just approved since would otherwise leave this pointing at
  // a stale id — and every invite to it fails with a "no query results" 404.
  useFocusEffect(
    useCallback(() => {
      if (!ready) return;
      let cancelled = false;
      setHiringWages(null);
      setRecommendations(null);
      setWageLoading(true);
      setWageError(null);
      setProjectId(null);
      setProjectTitle(null);
      setPendingTitle(null);
      setAssignedContractorIds(new Set());
      setPendingContractorIds(new Set());
      // The project the homeowner is looking at (the dashboard selects it for the AI chat too).
      const selected = /^\d+$/.test(activeProjectKey) ? Number(activeProjectKey) : undefined;
      (selected ? fetchActiveDashboard(selected) : Promise.resolve({ project: null }))
        .then(({ project }) => { if (selected && !project && !cancelled) void refreshProjectSelection(); return project; })
        .then((project) => {
          if (cancelled) return;
          // A team can only join a started project — a "not started yet" one has no plan to work from.
          const started = project && (project.status === "active" || project.status === "pending_confirmation") ? project : null;
          setProjectId(started?.id ?? null);
          setProjectTitle(started?.title ?? null);
          setPendingTitle(project && !started ? project.title : null);
          setAssignedContractorIds(new Set(started?.contractors.map((c) => c.id) ?? []));
          if (started) {
            return Promise.allSettled([fetchHiringWages(started.id), fetchHomeownerTeam(started.id)]).then(([wages, team]) => {
              if (!cancelled) {
                if (wages.status === "fulfilled") setHiringWages(wages.value);
                else setWageError("Wage previews could not be loaded. Refresh to retry.");
                if (team.status === "fulfilled") {
                  setRecommendations(team.value.recommendations ?? null);
                  setPendingContractorIds(new Set(team.value.pendingContractorIds));
                } else setWageError("Project recommendations and invitations could not be refreshed. Please retry.");
              }
            });
          }
        })
        .catch((err) => {
          if (!cancelled) setWageError(err instanceof Error ? err.message : "Could not load team wages.");
        })
        .finally(() => { if (!cancelled) setWageLoading(false); });
      return () => {
        cancelled = true;
      };
    // The version intentionally refreshes records after removing a member or retrying.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeProjectKey, ready, refreshProjectSelection, wageVersion])
  );

  const handleContractorAssignedChange = (id: number, assigned: boolean) => {
    setWageVersion((version) => version + 1);
    setAssignedContractorIds((prev) => {
      const next = new Set(prev);
      if (assigned) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const contractorWagesById = new Map(hiringWages?.contractors.map((entry) => [entry.userId, entry]));

  const renderContractor = (contractor: ContractorSearchResult, recommendation?: RecommendationEvidence) => <ContractorCard
    key={String(projectId) + "-" + contractor.id} contractor={contractor} projectId={projectId} recommendation={recommendation} requestLocks={requestLocks.current}
    assigned={assignedContractorIds.has(contractor.id)} onAssignedChange={handleContractorAssignedChange}
    hiringWage={contractorWagesById.get(contractor.id)} wageLoading={wageLoading} pending={pendingContractorIds.has(contractor.id)}
    onInvited={() => { setPendingContractorIds(previous => new Set([...previous, contractor.id])); setWageVersion(version => version + 1); }}
    onView={() => setProfile({ id: contractor.id, name: contractor.name, role: "contractor" })} onNeedsProject={projectFlow.requireProject} />;
  // Guard the render itself as well as asynchronous reads; a previous project's matches
  // must disappear immediately when the context changes, including before effect cleanup.
  const selectedRecommendations = ready && projectId !== null && String(projectId) === activeProjectKey
    && recommendations?.projectId === projectId ? recommendations : null;

  return <>
    <WorkersDirectory showBanner={false} showProjectPrompt={!projectId} header={<>
      <PageHeader title="Find Contractors" subtitle="Browse approved contractor teams and see their team details." />
      <TeamRecommendations data={selectedRecommendations} loading={wageLoading} failed={!!projectId && !wageLoading && (!selectedRecommendations || !!wageError)}
        renderContractor={contractor => renderContractor(contractor, contractor)} />
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh project recommendations" onPress={() => setWageVersion(version => version + 1)} className="self-start px-3 py-2 rounded-xl bg-muted"><Text className="text-xs text-foreground">Refresh recommendations</Text></Pressable>
      <Text className="text-xs leading-5 text-muted-foreground">The contractor fee estimate is filled in when a team accepts your invitation.</Text>
      {projectId && <View className="flex-row items-center gap-1.5 px-1">
        <Ionicons name="briefcase-outline" size={13} color="#9ca3af" />
        <Text className="text-xs text-muted-foreground">Inviting a contractor to <Text className="text-foreground font-semibold">{projectTitle}</Text></Text>
      </View>}
      {!projectId && pendingTitle && <View className="flex-row items-start gap-1.5 px-1">
        <Ionicons name="hourglass-outline" size={13} color="#f59e0b" style={{ marginTop: 1 }} />
        <Text className="text-xs flex-1" style={{ color: "#f59e0b" }}>&quot;{pendingTitle}&quot; hasn&apos;t started yet. Finish its plan with PandAi, then you can invite a team.</Text>
      </View>}
      {wageError && <View style={{ gap: 6 }}>
        <Text className="text-xs text-danger">Could not refresh team wages: {wageError}</Text>
        <Pressable accessibilityRole="button" onPress={() => setWageVersion(version => version + 1)} className="self-start px-3 py-2 rounded-lg bg-muted border border-border"><Text className="text-xs font-semibold text-foreground">Retry wages</Text></Pressable>
      </View>}
    </>} renderContractor={contractor => renderContractor(contractor)} />
    {profile && <TeamProfileDetails key={profile.role + "-" + profile.id} member={profile} onClose={() => setProfile(null)} />}
  </>;
}
