import { Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import HouseModelPreview from "@/components/HouseModelPreview";
import type { ConstructionPlan, HouseModelPlan } from "@/types/plan";

function hasHouseScope(plan: Partial<ConstructionPlan> | null | undefined): plan is HouseModelPlan {
  return typeof plan?.areaSqm === "number" && Number.isFinite(plan.areaSqm) && plan.areaSqm > 0
    && typeof plan.floors === "number" && Number.isInteger(plan.floors) && plan.floors > 0
    && typeof plan.bedrooms === "number" && typeof plan.bathrooms === "number";
}

export default function HousePreviewCard({ plan, compact = false }: { plan: Partial<ConstructionPlan> | null | undefined; compact?: boolean }) {
  if (!hasHouseScope(plan)) return null;
  return (
    <View className={compact ? "p-3 rounded-2xl bg-card border border-border" : "mt-2 mb-4 p-3 rounded-2xl bg-card border border-border"} style={{ gap: 10 }}>
      <View className="flex-row items-center gap-2">
        <Ionicons name="cube-outline" color="#d97706" size={19} />
        <Text className="flex-1 text-sm font-bold text-foreground">3D House Preview</Text>
      </View>
      <HouseModelPreview plan={plan} compact={compact} />
    </View>
  );
}
