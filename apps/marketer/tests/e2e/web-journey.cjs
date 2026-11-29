// Browser journey of the connected marketer app against a fake NatureCare server (all network answered locally).
// Usage: node tests/e2e/web-journey.cjs <exported web dir> <screenshots dir>
const { chromium } = require("playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const root = path.resolve(process.argv[2]);
const out = path.resolve(process.argv[3] || "shots");
fs.mkdirSync(out, { recursive: true });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp, role: "authenticated" })}.sig`;
const user = { id: "u1", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name + " طويل يتجاوز سطراً واحداً ليختبر التفاف النص العربي داخل البطاقة", price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
let orders = [{ id: "o1", order_no: 101, status: "no_answer", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }];
let submitted = 0;
let registered = null, membership = "approved", mustChange = false, changedTo = "";
let ledger = { balance: 20, held: 0, settings: { enabled: true, min: 5, note: "يُصرف نقداً عبر المشرفة" }, withdrawals: [],
  entries: [{ id: 2, kind: "admin_deduction", role: null, amount: -3, order_no: null, reason: "تأخر تسليم العهدة", at: new Date().toISOString() },
            { id: 1, kind: "order_profit", role: "marketer", amount: 23, order_no: 101, reason: "تسليم طلب رقم 101", at: new Date().toISOString() }] };
let withdrawals = [];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, "index.html");
  const t = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png", ".ttf": "font/ttf" }[path.extname(f)] || "application/octet-stream";
  r.writeHead(200, { "content-type": t }); fs.createReadStream(f).pipe(r);
}).listen(0, async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_BINARY || undefined });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, locale: "ar" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const u = new URL(r.request().url()); const j = (b, s = 200) => r.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(b), headers: { "access-control-allow-origin": "*" } });
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    if (u.pathname.endsWith("/auth/v1/token")) {
      const body = JSON.parse(r.request().postData() || "{}");
      return body.password === "good" || body.password === "Secret-pass1" ? j({ access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user }) : j({ error_description: "Invalid login credentials", error: "invalid_grant" }, 400);
    }
    if (u.pathname.endsWith("/functions/v1/marketer-register")) {
      const b = JSON.parse(r.request().postData());
      if (b.code !== "DAM2026") return j({ error: "كود الفريق غير صحيح. تأكدي منه مع مشرفتك." }, 400);
      registered = b; return j({ created: true });
    }
    if (u.pathname.endsWith("/marketer_register_provinces")) return j([{ id: "pr1", name: "دمشق" }, { id: "pr2", name: "حلب" }]);
    if (u.pathname.endsWith("/auth/v1/user") && r.request().method() === "PUT") { changedTo = JSON.parse(r.request().postData()).password; return j(user); }
    if (u.pathname.endsWith("/staff_password_changed")) { mustChange = !changedTo; return j({ must_change_password: mustChange }); }
    if (u.pathname.endsWith("/staff_my_profile")) return j({ name: registered ? registered.name : "ليلى حسن", role: "marketer", team: "فريق دمشق", membership, province: "دمشق", must_change_password: mustChange });
    if (u.pathname.endsWith("/commerce_catalog")) return j(catalog);
    if (u.pathname.endsWith("/commerce_my_orders")) return j(orders);
    if (u.pathname.endsWith("/earnings_my_statement")) return j(ledger);
    if (u.pathname.endsWith("/earnings_request_withdrawal")) {
      const b = JSON.parse(r.request().postData()); withdrawals.push(b);
      ledger = { ...ledger, balance: ledger.balance - b.p_amount, held: b.p_amount, withdrawals: [{ id: b.p_id, amount: b.p_amount, status: "pending", requested_at: new Date().toISOString(), decided_at: null, note: null }],
        entries: [{ id: 3, kind: "withdrawal", role: null, amount: -b.p_amount, order_no: null, reason: "طلب سحب", at: new Date().toISOString() }, ...ledger.entries] };
      return j(ledger);
    }
    if (u.pathname.endsWith("/commerce_my_order_events")) return j([{ status: "new", at: new Date(Date.now() - 60000).toISOString(), kind: "created" }, { status: "new", at: new Date().toISOString(), kind: "status" }]);
    if (u.pathname.endsWith("/commerce_quote_order")) { const it = JSON.parse(r.request().postData()).p_items; return j({ revision: "rev1", items_total: 50000, delivery_fee: 5000, total: 55000, items: it.map((i) => ({ name: "كريم مرطّب", qty: i.qty, unit_price: 50000, profit: i.profit })) }); }
    if (u.pathname.endsWith("/commerce_submit_order")) { submitted++; orders = [{ ...orders[0], id: "o2", order_no: 102, status: "new", customer_name: "سلمى", assignment_reason: "لا يوجد كابتن للمنطقة" }, ...orders]; return j("o2"); }
    return j({ message: "unexpected " + u.pathname }, 404);
  });
  const shot = (n) => page.screenshot({ path: path.join(out, n + ".png") });
  await page.goto("http://localhost:" + server.address().port + "/");
  await page.waitForSelector('input[aria-label="رقم الموبايل"]');
  // Self-registration: wrong code is refused by the server, the right one leads to the pending screen.
  await page.click('[aria-label="مسوّقة جديدة؟ أنشئي حساباً"]');
  await page.waitForSelector("text=إنشاء حساب مسوّقة");
  await page.click('[aria-label="إنشاء الحساب"]');
  await page.waitForSelector("text=اختاري محافظتك");
  await page.fill('input[aria-label="الاسم الكامل"]', "سلمى محمد");
  await page.fill('input[aria-label="رقم الموبايل"]', "0933000111");
  await page.getByRole("button", { name: "حلب", exact: true }).click();
  await page.fill('input[aria-label="كلمة المرور"]', "Secret-pass1");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "Secret-pass1");
  await page.fill('input[aria-label="كود الفريق"]', "wrong99");
  await page.click('[aria-label="إنشاء الحساب"]');
  await page.waitForSelector("text=كود الفريق غير صحيح");
  await page.waitForTimeout(300); await shot("00-register-error");
  await page.fill('input[aria-label="كود الفريق"]', "dam2026");
  membership = "pending";
  await page.click('[aria-label="إنشاء الحساب"]');
  await page.waitForSelector("text=بانتظار موافقة المشرفة");
  assert.deepEqual([registered.phone, registered.code, registered.province_id], ["0933000111", "DAM2026", "pr2"]);
  assert.match(registered.request, /^[0-9a-f-]{36}$/);
  await page.waitForTimeout(300); await shot("00-register-pending");
  await page.click('[aria-label="تسجيل الخروج"]');
  await page.waitForSelector('input[aria-label="رقم الموبايل"]');
  registered = null; membership = "approved";
  await page.fill('input[aria-label="رقم الموبايل"]', "٠٩١٢٣٤٥٦٧٨");
  await page.fill('input[aria-label="كلمة المرور"]', "bad");
  await page.click('[aria-label="دخول"]');
  await page.waitForSelector("text=رقم الموبايل أو كلمة المرور غير صحيحة");
  await shot("01-login-error");
  // Signed in with a temporary password from an administrator: a new password is required before anything else.
  mustChange = true;
  await page.fill('input[aria-label="كلمة المرور"]', "good");
  await page.click('[aria-label="دخول"]');
  await page.waitForSelector("text=اختاري كلمة مرور جديدة");
  await page.fill('input[aria-label="كلمة المرور الجديدة"]', "My-own-pass9");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "My-own-pass8");
  await page.click('[aria-label="حفظ ومتابعة"]');
  await page.waitForSelector("text=كلمتا المرور غير متطابقتين");
  await page.fill('input[aria-label="تأكيد كلمة المرور"]', "My-own-pass9");
  await page.waitForTimeout(200); await shot("01b-change-password");
  await page.click('[aria-label="حفظ ومتابعة"]');
  await page.waitForSelector("text=أهلاً ليلى");
  assert.equal(changedTo, "My-own-pass9");
  await shot("02-home");
  await page.click('[role=tab]:has-text("المنتجات")');
  await page.waitForSelector("text=كريم مرطّب");
  await page.waitForTimeout(700); await shot("03-products");
  await page.fill('input[aria-label="بحث"] >> nth=0', "شامبو");
  await page.waitForSelector("text=شامبو بالأعشاب");
  assert.equal(await page.locator("text=سيروم فيتامين سي").count(), 0);
  await page.fill('input[aria-label="بحث"] >> nth=0', "");
  await page.click('[aria-label^="كريم مرطّب"]');
  await page.waitForSelector("text=ربحك الكلي");
  await page.fill('input[aria-label="ربحك لكل قطعة (ل.س)"]', "9999");
  await page.click('[aria-label="أضيفي إلى السلة"]');
  await page.waitForSelector("text=ربح الحد الأعلى", { timeout: 1500 }).catch(() => {});
  await page.waitForTimeout(400); await shot("04-product-over-limit");
  await page.fill('input[aria-label="ربحك لكل قطعة (ل.س)"]', "5000");
  await page.click('[aria-label="أضيفي إلى السلة"]');
  await page.waitForSelector("text=متابعة إلى بيانات الطلب");
  await page.waitForTimeout(500); await shot("05-cart");
  await page.click('[aria-label="متابعة إلى بيانات الطلب"]');
  await page.fill('input[aria-label="اسم الزبون"]', "سلمى");
  await page.fill('input[aria-label="رقم موبايل الزبون"]', "0944000111");
  await page.click('[aria-label="التالي"]');
  await page.getByRole("button", { name: "دمشق", exact: true }).click(); await page.getByRole("button", { name: "المزة", exact: true }).click();
  await page.fill('textarea[aria-label="العنوان التفصيلي"], input[aria-label="العنوان التفصيلي"]', "شارع المزة بجانب الجامع");
  await page.click('[aria-label="مراجعة السعر وأجرة التوصيل"]');
  await page.waitForSelector("text=المطلوب من الزبون");
  await shot("06-review");
  await page.click('[aria-label="تأكيد وإرسال الطلب"]');
  await page.waitForSelector("text=استلم النظام طلبك");
  await page.waitForSelector("text=أُرسل الطلب");
  await page.waitForTimeout(500); await shot("07-order-sent");
  assert.equal(submitted, 1);
  await page.click('[role=tab]:has-text("حسابي")');
  await page.waitForSelector("text=أرباحي");
  await page.waitForSelector("text=الرصيد المتاح");
  await page.waitForSelector("text=تأخر تسليم العهدة");
  await page.fill('input[aria-label="المبلغ (ل.س)"]', "50");
  await page.click('[aria-label="إرسال طلب السحب"]');
  await page.waitForSelector("text=المبلغ أكبر من رصيدك المتاح");
  assert.equal(withdrawals.length, 0, "a withdrawal beyond the balance never leaves the phone");
  await page.fill('input[aria-label="المبلغ (ل.س)"]', "15");
  await page.click('[aria-label="إرسال طلب السحب"]');
  await page.waitForSelector("text=وصل طلب السحب للإدارة");
  assert.equal(withdrawals.length, 1); assert.equal(withdrawals[0].p_amount, 15); assert.match(withdrawals[0].p_id, /^[0-9a-f-]{36}$/);
  await page.waitForSelector("text=قيد السحب");
  await page.waitForTimeout(300);
  await shot("08-account");
  console.log("page errors:", errors.length ? errors : "none");
  await browser.close(); server.close();
  if (errors.length) process.exit(1);
});
