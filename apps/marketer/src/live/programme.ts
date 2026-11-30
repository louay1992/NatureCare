import { randomUUID } from "expo-crypto";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { requestRpc, rpc } from "./api";
import { vault } from "./vault";

export type Reward = { id: string; name: string; description: string; kind: "cash" | "product" | "gift"; points: number; cash: number; quantity: number; image_url?: string | null; ends_at?: string | null };
export type Goal = { id: string; title: string; reward: string; target: number; progress: number; ends_at: string; starts_at?: string; product_id?: string | null };
export type Programme = {
  available: number; expiring: number; debt: number; rewards: Reward[]; goals: Goal[];
  lots: { order_id: string; order_no: number; earned: number; remaining: number; earned_at: string; expires_at?: string | null; reversed_at?: string | null }[];
  claims: { id: string; reward_name: string; cost: number; state: "pending" | "fulfilled" | "rejected"; note?: string | null; created_at: string; decided_at?: string | null; kind?: Reward["kind"] }[];
};
export async function loadProgramme() {
  const { data, error } = await requestRpc("marketer_programme");
  if (error?.code === "PGRST202") return null;
  if (error) throw Error("تعذّر تحميل النقاط والأهداف.");
  return data as Programme;
}
export const claimReward = (id: string, reward: string, expected: number) =>
  rpc<Programme>("marketer_redeem", { p_claim: id, p_reward: reward, p_expected: expected });

let installation: Promise<string> | undefined;
export async function reportInstallation() {
  const config = Constants.expoConfig;
  const version = config?.version;
  const build = config?.android?.versionCode;
  if (Platform.OS !== "android" || !version || !build) return;
  installation ??= (async () => {
    const saved = await vault.get<string>("install.report");
    if (saved) return saved;
    const id = randomUUID();
    await vault.set("install.report", id);
    return id;
  })().catch((problem) => { installation = undefined; throw problem; });
  await rpc("marketer_report_installation", { p_installation: await installation, p_version: version, p_build: build });
}

type CampaignEvent = { id: string; card: string; kind: "open" | "click" };
let analytics: Promise<unknown> = Promise.resolve();
function upload(owner: string, event?: CampaignEvent) {
  const task = analytics.then(async () => {
    const key = "campaign-events." + owner;
    const pending = await vault.get<CampaignEvent[]>(key) ?? [];
    const queue = event ? [...pending, event].slice(-100) : pending;
    if (!queue.length) return;
    await vault.set(key, queue);
    let sent = 0;
    for (const item of queue) {
      const result = await requestRpc("marketer_card_event", { p_id: item.id, p_card: item.card, p_kind: item.kind, p_owner: owner });
      if (result.error) break;
      sent++;
    }
    if (sent > 0) await vault.set(key, queue.slice(sent));
  });
  analytics = task.catch(() => {});
  return task;
}
export const recordCampaign = (owner: string, card: string, kind: CampaignEvent["kind"]) =>
  upload(owner, { id: randomUUID(), card, kind });
export const syncCampaigns = (owner: string) => upload(owner);
