export const ONBOARDING_KEYS = ["profile", "voice", "proof", "pillars"] as const;
export type OnboardingKey = (typeof ONBOARDING_KEYS)[number];

/** Which wizard step to show: an explicit ?step wins, else the first unfinished one, else "done". */
export function onboardingStep(done: Record<OnboardingKey, boolean>, requested: unknown): OnboardingKey | "done" {
  if (typeof requested === "string" && (ONBOARDING_KEYS as readonly string[]).includes(requested)) return requested as OnboardingKey;
  return ONBOARDING_KEYS.find((k) => !done[k]) ?? "done";
}
