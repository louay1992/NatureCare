import { disabledPlatform } from "./index";
import { rpc, server } from "../api";
import { vault } from "../vault";
import type { Lab } from "./SalesAssistant";
import type { Action, Feed } from "./initiative";
import { levels } from "./initiative";
import type { Plan } from "./Companion";

// Local hint, not a credential. Never start discovery on a fresh install.
// Tied to the reminder grant on the server and discarded at its expiry.
export const optInKey = (owner: string, supervisor: boolean, team?: string) =>
  "nature-ai.day.v1." + JSON.stringify([server.url, owner, supervisor, team ?? ""]);
export async function rememberDay(key: string, feed: Feed) {
  if (feed.level === "manual") {
    await vault.remove(key);
    await vault.remove(key + ".seen");
  } else await vault.set(key, feed.until);
}
export async function requested(key: string) {
  if (disabledPlatform()) return false;
  const expiry = await vault.get<string>(key);
  if (!expiry) return false;
  if (Date.parse(expiry) > Date.now()) return true;
  await vault.remove(key);
  await vault.remove(key + ".seen");
  return false;
}
export async function permit(lab: Lab, plan: Plan) {
  if (disabledPlatform()) throw Error("lab_only");
  const r = await lab.eligibility();
  if (!r.ok || !r.eligible || !r.sales || !r.consent || r.plan !== plan) throw Error("stale_workspace");
  return !!r.reminder;
}
export async function readDay(
  lab: Lab,
  plan: Plan,
  action: Action,
  data: Record<string, unknown> = {},
  signal?: AbortSignal,
) {
  if (disabledPlatform() || signal?.aborted) throw Error("closed");
  const feed = await rpc<Feed>(
    "nature_ai_initiative",
    { p_scope: lab.sellerScope(), p_action: action, p_data: data },
    signal,
  );
  if (
    !feed ||
    !Object.hasOwn(levels, feed.level) ||
    !Array.isArray(feed.events) ||
    !Array.isArray(feed.muted) ||
    !Number.isSafeInteger(feed.revision) ||
    !(Date.parse(feed.until) > Date.now()) ||
    !(await permit(lab, plan)) ||
    signal?.aborted
  )
    throw Error("event_changed");
  return feed;
}
export async function recipient(lab: Lab, plan: Plan, tag: string, revision: number) {
  if (disabledPlatform()) throw Error("lab_only");
  const result = await rpc<{ destination: string }>("nature_ai_initiative", {
    p_scope: lab.sellerScope(),
    p_action: "contact",
    p_data: { tag, revision },
  });
  if (!result?.destination || !(await permit(lab, plan))) throw Error("event_changed");
  return result.destination;
}
