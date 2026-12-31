// «أهدافي» and «تحدّي الفريق» on the server. Reads return null when the server does not know the section yet (an
// older server), so the app keeps showing what it showed before. Writes carry a client-made id where the server takes
// one, so a lost reply is answered by sending the same request again, never by a second goal or a second hold.
import { requestRpc, rpc } from "../api";
import { readChallenge, readChallengeCheck, readChallengesPage, type Challenge, type ChallengeCheck, type ChallengesPage } from "./challenge";
import { readGoalDetails, readGoalsHome, type GoalDetails, type GoalEventKind, type GoalPath, type GoalsHome, type PlanRule, type SupportReason } from "./model";

const missing = (error: { code?: string } | null, status: number) => error?.code === "PGRST202" || status === 404;

/** Her goals page; null when this server has no such section. Throws when it cannot be read now. */
export async function loadGoalsHome(): Promise<GoalsHome | null> {
  const { data, error, status } = await requestRpc("goals_home");
  if (error) {
    if (missing(error, status)) return null;
    throw new Error("تعذّر تحميل أهدافكِ الآن.");
  }
  return readGoalsHome(data);
}
export type GoalInput = { title: string; reason: string; icon: string; metric: string; target: number; starts_on: string; ends_on: string };
// Every write of «أهدافي» answers with the whole page as it stands after it (goals_home_json on the server), so the
// screen shows exactly what the server kept and nothing is computed on the phone.
/** Creates the goal `id` or changes it. Sending the same id again changes nothing. */
export const saveGoal = async (id: string, input: GoalInput): Promise<GoalsHome> => readGoalsHome(await rpc("goal_save", { p_id: id, p_data: input }));
export const goalAction = async (id: string, action: "pause" | "resume" | "archive" | "primary"): Promise<GoalsHome> =>
  readGoalsHome(await rpc("goal_action", { p_id: id, p_action: action }));
export const markGoalSeen = (id: string, kinds: GoalEventKind[]) => rpc<unknown>("goal_seen", { p_id: id, p_kinds: kinds });
export const loadGoalDetails = async (id: string): Promise<GoalDetails> => readGoalDetails(await rpc("goal_details", { p_id: id }));
export const saveGoalProfile = async (profile: { path?: GoalPath | null; rhythm?: number[] }): Promise<GoalsHome> =>
  readGoalsHome(await rpc("goal_profile_save", { p_data: profile }));
export const setGoalPlan = async (rule: PlanRule, enabled: boolean): Promise<GoalsHome> => readGoalsHome(await rpc("goal_plan_set", { p_rule: rule, p_enabled: enabled }));
/** Asks her supervisor for support. `share` sends the percentage and the days left only: never the goal's name,
 * reason or amount. Sending the same id again changes nothing. */
export const requestGoalSupport = async (id: string, reason: SupportReason, note: string, share: boolean): Promise<GoalsHome> =>
  readGoalsHome(await rpc("goal_support_request", { p_id: id, p_reason: reason, p_note: note, p_share: share }));

export type SupportInboxItem = {
  id: string; name: string; team: string; reason: SupportReason; note: string | null;
  /** Only what she chose to share: how far the goal is and the days left. Never its name, reason or amount. */
  shared: { percent: number; remaining_days: number } | null; created_at: string; closed_at: string | null;
};
/** For a supervisor: the support requests of her team, open ones first. */
export async function loadSupportInbox(): Promise<SupportInboxItem[]> {
  const data = await rpc<unknown>("goal_support_inbox");
  return (Array.isArray(data) ? data : []).map((raw) => {
    const r = (raw ?? {}) as Record<string, unknown>, shared = r.shared && typeof r.shared === "object" ? (r.shared as Record<string, unknown>) : null;
    return { id: String(r.id ?? ""), name: String(r.name ?? ""), team: String(r.team ?? ""), reason: (r.reason as SupportReason) ?? "other",
      note: typeof r.note === "string" && r.note ? r.note : null,
      shared: shared ? { percent: Number(shared.percent) || 0, remaining_days: Number(shared.remaining_days) || 0 } : null,
      created_at: String(r.created_at ?? ""), closed_at: typeof r.closed_at === "string" && r.closed_at ? r.closed_at : null };
  }).filter((r) => r.id);
}
export const closeSupportRequest = (id: string) => rpc<unknown>("goal_support_close", { p_id: id });

/** The team challenges she can see; null when this server has no such section. */
export async function loadChallenges(): Promise<ChallengesPage | null> {
  const { data, error, status } = await requestRpc("team_challenges");
  if (error) {
    if (missing(error, status)) return null;
    throw new Error("تعذّر تحميل تحديات الفريق الآن.");
  }
  return readChallengesPage(data);
}
export const joinChallenge = async (id: string): Promise<Challenge> => readChallenge(await rpc("team_challenge_join", { p_id: id }));
/** Never fall back to two requests. A rejected switch must keep the original participation. */
export async function switchChallenge(previousId: string, newId: string): Promise<{previous: Challenge; next: Challenge}> {
  const result = await rpc("team_challenge_switch", { p_previous: previousId, p_next: newId }) as { previous?: unknown; next?: unknown };
  const previous = readChallenge(result?.previous), next = readChallenge(result?.next);
  if (previous.id !== previousId || next.id !== newId || previous.joined || !next.joined) {
    throw new Error("تعذّر تأكيد التبديل. حدّثي التحدّيات للتأكّد من مشاركتكِ.");
  }
  return { previous, next };
}
export const leaveChallenge = async (id: string): Promise<Challenge> => readChallenge(await rpc("team_challenge_leave", { p_id: id }));
/** The supervisor's side. A draft holds no money; announcing holds the whole prize in the same step on the server, and
 * announcing the same challenge again changes nothing. */
export const saveChallenge = async (id: string, data: Record<string, unknown>): Promise<Challenge> => readChallenge(await rpc("team_challenge_save", { p_id: id, p_data: data }));
export const checkChallenge = async (id: string): Promise<ChallengeCheck> => readChallengeCheck(await rpc("team_challenge_check", { p_id: id }));
// Do not retry a refused or lost reviewed announcement on the legacy endpoint.
// Only a check made before the server upgrade has no revision key.
export async function publishChallenge(id: string, revision: string | undefined): Promise<Challenge> {
  const result = revision === undefined
    ? await rpc("team_challenge_publish", { p_id: id })
    : await rpc("team_challenge_publish_reviewed", { p_id: id, p_revision: revision });
  return readChallenge(result);
}
export const cancelChallenge = async (id: string): Promise<Challenge> => readChallenge(await rpc("team_challenge_cancel", { p_id: id }));
