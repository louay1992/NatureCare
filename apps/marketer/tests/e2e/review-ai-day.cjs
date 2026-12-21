// REVIEW_AI_DAY=1 on the intercepted preview export. No actual phone handoff.
const assert = require("node:assert/strict");
let reminder = false,
  revision = 0,
  contacts = 0;
const seen = [];
const plan = process.env.REVIEW_AI_PLAN === "warda" ? "warda" : "zahra";
exports.reply = (b) => {
  const action = b.action || b.p_action;
  seen.push(action);
  const at = new Date().toISOString();
  const until = new Date(Date.now() + 3600000).toISOString();
  if (action === "workspace")
    return { ok: true, role: b.scope.role, teamId: b.scope.teamId || "team-1", storeId: "store-1", plan };
  if (action === "consent") reminder = true;
  if (action === "eligibility" || action === "consent")
    return { ok: true, sales: true, plan, eligible: true, consent: true, reminder };
  if (action === "balance")
    return { ok: true, remaining: 12, allowance: 12, renewsAt: until, costs: { "sale.prepare": 2 } };
  if (action === "configure") revision++;
  if (action === "contact") return ++contacts === 1 ? { destination: "0933111222" } : {};
  if (!b.p_action) return { ok: false };
  if (action === "report")
    return {
      level: "balanced",
      night: false,
      sleeping: false,
      revision,
      muted: [],
      at,
      until,
      events: [],
      report: { confirmed: 1, delivered: 2, waiting: 1 },
    };
  const events = [{ kind: "order", id: "o1", no: 101, at, tag: "A1" }];
  return { level: "balanced", night: false, sleeping: false, revision, muted: [], at, until, events };
};
exports.run = async (page, shot, openAllProducts) => {
  const button = (name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  const click = (name) => page.getByText(name, { exact: true }).filter({ visible: true }).first().click();
  page.setDefaultTimeout(18000);
  const external = [];
  await page.context().route(/https?:\/\/([a-z]+\.)?(wa\.me|whatsapp\.com)\//i, (route) => {
    external.push("unexpected contact");
    return route.abort();
  });
  try {
    await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
    await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
    await button("تسجيل الدخول").click();
    await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
    assert.deepEqual(seen, []);
    await page.getByRole("tab", { name: "المنتجات", exact: true }).click();
    await openAllProducts(page);
    await button("كريم مرطّب").click();
    await page.getByTestId("nature-ai-open").click();
    await button("كل الأدوات").click();
    await click("خطوة اليوم · ودّيني");
    await click("موافقة · مبادرة متوازنة");
    await page.getByText("درجة المبادرة وساعات الهدوء", { exact: true }).waitFor();
    await shot("priorities");
    await click("دفتر الفرص · شو أبيع اليوم؟");
    assert.equal(
      await page.getByText("تعلّمي من نجاحاتك · مبيعاتي", { exact: true }).count(),
      plan === "warda" ? 1 : 0,
    );
    assert.equal(await page.getByText("فريقي · تدريب واجتماع الأسبوع", { exact: true }).count(), 0);
    await click("طيّ دفتر الفرص");
    await click("تقرير نهاية اليوم");
    await page.getByText(/تسليم مؤكد اليوم/).waitFor();
    await button("إغلاق").click();
    await page.reload();
    await page.getByTestId("ai-day-card").waitFor();
    await shot("home");
    await page.reload();
    await page.getByTestId("ai-day-compact").waitFor();
    assert.equal(await page.getByTestId("ai-day-card").count(), 0);
    await shot("repeat");
    await page.getByTestId("ai-day-compact").click();
    await click("راجعي المستلمة");
    await page.getByText(/آخر ٤ أرقام للمستلمة/).waitFor();
    await shot("review");
    await click("وافقت على فتح واتساب بهالنص");
    await page.getByText(/تغيّر السجل أو تعذّر التحقّق/).waitFor();
    assert.equal(await page.getByText(/آخر ٤ أرقام للمستلمة/).count(), 0);
    assert.equal(contacts, 2);
    assert.deepEqual(external, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok(seen.includes("home"));
    assert.ok(!seen.includes("generate"));
    console.log("NatureCare AI initiative passed", plan, page.viewportSize());
  } catch (e) {
    console.error(seen, (await page.locator("body").innerText()).slice(-530));
    throw e;
  }
};
