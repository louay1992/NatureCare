// REVIEW_EXCHANGES=1 node tests/e2e/web-journey.cjs dist out/shots/exchanges
const assert = require("node:assert/strict");
const { createChangesFixture } = require("./review-changes.cjs");

function createExchangeFixture() {
  const base = createChangesFixture();
  const item = { item_id: "line", product_id: "p1", name: "كريم مرطّب", paid: 50000, profit: 5000, qty: 1, remaining: 1, held: 0, returned: 0 };
  const shipping = process.env.EXCHANGE_SHIPPING === "1";
  const order = { order_id: "c5", order_no: 205, customer_name: "لينا حداد", shipping };
  const product = { id: "p2", name: "زيت الورد", price: 48000, cap: 3000, available: 2 };
  const quote = { paid: 50000, old_profit: 5000, price: 48000, cap: 3000, profit: 2000, total: 50000, customer_delta: 0, profit_delta: -3000, available: 2 };
  const submissions = [];
  const cases = [];
  let uploads = 0;
  function route(r, u, j) {
    if (u.pathname.includes("/storage/v1/object/sign/exchange-evidence/")) {
      j({ signedURL: "/object/sign/fixture.png?token=example" });
      return true;
    }
    if (u.pathname.includes("/storage/v1/object/sign/fixture.png")) {
      r.fulfill({ path: require("node:path").join(__dirname, "../../assets/marketer-mark.png"), contentType: "image/png" });
      return true;
    }
    if (u.pathname.includes("/storage/v1/object/exchange-evidence/")) {
      assert.match(u.pathname, /exchange-evidence\/u1\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.png$/);
      if (++uploads === 1) j({ error: "upload failed", message: "invalid file" }, 400);
      else j({ Key: u.pathname });
      return true;
    }
    if (!u.pathname.endsWith("/rpc/exchange_api")) return base.route(r, u, j);
    const { p_action, p_data } = r.request().postDataJSON();
    assert.equal(p_data.role, "marketer");
    if (p_action === "context") j({ ...order, items: [item], cases });
    else if (p_action === "list") j(cases);
    else if (p_action === "products") j([product]);
    else if (p_action === "preview") j(quote);
    else if (p_action === "submit") {
      submissions.push(p_data);
      cases.push({ ...order, ...p_data, id: "exchange", status: "review", revision: 1, leg: "exchange", request_no: 42,
        product_name: item.name, replacement_name: product.name, quote, marketer_fee: 0, history: [], created_at: new Date().toISOString() });
      j(cases[0]);
    } else if (p_action === "reply") {
      assert.equal(p_data.revision, 2);
      assert.ok(p_data.note);
      Object.assign(cases[0], { status: "review", revision: 3 });
      j(cases[0]);
    } else if (p_action === "accept") {
      assert.equal(p_data.revision, 4);
      Object.assign(cases[0], { status: "ready", revision: 5 });
      j(cases[0]);
    } else throw Error("Unexpected exchange action " + p_action);
    return true;
  }
  return { submissions, cases, route, shipping };
}

async function runExchangeReview({ page, shot, fixture }) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const radio = (name) => page.getByRole("radio", { name });
  const next = page.getByTestId("exchange-next");
  const note = page.getByPlaceholder("ما الذي حصل مع الزبون؟");
  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى" }).waitFor();
  await page.getByRole("tab", { name: "طلباتي", exact: true }).click();
  await button("طلب 205، لينا حداد، تم التسليم").click();
  await page.getByTestId("exchange-create").click();
  await next.click();
  await radio(fixture.shipping ? /تلف أثناء الشحن/ : /المنتج وصل تالف/).click();
  assert.equal(await radio(fixture.shipping ? /المنتج وصل تالف/ : /تلف أثناء الشحن/).count(), 0);
  await note.fill("التغليف متضرر");
  await button("المعرض").scrollIntoViewIfNeeded();
  assert.ok(await next.isDisabled());
  await shot("exchange-01-proof");
  const chooseImage = async () => {
    const file = page.waitForEvent("filechooser");
    await button("المعرض").click();
    await (await file).setFiles(require("node:path").join(__dirname, "../../assets/marketer-mark.png"));
  };
  await chooseImage();
  await button("إعادة الرفع").waitFor();
  assert.ok(await next.isDisabled());
  await button("إعادة الرفع").click();
  await button("حذف الصورة 1").waitFor();
  assert.ok(await next.isEnabled());
  await button("حذف الصورة 1").click();
  assert.ok(await next.isDisabled());
  await radio(/تغيير رغبة الزبون/).click();
  assert.ok(await next.isEnabled());
  await radio(/عيب مصنعي/).click();
  assert.ok(await next.isDisabled());
  if (fixture.shipping) {
    await radio(/تلف أثناء الشحن/).click();
    await chooseImage();
    await button("حذف الصورة 1").waitFor();
    await next.click();
    await radio(/اقتراح منتج مختلف/).click();
  } else {
    await radio(/خطأ في تسجيل المنتج/).click();
    await page.getByRole("checkbox", { name: /أؤكّد أن الزبون/ }).click();
    assert.equal(await button("المعرض").count(), 0);
    await note.fill("سجلت الكريم بدل الزيت");
    await next.click();
    await page.getByRole("textbox", { name: /السعر المتفق عليه/ }).fill("٥٠٠٠٠");
  }
  await page.getByPlaceholder("اسم المنتج أو رمزه").fill("زيت");
  await radio(/زيت الورد/).click();
  if (fixture.shipping) {
    await radio(/تبديل دون فرق على الزبون/).click();
    await shot("exchange-margin");
  }
  await next.click();
  const consent = page.getByRole("checkbox", { name: /أوافق على تخفيض/ });
  await consent.waitFor();
  assert.ok(await next.isDisabled());
  await consent.click();
  await shot("exchange-02-deduction");
  await next.click();
  await page.getByText("تم إرسال طلب التبديل رقم 42").waitFor();
  assert.equal(fixture.submissions.length, 1);
  const input = fixture.submissions[0];
  assert.equal(input.agreed, fixture.shipping ? undefined : 50000);
  assert.equal(input.profit_delta, -3000);
  assert.equal(input.replacement_id, "p2");
  if (fixture.shipping) {
    assert.equal(input.reason, "shipping_damage");
    assert.equal(input.profit, 2000);
    assert.equal(input.photos.length, 1);
    assert.ok(input.photos[0].startsWith("u1/" + input.request_id + "/"));
  } else {
    assert.equal(input.reason, "entry");
    assert.deepEqual(input.photos, []);
  }
  await shot("exchange-03-review");
  await button("متابعة الطلب").click();
  Object.assign(fixture.cases[0], { revision: 2, status: "offered", marketer_fee: fixture.shipping ? 0 : 10000 });
  await button("كل التبديلات").click();
  await button("متابعة التبديل 42").click();
  await button("طلب مراجعة العرض").click();
  assert.ok(await button("إعادة للمراجعة").isDisabled());
  await page.getByRole("textbox", { name: /ما المطلوب مراجعته/ }).fill("راجعي الأجرة");
  await button("إعادة للمراجعة").click();
  await page.getByRole("heading", { name: "قيد المراجعة" }).waitFor();
  Object.assign(fixture.cases[0], { revision: 4, status: "offered", marketer_fee: fixture.shipping ? 0 : 1000 });
  await button("كل التبديلات").click();
  await button("متابعة التبديل 42").click();
  await page.getByRole("checkbox", { name: /أوافق على التسوية/ }).click();
  await button("تأكيد الموافقة").click();
  await page.getByRole("heading", { name: "بانتظار الإسناد" }).waitFor();
  assert.equal(fixture.cases[0].status, "ready");
  await shot("exchange-04-accepted");
}

module.exports = { createExchangeFixture, runExchangeReview };
