import { useEffect, useState } from "react";
import { Text, View, Pressable, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Badge, Card, PageHeader, Screen } from "@/components/ui";
import { ProfileEditActions, ProfileEditButton, ProfileField } from "@/components/ProfileEditControls";
import { useProfileEdit } from "@/hooks/useProfileEdit";
import NameCard from "@/components/NameCard";
import ProfilePhoto from "@/components/ProfilePhoto";
import AccountManagement from "@/components/AccountManagement";
import ContractorTeamDetails from "@/components/ContractorTeamDetails";
import { useAuth } from "@/context/AuthContext";
import { fetchContractorProfile, updateMyContractorProfile } from "@/services/api/contractors";
import { CONTRACTOR_AVAILABILITY_LABELS, CONTRACTOR_TEAM_ROLES, type ContractorAvailability, type ContractorPublicProfile, type ContractorTeamRole } from "@/types/contractor";

const AVAILABILITY_OPTIONS = [null, "accepting_projects", "unavailable"] as const;

export default function Profile() {
  const { user } = useAuth();
  const form = useProfileEdit({
    companyName: "", yearsExperience: "", bio: "", teamRoles: [] as ContractorTeamRole[],
    availabilityStatus: null as ContractorAvailability | null,
  });
  const { companyName, yearsExperience, bio, teamRoles, availabilityStatus } = form.draft;
  const { editing, saving, saved, error, load } = form;
  const [profile, setProfile] = useState<ContractorPublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchContractorProfile(userId)
      .then((profile) => {
        if (cancelled) return;
        load({ companyName: profile.companyName ?? "",
          yearsExperience: profile.yearsExperience != null ? String(profile.yearsExperience) : "",
          bio: profile.bio ?? "", teamRoles: profile.teamRoles ?? [], availabilityStatus: profile.availabilityStatus ?? null });
        setProfile(profile);
      })
      .catch((err) => { if (!cancelled) setLoadError(err instanceof Error ? err.message : "Failed to load profile."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, load]);

  const canSave = yearsExperience.trim().length > 0 && !saving;

  const save = async () => {
    if (!canSave) return;
    await form.save(async () => {
      const confirmed = await updateMyContractorProfile({
        company_name: companyName.trim() || undefined,
        years_experience: Number(yearsExperience) || 0,
        bio: bio.trim() || undefined,
        team_roles: teamRoles,
        availability_status: availabilityStatus,
      });
      return { companyName: confirmed.company_name ?? "",
        yearsExperience: String(confirmed.years_experience), bio: confirmed.bio ?? "",
        teamRoles: confirmed.team_roles ?? [], availabilityStatus: confirmed.availability_status ?? null };
    });
  };

  if (loading) {
    return (
      <Screen>
        <View className="items-center justify-center py-12">
          <ActivityIndicator color="#f59e0b" />
        </View>
      </Screen>
    );
  }

  const name = user?.name ?? "Contractor";
  const ratingCount = profile?.ratingCount ?? 0;

  return (
    <Screen>
      <PageHeader
        title="Company Profile"
        subtitle="This is what homeowners see when searching for contractors to hire."
      />

      <Card>
        <View className="flex-row gap-4 items-center">
          <ProfilePhoto name={name} />
          <View className="flex-1" style={{ gap: 4 }}>
            <Text className="text-lg font-bold text-foreground">{companyName || name}</Text>
            {ratingCount > 0 ? (
              <View className="flex-row items-center gap-1">
                <Ionicons name="star" size={12} color="#f59e0b" />
                <Text className="text-xs" style={{ color: "#f59e0b" }}>
                  {profile?.averageRating} ({ratingCount} {ratingCount === 1 ? "rating" : "ratings"})
                </Text>
              </View>
            ) : (
              <Text className="text-xs text-muted-foreground">No ratings yet</Text>
            )}
            {profile?.completedProjectCount !== undefined &&
              <Text className="text-xs text-secondary-foreground">Completed projects in Panday: {profile.completedProjectCount}</Text>}
          </View>
        </View>
      </Card>

      <NameCard requireEdit hint="Your own name. Your company name, if you have one, is set below." />

      <Card title="Profile details" right={<ProfileEditButton editing={editing} disabled={!form.ready} section="profile details" onPress={form.begin} />}>
        <View style={{ gap: 12 }}>
          <ProfileField editing={editing} saving={saving} label="Company name (optional)" value={companyName} onChangeText={(text) => form.change("companyName", text)} placeholder="e.g. RCG Construction" />
          <ProfileField editing={editing} saving={saving}
            label="Years of experience"
            value={yearsExperience}
            onChangeText={(t) => form.change("yearsExperience", t.replace(/[^0-9]/g, ""))}
            placeholder="e.g. 10"
            keyboardType="number-pad"
          />
          <ProfileField editing={editing} saving={saving}
            label="Company description (optional)"
            value={bio}
            onChangeText={(text) => form.change("bio", text)}
            placeholder="A short description of your company"
            multiline
          />

          {editing ? (
            <View className="gap-2">
              <Text className="text-xs font-semibold text-foreground">Team Details</Text>
              <Text className="text-xs text-muted-foreground">Select the roles in your team.</Text>
              <View className="flex-row flex-wrap gap-2">
                {CONTRACTOR_TEAM_ROLES.map((role) => {
                  const selected = teamRoles.includes(role);
                  return (
                    <Pressable key={role} accessibilityRole="checkbox" accessibilityState={{ checked: selected }}
                      disabled={saving} onPress={() => form.change("teamRoles", selected
                        ? teamRoles.filter((entry) => entry !== role) : [...teamRoles, role])}
                      className={selected ? "flex-row items-center gap-1.5 rounded-full border border-primary bg-primary/10 px-3 py-2"
                        : "flex-row items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-2"}>
                      {selected && <Ionicons name="checkmark" size={14} color="#f59e0b" />}
                      <Text className="text-xs font-semibold text-foreground">{role}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : <ContractorTeamDetails roles={teamRoles} />}

          <View className="gap-2">
            <Text className="text-xs font-semibold text-foreground">Availability</Text>
            {editing ? (
              <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
                {AVAILABILITY_OPTIONS.map(status => {
                  const selected = status === availabilityStatus;
                  return <Pressable key={status ?? "unset"} accessibilityRole="radio" accessibilityState={{ checked: selected }}
                    disabled={saving} onPress={() => form.change("availabilityStatus", status)}
                    className={selected ? "rounded-full border border-primary bg-primary/10 px-3 py-2" : "rounded-full border border-border bg-muted px-3 py-2"}>
                    <Text className="text-xs font-semibold text-foreground">{status ? CONTRACTOR_AVAILABILITY_LABELS[status] : "Confirm availability"}</Text>
                  </Pressable>;
                })}
              </View>
            ) : <Text className="text-sm text-secondary-foreground">{availabilityStatus ? CONTRACTOR_AVAILABILITY_LABELS[availabilityStatus] : "Confirm availability"}</Text>}
          </View>

          {error && <Text className="text-xs text-danger">{error}</Text>}
          {loadError && <Text className="text-xs text-danger">{loadError}</Text>}
          {saved && <Badge label="Saved" color="#10b981" />}

          {editing && <ProfileEditActions saving={saving} canSave={canSave} onSave={save} onCancel={form.cancel} />}
        </View>
      </Card>
      {profile?.ratings && profile.ratings.length > 0 && <Card title="Ratings and reviews">
        {profile.ratings.map((review, index) => <View key={index} className="border-b border-border py-2">
          <Text className="text-sm font-semibold text-foreground">{review.raterName} · {review.score}/5</Text>
          {review.comment && <Text className="text-sm text-secondary-foreground">{review.comment}</Text>}
          <Text className="text-xs text-muted-foreground">{review.createdAt}</Text>
        </View>)}
      </Card>}
      <AccountManagement accountInformation />
    </Screen>
  );
}
