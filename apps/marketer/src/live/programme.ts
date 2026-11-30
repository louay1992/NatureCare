import { randomUUID } from "expo-crypto";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { requestRpc, rpc } from "./api";
import { vault } from "./vault";

export type Reward = { id: string; name: string; description: string; kind: "cash" | "product" | "gift"; points: number; cash: number; quantity: number; image_url?: string | null; ends_at?: string | null; category?: "product"|"sales"|"cash"|"gift"; terms?:string; delivery_method?:string; available_now?:boolean };
export type Goal = { id: string; title: string; reward: string; target: number; progress: number; ends_at: string; starts_at?: string; product_id?: string | null; metric?:string; contribution?:number; eligible?:boolean; minimum_contribution?:number; prize?:Reward|null; claim_id?:string|null };
export type Programme = {
  club_schema?:number; level_days?:number; level_points?:number; expected?:number; reserved?:number; next_expiry?:string|null;
  preferences?:{target_reward:string|null;garden:"show"|"compact"|"hide";account_target?:boolean;expiry_reminders:boolean;remind_days:number};
  tiers?:{id:number;title:string;threshold:number;benefits:string}[];favourites?:string[];target?:Reward|null;
  available: number; expiring: number; debt: number; rewards: Reward[]; goals: Goal[];
  lots: { order_id: string; order_no: number; earned: number; remaining: number; earned_at: string; expires_at?: string | null; reversed_at?: string | null }[];
  claims: { id: string; reward_name: string; cost: number; state: "pending" | "fulfilled" | "rejected"; note?: string | null; created_at: string; decided_at?: string | null; kind?: Reward["kind"]; stage?:"pending"|"preparing"|"with_captain"|"fulfilled"|"rejected"; request_no?:number;revision?:number;recipient_name?:string;phone?:string;address?:string;events?:{stage:string;at:string}[] }[];
};
export async function loadProgramme() {
  let { data, error } = await requestRpc("marketer_club_refresh");
  if(error?.code==="PGRST202")({data,error}=await requestRpc("marketer_programme"));
  if (error?.code === "PGRST202") return null;
  if (error) throw Error("تعذّر تحميل النقاط والأهداف.");
  return data as Programme;
}
export const claimReward = (id: string, reward: string, expected: number) =>
  rpc<Programme>("marketer_redeem", { p_claim: id, p_reward: reward, p_expected: expected });

export type RewardRecipient={name:string;phone:string;address:string;expected_cash?:number;expected_terms?:string;expected_delivery?:string};
export const claimClubReward=(id:string,reward:string,expected:number,recipient:RewardRecipient)=>rpc<Programme>("marketer_club_redeem",{p_claim:id,p_reward:reward,p_expected:expected,p_recipient:recipient});
export const claimClubGoal=(id:string,goal:string,recipient:RewardRecipient)=>rpc<Programme>("marketer_claim_goal",{p_claim:id,p_goal:goal,p_recipient:recipient});
export const saveClubPreference=(action:string,reward:string|null=null,value:string|null=null)=>rpc<Programme>("marketer_club_preference",{p_action:action,p_reward:reward,p_value:value});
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
