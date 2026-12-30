// Run with REVIEW_GOAL_PRIZES=1 in web-journey.cjs. All writes below are fixture-only.
const assert = require("node:assert/strict");
// Inspect before a Playwright click, which would otherwise scroll an offscreen control into view.
async function inspect(paper, selectors, { focus, scroll = false } = {}) {
  await paper.locator(selectors[0]).waitFor();
  const problems = await paper.locator("#stage").evaluate(async (stage, { selectors, focus, scroll }) => {
    const root = stage.getRootNode();
    const get = (sel) => root.querySelector(sel);
    // Let ResizeObserver run and the entrance come to rest, even on a busy runner.
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    await frame();
    await frame();
    const issues = [];
    const group = get(selectors[0]).closest("#tearHelp,#after");
    if (group) {
      const until = performance.now() + 3000;
      while (Number(getComputedStyle(group).opacity) < 1 && performance.now() < until) await frame();
      if (Number(getComputedStyle(group).opacity) < 1) issues.push("prize controls did not finish appearing");
    }
    const visible = (sel) => {
      const node = get(sel), r = node.getBoundingClientRect();
      if (!r.width || !r.height || r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1) {
        issues.push(sel + " outside viewport " + JSON.stringify(r));
      }
      if (node.tagName === "BUTTON" && !node.disabled) {
        if (r.height < 44 || r.width < 44) issues.push(sel + " touch target " + r.width + "×" + r.height);
        if (!node.contains(root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) issues.push(sel + " obstructed");
      }
      const alert = get("#notice");
      if (sel !== "#notice" && !alert.hidden) {
        const a = alert.getBoundingClientRect();
        if (r.top < a.bottom && r.bottom > a.top && r.left < a.right && r.right > a.left) issues.push(sel + " under rejection");
      }
    };
    for (const sel of selectors) visible(sel);
    if (focus && !get(focus).matches(":focus")) issues.push(focus + " did not receive focus");
    if (scroll) {
      // Scrolling to a control may move the paper viewport, never the clipped artwork.
      const clip = get("#stageClip"), viewport = get("#goalScroll");
      const savedTop = viewport.scrollTop;
      get(selectors[0]).scrollIntoView({ block: "start", behavior: "instant" });
      if (clip.scrollTop || clip.scrollLeft) issues.push("artwork shifted by " + clip.scrollLeft + "," + clip.scrollTop);
      viewport.scrollTop = savedTop;
      for (let box = stage.parentElement; box; box = box.parentElement) {
        if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
        if (box.scrollWidth > box.clientWidth + 1) issues.push("horizontal overflow " + (box.scrollWidth - box.clientWidth));
        const top = box.scrollTop;
        box.scrollTop = box.scrollHeight;
        if (stage.getBoundingClientRect().bottom < box.getBoundingClientRect().bottom - 32) issues.push("scrolls below the paper");
        visible("#paperClose");
        box.scrollTop = 0;
        visible("#paperClose");
        box.scrollTop = top;
      }
    }
    return issues;
  }, { selectors, focus, scroll });
  const { width, height } = paper.page().viewportSize();
  assert.deepEqual(problems, [], width + "×" + height + " " + selectors.join(" ") + ": " + problems.join(", "));
}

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
  const lastSlot = { ...gift, id: "last-slot", title: "آخر جائزة", prize_received_at: stamp(),
    max_winners: 1, winner_available: true, prize: { ...gift.prize, revision: "gift-2" } };
  club.goals = [gift, lastSlot, goal];
  const otherOrder = { ...percent, id: "voucher-competing", goal_id: "goal-competing", code: "NC-135A-0162",
    title: "قسيمة استُخدمت لطلب آخر", received_at: stamp() };
  club.vouchers.push(otherOrder);
  let competingAttempts = 0;
  const receives = [];
  let refusal;
  const remote = { ...voucher, id: "voucher-remote", goal_id: "goal-remote", code: "NC-562C-0004", title: "قسيمة استُخدمت على جهاز آخر" };
  return {
    route(r, u, j) {
      if (/\/marketer_(supervisor|reward)_vouchers$/.test(u.pathname)) { j([]); return true; }
      if (refusal && u.pathname.endsWith("/" + refusal.rpc)) {
        assert.equal(r.request().postDataJSON().p_voucher, voucher.id);
        refusal.calls++;
        void refusal.release.promise.then(() => j({ message: "تعذّرت العملية، راجعي شروط الجائزة وأعيدي المحاولة.", code: "P0001" }, 400));
        return true;
      }
      if (u.pathname.endsWith("/marketer_redeem_goal_voucher") && r.request().postDataJSON().p_voucher === otherOrder.id) {
        assert.equal(r.request().postDataJSON().p_order, "voucher-order-1");
        competingAttempts++;
        Object.assign(otherOrder, { state: "used", status: "used", amount: "20000", used_at: stamp(), order_id: "voucher-order-2" });
        club.voucher_orders = club.voucher_orders.filter((o) => o.id !== otherOrder.order_id);
        j(club);
        return true;
      }
      if (u.pathname.endsWith("/marketer_claim_goal")) {
        const { p_claim, p_goal, p_recipient } = r.request().postDataJSON();
        if (p_goal === lastSlot.id) {
          assert.equal(p_recipient.expected_revision, lastSlot.prize.revision);
          assert.equal(lastSlot.winner_available, true);
          lastSlot.winner_available = false;
          j({ message: "اكتمل عدد الفائزات في هذا الهدف", code: "P0001" }, 400);
          return true;
        }
        assert.equal(p_goal, gift.id);
        assert.equal(p_recipient.province_id, "pr1");
        assert.equal(p_recipient.area_id, "a1");
        assert.equal(p_recipient.expected_revision, gift.prize.revision);
        assert.ok(gift.prize_received_at);
        assert.equal(gift.claim_id, undefined);
        gift.claim_id = p_claim;
        club.vouchers.push(remote);
        club.claims.unshift({ id: p_claim, request_no: 901, revision: 0, stage: "pending", state: "pending",
          kind: gift.prize.kind, reward_name: gift.prize.name, cost: 0, created_at: stamp(), events: [] });
        j(club);
        return true;
      }
      if (!u.pathname.endsWith("/marketer_receive_goal_prize")) return false;
      const body = r.request().postDataJSON();
      receives.push(body);
      if (body.p_voucher === remote.id) {
        // A legacy client used it elsewhere. The updated snapshot carries no new receipt.
        Object.assign(remote, { state: "used", status: "used", amount: "25000", used_at: stamp() });
        j(club);
      } else if (body.p_voucher === voucher.id) {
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
      const originalTheme = process.env.DESIGN_THEME === "night";
      if (originalTheme) {
        await by("button", "مظهر التطبيق").click();
        await by("radio", "الأصلي").click();
        await by("radio", "ليلي").click();
        await by("button", "مراجعة التغييرات").click();
        await by("button", "اعتماد المظهر").click();
        await by("heading", "مظهر التطبيق").waitFor({ state: "hidden" });
      }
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
      const originalSize = page.viewportSize();
      const offer = ["[data-op=cut]", "[data-op=later]"];
      const actions = ["#now", "#save"];
      const row = test("company-goals-gallery-row-" + goal.id);
      // First lose the chunk, close the error, lose it again on reopening, then retry in place.
      let loads = 0;
      await page.route(/\/GoalSurface-[^/]+\.js(?:\?.*)?$/, (r) => ++loads <= 2 ? r.abort("connectionfailed") : r.continue());
      await by("button", "استلمي القسيمة").click();
      await paper.getByRole("alert").waitFor();
      assert.equal(loads, 1);
      await by("button", "العودة إلى أهدافي").click();
      await paper.waitFor({ state: "detached" });
      await by("button", "استلمي جائزتكِ").click();
      await paper.getByRole("alert").waitFor();
      assert.equal(loads, 2, "reopen must fetch a new chunk after a rejected import");
      await by("button", "إعادة المحاولة").click();
      await cut.waitFor();
      assert.equal(loads, 3, "retry must request the chunk again");
      assert.equal(receives.length + spends.length, 0, "loading never writes a prize");
      assert.equal(await paper.locator("#phone").getAttribute("data-theme"), originalTheme ? "original" : "jasmine");
      await shot("03-company-tear");
      await paper.locator("#paperClose").click();
      await paper.waitFor({ state: "detached" });
      await row.and(page.locator(":focus")).waitFor({ timeout: 5000 });
      await page.setViewportSize({ width: 740, height: 410 });
      await by("button", "استلمي جائزتكِ").click();
      await inspect(paper, offer, { scroll: true });
      // Hold each request until its waiting message has actually been observed.
      const reject = async (control, rpc, selectors) => {
        for (const [width, height] of [[740, 410], [320, 568], [375, 553]]) {
          await page.setViewportSize({ width, height });
          await inspect(paper, selectors);
          refusal = { rpc, calls: 0, release: Promise.withResolvers() };
          try {
            // Keyboard activation must also keep the next state visible without pointer auto-scroll.
            await control.evaluate((button) => button.focus({ preventScroll: true }));
            await Promise.all([
              page.waitForRequest((req) => req.method() === "POST" && req.url().endsWith("/" + rpc)),
              page.keyboard.press("Enter"),
            ]);
            await inspect(paper, ["#waiting", "#wtext"]);
            assert.equal(await paper.locator("#notice").isVisible(), false, "clear the previous warning while waiting");
          } finally {
            refusal.release.resolve();
          }
          await paper.locator("#notice").waitFor();
          assert.equal(refusal.calls, 1);
          refusal = undefined;
          await inspect(paper, [...selectors, "#notice", "#paperClose"], { focus: selectors[0], scroll: true });
        }
        await page.setViewportSize({ width: 740, height: 410 });
      };
      await reject(cut, "marketer_receive_goal_prize", offer);
      await cut.click();
      await inspect(paper, actions, { focus: "#now" });
      await page.setViewportSize(originalSize);
      assert.equal(receives.length, 1);
      assert.equal(spends.length, 0, "a tear cannot redeem the voucher");
      await shot("04-company-celebration");
      await reject(use, "marketer_redeem_goal_voucher", actions);
      assert.equal(spends.length, 0, "a refusal never adds credit");
      await paper.locator("#save").click();
      await by("button", "أضيفي إلى رصيدي").click();
      await use.waitFor();
      assert.equal(await cut.isVisible(), false, "an acknowledged voucher does not tear again");
      await inspect(paper, actions, { focus: "#now" });
      await use.click();
      await inspect(paper, ["#seeReceipt", "#leave", "#award h2"], { focus: "#seeReceipt" });
      assert.match(await paper.locator("#award h2").textContent(), /25,000 ل\.س/, "show the confirmed amount, not a generic success");
      await page.setViewportSize(originalSize);
      await paper.locator("#seeReceipt").click();
      await by("heading", "إيصال استلام الجائزة").waitFor();
      await shot("05-company-receipt");
      assert.deepEqual(spends, [{ p_voucher: voucher.id, p_order: null }]);
      assert.equal(receives.length, 1);
      await by("button", "تم").click();
      // A different device spent this percentage voucher on order 105 while order 104 was selected here.
      await by("button", "اختاري طلباً").click();
      await use.click();
      await by("radio", "طلب 104، تضيف القسيمة 8,600 ل.س").click();
      await by("button", "تأكيد استخدام القسيمة").click();
      await page.getByText("استُخدمت هذه القسيمة لطلب آخر. لم تُضف قيمة جديدة للطلب المحدّد.", { exact: true }).waitFor();
      assert.equal(competingAttempts, 1);
      assert.ok(await by("button", "القسيمة غير متاحة").isDisabled());
      assert.equal(await by("button", "تأكيد استخدام القسيمة").count(), 0);
      assert.equal(await page.getByText("أُضيفت قيمة القسيمة إلى رصيدك", { exact: true }).count(), 0);
      await by("button", "إغلاق").click();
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
      // Another winner took the last slot as the form was being filled out.
      const lastPrize = test("available-goal-prize-" + lastSlot.id);
      const reservation = "تُحجز الهدية عند تأكيد طلبها فقط";
      await lastPrize.click();
      await paper.locator("#awardText").filter({ hasText: reservation }).waitFor();
      await use.click();
      await by("button", "اختاري المحافظة").click();
      await by("button", "دمشق").click();
      await by("radio", "المزة").click();
      await by("heading", "أين يصل الطلب؟").waitFor({ state: "detached" });
      await by("textbox", "عنوان استلام الجائزة").fill("المزة، بجانب الحديقة، بناء 5");
      await by("button", "تأكيد طلب الجائزة").click();
      await page.getByText("اكتمل عدد الفائزات قبل تأكيد طلب هديتكِ.", { exact: true }).waitFor();
      assert.equal(await lastPrize.count(), 0, "the receipt remains visible without a second claim button");
      assert.equal(club.claims.length, 0);
      await test("available-goal-prize-" + gift.id).click();
      await paper.locator("#fine").filter({ hasText: reservation }).waitFor();
      await cut.click();
      await paper.locator("#awardText").filter({ hasText: reservation }).waitFor();
      await use.click();
      await by("textbox", "اسم مستلمة الجائزة").waitFor();
      assert.equal(receives.length, 3);
      assert.equal(spends.length, 2, "a gift never credits a voucher");
      assert.equal(club.claims.length, 0, "the owner must confirm delivery before a claim is sent");
      await shot("06-company-gift");
      const points = club.available;
      await by("textbox", "عنوان استلام الجائزة").fill("المزة، بجانب الحديقة، بناء 6");
      await by("button", "تأكيد طلب الجائزة").click();
      await page.getByText("رحلة جائزتكِ #901", { exact: true }).waitFor();
      assert.equal(club.available, points, "a goal claim is not a points redemption");
      assert.equal(club.claims.length, 1);
      await by("button", "تم").click();
      await by("tab", "قسائمي").click();
      await by("button", "استلمي جائزتكِ").click();
      await cut.click();
      await by("heading", "إيصال استلام الجائزة").waitFor({ timeout: 10000 });
      await page.getByText("رمز القسيمة " + remote.code, { exact: true }).waitFor();
      await by("button", "تم").click();
      await by("heading", "إيصال استلام الجائزة").waitFor({ state: "detached" });
      assert.equal(await by("button", "استلمي جائزتكِ").count(), 0, "other device's spent voucher leaves the actionable list");
      assert.equal(spends.length, 2, "no second credit when a different device has already spent the voucher");
      console.log("Company prize journey passed");
    },
  };
};
