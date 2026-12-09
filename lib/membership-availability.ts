// Membership screens are included in preview and explicit Elite builds.
// This controls navigation and disclosures, never the membership entitlement.
export const MEMBERSHIP_PREVIEW_ENABLED = process.env.NEXT_PUBLIC_OOS_MEMBERSHIP_ENABLED === "true" || process.env.NEXT_PUBLIC_OOS_MEMBERSHIP_PREVIEW !== "false";
