// The supervisor's app reads and acts through these server functions only (supabase/migrations/20261214000100..0400).
// Every one checks on the server that the team is the caller's; nothing here decides a permission or an amount.
import { rpc } from "../api";

export type SupervisorTeam = {
  id: string; name: string; join_code: string; margin: number; primary: boolean; active_members: number; pending_members: number;
  capacity: number; capacity_warn: boolean; manager_name?: string | null; deputy_name?: string | null;
};
export type TeamRequest = { id: string; name: string; join_code: string; created_at: string; status: string; note?: string | null };
export type SupervisorSession = {
  state: "none" | "pending" | "rejected" | "active"; name?: string; teams?: SupervisorTeam[]; pending_team_requests?: TeamRequest[];
  application?: { id: string; status: string; reason?: string | null; created_at: string; decided_at?: string | null; team_name?: string;
    team_code?: string; holder_name?: string; holder_label?: string; line?: string } | null;
};
export type DeputyTerm = {
  id: string; team_id: string; team: string; member_id: string; name: string; kind: "promote" | "rate"; rate: number;
  effective_at: string; ended_at?: string | null; cancelled_at?: string | null; close_reason?: string | null; created_at: string;
  state: "pending" | "active" | "ended" | "cancelled";
};
export type DeputyState = { team_id: string; team: string; current: DeputyTerm | null; pending: DeputyTerm | null; history: DeputyTerm[] };
export type InboxItem =
  | { kind: "join_request"; owner: "supervisor"; member_id: string; name: string; phone: string; at: string; age_hours: number }
  | { kind: "pricing"; owner: "marketer"; id: string; order_id: string; order_no: number; name: string; at: string; age_hours: number }
  | { kind: "late_order"; owner: "captain"; order_id: string; order_no: number; status: string; name: string; at: string; age_hours: number }
  | { kind: "deputy_waiting"; owner: "supervisor"; term: DeputyTerm; at: string; age_hours: number }
  | { kind: "team_request"; owner: "admin"; id: string; name: string; at: string; age_hours: number };
export type HomeFigures = {
  created_count: number; created_value: number; delivered_count: number; delivered_value: number; open_count: number;
  my_share: number; deputy_share: number; returned: number; expected: number;
};
export type SupervisorHome = { team: SupervisorTeam; period_days: number; since: string; figures: HomeFigures; inbox: InboxItem[]; deputy: DeputyState };
export type MemberFilter = "all" | "top" | "recent" | "idle" | "suspended" | "pending";
export type MemberRow = { id: string; name: string; status: string; last_order: string | null; period_count: number; period_value: number; deputy: boolean };
export type MembersPage = { team_id: string; filter: MemberFilter; counts: Record<MemberFilter, number>; rows: MemberRow[] };
export type ProfileOrder = { id: string; order_no: number; status: string; customer: string; customer_phone: string; items_total: number; created_at: string; my_share: number };
export type MemberProfile = {
  id: string; name: string; phone: string; status: string; team_id: string; team: string; province?: string | null;
  requested_at?: string | null; joined_at?: string | null; balance: number | null;
  periods: Record<"7" | "30" | "90", { count: number; value: number }>; my_share: number; orders: ProfileOrder[];
  deputy: DeputyTerm | null; move_to: { id: string; name: string }[]; open_orders: unknown;
};
export type OrderState = "all" | "open" | "delivered" | "cancelled";
export type TeamOrder = { id: string; order_no: number; status: string; marketer: string | null; customer: string; items_total: number; total: number; created_at: string; my_share: number };
export type MySale = { id: string; order_no: number; status: string; customer: string; items_total: number; total: number; created_at: string; team_id: string; team: string; profit: number; credited: number };
export type Earnings = {
  team_id: string; since: string; credited: number; returned: number; to_deputy: number; expected: number;
  by_marketer: { member_id: string; name: string; amount: number; orders: number }[];
  entries: { id: number; kind: string; amount: number; order_no: number; reason: string; at: string }[];
};
export type DeputyPreview = { member_id: string; name: string; team: string; rate: number; effective_at: string; per_1000: number; last_30_days: number; last_30_days_share: number; message: string };
export type RewardReceipt = { id: string; member_id: string; name: string; team_id: string; amount: number; message: string | null; reason: string; before: number; after: number; at: string };
export type RewardQuote = { member_id: string; name: string; available: number; after: number; enough: boolean; last_order_at: string | null; recent: RewardReceipt[] };
/** «قسيمة المشرفة» (owner's brief, section 7.2): her receipt, with her balance before and after the reservation. */
export type VoucherState = "active" | "used" | "expired" | "ended";
export type VoucherReceipt = { id: string; member_id: string; name: string; team_id: string; amount: number; remaining: number; used: number;
  valid_days: number; code: string | null; message: string | null; state: VoucherState; expires_at: string; at: string;
  before: number; after: number; released_at: string | null; released_amount: number | null; orders: string[] };
export type VoucherLog = { value: number; count: number; highest: number | null; latest: string | null; active: number; rows: VoucherReceipt[] };
export type TransferCheck = { allowed?: boolean; reason?: string; open_orders?: unknown; [key: string]: unknown };
export type Notice = { id: string; kind: string; title: string; body: string; team_id?: string | null; order_id?: string | null; created_at: string; read: boolean };

const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
/** Server numerics arrive as numbers or strings; figures are read once here. */
export function readFigures(f: Partial<Record<keyof HomeFigures, unknown>>): HomeFigures {
  return {
    created_count: num(f.created_count), created_value: num(f.created_value), delivered_count: num(f.delivered_count),
    delivered_value: num(f.delivered_value), open_count: num(f.open_count), my_share: num(f.my_share), deputy_share: num(f.deputy_share),
    returned: num(f.returned), expected: num(f.expected),
  };
}

export const supervisor = {
  session: () => rpc<SupervisorSession>("supervisor_session"),
  home: (team: string, days: number) => rpc<SupervisorHome>("supervisor_home", { p_team: team, p_days: days }),
  members: (team: string, filter: MemberFilter, search: string, days: number, offset = 0) =>
    rpc<MembersPage>("supervisor_members", { p_team: team, p_filter: filter, p_search: search || null, p_days: days, p_limit: 30, p_offset: offset }),
  profile: (member: string) => rpc<MemberProfile>("supervisor_member_profile", { p_member: member }),
  orders: (team: string, state: OrderState, before?: string) =>
    rpc<TeamOrder[]>("supervisor_team_orders", { p_team: team, p_state: state, p_before: before ?? null, p_limit: 30 }),
  mySales: (before?: string) => rpc<MySale[]>("supervisor_my_sales", { p_before: before ?? null, p_limit: 30 }),
  earnings: (team: string, days: number) => rpc<Earnings>("supervisor_team_earnings", { p_team: team, p_days: days }),
  decide: (member: string, approve: boolean, reason: string) => rpc<unknown>("supervisor_member_decide", { p_member: member, p_approve: approve, p_reason: reason || null }),
  setActive: (member: string, active: boolean, reason: string) => rpc<unknown>("supervisor_member_set_active", { p_member: member, p_active: active, p_reason: reason || null }),
  transferCheck: (member: string, team: string) => rpc<TransferCheck>("marketer_transfer_check", { p_member: member, p_team: team }),
  transfer: (key: string, member: string, team: string, reason: string) => rpc<unknown>("marketer_transfer", { p_key: key, p_member: member, p_team: team, p_reason: reason || null }),
  rewardQuote: (member: string, amount: number) => rpc<RewardQuote>("supervisor_reward_quote", { p_member: member, p_amount: amount }),
  reward: (key: string, member: string, amount: number, note: string) =>
    rpc<RewardReceipt>("earnings_team_reward", { p_id: key, p_member: member, p_amount: amount, p_reason: note.trim() || null }),
  rewardReceipt: (key: string) => rpc<RewardReceipt | null>("supervisor_reward_receipt", { p_id: key }),
  voucherSend: (key: string, member: string, amount: number, days: number, code: string, note: string) =>
    rpc<VoucherReceipt>("supervisor_voucher_send", { p_id: key, p_member: member, p_amount: amount, p_days: days,
      p_code: code.trim() || null, p_message: note.trim() || null }),
  voucherReceipt: (key: string) => rpc<VoucherReceipt | null>("supervisor_voucher_receipt", { p_id: key }),
  voucherLog: (team?: string) => rpc<VoucherLog>("supervisor_voucher_log", { p_team: team ?? null }),
  deputyPreview: (member: string, rate: number) => rpc<DeputyPreview>("supervisor_deputy_preview", { p_member: member, p_rate: rate }),
  deputyPromote: (key: string, member: string, rate: number) => rpc<DeputyTerm>("supervisor_deputy_promote", { p_key: key, p_member: member, p_rate: rate }),
  deputyRate: (key: string, team: string, rate: number) => rpc<DeputyTerm>("supervisor_deputy_rate", { p_key: key, p_team: team, p_rate: rate }),
  deputyCancel: (term: string) => rpc<unknown>("supervisor_deputy_cancel", { p_term: term }),
  deputyRemove: (team: string, reason: string) => rpc<unknown>("supervisor_deputy_remove", { p_team: team, p_reason: reason || null }),
  deputyState: (team: string) => rpc<DeputyState>("supervisor_deputy_state", { p_team: team }),
  codeCheck: (team: string, code: string) => rpc<{ ok?: boolean; available?: boolean; message?: string }>("supervisor_team_code_check", { p_team: team, p_code: code }),
  codeChange: (team: string, code: string) => rpc<unknown>("supervisor_team_code_change", { p_team: team, p_code: code }),
  rename: (team: string, name: string) => rpc<unknown>("supervisor_team_rename", { p_team: team, p_name: name }),
  notices: () => rpc<{ unread: number; items: Notice[] }>("supervisor_notices", { p_before: null, p_limit: 40 }),
  noticeRead: (id: string) => rpc<unknown>("supervisor_notice_read", { p_id: id }),
};

/** «منذ ٣ ساعات», «منذ يومين»: how long an item has waited, from the server's own count of hours. */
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
  { key: "idle", label: "بلا طلبات ١٤ يوماً" }, { key: "pending", label: "طلبات الانضمام" }, { key: "suspended", label: "موقوفات" },
];
export const orderStates: { key: OrderState; label: string }[] = [
  { key: "all", label: "الكل" }, { key: "open", label: "مفتوحة" }, { key: "delivered", label: "مسلّمة" }, { key: "cancelled", label: "ملغاة ومرتجعة" },
];
/** The deputy's rate is a share of the supervisor's own supervision, at most half of it here (UI bound; the server checks (0,100]). */
export const DEPUTY_RATES = [10, 15, 20, 25, 30, 40, 50] as const;
export function deputyShare(amount: number, rate: number): number { return Math.round(amount * rate) / 100; }
