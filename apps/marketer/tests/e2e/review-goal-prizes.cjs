// Run with REVIEW_GOAL_PRIZES=1 in web-journey.cjs. All writes below are fixture-only.
const assert = require("node:assert/strict");
exports.prepare = (club) => {
  const stamp = () => new Date().toISOString();
  const voucher = club.vouchers.find((v) => v.id === "voucher-fixed");
  Object.assign(voucher, { received_at: null, source: "goal" });
  const percent = club.vouchers.find((v) => v.id === "voucher-percent");
  Object.assign(percent, { received_at: null, source: "goal" });
  const goal = club.goals.find((g) => g.id === voucher.goal_id);
  Object.assign(goal, { metric: "units", target: 10, progress: 10 });
  const gift = { ...club.goals[0], metric: "orders", progress: 5, prize: { ...club.rewards[0], revision: "gift-1", image_url: null }, prize_received_at: null,
    voucher_kind: null, ends_at: new Date(Date.now() - 60000).toISOString() };
  club.goals = [gift, goal];
  const receives = [];
  return {
    route(r, u, j) {
      if (/\/marketer_(supervisor|reward)_vouchers$/.test(u.pathname)) { j([]); return true; }
      if (u.pathname.endsWith("/marketer_claim_goal")) {
        const { p_claim, p_goal, p_recipient } = r.request().postDataJSON();
        assert.equal(p_goal, gift.id);
        assert.equal(p_recipient.province_id, "pr1");
        assert.equal(p_recipient.area_id, "a1");
        assert.equal(p_recipient.expected_revision, gift.prize.revision);
        assert.ok(gift.prize_received_at);
        assert.equal(gift.claim_id, undefined);
        gift.claim_id = p_claim;
        club.claims.unshift({ id: p_claim, request_no: 901, revision: 0, stage: "pending", state: "pending",
          kind: gift.prize.kind, reward_name: gift.prize.name, cost: 0, created_at: stamp(), events: [] });
        j(club);
        return true;
      }
      if (!u.pathname.endsWith("/marketer_receive_goal_prize")) return false;
      const body = r.request().postDataJSON();
      receives.push(body);
      if (body.p_voucher === voucher.id) {
        assert.deepEqual(body, { p_goal: goal.id, p_voucher: voucher.id, p_reward: null });
        voucher.received_at = stamp();
        // Reply lost after acknowledgement. Read its status, without creating an extra credit.
        j({ message: "no reply" }, 504);
      } else if (body.p_voucher === percent.id) {
        assert.deepEqual(body, { p_goal: percent.goal_id, p_voucher: percent.id, p_reward: null });
        percent.received_at = stamp();
        j(club);
      } else {
        assert.deepEqual(body, { p_goal: gift.id, p_voucher: null, p_reward: gift.prize.id });
        gift.prize_received_at = stamp();
        j(club);
      }
      return true;
    },
    async check(page, shot, spends) {
      const by = (role, name) => page.getByRole(role, { name, exact: true });
      const test = (id) => page.getByTestId(id);
      const paper = test("goal-prize-paper");
      const cut = paper.locator("[data-op=cut]");
      const use = paper.locator("#now");
      await by("textbox", "رقم الموبايل").fill("0912345678");
      await by("textbox", "كلمة المرور").fill("good");
      await by("button", "تسجيل الدخول").click();
      await by("heading", "أهلاً ليلى").waitFor();
      await by("tab", "حسابي").click();
      await by("button", "NatureCare Plus").click();
      await by("tab", "الأهداف").click();
      await test("company-goals-gallery-title").filter({ hasText: goal.title }).waitFor();
      assert.equal(await test("company-goals-gallery-next").count(), 0, "expired goals do not contribute a page");
      await shot("01-company-card");
      await by("radio", "قائمة").click();
      assert.equal(await test("company-goals-gallery-row-" + gift.id).count(), 0);
      await test("company-goals-gallery-row-" + goal.id).click();
      await test("company-goal-details").waitFor();
      await shot("02-company-details");
      await by("button", "استلمي القسيمة").click();
      await cut.waitFor();
      await shot("03-company-tear");
      await cut.click();
      await use.waitFor();
      assert.equal(receives.length, 1);
      assert.equal(spends.length, 0, "a tear cannot redeem the voucher");
      await shot("04-company-celebration");
      await paper.locator("#save").click();
      await by("button", "أضيفي إلى رصيدي").click();
      await use.waitFor();
      assert.equal(await cut.isVisible(), false, "an acknowledged voucher does not tear again");
      await use.click();
      await paper.locator("#seeReceipt").click();
      await by("heading", "إيصال استلام الجائزة").waitFor();
      await shot("05-company-receipt");
      assert.deepEqual(spends, [{ p_voucher: voucher.id, p_order: null }]);
      assert.equal(receives.length, 1);
      await by("button", "تم").click();
      // A percentage voucher survives a goal that has left the projection. It still needs an eligible order.
      await by("button", "استلمي جائزتكِ").click();
      await cut.click();
      await use.click();
      await by("radio", "طلب 104، تضيف القسيمة 8,600 ل.س").click();
      assert.equal(spends.length, 1, "an order must be confirmed");
      await by("button", "تأكيد استخدام القسيمة").click();
      await page.getByText("أُضيفت قيمة القسيمة إلى رصيدك", { exact: true }).waitFor();
      assert.deepEqual(spends[1], { p_voucher: percent.id, p_order: "voucher-order-1" });
      await by("tab", "الأهداف").click();
      await by("button", "تم استلام الجائزة").waitFor();
      assert.ok(await by("button", "تم استلام الجائزة").isDisabled());
      await test("company-goal-claims").click();
      await test("available-goal-prize-" + gift.id).click();
      await cut.click();
      await use.click();
      await by("textbox", "اسم مستلمة الجائزة").waitFor();
      assert.equal(receives.length, 3);
      assert.equal(spends.length, 2, "a gift never credits a voucher");
      assert.equal(club.claims.length, 0, "the owner must confirm delivery before a claim is sent");
      await shot("06-company-gift");
      const points = club.available;
      await by("button", "اختاري المحافظة").click();
      await by("button", "دمشق").click();
      await by("radio", "المزة").click();
      await by("heading", "أين يصل الطلب؟").waitFor({ state: "detached" });
      await by("textbox", "عنوان استلام الجائزة").fill("المزة، بجانب الحديقة، بناء 5");
      await by("button", "تأكيد طلب الجائزة").click();
      await page.getByText("رحلة جائزتكِ #901", { exact: true }).waitFor();
      assert.equal(club.available, points, "a goal claim is not a points redemption");
      assert.equal(club.claims.length, 1);
      console.log("Company prize journey passed");
    },
  };
};
