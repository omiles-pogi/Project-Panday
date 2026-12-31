import { useEffect, useState } from "react";
import { Text, View, Pressable, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Badge, Card, PageHeader, Screen } from "@/components/ui";
import { ProfileEditActions, ProfileEditButton, ProfileField } from "@/components/ProfileEditControls";
import { useProfileEdit } from "@/hooks/useProfileEdit";
import NameCard from "@/components/NameCard";
import ProfilePhoto from "@/components/ProfilePhoto";
import AccountManagement from "@/components/AccountManagement";
import { useAuth } from "@/context/AuthContext";
import { fetchWorkerProfile, updateMyWorkerProfile } from "@/services/api/workers";
import type { WorkerPublicProfile } from "@/types/worker";

const SPECIALTIES = [
  "Mason", "Carpenter", "Electrician", "Plumber", "Welder", "Painter", "Tile Setter", "Roofer",
  "Steelman / Steel Fixer", "Foreman", "General Construction Worker",
];

type SpecialtyField = "trade" | "skill";

export default function Skills({ setup }: { setup?: { profile: WorkerPublicProfile; onComplete: () => void } } = {}) {
  const { user, logout } = useAuth();
  const form = useProfileEdit({ trade: "", yearsExperience: "", bio: "", minDailyWage: "", skills: [] as string[] });
  const { trade, yearsExperience, bio, minDailyWage, skills } = form.draft;
  const { editing, saving, saved, error, load } = form;
  const [skillInput, setSkillInput] = useState("");
  const [picker, setPicker] = useState<{ field: SpecialtyField; query: string } | null>(null);
  const [averageRating, setAverageRating] = useState<number | null>(null);
  const [ratingCount, setRatingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const userId = user?.id;

  const setupProfile = setup?.profile;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (setupProfile ? Promise.resolve(setupProfile) : fetchWorkerProfile(userId))
      .then((profile) => {
        if (cancelled) return;
        load({ trade: profile.trade ?? "", yearsExperience: profile.yearsExperience != null ? String(profile.yearsExperience) : "",
          bio: profile.bio ?? "", minDailyWage: profile.minDailyWage != null ? String(profile.minDailyWage) : "", skills: profile.skills }, !!setupProfile);
        setAverageRating(profile.averageRating);
        setRatingCount(profile.ratingCount);
      })
      .catch((err) => { if (!cancelled) setLoadError(err instanceof Error ? err.message : "Failed to load profile."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, load, setupProfile]);

  const addSkill = (value: string) => {
    if (!editing || saving || skills.length >= 20) return;
    const trimmed = value.trim();
    if (!trimmed || [trade, ...skills].some((skill) => skill.trim().toLowerCase() === trimmed.toLowerCase())) {
      setSkillInput("");
      return;
    }
    form.change("skills", [...skills, trimmed]);
    setSkillInput("");
    setPicker(null);
  };

  const removeSkill = (skill: string) => {
    form.change("skills", skills.filter((s) => s !== skill));
  };

  const canSave = trade.trim().length > 0 && yearsExperience.trim().length > 0 && Number(yearsExperience) <= 80 && !saving;

  const save = async () => {
    if (!canSave) return;
    await form.save(async () => {
      const confirmed = await updateMyWorkerProfile({
        trade: trade.trim(),
        years_experience: Number(yearsExperience) || 0,
        bio: bio.trim() || undefined,
        // Blank clears it, so a worker can take the rate back down.
        min_daily_wage: minDailyWage.trim() ? Number(minDailyWage) : null,
        skills,
      });
      return { trade: confirmed.trade, yearsExperience: String(confirmed.years_experience), bio: confirmed.bio ?? "",
        minDailyWage: confirmed.min_daily_wage != null ? String(confirmed.min_daily_wage) : "", skills: confirmed.skills.map((s) => s.skill) };
    });
  };

  useEffect(() => {
    if (saved) setup?.onComplete();
  }, [saved, setup]);

  const specialtyOptions = (field: SpecialtyField) => {
    if (!editing || (field === "skill" && skills.length >= 20)) return null;
    const open = picker?.field === field;
    const excluded = field === "skill" ? [trade, ...skills].map(value => value.trim().toLowerCase()) : [];
    return <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open, disabled: saving }} disabled={saving}
        onPress={() => setPicker(open ? null : { field, query: "" })} className="flex-row items-center gap-2 self-start rounded-xl bg-muted px-3 py-2">
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={16} color="#d97706" />
        <Text className="text-xs font-semibold text-foreground">{field === "trade" ? "Browse work specialties" : "Browse additional specialties"}</Text>
      </Pressable>
      {open && <View className="mt-2 rounded-xl border border-border bg-card px-2">
        {SPECIALTIES.filter(option => option.toLowerCase().includes(picker.query.trim().toLowerCase()) && !excluded.includes(option.toLowerCase())).map(option =>
          <Pressable key={option} accessibilityRole="button" disabled={saving} className="min-h-11 justify-center px-2"
            onPress={() => {
              if (field === "trade") form.change("trade", option);
              else addSkill(option);
              setPicker(null);
            }}>
            <Text className="text-sm text-foreground">{option}</Text>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" disabled={saving} className="min-h-11 justify-center px-2" onPress={() => {
          if (field === "trade") form.change("trade", "");
          else setSkillInput("");
          setPicker(null);
        }}>
          <Text className="text-sm text-foreground">Other (Specify)</Text>
        </Pressable>
      </View>}
    </View>;
  };

  if (loading) {
    return (
      <Screen topInset={!!setup}>
        <View className="items-center justify-center py-12">
          <ActivityIndicator color="#f59e0b" />
        </View>
      </Screen>
    );
  }

  const name = user?.name ?? "Worker";

  return (
    <Screen topInset={!!setup}>
      <PageHeader
        title={setup ? "Set up your worker profile" : "Skills & Profile"}
        subtitle={setup ? "Enter your main specialty so homeowners and contractors can find you." : "This is what homeowners and contractors see when searching for workers."}
      />

      {!setup && <><Card>
        <View className="flex-row gap-4 items-center">
          <ProfilePhoto name={name} />
          <View className="flex-1" style={{ gap: 4 }}>
            <Text className="text-lg font-bold text-foreground">{name}</Text>
            <Text className="text-xs text-secondary-foreground">{trade || "No trade set yet"}</Text>
            {ratingCount > 0 ? (
              <View className="flex-row items-center gap-1">
                <Ionicons name="star" size={12} color="#f59e0b" />
                <Text className="text-xs" style={{ color: "#f59e0b" }}>
                  {averageRating} ({ratingCount} {ratingCount === 1 ? "rating" : "ratings"})
                </Text>
              </View>
            ) : (
              <Text className="text-xs text-muted-foreground">No ratings yet</Text>
            )}
          </View>
        </View>
      </Card>

      <NameCard requireEdit /></>}

      <Card title="Profile details" right={setup ? undefined : <ProfileEditButton editing={editing} disabled={!form.ready} section="profile details" onPress={() => { setSkillInput(""); setPicker(null); form.begin(); }} />}>
        <View style={{ gap: 12 }}>
          <ProfileField editing={editing} saving={saving} label="Work Specialty" value={trade} maxLength={100}
            onChangeText={(text) => {
              form.change("trade", text);
              if (picker?.field === "trade") setPicker({ field: "trade", query: text });
            }} placeholder="e.g. Mason, Electrician, Carpenter" />
          {specialtyOptions("trade")}
          <ProfileField editing={editing} saving={saving}
            label="Years of experience"
            value={yearsExperience}
            onChangeText={(t) => form.change("yearsExperience", t.replace(/[^0-9]/g, ""))}
            placeholder="e.g. 5"
            keyboardType="number-pad"
            maxLength={2}
          />
          {Number(yearsExperience) > 80 && <Text className="text-xs text-danger">Enter 0 to 80 years of experience.</Text>}
          <ProfileField editing={editing} saving={saving}
            label="Minimum daily wage (₱, optional)"
            value={minDailyWage}
            onChangeText={(t) => form.change("minDailyWage", t.replace(/[^0-9]/g, ""))}
            placeholder="e.g. 850 — the lowest day rate you'll take"
            keyboardType="number-pad"
          />
          <Text className="text-xs -mt-1 text-muted-foreground">
            Homeowners and contractors see this when they look for a worker. Other workers don&apos;t.
          </Text>
          <ProfileField editing={editing} saving={saving}
            label="Bio (optional)"
            value={bio}
            onChangeText={(text) => form.change("bio", text)}
            placeholder="A short description of your experience"
            multiline
          />

          <View>
            <Text className="text-xs font-medium mb-2 text-secondary-foreground">Additional specialties and skills (optional)</Text>
            <View className="flex-row flex-wrap gap-2 mb-2">
              {skills.map((skill) => (
                <Pressable
                  key={skill}
                  disabled={!editing || saving}
                  onPress={() => removeSkill(skill)}
                  className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full"
                  style={{ backgroundColor: "#f59e0b20" }}
                >
                  <Text className="text-xs font-medium" style={{ color: "#f59e0b" }}>
                    {skill}
                  </Text>
                  {editing && <Ionicons name="close" size={12} color="#f59e0b" />}
                </Pressable>
              ))}
              {skills.length === 0 && <Text className="text-xs text-muted-foreground">No skills added yet</Text>}
            </View>
            {editing && skills.length < 20 && <View className="flex-row gap-2">
              <View className="flex-1">
                <ProfileField editing={editing} saving={saving}
                  label=""
                  accessibilityLabel="Additional specialty or skill"
                  value={skillInput}
                  maxLength={50}
                  onChangeText={value => {
                    setSkillInput(value);
                    if (picker?.field === "skill") setPicker({ field: "skill", query: value });
                  }}
                  placeholder="e.g. Tile Setter or Concrete Work"
                  onSubmitEditing={() => addSkill(skillInput)}
                  returnKeyType="done"
                />
              </View>
              <Pressable disabled={saving} onPress={() => addSkill(skillInput)} accessibilityLabel="Add skill" className="px-4 items-center justify-center rounded-xl bg-primary">
                <Ionicons name="add" size={18} color="#0f1117" />
              </Pressable>
            </View>}
            {specialtyOptions("skill")}
            {editing && skills.length >= 20 && <Text className="text-xs text-muted-foreground">20 additional specialties and skills added.</Text>}
          </View>

          {error && <Text className="text-xs text-danger">{error}</Text>}
          {loadError && <Text className="text-xs text-danger">{loadError}</Text>}
          {saved && <Badge label="Saved" color="#10b981" />}

          {editing && <ProfileEditActions saving={saving} canSave={canSave} onSave={save} saveLabel={setup ? "Save and continue" : "Save"}
            onCancel={setup ? undefined : () => { form.cancel(); setSkillInput(""); setPicker(null); }} />}
        </View>
      </Card>
      {setup ? <Pressable accessibilityRole="button" disabled={saving} onPress={() => void logout()} className="self-center p-3">
        <Text className="font-medium text-danger">Sign out</Text>
      </Pressable> : <AccountManagement accountInformation />}
    </Screen>
  );
}
