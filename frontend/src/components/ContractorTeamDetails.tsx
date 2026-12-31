import { Text, View } from "react-native";
import type { ContractorTeamRole } from "@/types/contractor";

export default function ContractorTeamDetails({ roles }: { roles?: readonly ContractorTeamRole[] }) {
  return (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-foreground">Team Details</Text>
      <Text className="text-xs leading-5 text-muted-foreground">
        {roles?.length ? roles.join(", ") : "Team details unavailable"}
      </Text>
    </View>
  );
}
