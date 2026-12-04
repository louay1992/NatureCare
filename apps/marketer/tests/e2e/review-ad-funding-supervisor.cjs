const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { company, id } = require("../../../../tests/goals-fixture.cjs");

async function createSupervisorAdsReview() {
  const market = await company("adssupreview");
  const { db } = market;
  const state = { role: "supervisor", reads: 0 };
  try {
    await market.raw("insert into public.subscription_owners(user_id) values ($1)", [market.who("admin").uid]);
    await market.call("admin", "select public.earnings_admin_adjust($1,$2,'reward',35000,'رصيد مشرفة للاختبار')",
      [id(904), market.who("sup").uid]);
    await market.call("admin", "select public.ads_admin_action('update_settings',null,$1::jsonb,$2::uuid)",
      [JSON.stringify({ enabled: true, min_budget: 500, max_budget: 80000, max_duration_days: 14 }), randomUUID()]);
    assert.equal((await market.call("sup", "select public.ads_member_workspace()")).wallet.available, 35000);
    assert.equal((await market.call("manager", "select public.ads_member_workspace()")).enabled, false);
  } catch (problem) {
    await db.close();
    throw problem;
  }

  let tail = Promise.resolve();
  return {
    state,
    async close() { await tail; await db.close(); },
    async route(r, u, respond) {
      const rpcName = u.pathname.split("/").pop();
      if (rpcName === "staff_my_profile") {
        await respond({ name: "هدى الأحمد", role: state.role, team: "فريق الياسمين", membership: "approved", province: "دمشق", must_change_password: false });
        return true;
      }
      if (rpcName !== "ads_member_workspace" && rpcName !== "ads_member_action") return false;
      const run = tail.then(async () => {
        const role = state.role === "supervisor" ? "sup" : "manager";
        if (rpcName === "ads_member_workspace") {
          state.reads++;
          return market.call(role, "select public.ads_member_workspace()");
        }
        const { p_action, p_id, p_payload, p_request_id } = r.request().postDataJSON();
        return market.call(role, "select public.ads_member_action($1,$2::uuid,$3::jsonb,$4::uuid)",
          [p_action, p_id ?? null, JSON.stringify(p_payload ?? {}), p_request_id ?? null]);
      });
      tail = run.catch(() => {});
      try { await respond(await run); }
      catch (problem) { await respond({ code: problem.code ?? "P0001", message: problem.message }, 400); }
      return true;
    },
  };
}

async function runSupervisorAdsReview({ page, shot, fixture }) {
  const ui = (name) => page.getByTestId("ads-" + name);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  const entry = button("إعلاناتي").and(ui("entry"));
  await entry.click();
  const sectionTitle = page.getByRole("heading", { name: "إعلاناتي", exact: true }).and(ui("section-title"));
  await sectionTitle.waitFor();
  await ui("home").waitFor();
  await shot("01-ads-supervisor-home");
  await ui("tab-pages").click();
  await ui("add-page").click();
  await ui("page-label").fill("متجر المشرفة");
  await ui("page-url").fill("https://www.facebook.com/houda.care.example");
  await ui("page-request").click();
  await page.getByText("بانتظار إرسال الطلب", { exact: true }).waitFor();
  await button("رجوع").click();
  await ui("home").waitFor();
  await sectionTitle.waitFor();
  await button("رجوع").click();
  await entry.waitFor();
  await sectionTitle.waitFor({ state: "hidden" });
  fixture.state.role = "manager";
  fixture.state.reads = 0;
  await page.reload();
  await button("تسجيل الخروج").waitFor();
  assert.equal(await ui("entry").count(), 0, "sales managers are not offered the supervisor entry");
  assert.equal(fixture.state.reads, 0, "manager workspace doesn't probe marketer advertising finance");
}

module.exports = { createSupervisorAdsReview, runSupervisorAdsReview };
