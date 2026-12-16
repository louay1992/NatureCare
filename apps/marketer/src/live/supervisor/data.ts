// The supervisor's app reads and acts through these server functions only (supabase/migrations/20261214020100..0400).
// Every one checks on the server that the team is the caller's; nothing here decides a permission or an amount.
import { rpc } from "../api";
import type { Programme, Reward, RewardDeliveryContext, RewardRecipient } from "../programme";
import { supervisorClient } from "./client";
import { heldTotal } from "./earningsView";
import type { ShowcaseState } from "@naturecare/ui/src/showcase";

export type SupervisorTeam = {
  id: string; name: string; join_code: string; margin: number; primary: boolean; active_members: number; pending_members: number;
  capacity: number; capacity_warn: number; manager_name?: string | null; deputy_name?: string | null;
};
export type TeamRequest = { id: string; name: string; join_code: string; created_at: string; status: string; note?: string | null };
export type SupervisorSession = {
  state: "none" | "pending" | "rejected" | "active"; name?: string; teams?: SupervisorTeam[]; pending_team_requests?: TeamRequest[];
  application?: { id: string; status: string; reason?: string | null; created_at: string; decided_at?: string | null; team_name?: string;
    team_code?: string; holder_name?: string; holder_label?: string; line?: string } | null;
};
export type DeputyTerm = {
  id: string; team_id: string; team: string; member_id: string; name: string; kind: "promote" | "rate"; rate: number;
  effective_at: string; ended_at?: string | null; cancelled_at?: string | null; close_reason?: string | null;
  close_note?: string | null; created_at: string;
  state: "pending" | "active" | "ended" | "cancelled";
};
export type DeputyState = { team_id: string; team: string; current: DeputyTerm | null; pending: DeputyTerm | null; history: DeputyTerm[] };
/** Her note on an item that is not her decision, and the administration's reply (20261214022000, decision 25). */
export type Escalation = {
  id: string; kind: "pricing" | "late_order"; ref_id: string; order_id: string | null; team_id: string; note: string;
  created_at: string; closed_at: string | null; close_note: string | null;
};
/** Her reminders to the seller of an item (20261214022100): how many, the last, and when the next may go. */
export type Reminder = { id?: string; kind: Escalation["kind"]; ref_id: string; count: number; at: string; next_at: string };
/** The follow-up she set for herself on an item; «due» once its notice went out. */
export type FollowUp = {
  id: string; kind: Escalation["kind"]; ref_id: string; due_at: string; created_at: string; fired_at: string | null;
  state: "waiting" | "due";
};
export type InboxItem =
  | { kind: "join_request"; owner: "supervisor"; member_id: string; name: string; phone: string; at: string; age_hours: number }
  | { kind: "pricing"; owner: "marketer"; id: string; order_id: string; order_no: number; name: string; at: string; age_hours: number; escalation?: Escalation | null; reminder?: Reminder | null; follow_up?: FollowUp | null }
  | { kind: "late_order"; owner: "captain"; order_id: string; order_no: number; status: string; name: string; at: string; age_hours: number; escalation?: Escalation | null; reminder?: Reminder | null;
      follow_up?: FollowUp | null }
  | { kind: "deputy_waiting"; owner: "supervisor"; term: DeputyTerm; at: string; age_hours: number }
  | { kind: "team_request"; owner: "admin"; id: string; name: string; at: string; age_hours: number };
export type HomeFigures = {
  created_count: number; created_value: number; delivered_count: number; delivered_value: number; open_count: number;
  my_share: number; deputy_share: number; returned: number; expected: number;
  /** The deputy's expected share and the total held from her balance (20261214021300); 0 from an older server. */
  deputy_expected: number; held: number;
};
export type SupervisorHome = { team: SupervisorTeam; period_days: number; since: string; figures: HomeFigures; inbox: InboxItem[]; deputy: DeputyState };
export type MemberFilter = "all" | "top" | "recent" | "idle" | "suspended" | "pending";
export type MemberRow = { club_tier?: string | null; id: string; name: string; status: string; last_order: string | null; period_count: number; period_value: number; deputy: boolean };
export type MembersPage = { team_id: string; filter: MemberFilter; counts: Record<MemberFilter, number>; rows: MemberRow[] };
export type ProfileOrder = { id: string; order_no: number; status: string; customer: string; customer_phone: string; items_total: number; created_at: string; my_share: number;
  /** Her share of the order as the ledger has it, and its state (NC355-14, NC355-116); absent from an older server. */
  credited?: number | null; deputy_credited?: number | null; share_state?: string | null; share_owner?: string | null };
/** A member's showcase in the numbers she sees herself (20261216050000); none until she opens it, none while suspended. */
export type TeamShowcaseCounts = { live: number; ready: number; partial: number; no_profit: number; over_ceiling: number; hidden: number };
export type TeamShowcaseRow = {
  id: string; name: string; status: "approved" | "suspended"; updated_at: string | null; customers: number;
  store: { id: string; code: string; status: "active" | "paused"; link: string; published_revision: number; published_at: string | null;
    display_name: string; photo: string | null } | null;
  counts: TeamShowcaseCounts | null; changes: number | null;
};
export type TeamShowcases = { team: { id: string; name: string }; members: TeamShowcaseRow[] };
export type TeamShowcase = { member: { id: string; name: string }; published?: boolean; state: ShowcaseState | null };
export type MemberProfile = {
  club?: Pick<SupervisorPoints, "level_points" | "level_days" | "available" | "tiers"> | null;
  last_order?: string | null;
  id: string; name: string; phone: string; status: string; team_id: string; team: string; province?: string | null;
  requested_at?: string | null; joined_at?: string | null; balance: number | null;
  periods: Record<"7" | "30" | "90", { count: number; value: number }>; my_share: number; orders: ProfileOrder[];
  deputy: DeputyTerm | null; move_to: { id: string; name: string }[]; open_orders: OpenOrder[];
  /** The latest change of her membership (its last event id), sent back with a stop or restart (NC355-89/90). */
  revision?: number | null;
};
export type OrderState = "all" | "open" | "delivered" | "cancelled";
export type TeamOrder = {
  id: string; order_no: number; status: string; marketer: string | null; customer: string; items_total: number; total: number; created_at: string;
  delivered_at?: string | null; at: string; my_share: number;
  /** Her share of the order as the ledger has it, and its state (NC355-14, NC355-116); absent from an older server. */
  credited?: number | null; deputy_credited?: number | null; share_state?: string | null; share_owner?: string | null;
};
/** One page of a team list; `since` is the cutoff the first page fixed, passed back with every later page (NC355-07). */
export type TeamOrdersPage = { since: string; days: number; state: OrderState; rows: TeamOrder[] };
/** Her own sale's catalogue (supervisor_sale_catalog): the administration price and her ceiling per piece. */
export type SaleProduct = { id: string; name: string; price: number; max_profit: number; max_order_qty?: number | null; unit?: string | null; thumb?: string | null };
export type SaleCatalog = { team_id: string; team: string; products: SaleProduct[];
  provinces: { id: string; name: string }[]; areas: { id: string; name: string; province_id: string; delivery_fee: number }[] };
export type MySale = { id: string; order_no: number; status: string; customer: string; items_total: number; total: number; created_at: string; team_id: string; team: string; profit: number; credited: number };
export type Earnings = {
  team_id: string; since: string; credited: number; returned: number; to_deputy: number; expected: number;
  by_marketer: { member_id: string; name: string; amount: number; orders: number }[];
  entries: { id: number; kind: string; amount: number; order_no: number; reason: string; at: string }[];
};
export type EarningsTriple = { expected: number; credited: number; reversed: number };
export type EarningsSplit = { gross: EarningsTriple; deputy: EarningsTriple; net: EarningsTriple };
/** supervisor_profit_change: her net in the period against the period before it, on the ledger's time (20261214021900). */
export type ProfitWindow = { pieces: number; gross: number; deputy: number; returns: number; exchanges: number; net: number };
export type ProfitTerm = { team: string; kind: "promote" | "rate"; rate: number; effective_at: string; ended_at: string | null; close_reason: string | null };
export type ProfitReason =
  | { kind: "pieces" | "margin" | "exchanges"; amount: number; before: number | null; now: number | null }
  | { kind: "deputy"; amount: number; before: number; now: number; terms: ProfitTerm[] }
  | { kind: "returns"; amount: number; before: number; now: number; orders_before: number; orders_now: number };
export type ProfitChange = { days: number; change: number; current: ProfitWindow; previous: ProfitWindow; reasons: ProfitReason[] };
/** supervisor_earnings: her teams' supervision by team and marketer (20261214021300). */
export type TeamEarnings = {
  since: string; days: number; team_id: string | null; teams: { team_id: string; name: string; active: boolean }[];
  totals: EarningsSplit; by_team: ({ team_id: string; name: string; orders: number } & EarningsSplit)[];
  by_marketer: ({ member_id: string; name: string; team_id: string; orders: number } & EarningsSplit)[];
};
export type EarningsOrderState = "open" | "awaiting_carrier" | "credited" | "partly_reversed" | "reversed";
export type EarningsOrder = {
  order_id: string; order_no: number; team_id: string; team: string; member_id: string | null; member_name: string | null;
  status: string; state: EarningsOrderState; created_at: string; at: string;
} & EarningsSplit;
export type EarningsOrdersPage = { since: string; state: EarningsFilter; total: number; rows: EarningsOrder[] };
export type EarningsFilter = "all" | "expected" | "credited" | "reversed";
export type HeldFromBalance = { vouchers: number; challenges: number; purchases: number; withdrawals: number; ads: number; telecom?: number; total: number };
export type StatementEntry = {
  id: number; at: string; kind: string; role: string | null; section: string; direction: "in" | "out" | "reservation"; amount: number;
  telecom?: import("../storefront/walletRecords").TelecomStatementDetail;
  balance_before: number; balance_after: number; order_id: string | null; order_no: number | null; ref_id: string | null;
  reference: string | null; reason: string | null;
};
/** supervisor_statement (20261214021400). */
export type SupervisorStatement = {
  has_telecom?: boolean;
  balance: number; held: HeldFromBalance; entries: StatementEntry[]; next_before: number | null;
  withdrawals: { id: string; amount: number; status: "pending" | "paid" | "rejected"; requested_at: string; decided_at: string | null }[];
};
export type DeputyRatePreview = {
  team_id: string; team: string; term_id: string; member_id: string; name: string; rate: number; current_rate: number; effective_at: string;
  per_1000: number; last_30_days: number; last_30_days_share: number; last_30_days_current_share: number; message: string;
};
export type DeputyPreview = { member_id: string; name: string; team_id: string; team: string; rate: number; effective_at: string; per_1000: number; last_30_days: number; last_30_days_share: number; message: string };
export type RewardReceipt = { id: string; member_id: string; name: string; team_id: string; amount: number; message: string | null; reason: string; before: number; after: number; at: string };
export type RewardQuote = {
  member_id: string; name: string; available: number; after: number; enough: boolean; last_order_at: string | null; recent: RewardReceipt[];
  /** The file it was made on: her team and its revision (20261214022900, NC355-94). */
  team_id?: string; revision?: number | null;
};
export type OpenOrder = { id: string; order_no: number; status: string; reason: string; created_at: string };
export type TransferCheck = {
  member_id: string; name: string; from_team: string; to_team: string; open_orders: OpenOrder[]; open_count: number;
  target_active: number; capacity: number; counts_toward_cap: boolean;
};
/** «قسيمة المشرفة» (owner's brief, section 7.2): her receipt, with her balance before and after the reservation. */
export type VoucherState = "active" | "used" | "expired" | "ended";
/** «نقاطي ومستواي» (supervisor_points, 20261214023400): her points from her own sales only, by the club rules; the tiers
 * come without the benefits written for marketers, and `redeem` is false while she supervises no active team (NC355-123). */
export type PointRow = { order_id: string; order_no: number; status: string; created_at: string; delivered_at: string | null;
  earned: number; returned: number; exchanged: number; points: number;
  /** What she redeemed from this sale and still holds (a cancelled request gives it back). */
  used?: number; expires_at: string | null;
  state: "waiting" | "active" | "partly_returned" | "returned" | "expired" };
/** A club reward as she sees it; `eligible` false: a store voucher, spent at a marketer checkout, not for her account. */
/** `revision`: the offer as she reviews it; a confirmation carries it, and a changed offer asks her again (NC355-122). */
export type PointsReward = Reward & { eligible: boolean; revision?: string };
export type PointsClaim = Programme["claims"][number];
export type { RewardDeliveryContext, RewardRecipient };
export type SupervisorPoints = { available: number; expected: number; expiring: number; next_expiry: string | null;
  /** Redeemed and not given back; `debt`: points redeemed from sales that came back since, paid first by her next points. */
  used?: number; debt?: number;
  level_points: number; level_days: number; validity_days: number | null; redeem: boolean; count: number;
  tiers: { id: number; title: string; threshold: number }[]; rows: PointRow[];
  rewards?: PointsReward[]; claims?: PointsClaim[] };
export type VoucherReceipt = { id: string; member_id: string; name: string; team_id: string; amount: number; remaining: number; used: number;
  valid_days: number; code: string | null; message: string | null; state: VoucherState; expires_at: string; at: string;
  before: number; after: number; released_at: string | null; released_amount: number | null; orders: string[];
  /** A piece returned after the voucher ended: its part went to her balance, not back to the voucher (NC355-20). */
  returned_after_end?: number; returned_after_end_at?: string | null };
export type VoucherLog = { value: number; count: number; highest: number | null; latest: string | null; active: number; rows: VoucherReceipt[] };

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
/** Server numerics arrive as numbers or strings; figures are read once here. */
export function readFigures(f: Partial<Record<keyof HomeFigures, unknown>>): HomeFigures {
  return {
    created_count: num(f.created_count), created_value: num(f.created_value), delivered_count: num(f.delivered_count),
    delivered_value: num(f.delivered_value), open_count: num(f.open_count), my_share: num(f.my_share), deputy_share: num(f.deputy_share),
    returned: num(f.returned), expected: num(f.expected), deputy_expected: num(f.deputy_expected), held: heldTotal(f.held),
  };
}

export const supervisor = supervisorClient(rpc);

/** «منذ 3 ساعات», «منذ يومين»: how long an item has waited, from the server's own count of hours. */
export function waited(hours: number): string {
  const h = Math.max(0, Math.round(hours));
  if (h < 1) return "الآن";
  if (h < 24) return h === 1 ? "منذ ساعة" : h === 2 ? "منذ ساعتين" : h <= 10 ? `منذ ${h} ساعات` : `منذ ${h} ساعة`;
  const d = Math.floor(h / 24);
  return d === 1 ? "منذ يوم" : d === 2 ? "منذ يومين" : d <= 10 ? `منذ ${d} أيام` : `منذ ${d} يوماً`;
}

/** Who decides each item of the inbox: only hers carry an action. */
export const inboxOwner: Record<InboxItem["owner"], string> = {
  supervisor: "قراركِ", marketer: "بانتظار المسوّقة", captain: "عند الكابتن", admin: "عند الإدارة",
};
export function inboxTitle(item: InboxItem): string {
  switch (item.kind) {
    case "join_request": return `طلب انضمام: ${item.name}`;
    case "pricing": return `تعديل سعر للطلب #${item.order_no} — ${item.name}`;
    case "late_order": return `الطلب #${item.order_no} متأخر — ${item.name}`;
    case "deputy_waiting": return `ترقية ${item.term.name} نائبةً تسري ${dayTime(item.term.effective_at)}`;
    case "team_request": return `طلب فريق جديد: ${item.name}`;
  }
}

/** A date and time the way she reads it on her phone, in Damascus time. */
export function dayTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ar-SY-u-nu-latn", { timeZone: "Asia/Damascus", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

/** The tile that opens a list opens it on the matching filter (owner's brief). */
export const figureTarget = {
  created: { tab: "orders", state: "all" }, delivered: { tab: "orders", state: "delivered" }, open: { tab: "orders", state: "open" },
  idle: { tab: "team", filter: "idle" }, pending: { tab: "team", filter: "pending" },
} as const;

export const memberFilters: { key: MemberFilter; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "top", label: "الأنشط" }, { key: "recent", label: "نشطات حديثاً" },
  { key: "idle", label: "بلا طلبات 14 يوماً" }, { key: "pending", label: "طلبات الانضمام" }, { key: "suspended", label: "موقوفات" },
];
export const orderStates: { key: OrderState; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "open", label: "مفتوحة" }, { key: "delivered", label: "مسلّمة" }, { key: "cancelled", label: "ملغاة ومرتجعة" },
];
/** The deputy's rate is a share of the supervisor's own supervision, at most half of it here (UI bound; the server checks (0,100]). */
export const DEPUTY_RATES = [10, 15, 20, 25, 30, 40, 50] as const;
export function deputyShare(amount: number, rate: number): number { return Math.round(amount * rate) / 100; }
