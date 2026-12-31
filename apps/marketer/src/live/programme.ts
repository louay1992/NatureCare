import { randomUUID } from "expo-crypto";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { requestRpc, rpc } from "./api";
import { vault } from "./vault";
import { installationReport } from "./installationReport";
import { installationDue, installationKey, utcDay } from "./workspaceSync";

export type Reward = { revision?: string; eligible?: boolean; id: string; name: string; description: string; kind: "cash" | "product" | "gift" | "voucher"; voucher_kind?: import("./plus/rewardVoucherModel").RewardVoucherKind; voucher_value?:number; voucher_terms?:import("./plus/rewardVoucherModel").RewardTerms; points: number; cash: number; quantity: number; image_url?: string | null; ends_at?: string | null; category?: "product"|"sales"|"cash"|"gift"; terms?:string; delivery_method?:string; available_now?:boolean;
  /** Store order and tag (20261202120000_club_admin_controls.sql); the server already sends rewards in sort_order. */
  sort_order?: number; badge?: "featured" | "new" | "limited" | null };
export type Goal = { seller_role?: "supervisor" | "marketer"; id: string; title: string; reward: string; target: number; progress: number; ends_at: string; starts_at?: string; product_id?: string | null; metric?:string; contribution?:number; eligible?:boolean; minimum_contribution?:number; prize?:Reward|null; claim_id?:string|null; prize_received_at?:string|null;
  voucher_kind?: "fixed" | "percent" | null; voucher_value?: number | string | null; voucher_cap?: number | string | null; voucher_days?: number | null; max_winners?: number | null; winner_available?: boolean };
/** A voucher from a goal or issued by the admin (supabase/migrations/20261202070000_goal_vouchers.sql and
 * 20261202120000_club_admin_controls.sql). Numeric columns may arrive as strings. */
export type GoalVoucher = { seller_role?: "supervisor" | "marketer"; id: string; code: string; goal_id: string | null; title: string; kind: "fixed" | "percent"; value: number | string; cap?: number | string | null;
  issued_at: string; expires_at: string; received_at?: string | null; state: "active" | "used" | "cancelled"; status: "active" | "used" | "expired" | "cancelled"; used_at?: string | null;
  order_id?: string | null; order_no?: number | null; amount?: number | string | null;
  source?: "goal" | "manual"; reason?: string | null; min_order?: number | string | null; cancelled_at?: string | null; cancel_reason?: string | null };
/** A points addition (positive) or deduction (negative) made by the admin, with its reason. */
export type PointAdjustment = { id: string; points: number; reason: string; created_at: string; expires_at?: string | null; remaining?: number | null; applied?: number; debt_added?: number };
export type VoucherOrder = { id: string; order_no: number; created_at: string; delivered_at?: string | null; base: number | string };
export type Programme = {
  club_schema?:number; level_days?:number; level_points?:number; expected?:number; reserved?:number; next_expiry?:string|null;
  /** The latest club tier crossing (club_tier_push migration): the celebration's server anchor. */
  tier_up?:{id:number;tier_id:number;at:string}|null;
  preferences?:{target_reward:string|null;garden:"show"|"compact"|"hide";account_target?:boolean;expiry_reminders:boolean;remind_days:number};
  tiers?:{id:number;title:string;threshold:number;benefits:string}[];favourites?:string[];target?:Reward|null;
  available: number; expiring: number; debt: number; rewards: Reward[]; goals: Goal[];
  voucher_schema?: number; vouchers?: GoalVoucher[]; voucher_orders?: VoucherOrder[]; point_adjustments?: PointAdjustment[];
  lots: { order_id: string; order_no: number; earned: number; remaining: number; earned_at: string; expires_at?: string | null; reversed_at?: string | null }[];
  claims: { id: string; reward_name: string; cost: number; state: "pending" | "fulfilled" | "rejected"; note?: string | null; created_at: string; decided_at?: string | null; kind?: Reward["kind"]; stage?:"pending"|"preparing"|"with_captain"|"fulfilled"|"rejected"; request_no?:number;revision?:number;province?:string;area?:string;recipient_note?:string;delivery_fee?:number;recipient_name?:string;phone?:string;address?:string;events?:{stage:string;at:string}[] }[];
};
export { maskMoney, rewardLabel } from "./storefront/club";
export async function loadProgramme() {
  let { data, error } = await requestRpc("marketer_club_refresh");
  if(error?.code==="PGRST202")({data,error}=await requestRpc("marketer_programme"));
  if (error?.code === "PGRST202") return null;
  if (error) throw Error("تعذّر تحميل النقاط والأهداف.");
  return data as Programme;
}
export const claimReward = (id: string, reward: string, expected: number) =>
  rpc<Programme>("marketer_redeem", { p_claim: id, p_reward: reward, p_expected: expected });

export type RewardRecipient={expected_revision?: string;expected_voucher?:{kind?:string;value?:number;terms?:import("./plus/rewardVoucherModel").RewardTerms};name:string;phone:string;address:string;province_id?:string;area_id?:string;note?:string;expected_cash?:number;expected_terms?:string;expected_delivery?:string};
export type RewardDeliveryContext={provinces:{id:string;name:string}[];areas:{id:string;name:string;province_id:string}[]};
export const rewardDeliveryContext=()=>rpc<RewardDeliveryContext>("marketer_reward_delivery_context");
export const claimClubReward=(id:string,reward:string,expected:number,recipient:RewardRecipient)=>rpc<Programme>("marketer_club_redeem",{p_claim:id,p_reward:reward,p_expected:expected,p_recipient:recipient});
export const claimClubGoal=(id:string,goal:string,recipient:RewardRecipient)=>rpc<Programme>("marketer_claim_goal",{p_claim:id,p_goal:goal,p_recipient:recipient});
/** Omitted receipt fields mean a server without the tear flow. Receiving never redeems a voucher or places an order. */
export const receiveGoalPrize = (goal: string, voucher: string | null, reward: string | null) =>
  rpc<Programme>("marketer_receive_goal_prize", { p_goal: goal, p_voucher: voucher, p_reward: reward });
export const redeemGoalVoucher=(voucher:string,order:string|null=null)=>rpc<Programme>("marketer_redeem_goal_voucher",{p_voucher:voucher,p_order:order});
export const saveClubPreference=(action:string,reward:string|null=null,value:string|null=null)=>rpc<Programme>("marketer_club_preference",{p_action:action,p_reward:reward,p_value:value});
/** Every changed preference of «تفضيلات NatureCare Plus» in one transaction: all of them apply, or none. */
export const saveClubPreferences=(changes:Record<string,string|boolean|number>)=>rpc<Programme>("marketer_club_preferences_save",{p:changes});
let installation: Promise<string> | undefined;
// Android keeps its released three-argument report; the web adds its platform and deploy commit.
const currentReport = () => installationReport(Platform.OS, Constants.expoConfig, process.env.EXPO_PUBLIC_SOURCE_COMMIT);
export async function reportInstallation(report = currentReport()) {
  if (!report) return;
  installation ??= (async () => {
    const saved = await vault.get<string>("install.report");
    if (saved) return saved;
    const id = randomUUID();
    await vault.set("install.report", id);
    return id;
  })().catch((problem) => { installation = undefined; throw problem; });
  await rpc(report.rpc, { p_installation: await installation, ...report.params });
}
type InstallCursors = {
  load(owner: string): Promise<{ installed?: { key: string; day: string } }>;
  markInstalled(owner: string, installed: { key: string; day: string }): Promise<void>;
};
const reporting = new Map<string, Promise<void>>();
/** The report runs once per app version per day for each account on this phone (performance plan, PR 2: it ran with every
 *  workspace load, every 30 s). The day it ran is kept in `sync.<owner>` (workspaceSync.ts createSyncCursors). */
export function reportInstallationOnce(owner: string, cursors: InstallCursors, now = Date.now()) {
  const running = reporting.get(owner);
  if (running) return running;
  const task = (async () => {
    const report = currentReport();
    if (!report) return;
    const key = installationKey(report), day = utcDay(now);
    if (!installationDue((await cursors.load(owner)).installed, key, day)) return;
    await reportInstallation(report);
    await cursors.markInstalled(owner, { key, day });
  })().finally(() => reporting.delete(owner));
  reporting.set(owner, task);
  return task;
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
