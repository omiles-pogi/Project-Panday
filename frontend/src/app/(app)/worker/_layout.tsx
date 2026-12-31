import { useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text } from "react-native";
import RoleDrawer from "@/components/RoleDrawer";
import WorkerFloatingTabBar from "@/components/WorkerFloatingTabBar";
import { PageHeader, Screen, SubmitButton } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";
import Skills from "@/screens/worker/Skills";
import { fetchWorkerProfile } from "@/services/api/workers";
import type { DrawerNavItem } from "@/components/RoleDrawerContent";
import type { WorkerPublicProfile } from "@/types/worker";

const NAV_ITEMS: DrawerNavItem[] = [
  { href: "/worker", label: "Dashboard", icon: "home-outline" },
  { href: "/worker/assignments", label: "My Assignments", icon: "briefcase-outline" },
  { href: "/worker/history", label: "History", icon: "time-outline", matchChildren: true },
  { href: "/worker/messages", label: "Messages", icon: "chatbubbles-outline", chatBadge: true },
  { href: "/worker/available", label: "Browse Projects", icon: "list-outline" },
  { href: "/worker/skills", label: "Skills & Profile", icon: "build-outline" },
];

export default function WorkerLayout() {
  const { user } = useAuth();
  const drawer = (
    <RoleDrawer
      role="worker"
      footer={<WorkerFloatingTabBar />}
      items={NAV_ITEMS}
      pages={[
        { name: "project/[id]", title: "Project Details", headerShown: false },
        { name: "history", title: "History", headerShown: false },
        { name: "chat/[id]", title: "Chat", detail: true },
        { name: "invite/[requestId]", title: "Project Invite", detail: true },
      ]}
    />
  );
  return user?.role === "worker" ? <WorkerProfileSetup key={user.id} workerId={user.id}>{drawer}</WorkerProfileSetup> : drawer;
}

function WorkerProfileSetup({ workerId, children }: { workerId: number; children: ReactNode }) {
  const { logout } = useAuth();
  const [result, setResult] = useState<WorkerPublicProfile | "complete" | "error" | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      setResult("error");
    }, 15000);
    fetchWorkerProfile(workerId, controller.signal).then(profile => {
      if (!controller.signal.aborted) setResult(profile.trade?.trim() ? "complete" : profile);
    }).catch(() => {
      if (!controller.signal.aborted) setResult("error");
    }).finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [workerId, attempt]);

  if (result === "complete") return children;
  if (result && result !== "error") return <Skills setup={{ profile: result, onComplete: () => setResult("complete") }} />;

  return <Screen>
    <PageHeader title="Skills & Profile" />
    {result === "error" ? <>
      <Text className="text-sm text-danger" accessibilityRole="alert">Could not load your worker profile.</Text>
      <SubmitButton label="Retry" onPress={() => { setResult(null); setAttempt(value => value + 1); }} />
      <Pressable accessibilityRole="button" onPress={() => void logout()} className="self-center p-3">
        <Text className="font-medium text-danger">Sign out</Text>
      </Pressable>
    </> : <ActivityIndicator accessibilityLabel="Loading worker profile" color="#f59e0b" />}
  </Screen>;
}
