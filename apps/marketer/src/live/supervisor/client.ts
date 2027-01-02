import type { PendingClaim, Receipts } from "./redeemQueue";
// The supervisor's app reads and acts through these server functions only (supabase/migrations/20261214020100..0700).
// Every one checks on the server that the team is the caller's; nothing here decides a permission or an amount. The
// transport is passed in, so tests record exactly what each action sends (data.ts binds it to the app's rpc).
import type { Escalation, FollowUp, Reminder, DeputyPreview, DeputyRatePreview, DeputyState, DeputyTerm, Earnings, EarningsFilter, EarningsOrdersPage, SupervisorStatement, TeamEarnings, MemberFilter, MemberProfile, MembersPage, MySale, OrderState, RewardQuote, RewardReceipt, SupervisorHome, SupervisorSession, TeamOrder, TeamOrdersPage, TransferCheck, VoucherLog, SaleCatalog, VoucherReceipt, PointRow, SupervisorPoints, ProfitChange, RewardDeliveryContext, RewardRecipient, TeamShowcase, TeamShowcases } from "./data";

export type Rpc = <T>(name: string, args?: Record<string, unknown>) => Promise<T>;

/** A reason as the server stores it: whitespace folded, ends trimmed. */
export function cleanReason(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
const optional = (text: string) => cleanReason(text) || null;

export const PAGE = 30;

export function supervisorClient(rpc: Rpc) {
  return {
    session: () => rpc<SupervisorSession>("supervisor_session"),
    /** «تصعيد»: her note to the administration on an item that waits for someone else; one key per escalation. */
    escalate: (key: string, team: string, kind: Escalation["kind"], ref: string, note: string) =>
      rpc<Escalation>("supervisor_escalate", { p_request: key, p_team: team, p_kind: kind, p_ref: ref, p_note: cleanReason(note) }),
    /** «تذكير المسوّقة»: a notice and a push to the seller of an item that waits on her; once every two hours. */
    remind: (key: string, team: string, kind: Escalation["kind"], ref: string) =>
      rpc<Reminder>("supervisor_remind", { p_request: key, p_team: team, p_kind: kind, p_ref: ref }),
    /** «ذكّريني»: a follow-up for herself at the time she chose; a new time replaces the one before. */
    followUp: (key: string, team: string, kind: Escalation["kind"], ref: string, at: string) =>
      rpc<FollowUp>("supervisor_follow_up", { p_request: key, p_team: team, p_kind: kind, p_ref: ref, p_at: at }),
    followUpCancel: (id: string) => rpc<FollowUp>("supervisor_follow_up_cancel", { p_id: id }),
    home: (team: string, days: number) => rpc<SupervisorHome>("supervisor_home", { p_team: team, p_days: days }),
    members: (team: string, filter: MemberFilter, search: string, days: number, offset = 0) =>
      rpc<MembersPage>("supervisor_members", { p_team: team, p_filter: filter, p_search: search || null, p_days: days, p_limit: PAGE, p_offset: offset }),
    profile: (member: string) => rpc<MemberProfile>("supervisor_member_profile", { p_member: member }),
    /** The list a home figure opens: same date rule, same cutoff (`since`) on every page, paged on (time, id). */
    orders: (team: string, state: OrderState, days: number, since?: string, after?: Pick<TeamOrder, "at" | "id">) =>
      rpc<TeamOrdersPage>("supervisor_team_orders", { p_team: team, p_state: state, p_days: days, p_since: since ?? null,
        p_before: after?.at ?? null, p_before_id: after?.id ?? null, p_limit: PAGE }),
    mySales: (after?: { at: string; id: string }) =>
      rpc<MySale[]>("supervisor_my_sales", { p_before: after?.at ?? null, p_before_id: after?.id ?? null, p_limit: PAGE }),
    earnings: (team: string, days: number) => rpc<Earnings>("supervisor_team_earnings", { p_team: team, p_days: days }),
    /** «أرباحي من الفريق»: one team, or all of hers when `team` is null. */
    teamEarnings: (team: string | null, days: number) => rpc<TeamEarnings>("supervisor_earnings", { p_team: team, p_days: days }),
    /** Her net in the period against the period before it, and the reasons the data proves. */
    profitChange: (team: string | null, days: number) => rpc<ProfitChange>("supervisor_profit_change", { p_team: team, p_days: days }),
    /** The order rows behind a figure of teamEarnings; they sum to it. */
    earningsOrders: (q: { team: string | null; member: string | null; days: number; state: EarningsFilter }, offset = 0) =>
      rpc<EarningsOrdersPage>("supervisor_earnings_orders", { p_team: q.team, p_member: q.member, p_days: q.days, p_state: q.state,
        p_limit: PAGE, p_offset: offset }),
    /** «كشفي»: newest first, paged on the entry id. */
    statement: (before?: number) => rpc<SupervisorStatement>("supervisor_statement", { p_limit: PAGE, p_before: before ?? null }),
    decide: (member: string, approve: boolean, reason: string) =>
      rpc<unknown>("supervisor_member_decide", { p_member: member, p_approve: approve, p_reason: optional(reason) }),
    /** Bound to the file she reviewed: its team, her appointment (or none) and its revision (20261214022700). */
    setActive: (member: string, active: boolean, reason: string, seen: { team: string; term: string | null; revision: number | null }) =>
      rpc<unknown>("supervisor_member_set_active", { p_member: member, p_active: active, p_reason: optional(reason),
        p_team: seen.team, p_term: seen.term, p_revision: seen.revision }),
    transferCheck: (member: string, team: string) => rpc<TransferCheck>("marketer_transfer_check", { p_member: member, p_team: team }),
    /** Bound to the file she reviewed: the team she was in, her appointment (or none) and its revision (20261214022800). */
    transfer: (key: string, member: string, team: string, reason: string, seen: { from: string; term: string | null; revision: number | null }) =>
      rpc<unknown>("marketer_transfer", { p_key: key, p_member: member, p_team: team, p_reason: optional(reason),
        p_from: seen.from, p_term: seen.term, p_revision: seen.revision }),
    rewardQuote: (member: string, amount: number) => rpc<RewardQuote>("supervisor_reward_quote", { p_member: member, p_amount: amount }),
    /** Bound to the file she reviewed: the team the marketer is in and its revision (20261214022900). */
    reward: (key: string, member: string, amount: number, note: string, seen: { team: string; revision: number | null }) =>
      rpc<RewardReceipt>("earnings_team_reward", { p_id: key, p_member: member, p_amount: amount, p_reason: note.trim() || null,
        p_team: seen.team, p_revision: seen.revision }),
    rewardReceipt: (key: string) => rpc<RewardReceipt | null>("supervisor_reward_receipt", { p_id: key }),
    voucherSend: (key: string, member: string, amount: number, days: number, code: string, note: string,
      seen: { team: string; revision: number | null }) =>
      rpc<VoucherReceipt>("supervisor_voucher_send", { p_id: key, p_member: member, p_amount: amount, p_days: days,
        p_code: code.trim() || null, p_message: note.trim() || null, p_team: seen.team, p_revision: seen.revision }),
    voucherReceipt: (key: string) => rpc<VoucherReceipt | null>("supervisor_voucher_receipt", { p_id: key }),
    saleCatalog: () => rpc<SaleCatalog>("supervisor_sale_catalog"),
    /** Her log: totals of every voucher, and a page of rows on (time, id), newest first, after `after` (NC355-21). */
    /** «نقاطي ومستواي»: the totals of all her sales and one page of them, newest first, after the last row shown. */
    points: (after?: Pick<PointRow, "created_at" | "order_id">) =>
      rpc<SupervisorPoints>("supervisor_points", { p_before: after?.created_at ?? null, p_before_id: after?.order_id ?? null, p_limit: PAGE }),
    /** Redeems a club reward with an id made on the phone: sending the same id again changes nothing. Answers her points. */
    redeem: (claim: string, reward: string, expected: number, recipient: RewardRecipient) =>
      rpc<SupervisorPoints>("supervisor_club_redeem", { p_claim: claim, p_reward: reward, p_expected: expected, p_recipient: recipient }),
    redemptionResult: (claim: string, reward: string, expected: number, recipient: RewardRecipient) =>
      rpc<SupervisorPoints | null>("supervisor_redemption_result", { p_claim: claim, p_reward: reward, p_expected: expected, p_recipient: recipient }),
    redemptionResults: async (owner: string, claims: PendingClaim[]) => {
      const result = await rpc<Receipts<SupervisorPoints> & { owner: string }>("supervisor_redemption_results", {
        p_owner: owner, p_claims: claims,
      });
      const p = result?.points;
      if (result?.owner !== owner || (p !== null && (!p || typeof p.redeem !== "boolean" ||
        ![p.count, p.available, p.expected, p.expiring, p.level_points, p.level_days].every(Number.isFinite) ||
        ![p.tiers, p.rows, p.rewards, p.claims].every(Array.isArray)))) throw Error("نتيجة الاستبدال غير مكتملة.");
      // supervisor_points includes the latest 50 receipts. Older verified IDs may
      // legitimately be outside that window, but visible rows must agree.
      if (p && claims.some((claim, index) => {
        if (result.matched?.[index] !== claim.id) return false;
        const saved = p.claims!.find(row => row.id === claim.id);
        return saved ? saved.cost !== claim.cost || !("reward_id" in saved) || saved.reward_id !== claim.reward : p.claims!.length < 50;
      })) throw Error("نتيجة الاستبدال غير متطابقة.");
      return result;
    },
    rewardPlaces: () => rpc<RewardDeliveryContext>("supervisor_reward_delivery_context"),
    voucherLog: (team?: string, after?: Pick<VoucherReceipt, "at" | "id">) =>
      rpc<VoucherLog>("supervisor_voucher_log", { p_team: team ?? null, p_before: after?.at ?? null, p_before_id: after?.id ?? null, p_limit: PAGE }),
    deputyPreview: (member: string, rate: number) => rpc<DeputyPreview>("supervisor_deputy_preview", { p_member: member, p_rate: rate }),
    // Bound to what she reviewed (20261214022600): the team the preview named, and the term she saw ending.
    deputyPromote: (key: string, member: string, rate: number, team: string) =>
      rpc<DeputyTerm>("supervisor_deputy_promote", { p_key: key, p_member: member, p_rate: rate, p_team: team }),
    deputyRatePreview: (team: string, rate: number) => rpc<DeputyRatePreview>("supervisor_deputy_rate_preview", { p_team: team, p_rate: rate }),
    deputyRate: (key: string, team: string, rate: number, term: string) =>
      rpc<DeputyTerm>("supervisor_deputy_rate", { p_key: key, p_team: team, p_rate: rate, p_term: term }),
    deputyCancel: (term: string) => rpc<unknown>("supervisor_deputy_cancel", { p_term: term }),
    deputyRemove: (team: string, reason: string, term: string) =>
      rpc<DeputyState>("supervisor_deputy_remove", { p_team: team, p_reason: optional(reason), p_term: term }),
    deputyState: (team: string) => rpc<DeputyState>("supervisor_deputy_state", { p_team: team }),
    codeCheck: (team: string, code: string) => rpc<{ ok?: boolean; available?: boolean; message?: string }>("supervisor_team_code_check", { p_team: team, p_code: code }),
    codeChange: (team: string, code: string) => rpc<unknown>("supervisor_team_code_change", { p_team: team, p_code: code }),
    rename: (team: string, name: string) => rpc<unknown>("supervisor_team_rename", { p_team: team, p_name: name }),
    /** «معارض الفريق» (20261216050000): each member's showcase in numbers, read as she reads it herself. */
    teamShowcases: (team: string) => rpc<TeamShowcases>("supervisor_team_showcases", { p_team: team }),
    /** One member's showcase as her customers see it now (the published arrangement, or her draft before a first publish). */
    teamShowcase: (team: string, member: string) => rpc<TeamShowcase>("supervisor_team_showcase", { p_team: team, p_member: member }),
  };
}
export type SupervisorClient = ReturnType<typeof supervisorClient>;
