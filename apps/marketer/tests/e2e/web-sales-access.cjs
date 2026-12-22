// Run from apps/marketer after the web export. All browser requests are intercepted.
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");
const root = path.resolve(process.argv[2] || "../../dist/marketer");
const out = path.resolve(process.argv[3] || "out/web-sales-access");
fs.mkdirSync(out, { recursive: true });
const aiSystem = process.argv.includes("--ai-system");
const base = aiSystem ? "https://web.nature-care.net" : "https://naturecare.test";
const pricingOnly = process.argv.includes("--gallery-pricing");
const api = new URL(JSON.parse(fs.readFileSync(path.join(root, "build.json"), "utf8")).backend).origin;
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const user = { id: "buyer1", email: "0932345678@sales.naturecare.local", app_metadata: {}, user_metadata: {}, aud: "authenticated", role: "authenticated" };
const token = encode({ alg: "HS256" }) + "." + encode({ sub: user.id, session_id: "sale1", role: user.role, exp }) + ".sig";
const session = { user, access_token: token, refresh_token: "r1", token_type: "bearer", expires_at: exp, expires_in: 3600 };
const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const width = Number(process.env.VIEWPORT_WIDTH || 390);
const height = width === 320 ? 640 : width === 390 ? 844 : 850;

async function journey(browser, kind, existing = false) {
  const page = await browser.newPage({ viewport: { width, height }, locale: "ar", serviceWorkers: "block",
    isMobile: width < 600, hasTouch: width < 600, reducedMotion: width === 320 ? "reduce" : "no-preference" });
  page.setDefaultTimeout(16000);
  const errors = [], sent = [], starts = [], catalogs = [];
  let approved = false, rejected = false, planReads = 0;
  const aiActions = [];
  let rosterReads = 0;
  page.on("pageerror", e => errors.push(e.message));
  const shot = name => page.screenshot({ path: path.join(out, width + "-" + kind + "-" + name + ".png") });
  const button = name => page.getByRole("button", { name, exact: true });
  const input = label => page.locator('input[aria-label="' + label + '"]');
  const id = key => page.getByTestId(key);
  await page.route("**/*", async r => {
    const req = r.request(), url = new URL(req.url()), p = url.pathname;
    if (url.origin === base && !(aiSystem && p === "/api/nature-ai-chat")) {
      const file = path.resolve(root, p.startsWith("/marketer/") ? p.slice(10) : "index.html");
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return r.fulfill({ status: 404 });
      return r.fulfill({ path: file });
    }
    if (url.origin !== api && !(aiSystem && url.origin === base && p === "/api/nature-ai-chat")) return r.abort();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers });
    const answer = (json, status = 200) => r.fulfill({ json, status, headers });
    const body = req.postData() ? req.postDataJSON() : {};
    if (aiSystem && (p.endsWith("/nature-ai") || p === "/api/nature-ai-chat")) {
      aiActions.push(body.action);
      const plan = kind === "supervisor" ? "warda" : "zahra";
      if (body.action === "workspace") return answer({ok:true,privateAccess:!process.argv.includes("--outside-trial"),role:kind,teamId:"t1",storeId:user.id,plan});
      if (body.action === "eligibility") return answer({ok:true,eligible:true,sales:true,consent:true,plan,conversation:true});
      if (body.action === "balance") return answer({ok:true,remaining:12,allowance:20,renewsAt:new Date(Date.now()+3600000).toISOString(),costs:{"sale.prepare":2}});
      if (body.action === "desk") return answer({ok:true,version:1,tone:null,articles:[],routes:Object.fromEntries(["orders","practice","sales","account"].map(g=>[g,{provider:"local",limit:3,timeout:15}]))});
      if (body.action === "orderReview") {
        assert.deepEqual(Object.keys(body).sort(),["action","days","scope"]);
        const at=new Date().toISOString();
        return answer({ok:true,report:{at,from:at,days:body.days,total:1,previous:4,counts:{no_answer:1},
          highlights:[{id:"mine",order_no:101,status:"no_answer",created_at:at,reason:"contact"}]}});
      }
      if (body.action === "conversation") {
        assert.doesNotMatch(JSON.stringify(body.question),/مسوق|فريق|رصيد|طلباتي/);
        return answer({ok:true,direction:{intent:"coach",keywords:"",pick:0,copy:"اسألي الزبونة شو بتفضّل وبعدين اقترحي خيار مناسب."}});
      }
      return answer({ok:false,code:"forbidden"});
    }
    if (aiSystem && p.endsWith("/nature_ai_orders")) return answer([{id:"mine",order_no:101,status:"delivered",created_at:new Date(Date.now()-86400000).toISOString(),delivered_at:new Date().toISOString()}]);
    if (p === "/auth/v1/settings") {
      await new Promise(resolve => setTimeout(resolve, 1700));
      return answer({ external: { google: true }, disable_signup: true });
    }
    if (p === "/auth/v1/token") return answer(session);
    if (p === "/auth/v1/user") return answer(user);
    if (p.endsWith("/marketer_register_provinces")) return answer([{ id: "pr", name: "دمشق" }]);
    if (p.endsWith("/marketer_google_signup_status")) return answer({ available: true, eligible: true });
    if (p.endsWith("/marketer-register")) {
      if (body.check === "code") return answer(body.code === "M1234567"
        ? { ok: true, holder_label: "مديرة المبيعات", holder_name: "نور", line: "دمشق" }
        : { ok: false, error: "كود غير صالح" });
      sent.push(body);
      return answer({ created: true });
    }
    if (p.endsWith("/marketer-otp")) {
      if (body.action === "start") {
        starts.push(body.purpose);
        return answer({ challenge: "reg", phone: "09•• ••• 678", channel: "sms", expires_in: 300, resend_in: 30 });
      }
      if (body.action === "verify") return answer({ verified: true, ticket: "a".repeat(64) });
      return answer({ claimed: true });
    }
    if (p.endsWith("/marketer_session_check")) return answer({ otp_required: false });
    if (p.endsWith("/staff_my_profile")) return answer({ name: "ليلى حسن", role: kind, team: "فريق دمشق",
      membership: kind === "supervisor" ? null : approved ? "approved" : "pending", province: "دمشق" });
    if (p.endsWith("/supervisor_session")) { rosterReads++; return answer(approved ? { state: "active", name: "ليلى حسن", teams: [
      { id: "t1", primary: true, name: "فريق دمشق", pending_members: 0, active_members: aiSystem ? 17 : 0, join_code: "001234", margin: 0, capacity: 100, capacity_warn: 80 }] }
      : { state: rejected ? "rejected" : "pending", application: { reason: "راجعي اسم الفريق", team_name: "فريق دمشق", created_at: new Date().toISOString() } }); }
    if (p.endsWith("/commerce_catalog") || p.endsWith("/supervisor_storefront_catalog")) {
      catalogs.push(p.split("/").pop());
      const products=existing?Array.from({length:5200},(_,i)=>({
        id:"sku"+i, category_id:i%2?"hair":"skin", name:i?"قطعة "+i:"سيروم فيتامين سي",
        price:i?300+i:1500, max_profit:1000, description:"", media:[], max_order_qty:3,
      })):[];
      return answer({...(aiSystem?{team_id:"t1",team:"فريق دمشق"}:{}),categories:[{id:"skin",name:"البشرة"},{id:"hair",name:"الشعر"}],products,provinces:[],areas:[]});
    }
    if (p.endsWith("/marketer_availability_catalogue")) return answer({ checked_at:new Date().toISOString(),products:{},multi_provinces:[] });
    if (p.endsWith("/marketer_profit_preferences")) return answer({});
    if (p.endsWith("/seller_pricing_workspace")) {
      planReads++;
      const plans = gains => gains.map((gain,i)=>({name:["البيع السريع","متوازن","تنشيط البيع"][i],limits:[1000,2000],values:[gain+1,gain,gain-1]}));
      return answer({prefs:{sku2:[0,true,"1"],sku3:[200,false,"1"]}, guidance:{revision:1,enabled:false,bands:[],skip:[],open:[],categories:[]},
        book:{revision:3,percent:plans([7,11,9]),amount:plans([100,180,140])}});
    }
    if (p.endsWith("/marketer_account")) return answer({ id: user.id, name: "ليلى حسن", phone: "0932345678" });
    if (p.endsWith("/marketer_activity")) return answer({ notices: [], unread: 0, followups: [] });
    if (/\/(marketer_home_card_feed|marketer_order_history|commerce_my_orders|marketer_live_orders|marketer_scheduled_cards|marketer_order_edit_requests)$/.test(p)) return answer([]);
    return answer({}, 404);
  });
  try {
    await page.goto(base + (kind === "marketer" ? "/?role=supervisor" : "/?role=marketer"));
    if (existing) {
      approved = true;
      assert.equal(await id("register-supervisor").count(), 0);
      await input("رقم الموبايل").fill("0932345678");
      await input("كلمة المرور").fill("Which-97452");
      await button("تسجيل الدخول").click();
      await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();
      if (kind === "supervisor") await id("supervisor-team-entry").waitFor();
      assert.equal(await id("supervisor-team-entry").count(), kind === "supervisor" ? 1 : 0);
      assert.deepEqual(sent, []);
      assert.equal(planReads,0);
      await page.getByRole("tab",{name:"المنتجات",exact:true}).click();
      if (aiSystem) {
        await require("./products-entry.cjs").openAllProducts(page);
        await page.getByRole("button",{name:/سيروم فيتامين سي/}).first().click();
        if (process.argv.includes("--outside-trial")) {
          await assert.doesNotReject(async () => {
            const until = Date.now() + 10000;
            while (!aiActions.includes("workspace") && Date.now() < until) await page.waitForTimeout(50);
            await page.waitForLoadState("networkidle");
          });
          assert.deepEqual(aiActions, ["workspace"]);
          assert.equal(await id("nature-ai-open").count(),0);
          assert.deepEqual(errors,[]);
          console.log("PASS private trial hidden",width,kind);
          return;
        }
        await id("nature-ai-open").click();
        await id("nature-ai-chat").waitFor();
        const ask = async (q, expected) => { await id("nature-ai-chat").fill(q); await id("nature-ai-send").click(); await page.getByText(expected).first().waitFor(); await page.waitForFunction(()=>document.querySelector('[data-testid="nature-ai-chat"]')?.value==="" && !document.querySelector('[data-testid="nature-ai-chat"]')?.readOnly); };
        await shot("welcome");
        if (process.argv.includes("--writing-memory")) {
          const memory = button("ذاكرة الكتابة وتفضيلاتي");
          const back = button("رجوع للمحادثة");
          const draft = page.getByLabel("بوست جاهز للنسخ", { exact: true }).last();
          const prompt = "اكتبيلي بوست عن سيروم فيتامين سي";
          await page.getByText("وضع محلي · فعّلي الذكاء الاصطناعي", { exact: true }).click();
          await button("موافقة لهالمحادثة").click();
          await id("nature-ai-chat").fill("تذكري إني بحب البوستات قصيرة وبدون إيموجي");
          await id("nature-ai-send").click();
          await page.getByText(/هالتعديل بانتظار موافقتك/).waitFor();
          await shot("writing-proposal");
          await back.click();
          await memory.click();
          await page.getByText(/ما في تفضيلات محادثة محفوظة/).waitFor();
          await button("نصوص قصيرة").click();
          await button("بلا إيموجي").click();
          await button("بوافق، احفظي اختياري").click();
          await page.getByText(/اختيارك المحفوظ/).waitFor();
          await shot("writing-saved");
          await back.click();
          assert.ok(!aiActions.includes("conversation"));
          await button("محادثة جديدة").click();
          await ask(prompt, /بوست جاهز للنسخ/);
          const brief = await draft.inputValue();
          assert.doesNotMatch(brief, /\p{Extended_Pictographic}/u);
          await memory.click();
          await button("انسي تفضيلات المحادثة").click();
          await button("نعم، امسحيها").click();
          await page.getByText(/ما في تفضيلات محادثة محفوظة/).waitFor();
          await back.click();
          await button("محادثة جديدة").click();
          await ask(prompt, /بوست جاهز للنسخ/);
          const standard = await draft.inputValue();
          assert.match(standard, /\p{Extended_Pictographic}/u);
          assert.ok(standard.length > brief.length);
          assert.deepEqual(errors, []);
          console.log("PASS local writing consent, reset and deletion", width, kind);
          return;
        }
        const reads = rosterReads;
        await ask("كم مسوقة عندي؟", kind === "supervisor" ? /عندك 17 مسوّقة مقبولة/ : /عدد المسوّقات وبيانات الفريق متاحة للمشرفة فقط/);
        assert.equal(rosterReads-reads,kind === "supervisor" ? 1 : 0);
        assert.ok(!aiActions.includes("conversation"));
        await ask("كم طلب مسلّم اليوم؟",/1 طلب مسلّم/);
        assert.ok(!aiActions.includes("conversation"));
        await page.getByText("وضع محلي · فعّلي الذكاء الاصطناعي",{exact:true}).click();
        await button("موافقة لهالمحادثة").click();
        await ask("كيف حسّن أسلوب البيع؟",/اسألي الزبونة شو بتفضّل/);
        assert.equal(aiActions.filter(x=>x==="conversation").length,1);
        await ask("كم مسوقة عندي؟", kind === "supervisor" ? /عندك 17 مسوّقة مقبولة/ : /عدد المسوّقات وبيانات الفريق متاحة للمشرفة فقط/);
        assert.equal(aiActions.filter(x=>x==="conversation").length,1);
        assert.deepEqual(errors,[]);
        await shot("ai-system");
        await ask("دوري بالنظام عن التسعير",/ما لقيت مقال معتمد/);
        assert.equal(aiActions.filter(x=>x==="conversation").length,1);
        await ask("راجعي طلباتي السابقة",/عندك 1 طلب مسجّل/);
        await ask("راجعيهن انت وعطيني تفاصيل سريعة عنهم",/ما وصل ردّ من الزبونة/);
        await page.waitForFunction(()=>document.querySelectorAll('[aria-label^="سجل طلب"]').length===1);
        await page.getByText("قارنيهن بالفترة السابقة",{exact:true}).last().scrollIntoViewIfNeeded();
        await shot("orders");
        await ask("قارنيهن بالفترة السابقة",/كان عندك 4 طلب/);
        await ask("ساعديني اضبط ربحي باحسن طريقة",/معاينة فقط/);
        await ask("ضبط ربح المنتجات",/الربح المقترح/);
        assert.equal(planReads,2);
        assert.equal(aiActions.filter(x=>x==="conversation").length,1);
        assert.equal(aiActions.filter(x=>x==="orderReview").length,3);
        assert.deepEqual(errors,[]);
        await page.getByText("زيادة الربح",{exact:true}).last().waitFor();
        await shot("plans");
        await ask("افتحي محادثة جديدة",/وضع محلي · فعّلي الذكاء الاصطناعي/);
        assert.equal(await page.getByText("ضبط ربح المنتجات",{exact:true}).count(),0);
        assert.equal(aiActions.filter(x=>x==="conversation").length,1);
        await ask("ساعديني أضبط ربحي",/الربح المقترح/);
        await button("راجعي الخطة قبل الحفظ").click();
        await id("personal-review").waitFor();
        await page.getByText(/معاينة بالأسعار الحالية/).first().waitFor();
        assert.equal(planReads,4);
        assert.deepEqual(errors,[]);
        await shot("handoff");
        console.log("PASS verified system questions, separate consent and model isolation",kind);
        return;
      }
      await id("customer-help").click();
      const cards=page.locator('[data-testid^="pricing-card-"]');
      await id("method-percent").waitFor();
      assert.equal(await cards.count(),0);
      const snap=async name=>{if(pricingOnly){await page.waitForTimeout(420);await shot(name)}};
      await snap("methods");
      await id("pricing-assist").click();
      await id("goal-3").click();
      await id("reverse-input").fill("٣٠٠");
      await id("accept-advice").waitFor();
      await snap("reverse");
      await button("رجوع").click();
      await id("method-percent").click();
      await id("comparison-product").click();
      await input("بحث في منتجات المقارنة").fill("سيروم");
      await page.getByRole("button",{name:/سيروم فيتامين/}).first().click();
      assert.match(await id("pricing-plan-1").innerText(),/165/);
      assert.equal(await cards.count(),0);
      await snap("plans");
      await id("pricing-plan-2").click();
      assert.match(await id("pricing-plan-1").innerText(),/165/);
      await button("رجوع").click();
      await id("method-amount").click();
      await id("custom-plan").click();
      await id("values-0").waitFor();
      await snap("editor");
      await button("رجوع").click();
      await id("preview-prices").click();
      await id("pricing-card-sku0").waitFor();
      const firstWindow=await cards.count();
      assert.ok(firstWindow > 0 && firstWindow < 100, "the 5200-unit gallery is virtualized");
      assert.match(await id("pricing-card-sku0").innerText(),/1,680/);
      await snap("gallery");
      await id("scope-categories").click();
      await id("category-hair").click();
      await id("category-skin").click();
      await id("scope-items").click();
      await id("select-sku0").click();
      await id("pricing-filter").click();
      await id("filter-hair").click();
      assert.match(await id("personal-review").innerText(),/1/);
      await button("إظهار المحدّد").click();
      await id("pricing-card-sku0").waitFor();
      assert.equal(await cards.count(),1);
      await id("personal-review").click();
      await id("personal-save").waitFor();
      await snap("review");
      await button("الوضع الليلي").click();
      await snap("night");
      assert.equal(planReads,1);
      await button("إغلاق التسعير").click();
      await id("customer-saved").click();
      await id("select-results").click();
      await id("saved-free").click();
      assert.match(await id("personal-save").innerText(),/فك تثبيت 1/);
      await button("رجوع").click();
      await id("saved-plan").click();
      await id("method-percent").click();
      await id("preview-prices").click();
      await id("personal-review").click();
      await id("review-pins").click();
      await id("select-results").click();
      await id("permit-pins").click();
      assert.match(await id("personal-save").innerText(),/تسعير 2/);
      assert.equal(planReads,2);
      assert.deepEqual([...new Set(catalogs)], [kind === "supervisor" ? "supervisor_storefront_catalog" : "commerce_catalog"]);
      assert.deepEqual(errors, []);
      console.log("PASS",width,"existing",kind,"mounted",firstWindow,"of 5200");
      return;
    }
    const create = button("إنشاء حساب جديد");
    await create.waitFor();
    await page.keyboard.press("Tab"); // the visitor has begun to use the form
    await page.waitForTimeout(500);
    const start = await create.boundingBox();
    await page.waitForTimeout(1450);
    const end = await create.boundingBox();
    assert.ok(Math.abs(start.y - end.y) < 2, "Google must not move registration");
    await shot("login");
    await create.click();
    await id("register-marketer").waitFor();
    await page.waitForTimeout(600);
    assert.equal(await id("register-marketer").getAttribute("aria-checked"), "true");
    await shot("register");
    await input("الاسم الكامل").fill("ليلى حسن");
    await input("رقم الموبايل").fill("٠٩٣٢٣٤٥٦٧٨");
    await page.waitForTimeout(500);
    await button("المحافظة").click();
    await button("دمشق").click();
    await input("كود الفريق").fill("DAM2026");
    await id("register-supervisor").click();
    await page.waitForTimeout(500);
    assert.equal(await input("كود مديرة المبيعات").inputValue(), "");
    assert.equal(await input("الاسم الكامل").inputValue(), "ليلى حسن");
    assert.equal(await button("إنشاء الحساب والمتابعة إلى Google").count(), 0);
    await id("register-supervisor").evaluate(e => e.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(300);
    await shot("switch");
    await input("اسم فريقكِ الأول").fill("فريق دمشق");
    await input("كود انضمام الفريق").fill("٠٠١٢٣٤");
    await input("كود مديرة المبيعات").fill("M7654321");
    await page.getByText("كود غير صالح").waitFor();
    await input("كلمة مرور NatureCare").fill("Which-97452");
    await input("تأكيد كلمة المرور").fill("Which-97452");
    await button("إنشاء الحساب").click();
    assert.deepEqual(starts, []);
    assert.equal(await id("install-later").count(), 0);
    await input("كود مديرة المبيعات").fill("m١٢٣٤٥٦٧");
    await page.getByText(/مديرة المبيعات.*نور/).waitFor();
    await page.reload();
    await page.getByText(/مديرة المبيعات.*نور/).waitFor();
    assert.equal(await input("كلمة مرور NatureCare").inputValue(), "");
    assert.equal(await input("اسم فريقكِ الأول").inputValue(), "فريق دمشق");
    if (kind === "marketer") {
      await id("register-marketer").click();
      assert.equal(await input("كود الفريق").inputValue(), "");
      await input("كود الفريق").fill("DAM2026");
    }
    await input("كلمة مرور NatureCare").fill("Which-97452");
    await input("تأكيد كلمة المرور").fill("Which-97452");
    await button("إنشاء الحساب").click();
    await id("otp-field-input").waitFor();
    assert.deepEqual(starts, ["register"]);
    assert.equal(sent.length, 0);
    await id("otp-field-input").fill("123456");
    await button("إنشاء الحساب").click();
    if (kind === "supervisor") await id("supervisor-waiting").waitFor();
    else await page.getByText("بانتظار موافقة المشرفة", { exact: true }).waitFor();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].phone, "0932345678");
    assert.equal(sent[0].otp_ticket, "a".repeat(64));
    assert.deepEqual([sent[0].kind, sent[0].code, sent[0].team_name, sent[0].team_code], kind === "supervisor"
      ? ["supervisor", "M1234567", "فريق دمشق", "001234"] : [undefined, "DAM2026", undefined, undefined]);
    assert.deepEqual(catalogs, []);
    await page.waitForTimeout(600);
    await shot("pending");
    if (kind === "supervisor") {
      rejected = true;
      await id("waiting-refresh").click();
      await page.getByText("راجعي اسم الفريق").waitFor();
      assert.deepEqual(catalogs, []);
    }
    approved = true;
    const catalogLoaded = page.waitForRequest(r => r.method() === "POST" && r.url().endsWith("_catalog"));
    if (kind === "supervisor") await id("waiting-refresh").click();
    else await page.reload();
    await catalogLoaded;
    if (kind === "supervisor") await id("supervisor-team-entry").waitFor();
    await page.getByRole("tab", { name: "حسابي", exact: true }).waitFor();
    assert.equal(await id("supervisor-team-entry").count(), kind === "supervisor" ? 1 : 0);
    assert.deepEqual([...new Set(catalogs)], [kind === "supervisor" ? "supervisor_storefront_catalog" : "commerce_catalog"]);
    if (kind === "supervisor") {
      await id("supervisor-team-entry").click();
      await id("supervisor-greeting").waitFor();
      await id("supervisor-team-close").click();
    }
    assert.deepEqual(errors, []);
    console.log("PASS", width, kind);
  } catch (e) {
    await shot("failure").catch(() => {});
    console.error((await page.locator("body").innerText().catch(() => "")).slice(0, 750), errors);
    throw e;
  } finally { await page.close(); }
}
(async () => {
  const browser = await chromium.launch({ args: ["--disable-gpu", "--disable-dev-shm-usage"], executablePath: process.env.CHROMIUM_PATH || undefined,
    proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
  try {
    for (const kind of ["supervisor", "marketer"]) {
      await journey(browser, kind, true);
      if (!pricingOnly && !aiSystem) await journey(browser, kind);
    }
  }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
