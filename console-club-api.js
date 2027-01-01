// Every server call the club centre makes, in one place, so RPC names and parameters can be adjusted at integration
// without touching the screens. Writes carry an operation id (crypto.randomUUID()) that the caller keeps across retries,
// so a retried issue, adjustment or voucher action is applied once.
import { arabicFailure, rawText } from "./console-errors.js";
const list = (value) => (Array.isArray(value) ? value : []);
const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

// PostgREST answers this way when a function is not deployed yet; the centre then explains instead of failing silently.
export const missingFunction = (error) =>
  /could not find the function|schema cache|does not exist|PGRST202|404/i.test(rawText(error));

export function clubApi(backend) {
  const rpc = (name, args) => backend.rpc(name, args);
  return {
    programme: () => rpc("admin_marketer_programme"),
    async goalPage(offset) {
      const page = await rpc("admin_club_goal_page", { p_offset: offset });
      if (!Array.isArray(page?.rows) || !Number.isSafeInteger(page.total) || !Number.isSafeInteger(page.offset)
        || !(page.limit > 0) || page.rows.length > page.limit) throw Error("تعذّر تحميل تقدّم المشاركات.");
      return page;
    },
    read: (table) => backend.read(table),
    async upsert(table, row) {
      const response = await backend.client.from(table).upsert(row, { onConflict: "id" });
      if (response?.error) throw arabicFailure(response.error, "تعذّر حفظ السجل. يمكن إعادة المحاولة.");
      if (table === 'marketer_programme_settings') backend.referenceWrite?.('programme');
      return row;
    },
    decideVoucher: (id,accept,note) => rpc("admin_marketer_reward_decision", {p_claim:id,p_accept:accept,p_note:note}),
    claimAction: (args) => rpc("club_reward_action", args),

    // Contract: docs/club-admin-contract.md (migration 20261202120000_club_admin_controls.sql).
    async members({ query = "", team = "", offset = 0, limit = 25 } = {}) {
      const result = await rpc("admin_club_members", { p_query: query || null, p_team: team || null, p_offset: offset, p_limit: Math.min(200, Math.max(1, limit)) });
      return { total: count(result?.total), rows: list(result?.rows) };
    },
    async member(id) {
      const result = await rpc("admin_club_member", { p_marketer: id });
      return { member: result?.member ?? null, summary: result?.summary ?? {}, vouchers: list(result?.vouchers), history: list(result?.history) };
    },
    async vouchers({ query = "", status = "", source = "", offset = 0, limit = 25 } = {}) {
      const result = await rpc("admin_club_vouchers", { p_query: query || null, p_status: status || null, p_source: source || null, p_offset: offset, p_limit: limit });
      return { total: count(result?.total), metrics: result?.metrics ?? {}, rows: list(result?.rows) };
    },
    // p_team adds every approved member of a team on the server (at most 500 per call).
    async issueVouchers({ marketers = [], team = null, kind, value, cap, minOrder, expiresAt, title, reason, operation }) {
      const result = await rpc("admin_club_issue_vouchers", {
        p_marketers: marketers, p_kind: kind, p_value: value, p_cap: kind === "percent" ? cap ?? null : null,
        p_min_order: kind === "percent" ? minOrder ?? null : null, p_expires_at: expiresAt, p_title: title || null, p_reason: reason,
        p_operation: operation, p_team: team || null,
      });
      return { issued: list(result?.issued), count: count(result?.count ?? list(result?.issued).length) };
    },
    async voucherAction({ voucher, action, expiresAt = null, reason = null, operation }) {
      const result = await rpc("admin_club_voucher_action", { p_voucher: voucher, p_action: action, p_expires_at: action === "extend" ? expiresAt : null, p_reason: reason || null, p_operation: operation });
      return result?.voucher ?? null;
    },
    // A deduction above the balance becomes a points debt (debt_added) that her next points pay first.
    async adjustPoints({ marketer, points, reason, expiresAt = null, operation }) {
      const r = await rpc("admin_club_adjust_points", { p_marketer: marketer, p_points: points, p_reason: reason, p_expires_at: points > 0 ? expiresAt : null, p_operation: operation });
      return { available: count(r?.available), applied: count(r?.applied), debtAdded: count(r?.debt_added), debt: count(r?.debt), id: r?.adjustment_id ?? null };
    },
    async reorderRewards(ids) { return list(await rpc("admin_club_reorder_rewards", { p_ids: ids })); },
    async duplicateReward(id, operation) { return (await rpc("admin_club_duplicate_reward", { p_id: id, p_operation: operation }))?.reward ?? null; },
    async archiveReward(id, archived) { return (await rpc("admin_club_archive_reward", { p_id: id, p_archived: archived }))?.reward ?? null; },
    async plusDraw(action = "view", campaign = null, data = {}) {
      const result = await rpc("admin_plus_draw", { p_action: action, p_campaign: campaign, p_data: data });
      if (!result || !Array.isArray(result.rounds) || !Array.isArray(result.result) ||
          (result.id && !Array.isArray(result.cfg?.prizes))) throw Error("تعذّرت قراءة حالة القرعة. يلزم تحديث البيانات.");
      return result;
    },
    async rewardWheels() { return list(await rpc("admin_reward_wheels")); },
    async wheelLeaderboard(campaign, offset = 0) {
      const result = await rpc("admin_wheel_leaderboard", { p_campaign: campaign, p_offset: offset });
      if (!Array.isArray(result?.rows) || !Array.isArray(result.podium) || result.offset !== offset ||
          !Number.isSafeInteger(result.limit) || result.limit < 1 || !Number.isSafeInteger(result.total) || result.total < 0) {
        throw Error("تعذّر قراءة سجل الفائزات.");
      }
      return result;
    },
    createRewardWheel(config) { return rpc("admin_reward_wheel_create", { p_config: config }); },
    setRewardWheelState(campaign, state) { return rpc("admin_reward_wheel_set_state", { p_campaign: campaign, p_state: state }); },
    async monthlyActivities() {
      const result = await rpc("admin_monthly_activities");
      if (!Array.isArray(result)) throw Error("تعذّر قراءة الأنشطة.");
      return result;
    },
    async saveMonthlyActivity(config, hadAlternative = false) {
      // Removing the last alternative is also a v2 write. Never retry a choice as an ordinary step.
      const choices = hadAlternative || config.steps?.some((step) => step.alternative);
      const prizes = config.reward_kind && config.reward_kind !== "points";
      const contract = choices ? 2 : prizes ? 1 : null;
      try { return await rpc("admin_monthly_activity_save", { p_config: config, ...(contract ? { p_prize_contract: contract } : {}) }); }
      catch (error) {
        if (choices && (missingFunction(error) || /عقد جائزة النشاط غير مدعوم/.test(error?.message))) throw Error("يلزم تحديث خادم النشاط قبل حفظ المسارين. لم تُحفظ المسودة.");
        if (prizes && missingFunction(error)) throw Error("يلزم تحديث خادم الجوائز قبل حفظ هذا النوع من الجائزة. لم تُحفظ المسودة.");
        throw error;
      }
    },
    setMonthlyActivityState(campaign, state) { return rpc("admin_monthly_activity_set_state", { p_campaign: campaign, p_state: state }); },
    async monthlyActivityOffers() {
      const result = await rpc("admin_offers");
      if (!Array.isArray(result?.offers)) throw Error("تعذّر قراءة العروض.");
      return result.offers;
    },
  };
}
