import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { WorkerDirectory } from "@/components/homeowner/WorkersDirectory";
import { Action, WorkersSectionTitle } from "@/components/homeowner/WorkersTabUI";
import { useFocusedResource } from "@/hooks/useFocusedResource";
import { assignWorkerToProject, fetchMyProjects } from "@/services/api/projects";

export default function ContractorWorkersRoute() {
  const { data, loading, error, refresh } = useFocusedResource(fetchMyProjects);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [sending, setSending] = useState<string[]>([]);
  const [inviteError, setInviteError] = useState<{ projectId: number; workerId: number; message: string } | null>(null);
  const locks = useRef(new Set<string>());
  const projects = (data ?? []).filter(project => project.status === "active");
  const project = !loading && !error ? projects.find(candidate => candidate.id === projectId) ?? (projects.length === 1 ? projects[0] : null) : null;

  const invite = async (workerId: number) => {
    if (!project || project.workers.some(worker => worker.id === workerId) || project.pendingWorkerIds?.includes(workerId)) return;
    const key = `${project.id}:${workerId}`;
    if (locks.current.has(key)) return;
    locks.current.add(key);
    setSending(previous => [...previous, key]);
    setInviteError(null);
    try {
      await assignWorkerToProject(project.id, workerId);
      await refresh();
    } catch (failure) {
      setInviteError({ projectId: project.id, workerId, message: failure instanceof Error ? failure.message : "Could not send the worker invitation." });
    } finally {
      locks.current.delete(key);
      setSending(previous => previous.filter(item => item !== key));
    }
  };

  return <WorkerDirectory header={<View style={{ gap: 8 }}>
    <WorkersSectionTitle>Invite Workers to a Project</WorkersSectionTitle>
    {error && <><Text accessibilityRole="alert" className="text-xs text-danger">{error}</Text><Action label="Retry projects" onPress={() => void refresh()} /></>}
    {loading ? <Text className="text-xs text-muted-foreground">Loading your projects…</Text>
      : !error && (projects.length ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {projects.map(candidate => <Action key={candidate.id} label={candidate.title} filled={candidate.id === project?.id}
          onPress={() => setProjectId(candidate.id)} />)}
      </View> : <Text className="text-xs text-muted-foreground">You can invite workers once you are assigned to an ongoing project.</Text>)}
  </View>} renderInvite={worker => {
    if (!project) return null;
    const assigned = project.workers.some(member => member.id === worker.id);
    const pending = project.pendingWorkerIds?.includes(worker.id);
    const submitting = sending.includes(`${project.id}:${worker.id}`);
    return <View style={{ alignItems: "flex-end", gap: 6 }}>
      <Action label={assigned ? "On Project" : pending ? "Request Pending" : submitting ? "Sending…" : "Invite to Project"}
        disabled={assigned || pending || submitting} onPress={() => void invite(worker.id)} />
      {inviteError?.projectId === project.id && inviteError.workerId === worker.id &&
        <Text accessibilityRole="alert" className="text-xs text-danger">{inviteError.message}</Text>}
    </View>;
  }} />;
}
