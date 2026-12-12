import { rpc, ServerError } from "../../api";

export type MonthlyAction = "view" | "start" | "reveal" | "claim" | "choose_primary" | "choose_alternative" | "rescue";
export type MonthlyTask = {
  alternative?: MonthlyTask | null;
  choice?: "primary" | "alternative" | null;
  opened_at?: string | null;
  rescue?: MonthlyTask | null;
  position: number;
  title: string;
  description: string | null;
  metric: "orders" | "product" | "value" | "province" | "product_province" | "offers";
  target: number;
  confirmed: number;
  pending: number;
  product_id: string | null;
  product_name?: string | null;
  province: string | null;
  offer_ids: string[] | null;
  offer_names?: string[] | null;
};
type MonthlyStatus = "none" | "ready" | "active" | "scratch" | "reward" | "claimed" | "expired" | "full";
export type MonthlyActivity = {
  status: MonthlyStatus;
  campaign: {
    id: string;
    title: string;
    description: string | null;
    starts_at: string;
    ends_at: string;
    claim_until: string;
    step_count: number;
    reward_kind?:string;reward_value?:number;reward_terms?:import("../rewardVoucherModel").RewardTerms;
    reward_points: number;
    reward_label: string;
  } | null;
  current_campaign_id?: string | null;
  steps: { position: number; state: "done" | "current" | "locked"; opened?: boolean; title?: string }[];
  task: MonthlyTask | null;
  next: MonthlyTask | null;
  completion_id: string | null;
  completed_count: number;
  reward: { kind?:string;value?:number;terms?:import("../rewardVoucherModel").RewardTerms; points: number; label: string; id: string | null; claimed_at: string | null } | null;
  message: string | null;
};

const unavailable: MonthlyActivity = {
  status: "none", campaign: null, steps: [], task: null, next: null, completion_id: null,
  completed_count: 0, reward: null, message: null,
};
const statuses: readonly MonthlyStatus[] = ["none", "ready", "active", "scratch", "reward", "claimed", "expired", "full"];

export async function loadMonthlyActivity(action: MonthlyAction, campaign: string | null, step: number | null, signal: AbortSignal) {
  try {
    const args={p_action:action,p_campaign:campaign,p_step:step};
    let result:MonthlyActivity;
    try { result=await rpc<MonthlyActivity>("marketer_monthly_activity_prizes",args,signal); }
    catch(error){
      if(!(error instanceof ServerError)||!["PGRST202","42883"].includes(error.code??""))throw error;
      result=await rpc<MonthlyActivity>("marketer_monthly_activity",args,signal);
    }
    if (!result || !statuses.includes(result.status) || !Array.isArray(result.steps) || (result.status !== "none" && !result.campaign)
      || (result.status === "active" && !result.task) || (result.status === "scratch" && (!result.completion_id || !result.next))
      || ((result.status === "reward" || result.status === "claimed") && !result.reward)) {
      throw Error("تعذّر قراءة حالة النشاط الشهري. أعيدي المحاولة.");
    }
    return result;
  } catch (error) {
    // The app and database are released separately. A server that has not enabled this feature has no activity yet.
    if (action === "view" && error instanceof ServerError && (error.code === "PGRST202" || error.code === "42883")) return unavailable;
    throw error;
  }
}
