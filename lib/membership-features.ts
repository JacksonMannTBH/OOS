export type MembershipFeature = "ride" | "stats" | "live" | "notifications" | "paths" | "nationwide" | "color-mode" | "distance-colors" | "elite";

export function isEliteFeature(feature: MembershipFeature): boolean {
  return feature === "elite" || feature === "nationwide" || feature === "color-mode" || feature === "distance-colors";
}

export function hasMembershipFeature(
  plan: { enabled: boolean; pro: boolean; elite: boolean },
  feature: MembershipFeature,
): boolean {
  return !isEliteFeature(feature) || plan.elite;
}
