import type { ReactNode } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import Mascot from "@/components/Mascot";
import { Badge } from "@/components/ui";
import { useTheme } from "@/context/ThemeContext";
import { peso } from "@/utils/currency";
import type { RecommendedContractor, TeamRecommendations as Recommendations } from "@/types/teamRecommendations";

export default function TeamRecommendations({ data, loading, failed, renderContractor }: {
  data: Recommendations | null; loading: boolean; failed: boolean;
  renderContractor: (contractor: RecommendedContractor) => ReactNode;
}) {
  const { chrome, mode } = useTheme();
  return <View style={{ borderRadius: 20, padding: 14, gap: 12, borderWidth: 1, borderColor: "#a78bfa", backgroundColor: mode === "light" ? "#f7f2ff" : chrome.card }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Mascot size={46} />
      <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
        <Text style={{ color: chrome.foreground, fontSize: 18, fontWeight: "800" }}>PandAI Recommended Contractors</Text>
        <Badge label="Project Recommendations" color="#8b5cf6" />
        {data && <Text style={{ color: chrome.foreground, fontSize: 13 }}>{data.projectTitle}</Text>}
        <Text style={{ color: chrome.secondaryForeground, fontSize: 12 }}>{data?.planApproved ? "Approved AI plan" : "Approved plan required"}</Text>
      </View>
    </View>
    {loading && !data && <ActivityIndicator accessibilityLabel="Loading project recommendations" color="#8b5cf6" />}
    {failed && <Text accessibilityRole="alert" className="text-xs text-danger">Project recommendations could not be loaded. Retry using the refresh action below; manual browsing remains available.</Text>}
    {data ? <>
      <Text className="text-xs text-muted-foreground">Review each team and confirm scope and scheduling with the contractor.</Text>
      {data.contractorBudget !== null && <Text className="text-xs text-muted-foreground">Approved contractor/management allowance: {peso(data.contractorBudget)}. A contractor quote is required; this is not a stated rate.</Text>}
      {data.contractors.map(contractor => <View key={`contractor-${data.projectId}-${contractor.id}`}>{renderContractor(contractor)}</View>)}
      {!data.contractors.length && <Text className="text-xs text-muted-foreground">No contractor teams are available to invite. Contractor browsing remains available below.</Text>}
    </> : !loading && !failed ? <Text className="text-xs text-muted-foreground">Select an ongoing project with an approved plan to see recommendations. You can still browse all contractor teams below.</Text> : null}
  </View>;
}
