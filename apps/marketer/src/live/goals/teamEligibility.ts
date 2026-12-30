// The server counts only approved marketers in this team. A list of names is not a set:
// two different members can have the same display name.
export type Eligibility = { eligible: number; blocked: string[] };

export function readEligibility(value: unknown): Eligibility | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const { eligible, blocked } = value as Record<string, unknown>;
  if (typeof eligible !== "number" || !Number.isSafeInteger(eligible) || eligible < 0 || !Array.isArray(blocked)) return;
  const names: string[] = [];
  for (const name of blocked) {
    if (typeof name !== "string" || !name.trim()) return;
    names.push(name.trim());
  }
  return { eligible, blocked: names };
}

type Reader = (name: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>;

/** This read is scoped to the current editor. Never store names in the shared session cache. */
export async function fetchEligibility(rpc: Reader, teamId: string, signal: AbortSignal) {
  const result = await rpc("team_challenge_eligibility", { p_team_id: teamId }, signal);
  return signal.aborted ? undefined : readEligibility(result);
}

// An older check has no field at all and already has its own server-side blockers. A malformed
// response from a server that does report eligibility must never enable a new announcement.
export function eligibilityIssue(check: { eligibility?: Eligibility }): string | null {
  if (!Object.prototype.hasOwnProperty.call(check, "eligibility")) return null;
  if (!check.eligibility) return "تعذّر التحقق من المتاحات للمشاركة. أعيدي الفحص قبل الإعلان.";
  if (!check.eligibility.eligible) return "لا توجد مسوّقة متاحة للمشاركة الآن. أعيدي الفحص عندما تتاح المشاركة.";
  return null;
}
