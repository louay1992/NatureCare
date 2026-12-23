// Production web build on loopback, with synthetic RPC and Auth data only.
// DEVICE=narrow tests a lost reply and refusal. DEVICE=desktop checks the supervisor refund.
const playwright = require(process.env.PLAYWRIGHT_PATH || "playwright");
const http = require("http");
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");

const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "shots/navigation");
fs.mkdirSync(out, { recursive: true });
const device = process.env.DEVICE || "android";
const engine = process.env.ENGINE || (device === "iphone" ? "webkit" : "chromium");
// The site's headers file is an argument, like the build: the workflow that runs this journey names it and lists it in
// its paths filter (.github/workflows/marketer-web-navigation.yml), and the checks that never run it do not read it.
if (!process.argv[4]) throw Error("usage: node tests/e2e/web-telecom.cjs <dist/marketer> <screenshots dir> <the site's netlify.toml>");
const toml = fs.readFileSync(path.resolve(process.argv[4]), "utf8");
const csp = toml.match(/Content-Security-Policy = "([^"]+)"/)[1];

const ORDER = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const PICKUP = "11111111-2222-4333-8444-555555555555";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const jwt = `${b64({ alg: "HS256" })}.${b64({ sub: "ba3e3cb9-7ff9-4bc6-958b-b902c88ae2ff", exp, role: "authenticated" })}.sig`;
const user = { id: "ba3e3cb9-7ff9-4bc6-958b-b902c88ae2ff", aud: "authenticated", role: "authenticated", email: "0912345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const img = "https://img.test/p.png";
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");
const product = (i, name, price, cat) => ({ id: "p" + i, name, category_id: cat, description: "وصف " + name, price, max_profit: 5000, max_order_qty: 20, media: [{ kind: "image", url: img }] });
const catalog = { categories: [{ id: "c1", name: "العناية بالبشرة" }, { id: "c2", name: "العناية بالشعر" }], provinces: [{ id: "pr1", name: "دمشق" }], areas: [{ id: "a1", name: "المزة", province_id: "pr1" }],
  products: [product(1, "كريم مرطّب", 45000, "c1"), product(2, "شامبو بالأعشاب الطبيعية للشعر الجاف والمتضرر", 30000, "c2"), product(3, "سيروم فيتامين سي", 80000, "c1")] };
const orders = [{ id: ORDER, order_no: 101, status: "new", customer_name: "ريم أحمد", customer_phone: "0933111222", customer_address: "المزة", created_at: new Date().toISOString(), delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] },
  // Older delivered orders, so the list scrolls (Back keeps its offset, below).
  ...Array.from({ length: 24 }, (_, k) => ({ id: `00000000-0000-4000-8000-0000000000${String(k + 10)}`, order_no: 80 - k, status: "delivered", customer_name: "سلمى الحسن",
    customer_phone: "0933111" + String(300 + k), customer_address: "المالكي", created_at: new Date(Date.now() - (k + 1) * 86400000).toISOString(), delivered_at: new Date(Date.now() - (k + 1) * 86400000).toISOString(),
    delivery_fee: 5000, total: 55000, assignment_reason: null, items: [{ name: "كريم مرطّب", qty: 1, unit_price: 50000, profit: 5000 }], adjustments: [] }))];
const statement = { telecom_available:true, balance: 120000, held: 20000, settings: { enabled: true, min: 100, note: "", fee: 5000 }, entries: [], withdrawals: [
  { id: PICKUP, request_no: 44, status: "pending", amount: 20000, fee: 5000, net: 15000, captain: "سامي", area: "المزة", area_id: "a1", recipient_name: "ريم", recipient_phone: "0933123456", revision: 0, requested_at: new Date().toISOString(), decided_at: null }] };
const activity = { notices: [{ id: "n1", kind: "order", title: "طلب 101", body: "تحديث من الكابتن", order_id: ORDER, created_at: new Date().toISOString(), read_at: null }], unread: 1, followups: [] };


let status="wait",row=null,count=0,refreshes=0;
const offers = ["syriatel","mtn","syriatel_cash","mtn_cash","syriatel_bill","mtn_bill"].flatMap((service,index)=>[10000,25000,50000,100000,200000].map((amount,j)=>({service,amount,price:Math.round(amount*1.1),expires_at:"2031-01-02T00:00:00Z",version:"11111111-2222-4333-8444-5555555555"+index+j})));
const bill = offers.find(t=>t.service==="mtn_bill"&&t.amount===50000);
if (device==="desktop") bill.price=54000;
function answer(u, method, body) {
  const name = u.pathname.split("/").pop();
  if (u.pathname.endsWith("/auth/v1/token")) return body.password === "good" ? { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user } : [{ error_description: "Invalid login credentials", error: "invalid_grant" }, 400];
  if (u.pathname.endsWith("/auth/v1/settings")) return { external: { google: false }, disable_signup: true };
  if (u.pathname.endsWith("/auth/v1/user")) return { ...user, identities: [] };
  if (u.pathname.endsWith("/auth/v1/logout")) return [null, 204];
  if (u.pathname.endsWith("/functions/v1/app-diagnostics")) return [{ accepted: true }, 202];

  if (name==="telecom_reserve"){
    count++;
    assert.equal(body.p_phone, "0933023456");
    row={request_id:body.p_request,transfer_no:1041,service:body.p_service,phone:"09••••3456",amount:body.p_amount,price:55000,balance_before:120000,balance_after:65000,provider_order_id:"0003232",transfer_ref:null,status,created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
    if(device==="narrow") return [{message:"timeout"},503]; return row;
  }
  if(name==="telecom_refresh_status"){
    assert.equal(body.p_request,row.request_id);
    refreshes++;
    return {...row,status:"wait"};
  }
  const rpc = {
    telecom_history_v2:row?["accept","reject","refunded","wait"].map((status,i)=>({...row,service:offers[i*5].service,status,transfer_no:1041-i,request_id:i?offers[i*5].version:row.request_id})):[],
    telecom_home_v2:{available:120000,held:0,tariffs:offers},
    telecom_status:row?{...row,status,transfer_ref:status==="accept"?"000094702":null}:null,

    ...(device==="desktop"?{supervisor_session: {state:"active",name:"ليلى حسن",teams:[{id:ORDER,name:"فريق الشام",join_code:"0230",margin:0,primary:true,active_members:20,pending_members:0,capacity:30,capacity_warn:5}]},}:{}),
    staff_password_changed: { must_change_password: false },
    staff_my_profile: { name: "ليلى حسن", role: device==="desktop"?"supervisor":"marketer", team: "فريق دمشق", membership: "approved", province: "دمشق", must_change_password: false },
    marketer_home_card_feed: [], app_brand_logo: null, marketer_live_orders: { as_of: new Date().toISOString(), orders: [] },
    marketer_home_preferences: { cards: [], goal: null }, marketer_order_edit_requests: [], marketer_activity: activity, marketer_read_notice: null,
    marketer_profit_preferences: {}, marketer_account: { id: "ba3e3cb9-7ff9-4bc6-958b-b902c88ae2ff", name: "ليلى حسن", phone: "0912345678", avatar_path: null },
    commerce_catalog: catalog, commerce_my_orders: orders, marketer_order_history: orders, commerce_my_order_events: [],
    marketer_order_followup: null, marketer_order_revisions: null, earnings_my_statement: statement,
    goals_home: { enabled: false }, team_challenges: { enabled: false }, marketer_register_provinces: [{ id: "pr1", name: "دمشق" }],
    marketer_google_signup_status: { available: false, eligible: false },
    // The personal shop is closed for this account: a restored personal-shop screen must not come back.
    personal_order_context: { enabled: false, held: 0, role: device==="desktop"?"supervisor":"marketer", offers: [] }, personal_order_access: { enabled: false, held: 0, role: device==="desktop"?"supervisor":"marketer", offers: [] },
  };
  if (name in rpc) return rpc[name];
  return [{ message: "not in this fixture: " + u.pathname }, 404];
}

const server = http.createServer((q, r) => {
  const url = decodeURIComponent(q.url.split("?")[0]);
  const file = url.startsWith("/marketer/") ? path.join(root, url.slice("/marketer/".length)) : path.join(root, "index.html");
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { r.writeHead(404); return r.end(); }
  const type = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".png": "image/png", ".ttf": "font/ttf", ".json": "application/json", ".webmanifest": "application/manifest+json" }[path.extname(file)] || "application/octet-stream";
  r.writeHead(200, { "content-type": type, "content-security-policy": csp });
  fs.createReadStream(file).pipe(r);
}).listen(Number(process.env.PORT || 0), "127.0.0.1", async () => {
  const base = "http://127.0.0.1:" + server.address().port;
  // Nothing may reach the real backend: the worker (web/sw.js, tests/e2e/web-pwa.cjs) is kept out, because once it
  // controls the page WebKit sends the page's requests through it past every route, and the browser's proxy refuses
  // every host but this machine.
  const browser = await playwright[engine].launch({ executablePath:process.env.NC_CHROMIUM||undefined, proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  const sizes = {
    android: { viewport: { width: 412, height: 915 }, isMobile: engine === "chromium", hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36" },
    iphone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== "firefox", userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" },
    narrow: { viewport: { width: 320, height: 640 }, hasTouch: true },
    desktop: { viewport: { width: 1280, height: 800 } },
  };
  const ctx = await browser.newContext({ ...sizes[device], deviceScaleFactor: 1, locale: "ar", serviceWorkers: "block" });
  // The install invitation (src/live/web/InstallInvite.tsx) opens by itself on a first visit; these journeys are about
  // other things, so it is marked as already installed (tests/e2e/web-pwa.cjs covers it).
  await ctx.addInitScript(() => { try { localStorage.setItem("naturecare-install-invite", JSON.stringify({ installed: true })); } catch { /* storage refused */ } });
  const page = await ctx.newPage();
  const errors = [];
  // WebKit reports the requests a navigation (page.goto) cuts short as "… due to access control checks"; the fake server
  // answers every request with CORS headers, so that message only ever means a request cut short by a navigation.
  page.on("pageerror", (e) => { if (!(engine === "webkit" && /due to access control checks/.test(e.message))) errors.push(e.message); });
  page.on("console", (m) => { if (m.type() === "error" && /BackHandler is not supported/.test(m.text())) errors.push(m.text()); });
  await page.route("https://img.test/**", (r) => r.fulfill({ body: png, contentType: "image/png" }));
  await page.route("https://kppfaheorfkpifihjcpw.supabase.co/**", async (r) => {
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const u = new URL(r.request().url());
    let body = {};
    try { body = JSON.parse(r.request().postData() || "{}"); } catch { /* not JSON */ }
    const result = answer(u, r.request().method(), body);
    const [data, status] = Array.isArray(result) && result.length === 2 && typeof result[1] === "number" ? result : [result, 200];
    return r.fulfill({ status, contentType: "application/json", body: status === 204 ? "" : JSON.stringify(data), headers });
  });
  const tag = `${device}-${engine}`;
  const shot = async (name) => { await page.waitForTimeout(450); await page.screenshot({ path: path.join(out, `${tag}-${name}.png`) }); console.log("capture:", name); };
  const tap = (locator) => (sizes[device].hasTouch ? locator.tap() : locator.click());
  // Home with nothing open (the welcome carousel's slides make the greeting text an unreliable marker on its own).
  const atHome = () => page.getByRole("tab", { name: "الرئيسية", exact: true, selected: true }).waitFor()
    .then(() => page.waitForFunction(() => !location.search && !document.querySelector('[role="dialog"]')));
  try {
    page.setDefaultTimeout(15000);
    page.on("pageerror",e=>console.log("ERROR",e.message))
    await page.goto(base + "/");
    await page.waitForSelector('input[aria-label="رقم الموبايل"]');

    await page.fill('input[aria-label="رقم الموبايل"]', "0912345678");
    await page.fill('input[aria-label="كلمة المرور"]', "good");
    await tap(page.locator('[aria-label="تسجيل الدخول"]'));
    await atHome();
    const btn=async name=>tap(page.getByRole("button",{name,exact:true}).last());
    await tap(page.getByRole("tab",{name:"حسابي",exact:true}));
    await btn("خدمات الاتصالات");
    await page.getByTestId("telecom-net-syriatel").waitFor();
    assert.equal(await page.getByRole("radio",{checked:true}).count(),0);
    const phone = page.getByTestId("telecom-phone");
    const service = kind => page.getByTestId("telecom-kind_" + kind);
    const amount = page.getByTestId("telecom-amount-25000");
    await page.getByText(/مزوّد الخدمة أولاً/).waitFor();
    for (const kind of ["credit", "bill", "cash"]) assert.ok(await service(kind).isDisabled());
    assert.ok(await phone.isDisabled());
    await tap(page.getByTestId("telecom-net-syriatel"));
    assert.ok(await service("bill").isEnabled());
    assert.ok(await phone.isDisabled());
    await tap(service("bill"));
    await page.getByText(/سيُسدّد المبلغ المختار/).first().waitFor();
    assert.ok(await phone.isEditable());
    assert.ok(await amount.isDisabled());
    await phone.fill("٠٩٣٣");
    assert.ok(await amount.isDisabled());
    const glow = page.getByTestId("telecom-phone-glow").locator(':scope > [aria-hidden="true"]');
    await page.waitForFunction(el => getComputedStyle(el).opacity === "1", await glow.elementHandle());
    await phone.fill("٠٩٣٣٠٢٣٤٥٦");
    await tap(amount);
    await page.waitForFunction(el => getComputedStyle(el).opacity === "0", await glow.elementHandle());
    assert.ok(await page.getByTestId("telecom-review").isEnabled());
    await phone.focus();
    await phone.fill("0933");
    assert.ok(await amount.isDisabled());
    assert.ok(await page.getByTestId("telecom-review").isDisabled());
    await phone.fill("٠٩٣٣٠٢٣٤٥٦");
    assert.ok(await page.getByTestId("telecom-review").isDisabled());
    await tap(amount);
    await tap(page.getByTestId("telecom-net-mtn"));
    assert.equal(await phone.inputValue(),"0933 023 456");
    assert.ok(await phone.isDisabled());
    assert.equal(await page.getByRole("radio",{checked:true}).count(),1);
    assert.ok(await page.getByTestId("telecom-review").isDisabled());
    await tap(service(device==="desktop" || device==="narrow" ? "bill" : "credit"));
    assert.ok(await phone.isEditable());
    assert.ok(await page.getByTestId("telecom-review").isDisabled());
    if (device==="android") {
      await tap(page.getByTestId("telecom-amount-200000"));
      await page.getByText(/ينقصك/).waitFor();
      assert.equal(await page.getByTestId("telecom-review").isDisabled(),true);
      await shot("11");
    }
    await tap(page.getByTestId("telecom-amount-50000"));
    const bounds=await page.getByTestId("telecom-phone").boundingBox();
    assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=sizes[device].viewport.width);
    await shot("01");
    await tap(page.getByTestId("telecom-review"));
    await page.getByText("فرق السعر",{exact:true}).waitFor();
    const number=page.getByText("0933 023 456");
    await number.waitFor();
    assert.equal(await number.evaluate(el=>getComputedStyle(el).direction),"ltr");
    await shot("02");
    await btn("تعديل البيانات");
    await tap(page.getByTestId("telecom-review"));
    await page.getByTestId("telecom-confirm").waitFor();
    if (device==="desktop") {
      assert.match(await page.getByTestId("telecom-confirm").innerText(),/54,000/);
      bill.price=55000;
      bill.version="11111111-2222-4333-8444-555555555589";
      await tap(page.getByTestId("telecom-confirm"));
      await page.getByTestId("telecom-reprice").waitFor();
      assert.equal(count,0);
      assert.equal(await page.getByTestId("telecom-confirm").count(),0);
      await shot("10");
      await tap(page.getByTestId("telecom-reprice"));
      await page.getByTestId("telecom-confirm").waitFor();
      assert.equal(count,0);
    }
    assert.match(await page.getByTestId("telecom-confirm").innerText(),/55,000/);
    await shot("03");
    await tap(page.getByTestId("telecom-confirm"));
    if(device==="narrow"){
      await page.getByText("التحويل قيد التحقق").waitFor(); await shot("09"); await btn("تحقّق من الحالة");
    }
    await page.getByText("بانتظار التأكيد").waitFor();
    await shot("04");
    if(device==="narrow"){
      status="reject";
      await btn("تحديث الحالة"); await page.getByText("عملية مرفوضة").waitFor(); await shot("08");
      assert.equal(refreshes,1);
      await page.getByText(/تعذّر تسديد الفاتورة.*اختاري رصيد MTN/).waitFor();
      assert.equal(row.service,"mtn_bill");
      assert.equal(count,1);
      assert.deepEqual(errors,[]);
      return;
    }
    status="accept";
    // The confirmation must replace the provisional receipt automatically.
    await page.getByText(/تمّ (تسديد الفاتورة|شحن الرصيد)/).waitFor({timeout:4500});
    assert.equal(refreshes,0);
    await shot("05");
    if(device==="desktop"){
      status="refunded";
      await btn("تحديث الحالة");
      await page.getByText("عملية مستردّة").waitFor();
      await shot("07");
    }
    await btn("سجل العمليات");
    await page.getByText("مستردّة").first().waitFor();
    await shot("06");
    await btn("قيد المتابعة");
    await page.getByText("معلّقة",{exact:true}).waitFor();
    assert.equal(await page.getByText("مستردّة",{exact:true}).count(),1); // filter only
    assert.equal(await page.getByText(/#1041/).count(),0);
    assert.equal(count,1);
    assert.deepEqual(errors,[]);
  }catch(e){console.log(e,errors,(await page.locator("body").innerText()).slice(-680)); await shot("error"); process.exitCode=1}
  finally{ await browser.close(); server.close(); }
});
