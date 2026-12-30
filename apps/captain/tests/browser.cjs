/* All auth/database endpoints are local fixtures: never access a real account. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const { watchGrounds } = require("./grounds.cjs");
const { watchLetters } = require("./letters.cjs");
// A quick action past the first three folds behind «المزيد» unless it has waiting work (8 December 2026): open the fold
// when the action is not on screen.
async function unfoldQuick(page, id) {
  const el = page.getByTestId(id);
  const more = page.getByTestId("quick-actions-more");
  if (!(await el.count()) && (await more.count()) && (await more.getAttribute("aria-expanded")) !== "true") await more.click();
  return el;
}

(async () => {
  const dist = path.resolve(__dirname, process.env.CAPTAIN_TEST_WEB_DIR || "../dist/web"),
    out = path.resolve(__dirname, "../test-results");
  await fs.mkdir(out, { recursive: true });
  const server = http.createServer(async (req, res) => {
    try {
      const file = path.join(
        dist,
        new URL(req.url, "http://localhost").pathname,
      );
      if (!file.startsWith(dist + path.sep)) throw Error("path");
      const f = path.extname(file) ? file : path.join(dist, "index.html");
      res.setHeader(
        "content-type",
        f.endsWith(".js")
          ? "application/javascript"
          : f.endsWith(".png")
            ? "image/png"
            : "text/html",
      );
      res.end(await fs.readFile(f));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium
    .launch({
      headless: true,
      args: JSON.parse(process.env.PLAYWRIGHT_CHROMIUM_ARGS_JSON || "[]"),
      ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
    })
    .catch((error) => {
      server.close();
      throw error;
    });
  const errors = [],
    calls = [];
  const exchange = process.env.CAPTAIN_EXCHANGE_ONLY ? require("./exchange-journey.cjs")() : null;
  const ringing = process.env.CAPTAIN_RING_ONLY === "1" ? require("./ring-journey.cjs").fixture() : null;
  const invoices=[{
    id:"from-office",invoice_no:81,reference:"ADM-81",warehouse_name:"المزة",source:"مورد الإدارة",
    received_on:"2026-11-29",status:"approved",lines:1,decision_note:"",submitted_by_admin:true,
    items:[{product_id:"p2",name:"منتج الإدارة",qty:3}],
  }];
  const transfer = {
    id:"transfer-42",transfer_no:42,source_name:"المستودع الرئيسي",destination_name:"المزة",captain_name:"محمد التجريبي",
    status:"in_transit",shipping_reference:"SHIP-42",revision:3,note:"",dispatched_by:"الإدارة",
    dispatched_at:new Date().toISOString(),events:[],
    items:[{product_id:"p1",name:"مجموعة العناية اليومية",shipped:100,remaining:100,received:0,damaged:0,missing:0,excess:0,returned:0,written_off:0}],
  };
  for (let n = 2; n <= 30; n++) {
    transfer.items.push({ ...transfer.items[0], product_id: "p" + n, name: "صنف العناية رقم " + n, shipped: 10, remaining: 10 });
  }
  // NatureCare Plus rewards assigned to this captain: two ready (one the console edits while he confirms, one whose
  // answer is lost after the server recorded it), one still being prepared, one moved to another captain.
  const daysAgo=(n)=>new Date(Date.now()-n*86400000).toISOString();
  const clubTasks=[
    {claim_id:"club-claim",request_no:900,revision:2,stage:"with_captain",reward_name:"مجموعة العناية",recipient_name:"ليلى حسن",phone:"0933123456",address:"المزة، بجانب الحديقة",
      product_id:"p1",delivery_method:"تسليم باليد في عنوان المسوّقة",terms:"تُسلّم مرة واحدة ولا تُستبدل نقداً.",updated_at:daysAgo(0.1),
      events:[{stage:"pending",at:daysAgo(3)},{stage:"preparing",at:daysAgo(2)},{stage:"with_captain",at:daysAgo(0.1)}]},
    {claim_id:"club-prep",request_no:901,revision:1,stage:"preparing",reward_name:"حقيبة NatureCare",recipient_name:"سلمى خليل",phone:"0933000001",address:"كفرسوسة",updated_at:daysAgo(0.5),events:[]},
    {claim_id:"club-moved",request_no:902,revision:1,stage:"with_captain",reward_name:"بطاقة هدية",recipient_name:"هبة عمر",phone:"0933000002",address:"المالكي",updated_at:daysAgo(0.3),events:[]},
    {claim_id:"club-lost",request_no:903,revision:4,stage:"with_captain",reward_name:"زيت الأرغان",recipient_name:"رنا يوسف",phone:"0933000003",address:"الميدان",product_id:"p3",updated_at:daysAgo(0.2),events:[]},
  ];
  let clubDeliveries=0,clubStale=true,clubDown=false;
  const committedReceipts=new Set();
  let loseReceiptResponse=true;
  const confirmationOnly = process.env.CAPTAIN_CONFIRMATION_ONLY === "1";
  let quickCountEnabled = true, expressShift = null, peerTransfer = null;
  const telecomOnly = process.env.CAPTAIN_TELECOM_ONLY === "1";
  const telecomOwner = "fa112233-0000-4444-8111-000000000001";
  const telecomVersion = "fa112233-0000-4444-8111-000000000002";
  let telecomRow=null;
  let owner = "u1",
    staffProvince = "حلب",
    allowed = true,
    networkDown = false,
    sessionCutoff = false,
    finishRenewal = null,
    rejectStatus = false,
    orderReadBarrier = null,
    deliveryResponseBarrier = null;
  let renewalStarted;
  const renewing = new Promise((resolve) => {
    renewalStarted = resolve;
  });
  let readNotifications = [];
  const appReports = [];
  // Optional operations may be unavailable even while revision-checked delivery is live.
  let ops34 = null;
  // Door delivery and Sham Cash (20261202150000): off (not found) until its part of the journey.
  let payments = null;
  // Investment wallet deposits the captain collects in cash (20261204100000, contract section 4): off (not found)
  // until their part of the journey, so everything before and after runs as on a server without the section.
  let invest = null;
  const ops34Names = /\/rpc\/(captain_operations|captain_pickups|captain_account_overview|captain_custody_log|captain_custody_entry|captain_issue_statement|captain_set_call_reminder|captain_cancel_followup|captain_snooze_followup|captain_postpone_order|captain_resume_order|captain_followup_outcome|captain_order_revisions|captain_ack_revision|captain_deliver_order|captain_request_decision|captain_seen_decision|captain_round_preview|captain_close_round|captain_rounds|captain_round|captain_save_settings)$/;
  const now = () => new Date().toISOString(),
    id = "00000000-0000-0000-0000-000000000001";
  const base = {
    id,
    content_revision: 1,
    order_no: 1234,
    captain_id: "captain1",
    status: "assigned",
    customer_name: "أحمد محمد",
    customer_phone: "0944123456",
    customer_address: "دمشق، المزة، بجانب المركز التجاري",
    governorate: "دمشق",
    total: 65000,
    items_total: 60000,
    delivery_fee: 5000,
    created_at: now(),
    status_at: now(),
    note: "يرجى الاتصال قبل الوصول",
    order_items: [
      {
        id: "i1",
        product_id: "p1",
        qty: 2,
        unit_price: 30000,
        list_price: 25000,
        products: { name: "مجموعة العناية اليومية" },
      },
    ],
  };
  let orders = [
    ...(exchange ? [{ ...base, id: "00000000-0000-4000-8000-000000000075", order_no: 1275, status: "delivered", delivered_at: now(), delivery_fee: 1250000.50 }] : []),
    base,
    {
      ...base,
      id: "00000000-0000-0000-0000-000000000002",
      order_no: 1235,
      status: "in_delivery",
      customer_name: "سارة أحمد",
      order_items: [{ ...base.order_items[0], id: "i2", qty: 3 }],
    },
  ];
  const handoffOrder = {
    ...base,
    id: "00000000-0000-0000-0000-000000000040",
    order_no: 1240,
    status: "assigned",
    customer_name: "ليلى خالد",
    order_source: "marketer_app",
    order_items: [{ ...base.order_items[0], id: "i40", qty: 1 }],
    total: 35000,
    items_total: 30000,
  };
  let workbench = {
    incoming: [{ id: "h1", order_id: handoffOrder.id, order_no: 1240, status: "assigned", from: "نور", from_phone: "0944000002",
      note: "الزبون بانتظارك بعد الخامسة", created_at: now(), governorate: "دمشق", area: "المزة", address: "شارع الجلاء",
      total: 35000, pieces: 1, items: [{ name: "مجموعة العناية اليومية", qty: 1 }] }],
    outgoing: [],
    edits: [],
  };
  let withdrawals = {
    custody: 150000,
    fees_total: 0,
    open: [{ id: "w7", revision: process.env.CAPTAIN_LEGACY_PICKUP === "1" ? undefined : 3, request_no: 7, name: "ميرا", phone: "0900000201", area: "المزة", amount: 100000, fee: 5000, net: 95000,
      stage: null, stage_note: null, requested_at: now(), assigned_at: now() }],
    done: [],
  };
  // Stock holds (server 20261202140000): off (an older server answers 404) until their part of the journey.
  let stockHolds = null;
  const supplyRequests = [];
  // Noon tomorrow in Damascus: the app counts Damascus calendar days, so "now + 26 h" read «خلال يومين» late at night there.
  // Read when each answer is served, not when the journey starts: a run that crosses midnight there would otherwise
  // show «متوقع اليوم» for an estimate the journey checks as «متوقع غداً».
  const tomorrow = () => new Date(Math.floor((Date.now() + 3 * 3600_000) / 86400_000) * 86400_000 - 3 * 3600_000 + 36 * 3600_000).toISOString();
  const heldOrder = { ...base, id: "00000000-0000-0000-0000-000000000077", order_no: 1277, status: "assigned", order_source: "marketer_app",
    customer_name: "ريم سعيد", note: null, order_items: [{ ...base.order_items[0], id: "i77", product_id: "p2", qty: 2, products: { name: "منتج نفد" } }] };
  const heldLine = { product_id: "p2", name: "منتج نفد", needed: 2, short: 2, state: "out", get eta() { return tomorrow(); }, eta_basis: "transit", incoming: 5, since: new Date().toISOString(),
    transfer: { id: "transfer-42", transfer_no: 42, dispatched_at: new Date().toISOString(), status: "in_transit", remaining: 5 } };
  const supplyReport = () => ({ schema: 1, generated_at: now(), captain: "محمد التجريبي", warehouse: "المزة", low: 3,
    counts: { out: 1, low: 1, urgent: 1, held_orders: stockHolds?.length || 0 },
    rows: [
      { product_id: "p2", name: "منتج نفد", on_hand: 0, reserved: 0, available: 0, pending_qty: 2, pending_orders: 1, held_orders: 1, short: 2, state: "out", urgent: true,
        incoming: 5, transfer: { ...heldLine.transfer, reference: "SHIP-42" }, eta: tomorrow(), suggested: 5 },
      { product_id: "p3", name: "زيت منخفض", on_hand: 4, reserved: 2, available: 2, pending_qty: 0, pending_orders: 0, held_orders: 0, short: 0, state: "low", urgent: false,
        incoming: 0, transfer: null, eta: null, suggested: 2 },
    ],
    requests: supplyRequests.map((r) => ({ id: r.id, request_no: r.request_no, status: r.status, created_at: r.created_at, items: r.items.length, urgent: r.urgent })) });
  const catalog = [
    { id: "p1", name: "مجموعة العناية اليومية", category: "العناية", admin_price: 25000, profit_cap: 20, available: 12, max_order_qty: null,
      marketer: { price: 27500, max_profit: 5500, saved_profit: 2500 } },
    { id: "p3", name: "زيت الأرغان", category: "الزيوت", barcode: "6291041500213", admin_price: 30000, profit_cap: null, available: 4, max_order_qty: null,
      marketer: { price: 33000, max_profit: 6600, saved_profit: null } },
  ];
  // Server stock (captain_stock_page, captain_stock_movements). Off with stockServer=false: an older server answers
  // PGRST202 and the app pages the saved snapshot instead.
  let stockServer = true, stockFillers = false;
  const baseStock = [
    { product_id: "p1", name: "مجموعة العناية اليومية", category_id: "c-care", category: "العناية", barcode: "6290000000017", on_hand: 12, reserved: 3, image: null },
    { product_id: "p2", name: "منتج نفد", category_id: "c-oil", category: "الزيوت", barcode: null, on_hand: 0, reserved: 0, image: null },
    { product_id: "p3", name: "زيت منخفض", category_id: "c-oil", category: "الزيوت", barcode: "6291041500213", on_hand: 4, reserved: 2, image: null },
  ];
  const fillers = [
    ...Array.from({ length: 52 }, (_, i) => ({ product_id: "f" + i, name: "منتج تجريبي " + String(i + 1).padStart(2, "0"), category_id: null, category: null,
      barcode: null, on_hand: 20, reserved: 0, image: null })),
  ];
  const stockPage = (f = {}, offset = 0) => {
    const rated = (stockFillers ? [...baseStock, ...fillers] : baseStock).map((r) => { const available = Math.max(0, r.on_hand - r.reserved); return { ...r, available, state: available <= 0 ? "out" : available <= 3 ? "low" : "ok" }; });
    const q = (f.search || "").trim().toLowerCase();
    const searched = rated.filter((r) => (!f.barcode || r.barcode === f.barcode) && (!q || r.name.toLowerCase().includes(q) || (r.barcode || "").includes(q)));
    const inCat = searched.filter((r) => !f.category || (f.category === "none" ? !r.category_id : r.category_id === f.category));
    const st = f.state || "all";
    const rank = { out: 0, low: 1, ok: 2 };
    const shown = inCat.filter((r) => st === "all" || (st === "reserved" ? r.reserved > 0 : r.state === st))
      .sort((a, b) => (f.grouped ? (a.category || "\uffff").localeCompare(b.category || "\uffff") : 0) || rank[a.state] - rank[b.state] || a.name.localeCompare(b.name));
    const group = (rows) => { const m = new Map(); for (const r of rows) { const g = m.get(r.category_id) || { id: r.category_id, name: r.category, total: 0, attention: 0 }; g.total++; if (r.state !== "ok") g.attention++; m.set(r.category_id, g); } return [...m.values()].sort((a, b) => (a.name || "\uffff").localeCompare(b.name || "\uffff")); };
    const known = f.barcode ? catalog.find((c) => c.barcode === f.barcode) || (f.barcode === "4000000000001" ? { id: "px", name: "عطر الياسمين" } : null) : undefined;
    return { schema: 1, page_size: 50, offset, low: 3, total: shown.length,
      counts: { all: inCat.length, low: inCat.filter((r) => r.state === "low").length, out: inCat.filter((r) => r.state === "out").length, reserved: inCat.filter((r) => r.reserved > 0).length },
      categories: group(rated).map(({ attention, ...c }) => c), groups: f.grouped ? group(shown) : null,
      match: known === undefined ? undefined : known && { id: known.id, name: known.name }, rows: shown.slice(offset, offset + 50) };
  };
  const minutesAgo = (n) => new Date(Date.now() - n * 60000).toISOString();
  const movementsOf = { p1: [
    { id: "m0", kind: "sale", qty: -2, qty_before: 14, qty_after: 12, created_at: minutesAgo(30), order_no: 1235, note: "تحويل الحجز إلى تسليم" },
    { id: "m1", kind: "invoice", qty: 10, qty_before: 4, qty_after: 14, created_at: minutesAgo(26 * 60), invoice_no: 81 },
    { id: "m2", kind: "transfer_in", qty: 4, qty_before: 0, qty_after: 4, created_at: minutesAgo(3 * 1440), peer_no: 7, peer_name: "نور" },
    ...Array.from({ length: 28 }, (_, i) => ({ id: "m" + (i + 3), kind: "adjust", qty: i % 2 ? -1 : 1, qty_before: null, qty_after: null, created_at: minutesAgo((5 + i) * 1440), note: "جرد دوري" })),
  ] };
  const balance = {
    balance: 50000,
    delivered_count: 8,
    delivered_total: 100000,
    paid_total: 50000,
    fees_total: 40000,
  };
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: "Asia/Damascus",
    reducedMotion: "reduce",
  });
  const grounds = await watchGrounds(context);
  const letters = await watchLetters(context);
  await context.routeWebSocket("**/*", (ws) => ws.close());
  await context.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin === origin) return route.continue();
    if (!u.hostname.endsWith(".supabase.co")) return route.abort();
    if (networkDown) return route.abort("internetdisconnected");
    const p = u.pathname,
      body = req.postDataJSON?.() || {};
    calls.push({ path: p, body });
    if (p === "/rest/v1/rpc/record_app_timings") {
      // The delayed batch can arrive during any journey. Only timing metadata
      // may leave the app, even while the captain views a receipt or a payment.
      assert.equal(req.method(), "POST");
      assert.deepEqual(Object.keys(body).sort(), ["p_platform", "p_samples", "p_surface", "p_version"]);
      assert.equal(body.p_surface, "captain");
      assert.equal(body.p_platform, "web");
      assert.match(body.p_version, /^(unknown|\d{1,3}\.\d{1,3}\.\d{1,4})$/);
      assert.ok(Array.isArray(body.p_samples) && body.p_samples.length > 0 && body.p_samples.length <= 12);
      for (const sample of body.p_samples) {
        assert.deepEqual(Object.keys(sample).sort(), ["failed", "ms", "operation"]);
        assert.ok(["open", "catalogue", "submit"].includes(sample.operation));
        assert.ok(Number.isInteger(sample.ms) && sample.ms >= 0 && sample.ms <= 120000);
        assert.equal(typeof sample.failed, "boolean");
      }
      return route.fulfill({ json: true, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
    }
    if (p === '/functions/v1/app-diagnostics') {
      assert.equal(body.app, 'captain');
      assert.ok(body.event_id && body.operation);
      assert.ok(!('message' in body) && !('request' in body));
      return route.fulfill({ status: 202, contentType: 'application/json', body: '{"accepted":true}' });
    }
    let result;
    if (p.endsWith("/token")) {
      if (body.email) owner = telecomOnly ? telecomOwner : body.email.startsWith("098") ? "u2" : "u1";
      if (
        u.searchParams.get("grant_type") === "refresh_token" &&
        sessionCutoff
      ) {
        await new Promise((resolve) => {
          finishRenewal = resolve;
          renewalStarted();
        });
        sessionCutoff = false;
      }
      result = {
        access_token:
          "eyJhbGciOiJIUzI1NiJ9." +
          Buffer.from(
            JSON.stringify({
              exp: Math.floor(Date.now() / 1000) + 3600,
              sub: owner,
            }),
          ).toString("base64url") +
          ".signature",
        token_type: "bearer",
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: "fixture-refresh",
        user: {
          id: owner,
          aud: "authenticated",
          role: "authenticated",
          email: owner + "@captain.local",
          app_metadata: {},
          user_metadata: {},
          created_at: now(),
        },
      };
    } else if(p.endsWith("/captain_telecom_home_v2")) result={available:0,held:0,tariffs:[{
      service:"mtn_bill",amount:100,price:113,expires_at:"2031-02-01T00:00:00Z",version:telecomVersion}]};
    else if(p.endsWith("/captain_telecom_reserve")){
      assert.equal(body.p_owner,telecomOwner);
      assert.equal(body.p_service,"mtn_bill");
      assert.equal(body.p_amount,100);
      assert.equal(body.p_phone,"0999000111");
      assert.equal(body.p_version,telecomVersion);
      assert.equal(telecomRow,null);
      result=telecomRow={request_id:body.p_request,phone:"09••••0111",amount:100,service:"mtn_bill",price:113,status:"wait",transfer_no:108,
        balance_before:0,balance_after:113,transfer_ref:null,provider_order_id:null,created_at:now(),updated_at:now()};
    }else if(p.endsWith("/captain_telecom_status"))result=telecomRow;
    else if (p.endsWith("/logout")) result = {};
    else if (p.endsWith("/subscription_access"))
      result = {
        schema: 1,
        allowed: allowed && !sessionCutoff,
        configured: true,
        checked_at: now(),
        expires_at: new Date(Date.now() + 86400000).toISOString(),
        reason: sessionCutoff
          ? "session_refresh"
          : allowed
            ? "active"
            : "expired",
      };
    else if (p.endsWith("/captains"))
      result = {
        id: "captain1",
        auth_user_id: owner,
        name: owner === "u1" ? "محمد التجريبي" : "كابتن ثانٍ",
        phone: "0991234567",
        active: true,
        warehouse_id: "w1",
      };
    else if (p.endsWith("/staff_my_profile"))
      result = owner === "u1" && staffProvince ? { role: "captain", province: staffProvince } : null;
    else if (p.endsWith("/warehouses"))
      result = owner === "u1" ? { province_id: "warehouse-province", governorate: "الاسم السابق" } : null;
    else if (p.endsWith("/marketer_register_provinces"))
      result = [{ id: "warehouse-province", name: "حمص" }, { id: "order-province", name: "دمشق" }];
    else if (p.endsWith("/working_orders")) {
      const loaded = owner === "u1" ? orders : [];
      if (orderReadBarrier) await orderReadBarrier;
      result = loaded;
    } else if (p.endsWith("/stock"))
      result = owner !== "u1" ? [] : [
        {
          product_id: "p1",
          qty: 12,
          products: { name: "مجموعة العناية اليومية" },
        },
        { product_id: "p2", qty: 0, products: { name: "منتج نفد" } },
        { product_id: "p3", qty: 4, products: { name: "زيت منخفض" } },
      ];
    else if (p.endsWith("/stock_transfer_page")) {
      const remaining = transfer.items.reduce((sum, i) => sum + i.remaining, 0);
      const differences = transfer.items.reduce((sum, i) => sum + i.damaged + i.missing + i.excess, 0);
      result = { rows: [{ ...transfer, remaining, differences }], total: 1 };
    } else if (p.endsWith("/stock_transfer_details")) result=transfer;
    else if (p.endsWith("/stock_transfer_action")) {
      assert.equal(body.p_action,"receive");
      if(!committedReceipts.has(body.p_request)){
        assert.equal(body.p_revision,transfer.revision);
        committedReceipts.add(body.p_request);
        for (const submitted of body.p_payload.items) {
          const i = transfer.items.find(row => row.product_id === submitted.product_id);
          for (const key of ["received", "damaged", "missing", "excess"]) i[key] += submitted[key];
          i.remaining -= submitted.received + submitted.damaged + submitted.missing;
          assert.ok(i.remaining >= 0);
        }
        transfer.status="partial";
        transfer.revision++;
        transfer.events.unshift({revision:transfer.revision,action:"receive",actor:"محمد التجريبي",date:now(),payload:body.p_payload});
      }
      if(loseReceiptResponse){loseReceiptResponse=false;return route.abort("failed");}
      result={id:transfer.id,revision:transfer.revision,status:transfer.status};
    }
    else if (p.endsWith("/inventory_invoice_page"))
      result = {rows:invoices,total:invoices.length};
    else if (p.endsWith("/inventory_invoice_products"))
      result = [{id:"p1",name:"مجموعة العناية اليومية",code:"QA-01"}];
    else if (p.endsWith("/inventory_submit_invoice")) {
      if(!invoices.some(row=>row.id===body.p_id))invoices.push({
        id:body.p_id,invoice_no:82,reference:body.p_reference,warehouse_name:"المزة",received_on:body.p_received_on,
        source:body.p_source,status:"pending",lines:body.p_items.length,decision_note:"",
        items:body.p_items.map(line=>({...line,name:"مجموعة العناية اليومية"})),
      });
      result=body.p_id;
    }
    else if (p.endsWith("/inventory_invoice_details"))
      result = invoices.find(row=>row.id===body.p_id);
    else if (p === "/rest/v1/rpc/express_captain") {
      if (ringing) {
        result = ringing.express(body);
        if (!result) return route.fulfill({ status: 400, contentType: "application/json", headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ code: "P0001", message: "انتهى وقت القبول" }) });
      } else if (!confirmationOnly) {
        assert.equal(body.p_action, "read");
        result = { now: now(), jobs: [], areas: [], shift: null, earned: 0 };
      } else {
        const areas = [{ id: "a1", name: "المزّة", close: 1440 }, { id: "a2", name: "كفرسوسة", close: 1440 }];
        if (body.p_action === "shift") {
          const { areas: selected, minutes } = body.p_data;
          assert.ok(minutes > 0 && selected.every(key => areas.some(area => area.id === key)));
          expressShift = selected.length ? { areas: selected, until_at: new Date(Date.now() + minutes * 60000).toISOString() } : null;
        } else assert.equal(body.p_action, "read");
        const response = { approval: "pending", review: false, can_share: true, required: true,
          consent: false, revision: 3, timeline: [{ event: "registered", at: base.created_at }] };
        const jobs = orders.filter(o => o.id === id && o.status === "assigned").map(o => ({
          id, number: o.order_no, phase: "accepted", area: areas[0].name, pieces: 2, response,
          approval: response.approval, required: true, start: now(), due: new Date(Date.now() + 3600000).toISOString(),
          reply: now(), fee: 7500, base: 5000, factor: 1.5, alert: 15, urgent: 5, travel: 30, total: o.total,
        }));
        result = { now: now(), jobs, areas, shift: expressShift, earned: 0 };
      }
    }
    else if (p === "/rest/v1/rpc/express_replies") {
      assert.deepEqual(body, { p_captain: true });
      result = ringing ? ringing.replies() : confirmationOnly ? { [id]: {
        approval:"pending",first_opened:null,last_opened:null,decision_at:null,issue:null,
        review:false,can_share:true,required:true,consent:false,revision:3,timeline:[{event:"registered",at:base.created_at}],
      }} : {};
    } else if (confirmationOnly && p.endsWith("/express_order_link")) {
      assert.equal(body.p_order,id);
      assert.equal(body.p_revision,3);
      if (body.p_mode==="whatsapp") {
        assert.equal(body.p_consent,true);
        result={phone:"963944123456",message:"طلب تجريبي\nhttps://order.nature-care.net/#"+id};
      } else {
        assert.equal(body.p_mode,"captain");
        result={ticket:id};
      }
    } else if (confirmationOnly && p.endsWith("/express_watch")) {
      assert.deepEqual(body,{p_ticket:id});
      result={readonly:true,paid:false,revision:3,number:base.order_no,amount:base.total,
        until_at:new Date(Date.now()+60000).toISOString(),
        products:[{line:"1",name:base.order_items[0].products.name,qty:2}]};
    }
    else if (exchange && p.endsWith("/captain_exchange_notice")) {
      result = exchange.details(body);
      if (result === undefined) return route.abort("internetdisconnected");
    }
    else if (p.endsWith("/exchange_api")) {
      if (exchange) return exchange.rpc(route, body);
      result = body.p_action === "count" ? 0 : [];
    }
    else if (p.endsWith("/captain_club_rewards")) { if (clubDown) return route.abort("failed"); result=clubTasks.filter((t)=>!t.moved); }
    else if (p.endsWith("/club_reward_action")) {
      // The server's checks (club_reward_action): his own task only, at the revision he reviewed, recorded once.
      assert.equal(body.p_action,"deliver");
      const t=clubTasks.find((x)=>x.claim_id===body.p_claim);
      const clubFail=(message)=>route.fulfill({status:400,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({code:"P0001",message})});
      if(!t||t.moved)return clubFail("طلب الجائزة ليس معك");
      if(t.claim_id==="club-moved"){t.moved=true;return clubFail("طلب الجائزة ليس معك");}
      if(t.claim_id==="club-claim"&&clubStale){clubStale=false;t.revision++;t.address="المزة، شارع الجلاء";return clubFail("تغير طلب الجائزة؛ حدّثي البيانات وراجعيه مجدداً");}
      if(body.p_revision!==t.revision&&t.stage!=="fulfilled")return clubFail("تغير طلب الجائزة؛ حدّثي البيانات وراجعيه مجدداً");
      if(t.stage!=="fulfilled"){clubDeliveries++;t.stage="fulfilled";t.revision++;t.updated_at=now();t.events=[...(t.events||[]),{stage:"fulfilled",at:now()}];}
      if(t.claim_id==="club-lost"&&!t.lostOnce){t.lostOnce=true;return route.abort("failed");}
      result=t;
    }
    else if (p.endsWith("/captain_payments"))
      result = [
        { id: "pay1", amount: 50000, note: "دفعة تجريبية", created_at: now() },
      ];
    else if (p.endsWith("/captain_balances")) result = balance;
    else if (p.endsWith("/settings"))
      result = Object.entries({
        currency: "ل.س",
        business_name: "NatureCare",
        phone_country: "963",
        captain_can_edit_price: "true",
      }).map(([key, value]) => ({ key, value }));
    else if (p.endsWith("/price_requests")) result = [];
    else if (p.endsWith("/notifications"))
      result = [
        {
          id: "n1",
          kind: "order_assigned",
          title: "طلب جديد",
          body: "طلب رقم 1234",
          order_id: id,
          created_at: now(),
          read_by: readNotifications,
        },
        ...(exchange ? [exchange.notice] : []),
        // The server tells the captain about a wallet deposit request with the kind `invest_deposit` (no record id).
        ...(invest ? [{ id: "n-invest", kind: "invest_deposit", level: "info", title: "طلب إيداع محفظة NC-DEP-31",
          body: "استلام 200,000 ل.س من ريم العلي. لا يُضاف الرصيد قبل تأكيدك للاستلام.", created_at: now(), read_by: readNotifications }] : []),
      ];
    else if (p.endsWith("/captain_statement"))
      result = {
        balance,
        orders: [{ ...base, status: "delivered", owed_amount: 60000 }],
        payments: [{ id: "pay1", amount: 50000, created_at: now() }],
      };
    else if (p.endsWith("/order_history"))
      result = [
        { status: "assigned", note: "تم إسناد الطلب", created_at: now() },
      ];
    else if (!ops34 && p.endsWith("/captain_deliver_order")) {
      assert.equal(body.p_expected_revision, orders.find(o => o.id === body.p_order).content_revision);
      if (deliveryResponseBarrier) await deliveryResponseBarrier;
      orders = orders.map((o) =>
        o.id === body.p_order ? { ...o, status: "delivered" } : o,
      );
      result = { status: "delivered", revision: body.p_expected_revision, delivered_at: now() };
    } else if (p.endsWith("/restore_order")) {
      orders = orders.map((o) => o.id === body.p_order
        ? { ...o, status: "assigned", restored_at: now(), fulfillment_warehouse_id: null, captain_note: null }
        : o);
      result = null;
    } else if (p.endsWith("/set_order_status")) {
      if (rejectStatus) {
        return route.fulfill({
          status: 400,
          json: { code: "P0001", message: "رفض تجريبي لتغيير الحالة" },
        });
      }
      orders = orders.map((o) =>
        o.id === body.p_order ? { ...o, status: body.p_status, captain_note: body.p_note || undefined } : o,
      );
      result = {};
    } else if (p.endsWith("/captain_record_attempt")) {
      // An attempt with what it came to (20261223235000): «العنوان مغلق» is no_answer with its own result.
      const ok = (body.p_status === "no_answer" && ["no_answer", "address_closed", null].includes(body.p_attempt_result))
        || (body.p_status === "closed" && [null, "phone_off"].includes(body.p_attempt_result));
      if (!ok) return route.fulfill({ status: 400, json: { code: "22023", message: "نتيجة المحاولة لا تطابق الحالة" } });
      orders = orders.map((o) => o.id === body.p_order ? { ...o, status: body.p_status, captain_note: body.p_note || undefined,
        attempt_result: body.p_attempt_result || (body.p_status === "closed" ? "phone_off" : "no_answer"), attempt_at: now() } : o);
      result = null;
    } else if (p.endsWith("/captain_set_public_note")) {
      if ((body.p_note || "").length > 200) return route.fulfill({ status: 400, json: { code: "22023", message: "ملاحظة الزبون 200 حرف على الأكثر" } });
      orders = orders.map((o) => o.id === body.p_order ? { ...o, public_note: body.p_note || null, public_note_at: body.p_note ? now() : null } : o);
      result = { public_note: body.p_note || null };
    } else if (p.endsWith("/captain_set_plan")) {
      orders = orders.map((o) => (o.id === body.p_order ? { ...o, captain_note: body.p_note || undefined, captain_eta: body.p_eta || null } : o));
      result = { captain_note: body.p_note || null, captain_note_at: now(), captain_eta: body.p_eta || null };
    } else if (p.endsWith("/mark_notifications_read")) {
      readNotifications = [owner + "@captain.local"];
      result = {};
    } else if (
      p.endsWith("/request_price_change") ||
      p.endsWith("/update_order_prices")
    )
      result = {};
    else if (p.endsWith("/captain_workbench")) result = owner === "u1" ? workbench : { incoming: [], outgoing: [], edits: [] };
    // Orders waiting for supply (product availability, 20261213100000): none in these journeys; wait-supply-shots.cjs covers them.
    else if (p.endsWith("/captain_wait_supply")) result = [];
    else if (p.endsWith("/captain_stock")) result = owner === "u1" ? { schema: 1, rows: [{ product_id: "p1", name: "مجموعة العناية اليومية", category: "العناية", on_hand: 12, reserved: 3, image: null }, { product_id: "p2", name: "منتج نفد", category: "الزيوت", on_hand: 0, reserved: 0, image: null }, { product_id: "p3", name: "زيت منخفض", category: "الزيوت", barcode: "6291041500213", on_hand: 4, reserved: 2, image: null }] } : { schema: 1, rows: [] };
    else if (/\/rpc\/captain_stock_(page|movements)$/.test(p)) {
      if (!stockServer) return route.fulfill({status:404,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({code:"PGRST202",message:"Could not find the function"})});
      if (p.endsWith("/captain_stock_page")) result = owner === "u1" ? stockPage(body.p_filters, body.p_offset)
        : { schema: 1, page_size: 50, offset: 0, low: 3, total: 0, counts: { all: 0, low: 0, out: 0, reserved: 0 }, categories: [], groups: null, rows: [] };
      else {
        const all = movementsOf[body.p_product] || [];
        result = { schema: 1, page_size: 30, offset: body.p_offset, total: all.length, on_hand: 12, rows: all.slice(body.p_offset, body.p_offset + 30) };
      }
    }
    else if (/\/rpc\/captain_(stock_holds|confirm_stock|supply_report|supply_request)$/.test(p)) {
      if (stockHolds === null) return route.fulfill({status:404,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({code:"PGRST202",message:"Could not find the function"})});
      if (p.endsWith("/captain_stock_holds")) result = owner === "u1" ? stockHolds : [];
      else if (p.endsWith("/captain_supply_report")) result = supplyReport();
      else if (p.endsWith("/captain_supply_request")) {
        let r = supplyRequests.find((x) => x.id === body.p_request);
        if (!r) {
          r = { id: body.p_request, request_no: 31 + supplyRequests.length, status: "open", created_at: now(), note: body.p_note, captain_name: "محمد التجريبي", warehouse_name: "المزة",
            urgent: body.p_items.filter((i) => i.product_id === "p2").length,
            items: body.p_items.map((i) => { const row = supplyReport().rows.find((x) => x.product_id === i.product_id); return { ...row, qty: i.qty }; }) };
          supplyRequests.push(r);
        }
        result = r;
      } else {
        // The first check finds the transfer still on its way; once "received", the order is covered.
        const settled = calls.filter((c) => c.path.endsWith("/captain_confirm_stock")).length > 1;
        if (settled) stockHolds = [];
        result = { order_id: body.p_order, order_no: 1277, status: "assigned", cleared: settled, lines: settled ? [] : [heldLine] };
      }
    }
    else if (p.endsWith("/captain_withdrawals")) result = owner === "u1" ? withdrawals : { custody: 0, fees_total: 0, open: [], done: [] };
    else if (p.endsWith("/captain_handoff_decide")) {
      if (body.p_accept) orders = [...orders, handoffOrder];
      workbench = { ...workbench, incoming: [] };
      result = { id: body.p_handoff, status: body.p_accept ? "accepted" : "rejected" };
    } else if (p.endsWith("/captain_handoff_candidates"))
      result = [{ id: "c2", name: "نور", phone: "0944000002", warehouse: "المزة", covers_area: true, same_warehouse: false, open_orders: 3 }];
    else if (p.endsWith("/captain_handoff_offer")) {
      workbench = { ...workbench, outgoing: [{ id: body.p_id, order_id: body.p_order, order_no: 1240, to: "نور", status: "pending", note: body.p_note, created_at: now() }] };
      result = { id: body.p_id, status: "pending" };
    } else if (p.endsWith("/captain_handoff_withdraw")) {
      workbench = { ...workbench, outgoing: workbench.outgoing.map((h) => ({ ...h, status: "withdrawn" })) };
      result = { id: body.p_handoff, status: "withdrawn" };
    } else if (p.endsWith("/captain_catalog")) result = { schema: 1, products: catalog };
    else if (p.endsWith("/captain_quick_count_enabled")) result = quickCountEnabled && owner === "u1";
    else if (p.endsWith("/captain_sale_directory") || p.endsWith("/captain_sale_selection"))
      result = require("./sale-fixture.cjs").saleFixture(p, body, catalog);
    else if (p.endsWith("/captain_edit_order")) {
      const pending = body.p_items.filter((i) => i.product_id === "p3");
      orders = orders.map((o) => (o.id === body.p_order ? { ...o, order_items: body.p_items.filter((i) => i.product_id !== "p3").map((i, n) => ({ ...base.order_items[0], id: "e" + n, product_id: i.product_id, qty: i.qty })) } : o));
      if (pending.length) workbench = { ...workbench, edits: [{ id: "edit1", order_id: body.p_order, status: "pending", created_at: now(), items: [{ product_id: "p3", name: "زيت الأرغان", qty: pending[0].qty, price: 33000, max_profit: 6600 }] }] };
      result = { changed: true, total: 0, request: pending.length ? "edit1" : null };
    } else if (p.endsWith("/captain_withdraw_order_edit")) {
      workbench = { ...workbench, edits: [] };
      result = {};
    } else if (p.endsWith("/captain_withdrawal_stage")) {
      withdrawals = { ...withdrawals, open: withdrawals.open.map((w) => (w.id === body.p_id ? { ...w, stage: body.p_stage } : w)) };
      result = {};
    } else if (p.endsWith("/captain_deliver_withdrawal") || p.endsWith("/captain_confirm_pickup")) {
      const w = withdrawals.open.find((x) => x.id === body.p_id);
      const receipt = { request_no: w.request_no, name: w.name, amount: w.amount, fee: w.fee, net: w.net, custody_before: withdrawals.custody, custody_after: withdrawals.custody - w.amount, delivered_at: now() };
      withdrawals = { ...withdrawals, custody: receipt.custody_after, fees_total: w.fee, open: withdrawals.open.filter((x) => x.id !== w.id), done: [{ ...receipt, id: w.id, area: w.area }] };
      result = receipt;
    } else if (p.endsWith("/captain_cancel_withdrawal")) {
      // Owner, 2 December 2026: the captain cancels a pickup with a reason instead of returning it to the administration.
      const w = withdrawals.open.find((x) => x.id === body.p_id);
      withdrawals = { ...withdrawals, open: withdrawals.open.filter((x) => x.id !== body.p_id), cancelled: [...(withdrawals.cancelled || []), { ...w, stage_note: body.p_reason, decided_at: now() }] };
      result = {};
    } else if (p.endsWith("/captain_withdrawal_peers")) {
      result = [{ id: "c2", name: "نور" }, { id: "c3", name: "رامي" }];
    } else if (p.endsWith("/captain_assign_withdrawal")) {
      withdrawals = { ...withdrawals, open: withdrawals.open.filter((x) => x.id !== body.p_id) };
      result = {};
    } else if (p.endsWith("/captain_sale_submit")) {
      const items = body.p_items.map((i, n) => {
        const product = catalog.find((c) => c.id === i.product_id);
        return { id: "s" + n, product_id: i.product_id, qty: i.qty, unit_price: product.admin_price + i.profit, list_price: product.admin_price, products: { name: product.name } };
      });
      const total = items.reduce((sum, i) => sum + i.unit_price * i.qty, 0);
      orders = [...orders, { ...base, id: "00000000-0000-0000-0000-000000000099", order_no: 1300, status: "in_delivery", order_source: "captain_sale",
        customer_name: "محمد التجريبي", note: null, delivery_fee: 0, items_total: total, total, created_at: now(), order_items: items }];
      result = { order_id: "00000000-0000-0000-0000-000000000099", order_no: 1300, total, owed: 0, profit: 0 };
    } else if (p.endsWith("/captain_sales_summary"))
      result = { days: body.p_days, orders: 1, pieces: 2, revenue: 55000, owed: 50000, profit: 5000, open: 0,
        products: [{ product_id: "p1", name: "مجموعة العناية اليومية", qty: 2, revenue: 55000, profit: 5000 }], by_day: [{ day: "2026-11-29", orders: 1, profit: 5000 }] };
    else if (p.endsWith("/native-device")) result = { ok: true };
    else if (p.endsWith("/captain_report_app")) { appReports.push(body); result = null; }
    else if (p.endsWith("/app_brand_logo")) result = null;
    // «حوافز التوصيل»: these journeys run without incentives, as on an older server (no celebration is due).
    else if (/\/captain_(incentives?(_[a-z_]+)?|saved_order(_seen)?)$/.test(p)) result = null;
    // Shipping settings in the preferences: this captain has no shipping areas, so no days and no collection fees.
    else if (p.endsWith("/captain_shipping_settings")) result = { defaults: { pickup_days: 7, return_days: 14 }, areas: [] };
    else if (p.endsWith("/captain_shipping_fees") || p.endsWith("/captain_save_shipping_fees")) result = [];
    else if (confirmationOnly && p.endsWith("/peer_transfer_context")) {
      const products = baseStock.map(item => ({ ...item, id: item.product_id, available: item.on_hand - item.reserved }));
      result = {
        enabled: true, me: { id: "captain1", name: "محمد التجريبي", warehouse_name: "المزة" },
        currency: "ل.س", cash: { balance: 0, held: 0, available: 0 }, reminder_hours: 24, escalation_hours: 48,
        captains: [{ id: "c2", name: "نور", warehouse_name: "كفرسوسة" }], products, products_total: products.length,
      };
    } else if (confirmationOnly && p.endsWith("/peer_transfer_action")) {
      assert.equal(body.p_action, "send");
      assert.deepEqual(body.p_payload, { kind: "stock", receiver_id: "c2", items: [{ product_id: "p1", qty: 2 }], note: "" });
      assert.equal(body.p_revision, 0);
      assert.ok(body.p_request && body.p_id);
      peerTransfer = {
        id: body.p_id, transfer_no: 61, reference: "TR-61", status: "pending", revision: 1, kind: "stock",
        items: [{ product_id: "p1", name: baseStock[0].name, qty: 2 }], units: 2, item_count: 1,
        sender_id: "captain1", sender_name: "محمد التجريبي", receiver_id: "c2", receiver_name: "نور",
        source_name: "المزة", destination_name: "كفرسوسة", created_at: now(), updated_at: now(), actions: ["handover", "cancel"],
        me_role: "sender", is_sender: true, events: [], currency: "ل.س",
      };
      result = peerTransfer;
    } else if (confirmationOnly && p.endsWith("/peer_transfer_details")) {
      assert.equal(body.p_id, peerTransfer.id);
      result = peerTransfer;
    } else if (confirmationOnly && p.endsWith("/peer_transfer_preferences")) result = { favorites: [] };
    else if (confirmationOnly && /\/rpc\/(peer_transfer_page|peer_stock_request_page)$/.test(p)) {
      const rows = peerTransfer && p.endsWith("/peer_transfer_page") && body.p_filters.direction === "outgoing" ? [peerTransfer] : [];
      result = { rows, total: rows.length, attention: 0, stats: { pending: rows.length, disputed: 0, overdue: 0 } };
    } else if (/\/rpc\/(peer_transfer_page|peer_stock_request_page)$/.test(p)) {
      // A deployed 3.4 server has no peer operations yet: optional attention must not break login or the dashboard.
      return route.fulfill({status:404,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({code:"PGRST202",message:"Could not find the function"})});
    }
    else if (/\/rpc\/(captain_payment_breakdown|captain_payment_account|captain_confirm_payment|captain_change_payment_method)$/.test(p)) {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (!payments) return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "PGRST202", message: "Could not find the function" }) });
      const name = p.split("/").pop();
      payments.calls.push({ name, body });
      if (name === "captain_payment_account") result = { code: "SC-2201-5588", account_name: "محمد التجريبي" };
      else if (name === "captain_payment_breakdown") result = payments.breakdown;
      else {
        const o = orders.find((x) => x.id === body.p_order);
        if (name === "captain_confirm_payment") Object.assign(o, { payment_status: "paid", paid_at: now() });
        else Object.assign(o, { payment_method: body.p_method, payment_status: body.p_method === "shamcash_prepaid" ? "awaiting" : "due" });
        result = { order_id: o.id, order_no: o.order_no, method: o.payment_method, status: o.payment_status, paid_at: o.paid_at || null, changed: name !== "captain_confirm_payment" };
      }
    }
    else if (/\/rpc\/captain_(invest_deposits|confirm_invest_deposit|decline_invest_deposit)$/.test(p)) {
      // The server's own rules (captain_invest_deposits, captain_confirm_invest_deposit, captain_decline_invest_deposit):
      // his own cash requests only, at the revision he read; the wallet and his custody move by what he received, once;
      // a repeated confirmation answers with the same receipt.
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      const refuse = (message, code = "P0001") => route.fulfill({ status: 400, contentType: "application/json", headers: cors, body: JSON.stringify({ code, message, details: null, hint: null }) });
      if (!invest) return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "PGRST202", message: "Could not find the function" }) });
      const v = invest, name = p.split("/").pop();
      if (v.down) return route.abort("failed");
      if (v.slow && name !== "captain_invest_deposits") await new Promise((r) => setTimeout(r, v.slow));
      const labels = { pending: "بانتظار الاستلام", confirmed: "تم الاستلام", declined: "تعذّر الاستلام", cancelled: "أُلغي الطلب" };
      const rowOf = (d) => ({ id: d.id, deposit_no: d.deposit_no, reference: "NC-DEP-" + d.deposit_no, status: d.status, status_label: labels[d.status], amount: d.amount, currency: "ل.س",
        revision: d.revision, created_at: d.created_at, name: d.name, phone: d.phone, area: d.area, note: d.note ?? null, received: d.received ?? null,
        difference_reason: d.difference_reason ?? null, custody_before: d.custody_before ?? null, custody_after: d.custody_after ?? null, confirmed_at: d.confirmed_at ?? null,
        decline_reason: d.decline_reason ?? null, reversed: !!d.reversed });
      const receiptOf = (d) => ({ id: d.id, deposit_no: d.deposit_no, reference: "NC-DEP-" + d.deposit_no, name: d.name, requested: d.amount, received: d.received, difference: d.received - d.amount,
        difference_reason: d.difference_reason ?? null, currency: "ل.س", custody_before: d.custody_before, custody_after: d.custody_after, confirmed_at: d.confirmed_at });
      const mine = v.rows.filter((d) => !d.moved);
      if (name === "captain_invest_deposits") {
        const open = (body.p_state ?? "open") === "open", off = body.p_offset || 0;
        const shown = mine.filter((d) => (d.status === "pending") === open).sort((x, y) => (open ? y.deposit_no - x.deposit_no : (y.touched || 0) - (x.touched || 0)));
        result = { custody: v.custody, currency: "ل.س", counts: { open: mine.filter((d) => d.status === "pending").length, done: mine.filter((d) => d.status !== "pending").length },
          total: shown.length, offset: off, rows: shown.slice(off, off + 30).map(rowOf) };
      } else {
        const d = mine.find((x) => x.id === body.p_id);
        if (!d) return refuse("طلب الإيداع غير موجود");
        if (name === "captain_confirm_invest_deposit") {
          if (d.status !== "confirmed") {
            // What the console does meanwhile, once each: edits the request, cancels it, or moves it to another captain.
            if (d.meanwhile === "edit") { d.meanwhile = null; d.revision++; d.amount = 180000; }
            if (d.meanwhile === "cancel") { d.meanwhile = null; d.revision++; d.status = "cancelled"; d.touched = Date.now(); }
            if (d.meanwhile === "move") { d.meanwhile = null; d.moved = true; return refuse("طلب الإيداع غير موجود"); }
            if (d.status !== "pending" || d.revision !== body.p_revision) return refuse("تغيّر طلب الإيداع. حدّث القائمة.", "NC409");
            // Cash in hand is recordable even while the section is switched off; more than requested never is.
            const got = Number(body.p_received), why = String(body.p_reason ?? "").trim() || null;
            if (!(got > 0)) return refuse("المبلغ غير صالح");
            if (got > d.amount) return refuse("المبلغ المستلم أكبر من المطلوب في الطلب. الزيادة تحتاج طلب إيداع جديداً.");
            if (got !== d.amount && !why) return refuse("اكتب سبب اختلاف المبلغ المستلم عن المطلوب");
            Object.assign(d, { status: "confirmed", received: got, difference_reason: got !== d.amount ? why : null, custody_before: v.custody, custody_after: v.custody + got,
              confirmed_at: now(), revision: d.revision + 1, touched: Date.now() });
            v.custody += got; v.confirms++;
            v.posted?.(d);
            // The reply is lost after the server recorded the receipt; «offline» also loses the connection for the reads after it.
            if (d.lose) { if (d.lose === "offline") v.down = true; d.lose = false; return route.abort("failed"); }
          }
          result = receiptOf(d);
        } else {
          if (d.status !== "declined") {
            if (d.status !== "pending" || d.revision !== body.p_revision) return refuse("تغيّر طلب الإيداع. حدّث القائمة.", "NC409");
            const why = String(body.p_reason ?? "").trim();
            if (!why || why.length > 300) return refuse("اكتب سبب تعذّر الاستلام");
            Object.assign(d, { status: "declined", decline_reason: why, revision: d.revision + 1, touched: Date.now() });
            v.declines++;
          }
          result = rowOf(d);
        }
      }
    }
    else if (ops34Names.test(p)) {
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (!ops34) return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "PGRST202", message: "Could not find the function" }) });
      const name = p.split("/").pop(), o = ops34;
      const fail = (message, details) => route.fulfill({ status: 400, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "P0001", message, details: details ? JSON.stringify(details) : null }) });
      if (name === "captain_operations") result = { now: now(), followups: o.followups, revisions: o.revisions, decisions: o.decisions, settings: o.settings, areas: o.areas, provinces: [] };
      else if (name === "captain_order_revisions") result = { revision: o.revision, seen: o.seen, revisions: [{ revision: 2, actor_kind: "admin", actor_name: "مدير العمليات", reason: "خصم متفق عليه", changes: o.revisions[0]?.changes?.length ? o.revisions[0].changes : o.lastChanges, at: now() }] };
      else if (name === "captain_ack_revision") { o.seen = body.p_revision; o.revisions = o.revisions.map((r) => ({ ...r, seen: body.p_revision, changes: [] })); result = {}; }
      else if (name === "captain_deliver_order") {
        if (body.p_expected_revision !== o.revision) return fail("تغيّر الطلب أثناء التأكيد؛ راجع البيانات الجديدة ثم أكّد التسليم", { code: "revision_changed", revision: o.revision, total: 60000 });
        orders = orders.map((x) => (x.id === body.p_order ? { ...x, status: "delivered" } : x));
        result = { status: "delivered", revision: o.revision, owed: 60000 };
      } else if (name === "captain_set_call_reminder") {
        const f = { id: "f-call-" + body.p_order.slice(-2), order_id: body.p_order, kind: "call", status: "open", due_at: body.p_due, postpone_count: 0, version: (body.p_expected_version || 0) + 1 };
        o.followups = [...o.followups.filter((x) => !(x.order_id === body.p_order && x.kind === "call")), f]; result = f;
      } else if (name === "captain_snooze_followup") { o.followups = o.followups.map((x) => (x.id === body.p_id ? { ...x, due_at: new Date(Date.now() + body.p_minutes * 60000).toISOString(), version: x.version + 1 } : x)); result = o.followups.find((x) => x.id === body.p_id); }
      else if (name === "captain_cancel_followup") { o.followups = o.followups.filter((x) => x.id !== body.p_id); result = { id: body.p_id, status: "cancelled", version: 9 }; }
      else if (name === "captain_postpone_order") {
        const f = { id: "f-pp-" + body.p_order.slice(-2), order_id: body.p_order, kind: "postpone", status: "open", due_at: body.p_remind_at, deliver_from: body.p_deliver_from, deliver_to: body.p_deliver_to, confirmed: body.p_confirmed, reason: body.p_reason, shared_note: body.p_shared_note, postpone_count: 1, version: 1 };
        o.followups = [...o.followups.filter((x) => x.order_id !== body.p_order), f]; result = f;
      } else if (name === "captain_resume_order") { o.followups = o.followups.filter((x) => !(x.order_id === body.p_order && x.kind === "postpone")); result = { status: "done" }; }
      else if (name === "captain_followup_outcome") { result = { ...o.followups.find((x) => x.id === body.p_id), outcome: body.p_outcome }; }
      else if (name === "captain_request_decision") { const d = { id: "d1", order_id: body.p_order, order_no: 0, reason: body.p_reason, note: body.p_note, status: "open", seen: false, created_at: now() }; o.decisions = [d]; result = d; }
      else if (name === "captain_seen_decision") { o.decisions = o.decisions.map((d) => ({ ...d, seen: true })); result = o.decisions[0]; }
      else if (name === "captain_save_settings") { o.settings = { ...o.settings, ...body.p_data }; for (const k of Object.keys(body.p_data)) if (k.endsWith("_default")) { delete o.settings[k.replace("_default", "")]; delete o.settings[k]; } result = o.settings; }
      else if (name === "captain_pickups") {
        const rows = [...withdrawals.open.map((w) => ({ ...w, state: w.stage || "new" })), ...(withdrawals.done || []).map((d) => ({ ...d, state: "delivered", requested_at: d.delivered_at, decided_at: d.delivered_at })),
          ...(withdrawals.cancelled || []).map((d) => ({ ...d, state: "cancelled" }))];
        const counts = {}; for (const r of rows) counts[r.state] = (counts[r.state] || 0) + 1;
        const shown = rows.filter((r) => body.p_state === "all" || r.state === body.p_state);
        result = { custody: withdrawals.custody, currency: "ل.س", counts, total: shown.length, rows: shown };
      } else if (name === "captain_account_overview") result = o.overview;
      else if (name === "captain_custody_log") {
        const all = o.ledger, f = all.filter((r) => (!body.p_kind || r.kind === body.p_kind) && (!body.p_direction || (body.p_direction === "in" ? r.amount > 0 : r.amount < 0)));
        const tot = (list) => ({ count: list.length, in: list.filter((r) => r.amount > 0).reduce((n, r) => n + r.amount, 0), out: -list.filter((r) => r.amount < 0).reduce((n, r) => n + r.amount, 0), net: list.reduce((n, r) => n + r.amount, 0) });
        result = { currency: "ل.س", from: body.p_from, to: body.p_to, as_of: now(), current: true, opening: o.overview.opening, closing: o.overview.closing, day: tot(all), filtered: tot(f), rows: body.p_desc ? f.slice().reverse() : f };
      } else if (name === "captain_custody_entry") { const e = o.ledger.find((r) => r.seq === body.p_seq); result = { ...e, why: e.why || "انخفضت عهدتك 50,000 ل.س بعد تسليم طلب القبض رقم 4: صافي 48,000 للمسوّقة وأجرة 2,000 لك.", reference: "NC-C-" + body.p_seq, backfilled: false }; }
      else if (name === "captain_issue_statement") result = { reference: "NC-ST-12", statement_no: 12, kind: body.p_kind, captain: "محمد التجريبي", captain_code: "captain1", from: body.p_from, to: body.p_to, currency: "ل.س", issued_at: now(), opening: 500000, closing: 350000, total_in: 100000, total_out: 250000, rows: o.ledger };
      else if (name === "captain_round_preview") result = o.round;
      else if (name === "captain_rounds") result = o.rounds || [];
      else if (name === "captain_round") result = (o.rounds || []).find((r) => r.id === body.p_id);
      else if (name === "captain_close_round") {
        if (o.loseClosing) { o.loseClosing = false; return route.abort("failed"); }
        if (body.p_expected_last_seq !== o.round.last_seq) return fail("تغيّرت حركات الجولة بعد أن فتحت كشفها. راجع الكشف المحدّث ثم أغلقها", { code: "round_changed" });
        const c = body.p_count, cash = c && (c.cash ?? Object.entries(c.notes).reduce((n, [note, count]) => n + note * count, 0));
        result = { id: "r1", round_no: 5, period_from: o.round.from, period_to: o.round.to, status: "closed", snapshot: o.round, created_at: now(),
          cash_count: c && { ...c, cash, total: cash + c.sham, gap: cash + c.sham - Math.max(c.expected, 0) } };
      }
    }
    else if (p.endsWith("/rpc/captain_payment_requests")) result = { balance: { total: ops34?.round.money.closing ?? 0, delivery: ops34?.round.money.closing ?? 0, shipping: 0, pending: 0 }, rows: [] };
    else if (p.endsWith("/rpc/captain_live_digest")) {
      // This fake server has no private Realtime channel (20261220090000): it answers as a server without the digest,
      // so the app stays on its 20 s refresh («legacy»), the path these journeys were written for. The live path has
      // its own tests (tests/captain-live*.test.cjs).
      const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      return route.fulfill({ status: 404, contentType: "application/json", headers: cors, body: JSON.stringify({ code: "PGRST202", message: "Could not find the function" }) });
    }
    else {
      errors.push("Unexpected endpoint " + p);
      result = [];
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      },
      body: JSON.stringify(result),
    });
  });
  const page = await context.newPage();
  if (ringing) await page.addInitScript(require("./ring-phone.cjs"));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (
      m.type() === "error" &&
      !/Failed to load resource|WebSocket|net::ERR/.test(m.text())
    )
      console.log("CONSOLE", m.text());
  });
  try {
    await page.goto(origin);
    await page.getByTestId("login-phone").waitFor({ timeout: 10000 });
    await page.screenshot({ path: path.join(out, "login.png") });
    // Reduced viewport models the space left above a keyboard. Native IME
    // animation still requires a device, but neither field may be clipped here.
    for (const height of [360, 520]) {
      await page.setViewportSize({ width: 390, height });
      for (const field of ["login-phone", "login-password"]) {
        await page.getByTestId(field).focus();
        await page.waitForFunction(
          (id) => {
            const input = document.querySelector('[data-testid="' + id + '"]');
            const r = input?.getBoundingClientRect();
            return r && r.top >= 0 && r.bottom <= innerHeight;
          },
          field,
          { timeout: 5000 },
        );
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    // A full local cache must not block the dashboard when the server verified this account.
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      window.__snapshotWriteAttempts = 0;
      window.__restoreSnapshotStorage = () => { Storage.prototype.setItem = setItem; };
      Storage.prototype.setItem = function (key, value) {
        if (String(key).endsWith(":snapshot")) {
          window.__snapshotWriteAttempts++;
          throw new DOMException("Storage quota exceeded", "QuotaExceededError");
        }
        return setItem.call(this, key, value);
      };
    });
    if (telecomOnly) {
    ops34 = {
      followups: [], revisions: [], decisions: [], settings: {}, areas: [], ledger: [],
      overview: {
        currency: "ل.س", balance: 0, as_of: now(), opening: 0, closing: 0, days: [], recent: [],
        flow: { count: 0, in: 0, out: 0, net: 0 }, orders: { count: 0, value: 0, collected: 0 },
        pickups: { count: 0, deducted: 0, net: 0, fees: 0 }, payments: { count: 0, total: 0 },
        wages: { delivery: 0, pickup: 0, paid: null }, adjustments: { count: 0, total: 0 },
      },
    };
    }
    await page.getByTestId("login-phone").fill("٠٩٩١٢٣٤٥٦٧");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
    if(telecomOnly){
      await page.getByTestId("dashboard-screen").waitFor();
      await page.getByTestId("tab-account").click();
      await page.getByTestId("quick-actions-more").waitFor();
      await (await unfoldQuick(page, "quick-telecom")).click();
      await page.getByTestId("telecom-net-mtn").click();
      await page.getByTestId("telecom-kind_bill").click();
      await page.getByTestId("telecom-phone").fill("٠٩٩٩٠٠٠١١١");
      await page.getByTestId("telecom-amount-100").click();
      await page.getByTestId("telecom-review").click();
      await page.getByText("تحصّل منه الآن").waitFor();
      const confirm=page.getByTestId("telecom-confirm");
      assert.match(await confirm.innerText(),/113/);
      await page.screenshot({path:path.join(out,"captain-telecom.png")});
      // The cash is in his hand when he says so by holding; a touch sends nothing.
      await confirm.click();
      await page.waitForTimeout(300);
      assert.equal(calls.filter(c=>c.path.endsWith("/captain_telecom_reserve")).length,0);
      await confirm.click({delay:3250});
      await page.getByText("بانتظار تأكيد الشركة").waitFor();
      ops34.ledger = [113,-113].map((amount, i) => ({
        seq: 90+i, at: now(), kind: "telecom", title: "خدمات الاتصالات", amount, currency: "ل.س",
        direction: i ? "out" : "in", before: i ? 113 : 0, after: i ? 0 : 113, source: "live", status: "posted"
      }));
      telecomRow.status="reject";
      await page.getByText("أعد لصاحب الخط").waitFor();
      await page.getByText("زادت ثم عادت كما كانت").waitFor();
      await page.getByTestId("telecom-statement").click();
      await page.getByTestId("ledger-row-90").waitFor();
      await page.getByTestId("ledger-row-91").waitFor();
      assert.equal(calls.filter(c => c.path.endsWith("/captain_custody_log")).at(-1).body.p_kind, "telecom");
      assert.equal(calls.filter(c=>c.path.endsWith("/captain_telecom_reserve")).length,1);
      assert.deepEqual(errors,[]);
      console.log("PASS Captain telecom reservation, pending confirmation and custody reversal");
      return;
    }
    if (confirmationOnly) {
      // «العنوان مغلق», the note the customer reads and her «أنا متاح الآن» (phase 4.2b), on an order from her own app;
      // the order is put back as it was for the journeys after it.
      await require("./dispatch-journey.cjs")({page,id,calls,out,base,fixture:{
        quickCount: enabled => { quickCountEnabled = enabled; },
      }});
      await require("./attempt-journey.cjs")({page,id,calls,out,fixture:{
        order:(patch)=>{orders=orders.map((o)=>o.id===id?{...o,...patch}:o)},
        followups:(list)=>{ops34=list?{followups:list,revisions:[],decisions:[],settings:{},areas:[],ledger:[]}:null},
      }});
      await require("./confirmation-journey.cjs")({page,id,calls,base});
      await require("./field-journey.cjs")({page,id,calls,base,out});
      assert.deepEqual(errors,[]);
      console.log("PASS Captain compact customer confirmation, isolated gestures, consent and read-only watch");
      return;
    }
    const home = page.getByTestId("dashboard-screen");
    // Preferences (2 December 2026): six sections, one draft, and the shared «N تغييرات · تجاهل · مراجعة» bar in the
    // footer; «مراجعة» lists the changes and «اعتماد التفضيلات» applies them.
    const prefSection = (title) => page.getByTestId("pref-sections").getByRole("radio", { name: new RegExp("^" + title) }).click();
    const openPrefs = async (section) => {
      await page.getByTestId("tab-account").click();
      await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).click();
      await page.getByTestId("pref-sections").waitFor();
      if (section) await prefSection(section);
    };
    // The way out of the preferences is «رجوع» (the bottom bar is not on them).
    const leavePrefs = async () => {
      await page.getByRole("button", { name: /^رجوع إلى / }).first().click();
      await page.getByTestId("pref-sections").waitFor({ state: "detached" });
    };
    const applyPrefs = async () => {
      if (!(await page.getByTestId("prefs-review").count())) await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
      await page.getByTestId("prefs-review-apply").click();
      await page.getByTestId("prefs-review").waitFor({ state: "detached" });
      await page.getByTestId("changes-bar").waitFor({ state: "detached" });
    };
    // «اسحب للتأكيد»: drag the thumb toward the left (forward in Arabic) by a share of the track.
    const swipe = async (testID, share) => {
      const track = await page.getByTestId(testID).boundingBox();
      const thumb = await page.getByTestId(testID + "-thumb").boundingBox();
      const y = thumb.y + thumb.height / 2;
      let x = thumb.x + thumb.width / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      const to = x - (track.width - thumb.width) * share;
      for (let i = 1; i <= 12; i++) await page.mouse.move(x + ((to - x) * i) / 12, y);
      await page.mouse.up();
    };
    const verifyPreferencesWriteFailure = async () => {
      await prefSection("المال");
      await page.getByTestId("pref-section-money").getByText("السعر والربح",{exact:true}).first().click();
      await page.getByTestId("pref-section-sale").waitFor();
    // A save that fails on the phone says so in Arabic and keeps the draft; the next try applies it.
    await page.getByTestId("pref-private-profit").click();
    await page.evaluate(() => {
      window.__setItem = Storage.prototype.setItem;
      // Only the preferences fail to write; the rest of the app keeps its storage.
      Storage.prototype.setItem = function (key, value) {
        if (String(key).includes("preferences:")) throw new Error("QuotaExceededError");
        return window.__setItem.call(this, key, value);
      };
    });
    await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
    await page.getByTestId("prefs-review-apply").click();
    await page.getByText("تعذّر حفظ التفضيلات على هذا الهاتف. بقيت تغييراتك هنا؛ حاول مجدداً.", { exact: true }).waitFor();
    await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor({ state: "attached" });
    await page.waitForTimeout(1700);
    await page.screenshot({ path: path.join(out, "preferences-error.png") });
    await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; });
    await applyPrefs();
    assert.equal(await page.getByText(/^تعذّر حفظ التفضيلات/).count(), 0, "a successful retry clears the error");
    };
    await home.waitFor();
    await page.waitForFunction(() => window.__snapshotWriteAttempts > 0);
    await page.evaluate(() => window.__restoreSnapshotStorage());
    if (ringing) {
      await require("./ring-journey.cjs")({ page, id, out, calls, errors, fixture: ringing });
      return;
    }
    if (exchange) {
      await exchange.run(page, out);
      assert.deepEqual(errors, []);
      console.log("Captain exchange journey passed");
      return;
    }
    const identity = page.getByTestId("captain-header-identity");
    const identityCard = page.getByTestId("profile-identity");
    const showProfile = async () => {await page.getByTestId("store-card").click();await identityCard.waitFor();};
    const closeProfile = async () => {await page.getByTestId("sheet-panel").getByRole("button",{name:"إغلاق",exact:true}).click();await identityCard.waitFor({state:"hidden"});};
    const openSettings = page.getByTestId("open-hub");
    const backToAccount = page.getByRole("button", { name: "رجوع إلى حسابي", exact: true });
    const observeTransition = (destination) => page.evaluate(async (id) => {
      const readFrame = () => {
        const motionView = document.querySelector('[data-testid="captain-screen-motion"]');
        const destination = motionView?.querySelector('[data-testid="' + id + '"]');
        if (!destination) return null;
        const style = getComputedStyle(motionView);
        let custodyOpacity = null;
        const custodyCard = destination.querySelector('[data-testid="custody-card"]');
        if (custodyCard) {
          custodyOpacity = 1;
          for (let element = custodyCard; element && element !== motionView; element = element.parentElement) {
            custodyOpacity *= Number(getComputedStyle(element).opacity);
          }
        }
        return { x: new DOMMatrixReadOnly(style.transform).m41, opacity: Number(style.opacity), custodyOpacity };
      };
      const frames = [];
      const deadline = performance.now() + 2000;
      while (performance.now() < deadline && frames.length < 24) {
        await new Promise(requestAnimationFrame);
        const frame = readFrame();
        if (frame) frames.push(frame);
      }
      return frames;
    }, destination);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    ops34 = {
      followups: [], revisions: [], decisions: [], settings: {}, areas: [], ledger: [],
      overview: {
        currency: "ل.س", balance: 0, as_of: now(), opening: 0, closing: 0, days: [], recent: [],
        flow: { count: 0, in: 0, out: 0, net: 0 }, orders: { count: 0, value: 0, collected: 0 },
        pickups: { count: 0, deducted: 0, net: 0, fees: 0 }, payments: { count: 0, total: 0 },
        wages: { delivery: 0, pickup: 0, paid: null }, adjustments: { count: 0, total: 0 },
      },
    };
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").waitFor();
    const entering = observeTransition("hub-screen");
    await openSettings.click();
    const entranceFrames = await entering;
    assert.ok(entranceFrames.some(({ x }) => x < -1), "settings enter from the left in RTL");
    assert.ok(entranceFrames.every(({ opacity }) => opacity >= 0.87), "content stays visible throughout the opening");
    await identity.getByText("محمد التجريبي", { exact: true }).waitFor();
    await identity.getByText("حلب", { exact: true }).waitFor();
    await showProfile();
    await identityCard.getByText("محمد التجريبي", { exact: true }).waitFor();
    await identityCard.getByText("حلب · 0991234567", { exact: true }).waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: path.join(out, "captain-settings-identity.png") });
    await page.setViewportSize({ width: 812, height: 375 });
    await identityCard.getByText("حلب · 0991234567", { exact: true }).waitFor();
    await closeProfile();
    await page.setViewportSize({ width: 390, height: 844 });
    const returning = observeTransition("account-screen");
    await backToAccount.click();
    const returnFrames = await returning;
    assert.ok(returnFrames.some(({ x }) => x > 1), "back enters from the right in RTL");
    assert.ok(returnFrames.every(({ custodyOpacity }) => custodyOpacity === 1), "the custody card stays visible while returning to the account");
    assert.equal(returnFrames.at(-1)?.x, 0, "back settles in place");
    const switching = observeTransition("dashboard-screen");
    await page.getByTestId("tab-home").click();
    const tabFrames = await switching;
    assert.ok(tabFrames.some(({ opacity }) => opacity < 1));
    // The short RTL tab motion tracks the actual destination, distinct from a 28px push.
    assert.ok(tabFrames.some(({ x }) => x > 1) && tabFrames.every(({ x }) => x >= 0 && x <= 18),
      "from Account, Home enters from the right");
    assert.equal(tabFrames.at(-1)?.x, 0);
    const opposite = observeTransition("account-screen");
    await page.getByTestId("tab-account").click();
    const oppositeFrames = await opposite;
    assert.ok(oppositeFrames.some(({ x }) => x < -1) && oppositeFrames.every(({ x }) => x >= -18 && x <= 0),
      "from Home, Account enters from the left");
    assert.equal(oppositeFrames.at(-1)?.x, 0);
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("tab-stock").click();
    await page.getByTestId("tab-account").click();
    await openSettings.waitFor();
    // Interrupt a forward transition repeatedly and resize during it: the screen settles at its layout origin.
    for (let i = 0; i < 3; i++) {
      await openSettings.click();
      await page.getByTestId("hub-screen").waitFor();
      await page.getByTestId("tab-account").click();
      await page.getByTestId("custody-card").waitFor();
    }
    await openSettings.click();
    await page.setViewportSize({ width: 360, height: 780 });
    await page.getByTestId("hub-screen").waitFor();
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="captain-screen-motion"]');
      return el && getComputedStyle(el).transform === "none";
    });
    const steady = await page.getByTestId("captain-screen-motion").boundingBox();
    assert.ok(steady && Math.abs(steady.x) < 1 && Math.abs(steady.width - 360) < 1, "interrupted screens keep their viewport origin and width");
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await openSettings.waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = observeTransition("hub-screen");
    await openSettings.click();
    const reducedFrames = await reduced;
    assert.ok(reducedFrames.length > 0 && reducedFrames.every(({ x, opacity }) => x === 0 && opacity === 1), "system reduce motion makes the opening immediate");
    ops34 = null;
    staffProvince = null;
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await identity.getByText("حمص", { exact: true }).waitFor();
    await showProfile();
    await identityCard.getByText("حمص · 0991234567", { exact: true }).waitFor();
    await closeProfile();
    staffProvince = "حلب";
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await identity.getByText("حلب", { exact: true }).waitFor();
    await page.getByTestId("tab-home").click();
    await home.waitFor();
    if (process.env.CAPTAIN_SETTINGS_MOTION_ONLY === "1") {
      assert.deepEqual(errors, []);
      console.log("PASS Captain settings identity, warehouse fallback, RTL screen transitions and reduced motion.");
      return;
    }
    if (process.env.CAPTAIN_PREFERENCES_SAVE_ONLY === "1") {
      await openPrefs();
      await verifyPreferencesWriteFailure();
      await leavePrefs();
      assert.deepEqual(errors, []);
      console.log("PASS Captain preferences failed storage preserves the draft and successful retry applies it.");
      return;
    }
    await home.getByText("جهّز منتجات الطلبات", { exact: true }).waitFor();
    // 3.7: Today answers in order: the day pulse, the next order (products folded), then what needs action.
    const pulse = home.getByTestId("today-pulse"), nextCard = home.getByTestId("today-next");
    await pulse.waitFor();
    await nextCard.waitFor();
    await home.getByText("نبض يومك", { exact: true }).waitFor();
    await home.getByText("يحتاج تصرفك", { exact: true }).waitFor();
    assert.equal(await home.getByTestId("today-calm-card").count(), 0, "the calm card stays away while work is waiting");
    const itemsToggle = nextCard.getByRole("button", { name: /في الطلب، عرض المنتجات/ });
    await itemsToggle.waitFor();
    await page.setViewportSize({ width: 390, height: 2000 });
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(out, "today-main.png") });
    await itemsToggle.click();
    await nextCard.getByRole("button", { name: /في الطلب، إخفاء المنتجات/ }).waitFor();
    await page.waitForTimeout(300);
    await nextCard.screenshot({ path: path.join(out, "today-items.png") });
    await nextCard.getByRole("button", { name: /في الطلب، إخفاء المنتجات/ }).click();
    await page.setViewportSize({ width: 360, height: 2000 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, "today-360.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    // 3.3.0: the stock alert tells out of stock from low, shows what is free, and opens the stock tab on it.
    const alert=home.getByTestId("today-stock-alert");
    await alert.getByText("منتجات نفدت من مستودعك",{exact:true}).waitFor();
    await alert.getByText("نفد · منتج واحد",{exact:true}).waitFor();
    await alert.getByText("منتج نفد",{exact:true}).waitFor();
    assert.equal(await home.getByText("شغلك مرتب",{exact:true}).count(),0,"the calm card must not sit above what needs action");
    // The private-sale label is whole, never «بيع خا…».
    const saleLabel=await page.getByTestId("tab-sale").evaluate((el)=>{const t=[...el.querySelectorAll("div,span")].find((n)=>n.textContent==="بيع خاص"&&!n.children.length);return t?{w:t.scrollWidth,c:t.clientWidth}:null;});
    assert.ok(saleLabel&&saleLabel.w<=saleLabel.c+1,"the private-sale label is cut: "+JSON.stringify(saleLabel));
    await alert.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "home-stock-alert.png") });
    await alert.click();
    await page.getByRole("radio",{name:"نفد 1",exact:true}).waitFor();
    await page.getByRole("button",{name:"منتج نفد، متاح 0",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية/}).count(),0,"the alert opens the stock on what ran out");
    await page.getByTestId("tab-home").click();
    await home.waitFor();
    await page.getByTestId("tab-stock").click();
    // 3.6.0: no store-wide totals; each product carries its own numbers, and the list filters by state and category.
    for (const gone of ["المتاح للبيع معي","إجمالي القطع معي"]) assert.equal(await page.getByText(gone,{exact:true}).count(),0,gone+" is gone");
    assert.equal(await page.getByTestId("stock-levels").count(),0,"the totals cards are gone");
    await page.getByRole("button",{name:"مجموعة العناية اليومية، متاح 9",exact:true}).waitFor();
    await page.getByText("محجوز 3",{exact:true}).waitFor();
    await page.getByRole("button",{name:"مجموعة العناية اليومية، متاح 9",exact:true}).click();
    const stockSheet=page.getByTestId("sheet-panel");
    await stockSheet.getByText("الموجود 12 = المتاح 9 + المحجوز 3",{exact:true}).waitFor();
    for (const label of ["المتاح","المحجوز","الموجود"]) await stockSheet.getByText(label,{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock-detail.png") });
    assert.equal(await stockSheet.getByRole("button",{name:"إضافة فاتورة منتجات",exact:true}).count(),0,"a healthy product has no restock action");
    await stockSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await stockSheet.waitFor({state:"hidden"});
    await page.getByRole("radio",{name:"الكل 3",exact:true}).waitFor();
    await page.getByRole("radio",{name:"منخفض 1",exact:true}).click();
    await page.getByRole("button",{name:"زيت منخفض، متاح 2",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية|منتج نفد/}).count(),0,"the low filter shows only low stock");
    await page.getByRole("radio",{name:"نفد 1",exact:true}).click();
    await page.getByRole("button",{name:"منتج نفد، متاح 0",exact:true}).waitFor();
    await page.getByRole("radio",{name:"الكل 3",exact:true}).click();
    const cats=page.getByTestId("stock-categories");
    await cats.getByRole("radio",{name:"الزيوت 2",exact:true}).click();
    await page.getByRole("button",{name:"زيت منخفض، متاح 2",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية/}).count(),0,"the category filter narrows the list");
    await page.getByRole("radio",{name:"منخفض 1",exact:true}).click();
    await page.getByRole("radio",{name:"نفد 1",exact:true}).waitFor();
    await cats.getByRole("radio",{name:"كل التصنيفات 3",exact:true}).click();
    await page.getByRole("radio",{name:"الكل 3",exact:true}).click();
    await page.getByRole("switch",{name:"عرض المنتجات حسب التصنيف",exact:true}).click();
    await page.getByRole("button",{name:/^الزيوت، 2 منتج/}).waitFor();
    await page.getByRole("button",{name:/^العناية، 1 منتج/}).click();
    await page.getByRole("button",{name:"مجموعة العناية اليومية، متاح 9",exact:true}).waitFor({state:"hidden"});
    await page.getByRole("button",{name:/^العناية، 1 منتج/}).click();
    await page.getByRole("button",{name:"مجموعة العناية اليومية، متاح 9",exact:true}).waitFor();
    // A low product opens a sheet with the restock action; an empty search says so and offers a way back.
    await page.getByRole("button",{name:"زيت منخفض، متاح 2",exact:true}).click();
    await stockSheet.getByRole("button",{name:"إضافة فاتورة منتجات",exact:true}).waitFor();
    await stockSheet.getByText("يُعدّ المنتج منخفضاً عند 3 قطع أو أقل",{exact:true}).waitFor();
    await stockSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await stockSheet.waitFor({state:"hidden"});
    await page.getByLabel("بحث في الجرد",{exact:true}).fill("لا يوجد هذا");
    await page.getByText("لا نتائج مطابقة",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock-empty.png") });
    await page.getByRole("button",{name:"مسح البحث",exact:true}).click();
    await page.getByRole("button",{name:"زيت منخفض، متاح 2",exact:true}).waitFor();
    await page.getByRole("switch",{name:"عرض المنتجات حسب التصنيف",exact:true}).click();
    await page.screenshot({ path: path.join(out, "stock.png") });
    // Owner batch 6: the stock comes from the server. Filters and the search are asked of it, not of the phone.
    const stockCalls = () => calls.filter((c) => c.path.endsWith("/captain_stock_page"));
    assert.ok(stockCalls().some((c) => c.body.p_filters?.state === "low"), "the state filter goes to the server");
    assert.ok(stockCalls().some((c) => c.body.p_filters?.category === "c-oil"), "the category goes to the server by id");
    assert.ok(stockCalls().some((c) => c.body.p_filters?.grouped === true), "grouping goes to the server");
    assert.ok(stockCalls().some((c) => c.body.p_filters?.search === "لا يوجد هذا"), "the search goes to the server");
    // Each product's movements: newest first, the paper behind each, 30 at a time.
    await page.getByRole("button",{name:"مجموعة العناية اليومية، متاح 9",exact:true}).click();
    await stockSheet.getByText("آخر حركة",{exact:true}).waitFor();
    await stockSheet.getByRole("tab",{name:"الحركات",exact:true}).click();
    const moves=stockSheet.getByTestId("stock-movements");
    await moves.getByText("تسليم طلب",{exact:true}).waitFor();
    for (const ref of ["طلب #1235","فاتورة #81","مناقلة #7 · نور"]) await moves.getByText(ref,{exact:true}).waitFor();
    for (const qty of ["−2","+10","+4"]) await moves.getByText(qty,{exact:true}).first().waitFor();
    await moves.getByText(/الرصيد 14 ← 12/).waitFor();
    await moves.getByText("31",{exact:true}).waitFor();
    await stockSheet.getByTestId("stock-movements").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "stock-movements.png") });
    await moves.getByRole("button",{name:"عرض حركات أقدم (1)",exact:true}).click();
    await moves.getByRole("button",{name:/عرض حركات أقدم/}).waitFor({state:"detached"});
    assert.equal(calls.filter((c)=>c.path.endsWith("/captain_stock_movements")).at(-1).body.p_offset,30,"older movements are the next page");
    await stockSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await stockSheet.waitFor({state:"hidden"});
    await page.getByRole("button",{name:"منتج نفد، متاح 0",exact:true}).click();
    await stockSheet.getByText("لا حركة مسجّلة لهذا المنتج في مستودعك بعد.",{exact:true}).waitFor();
    await stockSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await stockSheet.waitFor({state:"hidden"});
    // More than one page: 50 first, then the rest on request.
    stockFillers=true;
    await page.getByRole("radio",{name:"منخفض 1",exact:true}).click();
    await page.getByRole("radio",{name:"الكل 55",exact:true}).click();
    // A large warehouse opens on categories, with an explicit path to the full paged list.
    await page.getByTestId("stock-categories").getByRole("button",{name:"عرض القائمة",exact:true}).click();
    await page.getByText("عرض 50 من 55 منتج",{exact:true}).waitFor();
    const inventoryList=page.getByTestId("stock-list");
    // A windowed list measures items as it goes. Reach the true last row before tapping the footer.
    const bottomInventory=async(label)=>{
      const row=page.getByRole("button",{name:label,exact:true});
      // The list grows as its rows are measured, so a slow machine needs more turns than a fast one: a time limit, not a count.
      for(const end=Date.now()+30000;Date.now()<end;){
        await inventoryList.evaluate(el=>el.scrollTop=el.scrollHeight);
        await page.waitForTimeout(140);
        if(await row.count() && await row.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight))return;
      }
      await row.waitFor();
    };
    await bottomInventory("منتج تجريبي 47، متاح 20");
    await page.getByRole("button",{name:"عرض المزيد (5)",exact:true}).click();
    await page.getByText("55 منتج",{exact:true}).waitFor();
    assert.equal(stockCalls().at(-1).body.p_offset,50,"the next page starts after the rows shown");
    assert.ok(await inventoryList.evaluate(el=>el.scrollTop>0),"appending stock keeps the captain's scroll position");
    await bottomInventory("منتج تجريبي 52، متاح 20");
    await page.getByRole("button",{name:"منتج تجريبي 52، متاح 20",exact:true}).waitFor();
    const mountedProducts=await page.getByRole("button",{name:/^منتج تجريبي \d+، متاح 20$/}).count();
    assert.ok(mountedProducts < 52,"only the window around the captain is mounted");
    await inventoryList.evaluate(el=>el.scrollTop=0);
    stockFillers=false;
    await page.getByRole("radio",{name:"منخفض 1",exact:true}).click();
    await page.getByRole("radio",{name:"الكل 3",exact:true}).click();
    // Barcode scanning: the web build types the code (no camera); a code finds the product or says why not.
    await page.getByTestId("stock-scan").click();
    const scanner=page.getByTestId("barcode-scanner");
    await scanner.getByText("المسح بالكاميرا متاح في تطبيق الهاتف",{exact:true}).waitFor();
    const typeCode=async (code)=>{await scanner.getByLabel("رقم الباركود",{exact:true}).fill(code);await scanner.getByRole("button",{name:"بحث",exact:true}).click();};
    await typeCode("12");
    await scanner.getByRole("alert").getByText(/من 4 إلى 64/).waitFor();
    await typeCode("4000000000001");
    await scanner.getByText("«عطر الياسمين» ليس في مستودعك",{exact:true}).waitFor();
    await typeCode("0000000000");
    await scanner.getByText("لا منتج بهذا الباركود",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock-scanner.png") });
    await typeCode("٦٢٩١٠٤١٥٠٠٢١٣");
    await scanner.waitFor({state:"detached"});
    await stockSheet.getByText("الموجود 4 = المتاح 2 + المحجوز 2",{exact:true}).waitFor();
    await stockSheet.getByText("6291041500213",{exact:true}).waitFor();
    assert.equal(stockCalls().filter((c)=>c.body.p_filters?.barcode==="6291041500213").length,1,"the scan asks the server for the exact code");
    await stockSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await stockSheet.waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"فواتير المنتجات",exact:true}).click();
    const invoiceScreen=page.getByTestId("stock-invoice-screen"),invoiceForm=page.getByTestId("sheet-panel");
    await invoiceScreen.getByText("فاتورة #81",{exact:true}).waitFor();
    await invoiceScreen.getByText(/من الإدارة ·/).waitFor();
    await invoiceScreen.getByRole("button",{name:"تفاصيل الفاتورة",exact:true}).click();
    await invoiceForm.getByText("من الإدارة",{exact:true}).waitFor();
    await invoiceForm.getByRole("button",{name:"إغلاق",exact:true}).click();
    await invoiceForm.waitFor({state:"hidden"});
    await invoiceScreen.getByRole("button",{name:"إضافة فاتورة منتجات",exact:true}).click();
    // 3.3.0: the captain picks from the product gallery and only counts; no reference, source, date or note to type.
    const gallery=invoiceForm.getByTestId("invoice-gallery");
    await gallery.getByRole("button",{name:"إضافة زيت الأرغان",exact:true}).waitFor();
    for (const label of ["مرجع الفاتورة","مصدر البضاعة","تاريخ الاستلام","ملاحظة اختيارية"])
      assert.equal(await invoiceForm.getByLabel(label,{exact:true}).count(),0,label+" is gone");
    await invoiceForm.getByText("لم تختر منتجات بعد",{exact:true}).waitFor();
    await gallery.getByRole("button",{name:"إضافة مجموعة العناية اليومية",exact:true}).click();
    await gallery.getByRole("button",{name:"مجموعة العناية اليومية، المختار 1، أضف قطعة",exact:true}).click();
    assert.equal(await invoiceForm.getByLabel("كمية مجموعة العناية اليومية",{exact:true}).inputValue(),"2");
    await invoiceForm.getByRole("button",{name:"إنقاص مجموعة العناية اليومية",exact:true}).click();
    await invoiceForm.getByRole("button",{name:"زيادة مجموعة العناية اليومية",exact:true}).click();
    await invoiceForm.getByText("1 صنف · 2 قطعة",{exact:true}).waitFor();
    // The category chips narrow the gallery.
    await invoiceForm.getByRole("radio",{name:"الزيوت",exact:true}).click();
    assert.equal(await gallery.getByRole("button",{name:"مجموعة العناية اليومية، المختار 2، أضف قطعة",exact:true}).count(),0);
    await invoiceForm.getByRole("radio",{name:"الكل",exact:true}).click();
    // A scan in the invoice adds a piece of the product and waits for the next pack.
    await invoiceForm.getByTestId("invoice-scan").click();
    const invoiceScanner=page.getByTestId("barcode-scanner");
    await invoiceScanner.getByLabel("رقم الباركود",{exact:true}).fill("٦٢٩١٠٤١٥٠٠٢١٣");
    await invoiceScanner.getByRole("button",{name:"بحث",exact:true}).click();
    await invoiceScanner.getByText("أُضيف زيت الأرغان",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "invoice-scan.png") });
    await page.getByTestId("sheet-panel").last().getByRole("button",{name:"إغلاق",exact:true}).click();
    await invoiceScanner.waitFor({state:"detached"});
    await invoiceForm.getByText("2 صنف · 3 قطعة",{exact:true}).waitFor();
    await invoiceForm.getByRole("button",{name:"إنقاص زيت الأرغان",exact:true}).click();
    await invoiceForm.getByText("1 صنف · 2 قطعة",{exact:true}).waitFor();
    await invoiceForm.getByLabel("بحث عن منتج",{exact:true}).fill("6291041");
    await invoiceForm.getByTestId("invoice-gallery").getByRole("button",{name:"إضافة زيت الأرغان",exact:true}).waitFor();
    assert.equal(await invoiceForm.getByTestId("invoice-gallery").getByRole("button").count(),1,"a typed barcode narrows the gallery");
    await invoiceForm.getByLabel("بحث عن منتج",{exact:true}).fill("");
    await page.screenshot({ path: path.join(out, "invoice-gallery.png") });
    await invoiceForm.getByRole("button",{name:"مسودة",exact:true}).click();
    await invoiceScreen.getByText("حُفظت مسودة الفاتورة.",{exact:true}).waitFor();
    assert.equal(calls.filter(c=>c.path.endsWith("/inventory_submit_invoice")).length,0);
    await invoiceScreen.getByRole("button",{name:"إضافة فاتورة منتجات",exact:true}).click();
    assert.equal(await invoiceForm.getByLabel("كمية مجموعة العناية اليومية",{exact:true}).inputValue(),"2");
    await invoiceForm.getByRole("button",{name:"إرسال للإدارة للمراجعة",exact:true}).click();
    await invoiceScreen.getByText("بانتظار الاعتماد",{exact:true}).waitFor();
    assert.equal(invoices.length,2);
    assert.deepEqual(invoices[1].items.map(item=>[item.product_id,item.qty]),[["p1",2]]);
    const sent=calls.filter(c=>c.path.endsWith("/inventory_submit_invoice")).at(-1).body;
    assert.equal(sent.p_source,"فاتورة ذاتية من الكابتن");
    assert.match(sent.p_reference,/^ذاتية-[0-9A-F]{8}$/);
    assert.equal(sent.p_note,"");
    await invoiceScreen.getByText("فاتورة #82",{exact:true}).waitFor();
    await invoiceScreen.getByText(/أرسلتها أنت ·/).waitFor();
    await invoiceScreen.getByRole("button",{name:"تفاصيل الفاتورة",exact:true}).last().click();
    await invoiceForm.getByText("مجموعة العناية اليومية",{exact:true}).waitFor();
    await invoiceForm.getByText("أرسلتها أنت",{exact:true}).waitFor();
    await invoiceForm.getByRole("button",{name:"إغلاق",exact:true}).click();
    await invoiceForm.waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"المناقلات الواردة",exact:true}).click();
    const transferScreen=page.getByTestId("stock-transfers-screen");
    await transferScreen.getByRole("button",{name:"تفاصيل مناقلة 42",exact:true}).click();
    const transferSheet=page.getByTestId("sheet-panel");
    // Receipt is confirmed with the same deliberate hold as a delivery (default 3 seconds).
    const receiveHold=transferSheet.getByTestId("transfer-receive-hold");
    const receive={click:async()=>{await receiveHold.click({delay:3200});}};
    await transferSheet.getByTestId("transfer-receive-open").click();
    await transferSheet.getByTestId("receive-edit-p1").waitFor();
    assert.equal(await transferSheet.locator('[data-testid^="receive-match-"]').count(), 30);
    assert.equal(await transferSheet.locator('[data-testid^="receive-received-"]').count(), 0);
    await page.screenshot({path: path.join(out, "receive-thirty-items.png")});
    await transferSheet.getByTestId("receive-edit-p1").click();
    await transferSheet.getByLabel("سليم مجموعة العناية اليومية",{exact:true}).fill("٦٥");
    await transferSheet.getByTestId("receive-review").click();
    await transferSheet.getByText(/تبقى 325 قطعة في الطريق/).waitFor();
    await receive.click();
    await transferSheet.getByRole("alert").waitFor();
    await receive.click();
    await transferSheet.getByText(/سليم 65 · في الطريق 35/).waitFor();
    const receipts=calls.filter(c=>c.path.endsWith("/stock_transfer_action"));
    assert.equal(receipts.length,2);
    assert.equal(receipts[0].body.p_request,receipts[1].body.p_request);
    await transferSheet.getByTestId("transfer-receive-open").click();
    await transferSheet.getByTestId("receive-match-p1").click();
    await transferSheet.getByTestId("receive-all").click();
    await transferSheet.getByTestId("receive-edit-p1").click();
    assert.equal(await transferSheet.getByTestId("receive-received-p1").inputValue(), "35");
    await transferSheet.getByLabel("تالف مجموعة العناية اليومية",{exact:true}).fill("٢");
    await transferSheet.getByLabel("ناقص مجموعة العناية اليومية",{exact:true}).fill("٢");
    assert.equal(await transferSheet.getByTestId("receive-received-p1").inputValue(), "31");
    await transferSheet.getByTestId("receive-review").click();
    await transferSheet.getByText("سبب الفروقات مطلوب",{exact:true}).waitFor();
    await transferSheet.getByText(/تُضاف 321 قطعة سليمة/).waitFor();
    await transferSheet.getByTestId("receive-adjust").click();
    await transferSheet.getByTestId("receive-review").click();
    assert.ok(await receiveHold.isDisabled(), "a discrepancy needs a note before confirmation");
    assert.equal(calls.filter(c=>c.path.endsWith("/stock_transfer_action")).length,2);
    await transferSheet.getByLabel("سبب الفرق أو ملاحظة الاستلام",{exact:true}).fill("قطعتان تالفتان وقطعتان ناقصتان");
    await receive.click();
    await transferSheet.getByText(/سليم 96 · في الطريق 0/).waitFor();
    assert.equal(committedReceipts.size,2);
    assert.equal(calls.filter(c=>c.path.endsWith("/stock_transfer_action")).at(-1).body.p_payload.items.length,30);
    assert.ok(transfer.items.every(i => i.remaining === 0));
    assert.equal(await transferSheet.getByTestId("transfer-receive-open").count(),0);
    await transferSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await transferSheet.waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"اليوم",exact:true}).click();
    await home.waitFor();
    await page.screenshot({ path: path.join(out, "dashboard-cedar.png") });
    await home
      .getByRole("button", { name: "جديد، طلب واحد", exact: true })
      .click();
    await page.getByTestId("order-" + id).waitFor({ timeout: 20000 });
    assert.equal(
      calls.find((c) => c.path.endsWith("/token")).body.email,
      "0991234567@captain.local",
    );
    const layout = async (label) => {
      await page.waitForFunction(
        () => document.documentElement.scrollWidth <= innerWidth,
        {},
        { timeout: 3000 },
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        label + ": page overflow",
      );
      for (const name of ["اليوم", "الطلبات", "المخزون", "حسابي"]) {
        const r = await page
          .getByRole("tab", { name, exact: true })
          .boundingBox();
        assert.ok(
          r &&
            r.x >= 0 &&
            r.y >= 0 &&
            r.x + r.width <= page.viewportSize().width + 1 &&
            r.y + r.height <= page.viewportSize().height + 1,
          label + ": navigation remains reachable",
        );
      }
      const clipped = await page.evaluate(() =>
        [
          ...document.querySelectorAll('[role="button"], [role="radio"]'),
        ].flatMap((button) => {
          const b = button.getBoundingClientRect();
          if (
            b.width < 1 ||
            b.height < 1 ||
            b.left < 0 ||
            b.right > innerWidth ||
            b.top < 0 ||
            b.bottom > innerHeight
          )
            return [];
          const walker = document.createTreeWalker(
            button,
            NodeFilter.SHOW_TEXT,
          );
          let n;
          while ((n = walker.nextNode())) {
            if (!n.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            const t = range.getBoundingClientRect();
            if (
              t.width &&
              (t.left < b.left - 2 ||
                t.right > b.right + 2 ||
                t.top < b.top - 2 ||
                t.bottom > b.bottom + 2)
            )
              return [button.getAttribute("aria-label") || button.textContent];
          }
          return [];
        }),
      );
      assert.deepEqual(
        clipped,
        [],
        label + ": button labels stay inside their controls",
      );
    };
    const compactCard = page.getByTestId("order-" + id);
    const control = (label) =>
      compactCard.getByRole("button", { name: label, exact: true });
    const waitForResponsiveContacts = async (width) => {
      // useWindowDimensions commits after the viewport event. These controls
      // establish that React has applied the new width before geometry is read.
      await control("واتساب").waitFor({state:width<356?"detached":"visible"});
      await control("الخريطة").waitFor({state:width<454?"detached":"visible"});
    };
    assert.equal(
      await compactCard.getByText(base.customer_phone, { exact: true }).count(),
      0,
    );
    await compactCard
      .getByText(base.customer_address, { exact: true })
      .waitFor();
    await compactCard.getByText(base.note, { exact: true }).waitFor();
    await compactCard.getByText(/للتحصيل.*قطعتان/).waitFor();
    await compactCard.getByText("65,000 ل.س", { exact: true }).waitFor();
    for (const width of [320, 360, 480, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await waitForResponsiveContacts(width);
      await layout("collapsed card " + width);
      // 3.3.0: narrow screens keep the call button on the card; WhatsApp and the map move to «⋯».
      const shown = ["اتصال", "واتساب", "الخريطة"].slice(0, width < 356 ? 1 : width < 454 ? 2 : 3);
      if (width < 356) assert.equal(await control("واتساب").count(), 0);
      if (width < 454) assert.equal(await control("الخريطة").count(), 0);
      const contacts = await Promise.all(shown.map((label) => control(label).boundingBox()));
      assert.ok(
        contacts.every(
          (r) => r && r.width >= 44 && r.height >= 44 && r.y === contacts[0].y,
        ),
      );
      const primary = await control("ابدأ التوصيل").boundingBox();
      const status = await control("تغيير حالة الطلب").boundingBox();
      assert.equal(status.y, primary.y);
    }
    await control("تغيير حالة الطلب").click();
    await page.getByTestId("status-choice-no_answer").click();
    await page.getByRole("textbox", { name: "ملاحظة الحالة" }).waitFor();
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    assert.equal(
      calls.filter((c) => c.path.endsWith("/set_order_status")).length,
      0,
    );
    const originalOrders = orders,
      originalBalance = { ...balance };
    orders = orders.map((o) =>
      o.id === id
        ? { ...o, order_source: "marketer_app", fulfillment_warehouse_id: null }
        : o,
    );
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    const marketerCard = page.getByTestId("order-" + id);
    await marketerCard
      .getByRole("button", { name: "توسيع الطلب", exact: true })
      .click();
    await marketerCard.getByText("ملاحظة الطلب", {exact:true}).waitFor();
    await marketerCard
      .getByRole("button", { name: /^كل تفاصيل الطلب/ })
      .click();
    await page
      .getByText("أسعار منتجات المسوّقة مثبتة. المنتج المضاف يُسعَّر بربحها المحفوظ أو ينتظر موافقتها.", {
        exact: true,
      })
      .waitFor();
    assert.equal(
      await page
        .getByRole("button", { name: "طلب تعديل الإجمالي", exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByRole("button", { name: "تعديل السعر مباشرة", exact: true })
        .count(),
      0,
    );
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    orders = orders.map((o) =>
      o.id === id ? { ...o, status: "cancelled" } : o,
    );
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByRole("button", { name: "المزيد من الحالات", exact: true }).click();
    await page.getByTestId("filter-cancelled").click();
    await page.getByTestId("filter-list").waitFor({ state: "detached" });
    await marketerCard.waitFor();
    assert.equal(
      await marketerCard
        .getByRole("button", { name: "استرجاع الطلب", exact: true })
        .count(),
      1,
      "a cancelled marketer order can be restored by its captain",
    );
    await marketerCard.getByRole("button", { name: "استرجاع الطلب", exact: true }).click();
    await page.getByText("سيعود الطلب رقم 1234 إلى طلباتك الجديدة.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "نعم، استرجاع", exact: true }).click();
    await page.getByText("تم استرجاع الطلب", { exact: true }).waitFor();
    const restored = calls.filter((c) => c.path.endsWith("/restore_order"));
    assert.deepEqual(restored.map(c => c.body), [{ p_order: id, p_note: null }]);
    await marketerCard.waitFor({ state: "hidden" });
    assert.equal(orders.find(o => o.id === id).status, "assigned");
    orders = originalOrders;
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    const longName = "عبد الرحمن محمد أحمد الدرويش";
    orders = orders.map((o) => ({
      ...o,
      customer_name: longName,
      customer_address:
        "دمشق، كفرسوسة، بناء الشركة مقابل المركز التجاري، الطابق الرابع، يرجى الاتصال قبل الوصول",
      total: 9875321500,
      order_items: o.order_items.map((i) => ({
        ...i,
        products: { name: "مجموعة العناية اليومية المتكاملة للبشرة والشعر" },
      })),
    }));
    Object.assign(balance, {
      balance: 9875321500,
      delivered_total: 19750643000,
      paid_total: 9875321500,
    });
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByText(longName, { exact: true }).first().waitFor();
    for (const viewport of [
      { width: 320, height: 640 },
      { width: 360, height: 740 },
      { width: 430, height: 932 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await waitForResponsiveContacts(viewport.width);
      await layout("orders " + viewport.width);
      const cardTotal = page.locator('[data-testid^="card-total-"]').first();
      assert.match(await cardTotal.innerText(), /9,875,321,500\s+ل\.س/);
      assert.ok(await cardTotal.evaluate(el => el.scrollWidth <= el.clientWidth + 1),
        "order amount and currency both fit at " + viewport.width);
      await page.screenshot({
        path: path.join(out, "audit-orders-" + viewport.width + ".png"),
      });
    }
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByTestId("tab-account").click();
    await layout("account long amounts");
    const amount = page.getByTestId("hero-value");
    assert.ok(
      await amount.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      "large balance fits without cutting digits",
    );
    await page.screenshot({ path: path.join(out, "audit-account.png") });
    await page.getByTestId("tab-orders").click();
    await page
      .getByRole("button", { name: "تخصيص عرض الطلبات", exact: true })
      .click();
    await page
      .getByRole("button", { name: "رجوع إلى الطلبات", exact: true })
      .click();
    await page.getByRole("heading", { name: "الطلبات", exact: true }).waitFor();
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
      .click();
    await page
      .getByRole("button", { name: "رجوع إلى حسابي", exact: true })
      .click();
    await page
      .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
      .click();
    // One draft for every preference: choosing a theme changes only the preview; the footer counts the change and the
    // «المظهر» tile carries a dot. Leaving with it asks first, and «الخروج دون حفظ» drops it.
    assert.equal(await page.getByTestId("prefs-footer").count(), 0, "no change: no footer (it shows only while something waits)");
    await page.getByTestId("theme-night").click();
    await page.getByTestId("theme-preview").waitFor();
    assert.equal(await page.getByTestId("captain-theme-cedar").count(), 1);
    const bg = (id) => page.getByTestId(id).evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(await bg("theme-preview"), await bg("captain-theme-cedar"), "the preview shows the night theme before it is applied");
    await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
    await page.getByTestId("pref-sections").getByRole("radio", { name: "المظهر، فيه تغييرات غير معتمدة", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "preferences-draft.png") });
    // «مراجعة» lists the change before ← after; its undo takes it back and the review closes itself.
    await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
    await page.getByLabel("الثيم: من أخضر NatureCare إلى ليل عميق", { exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, "preferences-review.png") });
    await page.getByRole("button", { name: "التراجع عن تغيير الثيم", exact: true }).click();
    await page.getByTestId("prefs-review").waitFor({ state: "detached" });
    await page.getByTestId("changes-bar").waitFor({ state: "detached" });
    await page.getByTestId("theme-night").click();
    await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
    // Design evidence on two common phones: the bar, the review and the leave question.
    const draftsSize = page.viewportSize();
    for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, `drafts-bar-${viewport.width}.png`) });
      await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(out, `drafts-review-${viewport.width}.png`) });
      await page.getByTestId("prefs-review").getByRole("button", { name: "إغلاق", exact: true }).click();
      await page.getByTestId("prefs-review").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
      await page.getByTestId("prefs-leave-apply").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, `drafts-leave-${viewport.width}.png`) });
      await page.getByRole("button", { name: "متابعة التعديل", exact: true }).click();
      await page.getByTestId("changes-bar").waitFor();
    }
    await page.setViewportSize(draftsSize);
    // Taking a row back in the review never moves its footer: the review keeps its height and only the rows glide.
    await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    await page.getByTestId("changes-bar").getByText("تغييران", { exact: true }).waitFor();
    await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
    await page.getByTestId("prefs-review-apply").waitFor();
    await page.waitForTimeout(500);
    const prefsApplyBefore = await page.getByTestId("prefs-review-apply").boundingBox();
    await page.getByRole("button", { name: "التراجع عن تغيير حجم النص", exact: true }).click();
    await page.waitForTimeout(90);
    await page.screenshot({ path: path.join(out, "drafts-undo-mid.png") });
    const prefsApplyMid = await page.getByTestId("prefs-review-apply").boundingBox();
    await page.waitForTimeout(400);
    const prefsApplyAfter = await page.getByTestId("prefs-review-apply").boundingBox();
    assert.ok(Math.abs(prefsApplyMid.y - prefsApplyBefore.y) < 2 && Math.abs(prefsApplyAfter.y - prefsApplyBefore.y) < 2, "the review footer stays put on undo");
    await page.getByTestId("prefs-review").getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("prefs-review").waitFor({ state: "detached" });
    await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await page.getByTestId("prefs-leave-apply").waitFor();
    await page.screenshot({ path: path.join(out, "preferences-leave.png") });
    await page.getByRole("button", { name: "متابعة التعديل", exact: true }).click();
    await page.getByTestId("prefs-leave-apply").waitFor({ state: "detached" });
    // The preferences are a task of their own: the bottom bar is not on them, so the apply button is the last thing.
    assert.equal(await page.getByTestId("tab-orders").count(), 0, "no bottom bar under the preferences footer");
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await page.getByTestId("prefs-leave-discard").click();
    await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).waitFor();
    assert.equal(await page.getByTestId("captain-theme-cedar").count(), 1, "leaving without saving keeps the applied theme");
    await openPrefs();
    await page.waitForFunction(() => {
      const c = (id) => getComputedStyle(document.querySelector('[data-testid="' + id + '"]')).backgroundColor;
      return c("theme-preview") === c("captain-theme-cedar");
    });
    await page.screenshot({ path: path.join(out, "theme-preview.png") });
    // Bottom bar shape («التنقل»): previewed, then applied; the circular indicator rides the active tab.
    await prefSection("التنقل");
    await page.getByTestId("pref-section-nav").waitFor();
    await page.getByTestId("nav-orb").click();
    await page.getByTestId("nav-preview-orb").waitFor();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("nav-orb-indicator").waitFor();
    await page.screenshot({ path: path.join(out, "nav-orb.png") });
    await openPrefs("التنقل");
    await page.getByTestId("nav-compact").click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("nav-orb-indicator").waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(out, "nav-compact.png") });
    await openPrefs("التنقل");
    await page.getByTestId("nav-classic").click();
    await applyPrefs();
    // 3.3.0 the captain's own bar: the «القبض» set puts withdrawals in the bar with its count; then back to default.
    await page.getByTestId("nav-preset-cash").click();
    await page.getByTestId("nav-editor-preview").getByText("القبض", { exact: true }).waitFor();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-withdrawals").waitFor();
    assert.equal(await page.getByTestId("tab-stock").count(), 0);
    await page.getByTestId("tab-withdrawals").getByText("1", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "nav-custom.png") });
    await openPrefs("التنقل");
    await page.getByTestId("nav-default").click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-stock").waitFor();
    await openPrefs();
    // Card density: dense fits four cards a screen and compact three on a 844-high phone.
    // Height of a card with a one-line name: a longer name's extra lines are its own, not the density's.
    const cardHeight = async () => {
      const card = page.locator('[data-testid^="order-0000"]').first();
      const name = card.locator('[data-testid^="card-name-"]').first();
      const lines = await name.evaluate((e) => { const st = getComputedStyle(e); return Math.max(1, Math.round(e.getBoundingClientRect().height / parseFloat(st.lineHeight))); });
      const lineHeight = await name.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight));
      return (await card.boundingBox()).height - (lines - 1) * lineHeight;
    };
    const sizeBefore = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await prefSection("المظهر");
    const largeText = (await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).getAttribute("aria-checked")) === "true";
    if (largeText) await page.getByRole("radio", { name: "حجم النص عادي", exact: true }).click();
    await prefSection("البطاقات");
    const openBefore = (await page.getByRole("radio", { name: "مفتوحة", exact: true }).getAttribute("aria-checked")) === "true";
    await page.getByRole("radio", { name: "مطوية", exact: true }).click();
    for (const [density, most] of [["مكثّفة (4 طلبات)", 160], ["متوسطة (3 طلبات)", 215]]) {
      await page.getByRole("radio", { name: density, exact: true }).click();
      await page.getByTestId("card-preview").waitFor();
      await applyPrefs();
      await leavePrefs();
      await page.getByTestId("tab-orders").click();
      // A card with a one-line name; the long-name stress card is covered by the layout checks at every width.
      await page.getByRole("button", { name: "حالة قيد التوصيل", exact: true }).click();
      const h = await cardHeight();
      assert.ok(h <= most, density + " card is " + Math.round(h) + " high");
      await page.screenshot({ path: path.join(out, "cards-" + (most === 160 ? "dense" : "compact") + ".png") });
      await openPrefs("البطاقات");
    }
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    await openPrefs("البطاقات");
    if (openBefore) await page.getByRole("radio", { name: "مفتوحة", exact: true }).click();
    if (largeText) {
      await prefSection("المظهر");
      await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    }
    if (openBefore || largeText) await applyPrefs();
    await page.setViewportSize(sizeBefore);
    await prefSection("المظهر");
    for (const theme of ["coast", "night", "cedar"]) {
      await page.getByTestId("theme-" + theme).click();
      await applyPrefs();
      await page.getByTestId("captain-theme-" + theme).waitFor();
      await leavePrefs();
      await page.getByTestId("tab-home").click();
      await home.waitFor();
      await layout("dashboard with " + theme);
      await page.screenshot({
        path: path.join(out, "dashboard-" + theme + ".png"),
      });
      if (theme === "night") {
        // The preferences in the dark theme: selected tile and pill, gold count and the main button stay legible.
        await page.getByTestId("tab-account").click();
        await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).click();
        await page.getByTestId("theme-cedar").click();
        await page.screenshot({ path: path.join(out, "preferences-night-draft.png") });
        await page.getByTestId("theme-night").click();
        await leavePrefs();
        await page.getByTestId("tab-home").click();
        await home.waitFor();
        await page.setViewportSize({ width: 390, height: 2000 });
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(out, "today-night.png") });
        await page.setViewportSize(sizeBefore);
      }
      await openPrefs();
    }
    await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    await prefSection("البطاقات");
    await page.getByRole("radio", { name: "مفتوحة", exact: true }).click();
    await applyPrefs();
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(out, "preferences-large-text.png") });
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    await layout("large text detailed cards");
    const auditedCard = page.getByTestId("order-" + id);
    await auditedCard
      .getByRole("button", { name: "طي الطلب", exact: true })
      .click();
    await auditedCard
      .getByRole("button", { name: "توسيع الطلب", exact: true })
      .waitFor();
    await layout("detailed default can still be collapsed");
    await auditedCard
      .getByRole("button", { name: "توسيع الطلب", exact: true })
      .click();
    await auditedCard
      .getByRole("button", { name: /^كل تفاصيل الطلب/ })
      .click();
    for (const height of [360, 480, 640]) {
      await page.setViewportSize({ width: 320, height });
      const r = await page.getByTestId("sheet-panel").boundingBox();
      assert.ok(
        r &&
          r.x >= 0 &&
          r.y >= 0 &&
          r.x + r.width <= 321 &&
          r.y + r.height <= height + 1,
        "sheet fits " + height,
      );
      assert.ok(
        await page
          .getByRole("button", { name: "إغلاق", exact: true })
          .isVisible(),
      );
    }
    await page.screenshot({
      path: path.join(out, "audit-details-large-text.png"),
    });
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    // Long amounts and names in the large letters, on the pages he looks at all day: `letters` reads each of them.
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const tab of ["home", "stock", "account", "orders"]) {
        await page.getByTestId("tab-" + tab).click();
        await layout(tab + " in the large letters at " + width);
        await page.waitForTimeout(950);
      }
    }
    await openPrefs();
    await page.getByRole("radio", { name: "حجم النص عادي", exact: true }).click();
    await prefSection("البطاقات");
    await page.getByRole("radio", { name: "مطوية", exact: true }).click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    orders = originalOrders;
    Object.assign(balance, originalBalance);
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByText("أحمد محمد", { exact: true }).waitFor();
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForFunction(
        () => document.documentElement.scrollWidth <= innerWidth,
        {},
        { timeout: 2000 },
      );
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(out, "orders.png") });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    const bellBefore = await page
      .getByTestId("notifications-button")
      .boundingBox();
    await page.evaluate(() => {
      document.documentElement.dir = "rtl";
    });
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
    );
    const bellAfter = await page
      .getByTestId("notifications-button")
      .boundingBox();
    assert.equal(
      Math.round(bellBefore.x),
      Math.round(bellAfter.x),
      "Arabic device direction must not mirror the explicit Arabic layout twice",
    );
    const card = page.getByTestId("order-" + id);
    await card
      .getByRole("button", { name: "توسيع الطلب", exact: true })
      .click();
    await card.getByRole("button", { name: /^كل تفاصيل الطلب/ }).click();
    await page.getByRole("button", { name: "سجل الطلب", exact: true }).click();
    await page.getByText("تم إسناد الطلب", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "طلب تعديل الإجمالي", exact: true })
      .click();
    await page.getByTestId("requested-total").fill("٧٠٠٠٠");
    await page.getByTestId("price-reason").fill("تصحيح تجريبي");
    await page
      .getByRole("button", { name: "إرسال الطلب للإداري", exact: true })
      .click();
    await page.getByTestId("requested-total").waitFor({ state: "detached" });
    assert.equal(
      calls.find((c) => c.path.endsWith("/request_price_change")).body
        .p_new_total,
      70000,
    );
    await card.getByRole("button", { name: /^كل تفاصيل الطلب/ }).click();
    await page
      .getByRole("button", { name: "تعديل السعر مباشرة", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "سعر مجموعة العناية اليومية", exact: true })
      .fill("35000");
    await page.getByTestId("price-reason").fill("تعديل مسموح");
    await page.getByRole("button", { name: "حفظ السعر", exact: true }).click();
    await page.getByTestId("price-reason").waitFor({ state: "detached" });
    assert.deepEqual(
      calls.find((c) => c.path.endsWith("/update_order_prices")).body.p_prices,
      [{ item_id: "i1", unit_price: 35000 }],
    );
    const dispatch = card.getByRole("button", {
      name: "ابدأ التوصيل",
      exact: true,
    });
    rejectStatus = true;
    await dispatch.click();
    // 3.7: starting a delivery first offers the captain's private note and planned time; «ابدأ دون ملاحظة» skips it.
    const planSheet = page.getByTestId("plan-sheet");
    await planSheet.waitFor();
    await page.getByTestId("plan-skip").click();
    await page.getByText("رفض تجريبي لتغيير الحالة", { exact: true }).waitFor();
    assert.equal(
      await card.isVisible(),
      true,
      "rejected changes keep the original status",
    );
    rejectStatus = false;
    let finishOrderRead;
    orderReadBarrier = new Promise((resolve) => {
      finishOrderRead = resolve;
    });
    try {
      await dispatch.click();
      await planSheet.waitFor();
      await page.getByTestId("plan-note").fill("المزة");
      await page.getByTestId("plan-time-custom").click();
      await page.getByTestId("plan-clock").waitFor();
      await page.getByRole("button", { name: "زيادة الساعة", exact: true }).click();
      // The badge preview reads in Arabic-Indic digits, as it will on the card.
      assert.match((await planSheet.getByTestId("plan-badge").innerText()).replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u200e\u200f\u061c]/g, ""), /^المزة · [٠-٩]{1,2}:[٠-٩]{2}/);
      await page.screenshot({ path: path.join(out, "plan-sheet.png") });
      await page.getByTestId("plan-save").click();
      await card.waitFor({ state: "detached", timeout: 2500 });
      await page.getByText("الطلب الآن قيد التوصيل، وحُفظت خطتك", { exact: true }).waitFor();
      const started = calls.filter((c) => c.path.endsWith("/set_order_status")).at(-1).body;
      assert.equal(started.p_status, "in_delivery");
      assert.equal(started.p_note, "المزة", "the note travels with the status");
      const plan = calls.filter((c) => c.path.endsWith("/captain_set_plan")).at(-1).body;
      assert.equal(plan.p_note, "المزة");
      assert.ok(Date.parse(plan.p_eta) > Date.now() - 3600e3 && Date.parse(plan.p_eta) < Date.now() + 24 * 3600e3, "a planned time within the next day");
    } finally {
      orderReadBarrier = null;
      finishOrderRead();
    }
    const bell = page.getByTestId("notifications-button");
    const bellPosition = await bell.boundingBox();
    await bell.click();
    await page.getByText("تعليم الكل كمقروء").waitFor();
    const panel = await page.getByTestId("sheet-panel").boundingBox();
    assert.ok(
      panel.y > bellPosition.y &&
        panel.x <= bellPosition.x + bellPosition.width &&
        panel.x + panel.width >= bellPosition.x,
      "notification panel opens under its trigger",
    );
    await page.screenshot({ path: path.join(out, "notifications.png") });
    await page
      .getByRole("button", { name: "تعليم الكل كمقروء", exact: true })
      .click();
    await page.getByText("كل الإشعارات مقروءة", { exact: true }).waitFor();
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await page
      .getByRole("button", { name: "حالة قيد التوصيل", exact: true })
      .click();
    // 3.7: the plan reads on the card in delivery («المزة · ٤:١٥ م»); a tap on it opens the plan for editing.
    const plannedCard = page.getByTestId("order-" + id), planBadgeOnCard = plannedCard.getByTestId("plan-badge");
    await planBadgeOnCard.waitFor();
    assert.match((await planBadgeOnCard.innerText()).replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u200e\u200f\u061c]/g, ""), /^المزة · [٠-٩]/);
    await plannedCard.screenshot({ path: path.join(out, "plan-badge.png") });
    await planBadgeOnCard.click();
    await page.getByText("خطتك لهذا الطلب", { exact: true }).waitFor();
    await page.getByTestId("plan-clear").waitFor();
    // The close button is in the sheet header, a sibling of the plan content.
    await page.getByTestId("sheet-panel").filter({has:planSheet}).getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("plan-sheet").waitFor({ state: "detached" });
    // 3.7: the basket is a small living logo: loaded it shows the count, the first time it says it can be moved, and it
    // follows a drag to the other side, where it stays.
    const bubble = page.getByTestId("basket-button");
    await bubble.waitFor();
    assert.match(await bubble.getAttribute("aria-label"), /^سلة المنتجات · \d+$/);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "basket-bubble.png") });
    const from = await bubble.boundingBox();
    assert.ok(from.width <= 70 && from.x < 195, "a small bubble on its default left side, not a wide pill");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(from.x + from.width / 2 + i * 24, from.y + from.height / 2 - i * 14);
    await page.mouse.up();
    await page.waitForTimeout(900);
    const to = await bubble.boundingBox();
    assert.ok(to.x > 300, "dropped past the middle, it snaps to the right edge: " + to.x);
    assert.ok(to.y < from.y - 60, "and keeps the height it was dropped at");
    await page.screenshot({ path: path.join(out, "basket-moved.png") });
    await page.getByTestId("basket-button").click();
    const basketView = page.getByTestId("basket-view-list");
    assert.doesNotMatch(await basketView.innerText(), /باركود|المسح|كاميرا/);
    await basketView.getByRole("radio", { name: "حسب الطلب", exact: true }).click();
    const addPiece = basketView.getByRole("button", { name: /جهّز قطعة/ }).first();
    const undoPiece = basketView.getByRole("button", { name: /تراجع عن قطعة/ }).first();
    await addPiece.click();
    await page.waitForFunction(() => document.querySelector('[aria-label^="تراجع عن قطعة"]')?.getAttribute("aria-disabled") !== "true");
    assert.ok(await undoPiece.isEnabled());
    await undoPiece.click();
    await page.waitForFunction(() => document.querySelector('[aria-label^="جهّز قطعة"]')?.getAttribute("aria-disabled") !== "true");
    assert.ok(await undoPiece.isDisabled());
    await basketView.getByRole("radio", { name: "حسب الصنف", exact: true }).click();
    await basketView.getByRole("checkbox").click();
    await page.getByText("جاهز للتوصيل", { exact: true }).waitFor();
    assert.equal(
      await page.getByText(/تم تجهيز جميع منتجات طلباتك/).count(),
      0,
    );
    await page.screenshot({ path: path.join(out, "basket-ready.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await openPrefs("التسليم");
    for (const [label, mode] of [
      ["بطاقات", "tiles"],
      ["حسب الجاهزية", "progress"],
    ]) {
      await page.getByRole("radio", { name: label, exact: true }).click();
      await applyPrefs();
      await leavePrefs();
      await page.getByTestId("tab-orders").click();
      await page.getByTestId("basket-button").click();
      const view = page.getByTestId("basket-view-" + mode);
      await view.getByText("جاهز للتوصيل", { exact: true }).waitFor();
      assert.equal(
        await view.getByRole("checkbox").getAttribute("aria-checked"),
        "true",
      );
      await page.getByRole("button", { name: "إغلاق", exact: true }).click();
      await openPrefs("التسليم");
    }
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    await page
      .getByTestId("order-" + id)
      .getByRole("button", { name: "تم التسليم", exact: true })
      .click();
    const hold = page.getByTestId("confirm-delivery-hold");
    await hold.waitFor();
    const getDeliveries = () =>
      calls.filter((c) => c.path.endsWith("/captain_deliver_order"));
    assert.equal(getDeliveries().length, 0);
    await page.screenshot({ path: path.join(out, "delivery-hold.png") });
    await hold.click({ delay: 300 });
    assert.equal(getDeliveries().length, 0, "short presses do not deliver");
    orderReadBarrier = new Promise((resolve) => {
      finishOrderRead = resolve;
    });
    let finishDelivery;
    deliveryResponseBarrier = new Promise((resolve) => {
      finishDelivery = resolve;
    });
    try {
      await hold.click({ delay: 3200 });
      await page.getByText("جارٍ تسجيل التسليم…", { exact: true }).waitFor();
      assert.equal(
        await page
          .getByRole("button", { name: "إغلاق", exact: true })
          .isDisabled(),
        true,
      );
      assert.equal(await hold.isVisible(), true);
      finishDelivery();
      await page
        .getByTestId("order-" + id)
        .waitFor({ state: "detached", timeout: 2500 });
      await page
        .getByTestId("confirm-delivery-hold")
        .waitFor({ state: "detached" });
    } finally {
      orderReadBarrier = null;
      finishOrderRead();
      finishDelivery();
      deliveryResponseBarrier = null;
    }
    assert.equal(
      getDeliveries().length,
      1,
      "completed hold submits exactly once",
    );
    await page.getByTestId("delivery-receipt").waitFor();
    await page.screenshot({ path: path.join(out, "delivery-receipt.png") });
    await page.getByTestId("receipt-close").click();
    await page.getByTestId("delivery-receipt").waitFor({ state: "detached" });
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "مجموع الطلبات المسلّمة", exact: true })
      .click();
    await page.getByText("#1234 — أحمد محمد").waitFor();
    await page.screenshot({ path: path.join(out, "full-ledger.png") });
    await openPrefs("التسليم");
    await page.getByRole("radio", { name: "القطع المتبقية", exact: true }).click();
    // The next pickup payment and private sale confirm with a swipe.
    await page.getByRole("radio", { name: "اسحب للتأكيد", exact: true }).click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("basket-button").waitFor();
    assert.match(
      await page.getByTestId("basket-button").getAttribute("aria-label"),
      /جاهزة$/,
    );
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(out, "basket-ready-bubble.png") });
    // ---- Captain 3.x: hand-off, withdrawal delivery, product edit, private sale ----
    await page.getByTestId("tab-home").click();
    await page.getByTestId("incoming-handoffs").waitFor();
    await page.screenshot({ path: path.join(out, "handoff-incoming.png") });
    await page.getByTestId("handoff-accept-h1").click();
    await page.getByTestId("incoming-handoffs").waitFor({ state: "detached" });
    assert.ok(calls.some((c) => c.path.endsWith("/captain_handoff_decide") && c.body.p_accept === true));
    await page.getByRole("button", { name: "طلبات القبض معك (1)", exact: true }).click();
    await page.getByTestId("withdrawal-7").waitFor();
    assert.equal(await page.getByTestId("pickup-filter-all").count(), 0);
    await page.getByText("95,000 ل.س", { exact: true }).waitFor();
    // Two more pickups reach him while he pays this one: one a colleague handed him with a note, one he will hand on.
    withdrawals.open = [...withdrawals.open,
      { id: "w8", revision: 1, request_no: 8, name: "سلمى", phone: "0900000202", area: "المزة", amount: 40000, fee: 2000, net: 38000, stage: null, stage_note: null,
        requested_at: now(), assigned_at: now(), handoff_from: "نور", handoff_note: "المسوّقة تنتظر بعد الخامسة" },
      { id: "w9", revision: 1, request_no: 9, name: "هبة", phone: "0900000203", area: "كفرسوسة", amount: 30000, fee: 1500, net: 28500, stage: null, stage_note: null,
        requested_at: now(), assigned_at: now() }];
    await page.screenshot({ path: path.join(out, "withdrawal.png") });
    await page.getByTestId("withdrawal-deliver-7").click();
    await page.getByTestId("withdrawal-hold-7").getByText("اسحب لتأكيد تسليم المبلغ", { exact: true }).waitFor();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(out, "swipe-confirm.png") });
    // A short swipe springs home without confirming; a tap teaches the gesture instead.
    await swipe("withdrawal-hold-7", 0.4);
    await page.waitForTimeout(600);
    await page.getByTestId("withdrawal-hold-7").click();
    await page.getByText("اسحب الدائرة إلى اليسار", { exact: true }).waitFor();
    assert.equal(calls.filter((c) => /captain_(deliver_withdrawal|confirm_pickup)$/.test(c.path)).length, 0, "a short swipe or a tap does not confirm");
    await swipe("withdrawal-hold-7", 1);
    await page.getByTestId("withdrawal-receipt").waitFor();
    // With a revision the delivery confirms the recipient the captain saw (#51); without one it keeps the original call.
    const legacyPickup = process.env.CAPTAIN_LEGACY_PICKUP === "1";
    const deliveredCash = calls.filter((c) => c.path.endsWith(legacyPickup ? "/captain_deliver_withdrawal" : "/captain_confirm_pickup"));
    assert.deepEqual([deliveredCash.length, deliveredCash[0].body.p_expected_net, deliveredCash[0].body.p_revision], [1, 95000, legacyPickup ? undefined : 3]);
    await page.screenshot({ path: path.join(out, "withdrawal-receipt.png") });
    await page.getByRole("button", { name: "تم", exact: true }).click();
    // A handed-over pickup says who handed it and why (owner, 2 December 2026).
    await page.getByTestId("withdrawal-handoff-8").getByText("أسنده إليك نور", { exact: true }).waitFor();
    await page.getByTestId("withdrawal-handoff-8").getByText("«المسوّقة تنتظر بعد الخامسة»", { exact: true }).waitFor();
    // Cancelling replaces «إرجاع للإدارة», and never goes without a written reason.
    assert.equal(await page.getByRole("button", { name: "إرجاع للإدارة" }).count(), 0, "return to the administration is gone");
    await page.getByTestId("withdrawal-cancel-8").click();
    await page.getByTestId("withdrawal-cancel-form-8").waitFor();
    assert.equal(await page.getByTestId("withdrawal-cancel-confirm-8").getAttribute("aria-disabled"), "true", "no reason, no cancellation");
    await page.getByTestId("withdrawal-cancel-reason-8").fill("المسوّقة طلبت الإلغاء هاتفياً");
    await page.screenshot({ path: path.join(out, "withdrawal-cancel.png") });
    await page.getByTestId("withdrawal-cancel-confirm-8").click();
    await page.getByText("أُلغي طلب القبض وعاد المبلغ لرصيد المسوّقة", { exact: true }).waitFor();
    assert.deepEqual(calls.filter((c) => c.path.endsWith("/captain_cancel_withdrawal")).map((c) => [c.body.p_id, c.body.p_reason]), [["w8", "المسوّقة طلبت الإلغاء هاتفياً"]]);
    await page.getByTestId("withdrawal-8").waitFor({ state: "detached" });
    // Handing a pickup on: a colleague of his province and a note for him, both required.
    await page.getByTestId("withdrawal-assign-9").click();
    await page.getByTestId("withdrawal-peer-c3").waitFor();
    await page.getByTestId("withdrawal-assign-note-9").fill("أنا خارج المنطقة اليوم");
    assert.equal(await page.getByTestId("withdrawal-assign-confirm-9").getAttribute("aria-disabled"), "true", "no colleague chosen, nothing is sent");
    await page.getByTestId("withdrawal-peer-c3").click();
    await page.getByRole("button", { name: "إسناد إلى رامي", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "withdrawal-assign.png") });
    await page.getByTestId("withdrawal-assign-confirm-9").click();
    await page.getByText("أُسند طلب القبض إلى رامي", { exact: true }).waitFor();
    assert.deepEqual(calls.filter((c) => c.path.endsWith("/captain_assign_withdrawal")).map((c) => [c.body.p_id, c.body.p_captain, c.body.p_note]), [["w9", "c3", "أنا خارج المنطقة اليوم"]]);
    await page.getByTestId("withdrawal-9").waitFor({ state: "detached" });
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    await page.getByTestId("order-" + handoffOrder.id).getByRole("button", { name: "توسيع الطلب", exact: true }).click();
    await page.getByTestId("order-" + handoffOrder.id).getByRole("button", { name: /^كل تفاصيل الطلب/ }).click();
    await page.getByTestId("edit-items").click();
    await page.getByTestId("edit-add").click();
    await page.getByTestId("add-p3").click();
    await page.getByText("بانتظار تسعير المسوّقة", { exact: true }).waitFor();
    await page.getByTestId("changes-bar").getByText("تغيير واحد", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "edit-items.png") });
    // Closing with the change asks first; «متابعة التعديل» keeps it, and «مراجعة» lists it before saving.
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("edit-leave").waitFor();
    await page.screenshot({ path: path.join(out, "edit-items-leave.png") });
    await page.getByRole("button", { name: "متابعة التعديل", exact: true }).click();
    // On the web the bar that faded out under the question lingers as a copy for its 150ms fade: wait for the one bar.
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="changes-bar"]').length === 1);
    await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
    await page.getByTestId("edit-review").waitFor();
    await page.screenshot({ path: path.join(out, "edit-items-review.png") });
    // A second change, taken back in the review: the footer («حفظ التعديل») stays put while the row fades and the rest glide.
    await page.getByRole("button", { name: "رجوع للتعديل", exact: true }).click();
    // The list that left for the review lingers the same way when she comes straight back: wait for the one list.
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="زيادة مجموعة العناية اليومية"]').length === 1);
    await page.getByRole("button", { name: "زيادة مجموعة العناية اليومية", exact: true }).click();
    await page.getByTestId("changes-bar").getByText("تغييران", { exact: true }).waitFor();
    await page.getByTestId("changes-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
    await page.getByTestId("edit-review").waitFor();
    await page.waitForTimeout(500);
    const editSaveBefore = await page.getByTestId("edit-save").boundingBox();
    await page.getByRole("button", { name: "التراجع عن تغيير مجموعة العناية اليومية", exact: true }).click();
    await page.waitForTimeout(90);
    await page.screenshot({ path: path.join(out, "edit-items-undo-mid.png") });
    const editSaveMid = await page.getByTestId("edit-save").boundingBox();
    await page.waitForTimeout(400);
    const editSaveAfter = await page.getByTestId("edit-save").boundingBox();
    assert.ok(Math.abs(editSaveMid.y - editSaveBefore.y) < 2 && Math.abs(editSaveAfter.y - editSaveBefore.y) < 2, "the edit footer stays put on undo");
    await page.getByTestId("edit-save").click();
    await page.getByText("حُفظ التعديل؛ منتجات بانتظار تسعير المسوّقة", { exact: true }).waitFor();
    const edit = calls.find((c) => c.path.endsWith("/captain_edit_order"));
    assert.deepEqual(edit.body.p_items.map((i) => i.product_id).sort(), ["p1", "p3"]);
    await page.getByTestId("order-" + handoffOrder.id).getByRole("button", { name: /^كل تفاصيل الطلب/ }).click();
    await page.getByTestId("edit-pending").waitFor();
    await page.screenshot({ path: path.join(out, "order-details.png") });
    await page.getByTestId("handoff").click();
    await page.getByTestId("candidate-c2").click();
    await page.getByTestId("handoff-send").click();
    await page.getByText("أُرسل الطلب إلى نور بانتظار قبوله", { exact: true }).waitFor();
    assert.ok(calls.some((c) => c.path.endsWith("/captain_handoff_offer") && c.body.p_to === "c2"));
    // Private sale: + opens the gallery, products fly to the cart, the order lands in "my private orders".
    await openPrefs();
    await page.getByText("أُرسل الطلب إلى نور بانتظار قبوله", { exact: true }).waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(out, "preferences.png") });
    // Every section whole, on a tall phone, for the design review.
    const prefsSize = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 1800 });
    for (const [title, key] of [["المظهر", "look"], ["التنقل", "nav"], ["البطاقات", "cards"], ["الطلبات", "orders"], ["التسليم", "delivery"], ["البيع الخاص","sale"], ["المال", "money"]]) {
      await prefSection(title);
      await page.getByTestId("pref-section-" + key).waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, "preferences-" + key + ".png") });
    }
    // Landscape: the section bar and the footer leave the section room to scroll.
    await page.setViewportSize({ width: 844, height: 390 });
    await prefSection("المظهر");
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "preferences-landscape.png") });
    await page.setViewportSize(prefsSize);
    await prefSection("المال");
    await verifyPreferencesWriteFailure();
    await leavePrefs();
    const oldCatalogReads = calls.filter(c => c.path.endsWith("/captain_catalog")).length;
    const selections = () => calls.filter(c => c.path.endsWith("/captain_sale_selection"));
    const oldSelections = selections().length;
    // «من الكيس» in the bar, then «بيع خاص».
    await page.getByTestId("bar-flower").click();
    await page.getByTestId("bag-sale").click();
    await page.getByTestId("sale-directory").waitFor();
    assert.equal(await page.locator('[data-testid^="sale-product-"]').count(), 0);
    assert.equal(await page.getByText("الكل", { exact: true }).count(), 0);
    assert.equal(await page.locator('[data-testid^="sale-category-"]').count(), 2);
    assert.equal(calls.filter(c => c.path.endsWith("/captain_catalog")).length, oldCatalogReads);
    assert.equal(selections().length, oldSelections, "opening a sale loads the directory only");
    await page.getByTestId("sale-find").click();
    await page.getByTestId("sale-search").fill("٦٢٩١٠٤١٥٠٠٢١٣");
    await page.getByTestId("sale-product-p3").waitFor();
    await page.getByTestId("sale-search").fill("");
    await page.getByRole("button", { name: "العودة من البحث", exact: true }).click();
    await page.getByTestId("sale-directory").waitFor();
    await page.getByTestId("sale-category-0").click();
    await page.getByTestId("sale-product-p1").waitFor();
    assert.equal(selections().at(-1).body.p_filter.category, "العناية");
    assert.equal(await page.getByTestId("sale-product-p3").count(), 0);
    await page.screenshot({ path: path.join(out, "sale-gallery.png") });
    await page.getByTestId("sale-product-p1").click();
    await page.getByTestId("sale-product-p1").click();
    await page.getByTestId("sale-cart").click();
    // His profit is his alone: it is opened by him, and written in a window of its own.
    const totalIs = (figure) => page.waitForFunction((want) => document.querySelector('[data-testid="cart-total"]')?.textContent.includes(want), figure);
    const gain = async (figure) => {
      await page.getByTestId("cart-gain-p1").click();
      await page.getByTestId("cart-profit-p1").fill(figure);
    };
    await page.getByTestId("cart-mine").click();
    await gain("6000");
    await page.getByTestId("cart-gain-save").click();
    await page.getByTestId("cart-gain-window").waitFor({ state: "detached" });
    await totalIs("62,000");
    await gain("2500");
    const cartViewport = page.viewportSize();
    // Keep the focused profit input and its action available when the usable
    // height falls to that of a phone with its keyboard open.
    await page.setViewportSize({ width: 320, height: 416 });
    await page.getByTestId("cart-profit-p1").focus();
    await page.waitForFunction(() => {
      const inside = (id) => {
        const el = document.querySelector('[data-testid="' + id + '"]');
        const rect = el?.getBoundingClientRect();
        return rect && rect.top >= 0 && rect.bottom <= innerHeight + 1 &&
          rect.left >= 0 && rect.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1;
      };
      return inside("cart-profit-p1") && inside("cart-gain-save");
    });
    await page.screenshot({path: path.join(out, "sale-cart-small.png")});
    await page.setViewportSize(cartViewport);
    await page.getByTestId("cart-gain-save").click();
    await page.getByTestId("cart-gain-window").waitFor({ state: "detached" });
    await totalIs("55,000");
    assert.equal(await page.getByTestId("cart-submit").count(), 1);
    await page.screenshot({ path: path.join(out, "sale-cart.png") });
    await page.getByTestId("sale-quote").click();
    const publicQuote=page.getByTestId("customer-quote");
    await publicQuote.waitFor();
    assert.doesNotMatch(await publicQuote.innerText(),/الملاحظة|ربحك|الإدارة/);
    assert.match(await publicQuote.innerText(),/55,000/);
    await publicQuote.getByRole("button",{name:"عودة للسلة"}).click();
    await page.getByTestId("cart-submit").click();
    // The sale is written down: its own page asks for the money and the hand-over.
    await page.getByTestId("sale-done").waitFor();
    await page.getByTestId("private-order-1300").waitFor();
    const sale = calls.find((c) => c.path.endsWith("/captain_sale_submit"));
    assert.deepEqual(sale.body.p_items, [{ product_id: "p1", qty: 2, profit: 2500 }]);
    await page.screenshot({ path: path.join(out, "private-section.png") });
    await page.getByTestId("private-deliver-1300").getByText("اسحب لتأكيد التسليم", { exact: true }).waitFor();
    await swipe("private-deliver-1300", 1);
    await page.getByTestId("sale-new").waitFor({ timeout: 5000 });
    await page.getByTestId("sale-close").click();
    await page.getByTestId("sale-done").waitFor({ state: "detached" });
    // Back to a three-second hold for the rest of the journey.
    await openPrefs("التسليم");
    await page.getByRole("radio", { name: "3 ثوانٍ", exact: true }).click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "أرباحي الخاصة", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="private-profit"]')?.textContent.includes("5,000"));
    await page.screenshot({ path: path.join(out, "private-profits.png") });
    // ---- Captain 3.1.0 motions ----
    // «⋯» opens the order's context menu; its actions do what the card's own buttons do.
    await page.getByTestId("tab-orders").click();
    const menuCard = page.locator('[data-testid^="order-0000"]').first();
    await menuCard.waitFor();
    await menuCard.getByRole("button", { name: /^إجراءات الطلب / }).click();
    const menu = page.getByTestId("context-menu");
    await menu.waitFor();
    for (const item of ["نسخ رقم الزبون", "تفاصيل الطلب"]) await menu.getByRole("menuitem", { name: item, exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "context-menu.png") });
    await menu.getByRole("menuitem", { name: "تفاصيل الطلب", exact: true }).click();
    await page.getByTestId("order-products").waitFor();
    await page.getByTestId("order-eye").click();
    await page.getByText(/فحص مؤقت لا يسجّل التسليم/).waitFor();
    const inspected = page.getByTestId("order-inspection-match");
    const deliveries = () => calls.filter(c => /\/(captain_deliver_order|set_order_status)$/.test(c.path)).length;
    const beforeInspection = deliveries();
    await inspected.click();
    await inspected.getByText("تراجع عن المطابقة").waitFor();
    await inspected.click();
    await inspected.getByText("طابقت القطع").waitFor();
    assert.equal(deliveries(), beforeInspection);
    await page.getByTestId("order-inspection-close").click();
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).first().click();
    await page.getByTestId("sheet-panel").waitFor({ state: "hidden" });
    // Pull to refresh: a short pull does nothing, a full pull refreshes once and the list settles back.
    const reads = () => calls.filter((c) => c.path.endsWith("/captain_workbench")).length;
    const box = await page.getByTestId("orders-list").boundingBox();
    const drag = async (distance) => {
      await page.mouse.move(box.x + box.width / 2, box.y + 4);
      await page.mouse.down();
      // A finger reports small steps; so does this drag.
      for (let d = 8; d <= distance; d += 8) await page.mouse.move(box.x + box.width / 2, box.y + 4 + d);
      await page.mouse.up();
    };
    // Let reads started by earlier steps (closing the sheet, background refresh) finish before counting.
    const quiet = async () => {
      for (let last = -1, i = 0; i < 50 && calls.length !== last; i++) {
        last = calls.length;
        await page.waitForTimeout(400);
      }
    };
    // The app also refreshes on its own every 20 seconds; that tick can land inside the window. A short pull that
    // refreshed would do so on every attempt, so one clean attempt out of three proves it does not.
    let before = reads(), clean = false;
    for (let attempt = 0; attempt < 3 && !clean; attempt++) {
      await quiet();
      before = reads();
      await drag(80);
      await page.waitForTimeout(600);
      clean = reads() === before;
    }
    assert.ok(clean, "a short pull does not refresh");
    // A mouse drag selects text on the web, and pressing on a selection starts a native drag; touch has neither.
    await page.evaluate(() => getSelection()?.removeAllRanges());
    await quiet();
    before = reads();
    await drag(260);
    for (let i = 0; i < 40 && reads() === before; i++) await page.waitForTimeout(100);
    assert.ok(reads() > before, "a full pull refreshes");
    await page.waitForTimeout(900);
    assert.equal(
      await page.getByTestId("pull-indicator").evaluate((e) => Number(getComputedStyle(e).opacity)),
      0,
      "the list settles back after the refresh",
    );
    await openPrefs();
    await page.getByTestId("theme-night").click();
    await applyPrefs();
    await page.getByTestId("captain-theme-night").waitFor();
    // React Native Web AppState binds to document visibility, just like native uses its lifecycle.
    sessionCutoff = true;
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        value: "visible",
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await Promise.race([
      renewing,
      page.getByTestId("session-checking").waitFor({ timeout: 8000 }),
    ]);
    await page.getByTestId("session-checking").waitFor();
    assert.equal(
      await page.getByText("يلزم تسجيل دخول جديد", { exact: true }).count(),
      0,
    );
    assert.equal(await page.getByTestId("login-phone").count(), 0);
    await renewing;
    finishRenewal();
    // Still on the preferences after the renewal, on their first section.
    await page.getByTestId("pref-section-look").getByRole("heading", { name: "ثيم التطبيق", exact: true }).waitFor();
    await page.reload();
    await home.waitFor();
    await page.getByTestId("captain-theme-night").waitFor();
    await page.getByTestId("tab-orders").click();
    await page
      .getByRole("button", { name: "حالة قيد التوصيل", exact: true })
      .click();
    await page.getByTestId("basket-button").waitFor();

    // ───── Captain 3.4 on an updated server ─────
    const norm = (v) => v.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u200e\u200f\u061c]/g, "");
    const t = orders.find((o) => o.status === "in_delivery" && o.order_source !== "captain_sale");
    assert.ok(t, "an order in delivery for the 3.4 checks");
    orders = orders.map((o) => (o.id === t.id ? { ...o, content_revision: 1, area_id: "a1", total: 60000 } : o));
    const ledgerRows = [
      { seq: 11, at: now(), kind: "collection", title: "تحصيل طلب", amount: 100000, currency: "ل.س", direction: "in", before: 500000, after: 600000, source: "live", status: "posted", order_no: 1235, party: "سارة أحمد" },
      { seq: 12, at: now(), kind: "pickup_payout", title: "صرف طلب قبض", amount: -50000, currency: "ل.س", direction: "out", before: 600000, after: 550000, source: "live", status: "posted", request_no: 4, party: "ميرا", fee: 2000, net: 48000 },
      { seq: 13, at: now(), kind: "admin_payment", title: "تسديد للإدارة", amount: -200000, currency: "ل.س", direction: "out", before: 550000, after: 350000, source: "live", status: "posted", party: "الإدارة" },
    ];
    ops34 = {
      revision: 2, seen: null, lastChanges: [{ field: "total", before: 65000, after: 60000 }],
      followups: [], decisions: [], settings: {}, areas: [{ id: "a1", name: "المزة", province: "دمشق" }],
      revisions: [{ order_id: t.id, revision: 2, seen: null, changes: [{ field: "total", before: 65000, after: 60000 }] }],
      ledger: ledgerRows,
      overview: { currency: "ل.س", balance: 350000, peer_available: 250000, peer_reserved: 100000, as_of: now(), from: "2026-12-01", to: "2026-12-01", opening: 500000, closing: 350000,
        flow: { count: 3, in: 100000, out: 250000, net: -150000 }, orders: { count: 1, value: 100000, collected: 100000 },
        pickups: { count: 1, deducted: 50000, net: 48000, fees: 2000 }, payments: { count: 1, total: 200000 }, wages: { delivery: 5000, pickup: 2000, paid: null },
        adjustments: { count: 0, total: 0 }, days: [{ day: "2026-12-01", delivered: 1 }], recent: ledgerRows.slice().reverse(), backfilled_until: null },
      round: { captain: "محمد التجريبي", from: now(), to: now(), currency: "ل.س", last_seq: 13, delivered: [{ order_id: t.id, order_no: 1235, customer: "سارة أحمد", amount: 100000, at: now() }],
        postponed: [], returns: [], money: { opening: 500000, collections: 100000, pickups: 50000, payments: 200000, adjustments: 0, closing: 350000 },
        wages: { orders: 5000, pickups: 2000, gifts: 0, exchanges: 0, incentives: 0, total: 7000, sham: 0 },
        cash: { custody: 350000, handed: 0, given: 0, held: 350000, sham: 0, pocket: 350000, own: 7000, shipping: 0, shipping_held: 0 },
        operations: ledgerRows.slice().reverse(), operations_count: 3, previous: null },
    };
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    // Edit after dispatch: one compact alert, a before/after comparison, an acknowledgement tied to the revision.
    const revPill = page.getByTestId("ops-rev-" + t.id);
    await revPill.waitFor();
    assert.match(norm(await revPill.innerText()), /المطلوب صار 60,000 ل\.س بدل 65,000 ل\.س/);
    await page.screenshot({ path: path.join(out, "ops-revision-pill.png") });
    // A revision already received on this device must stop delivery without even calling the server.
    const writesBeforeReview = getDeliveries().length;
    await page.getByTestId("order-" + t.id).getByRole("button", { name: "تم التسليم", exact: true }).click();
    await page.getByTestId("confirm-delivery-hold").click({ delay: 3200 });
    await page.getByText("تغيّر الطلب أثناء التأكيد", { exact: true }).waitFor();
    assert.equal(orders.find((o) => o.id === t.id).status, "in_delivery", "the stale confirmation collects nothing");
    await page.screenshot({ path: path.join(out, "ops-revision-conflict.png") });
    await page.getByTestId("revision-ack").click();
    await page.getByTestId("sheet-panel").waitFor({ state: "hidden" });
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_ack_revision")).at(-1).body.p_revision, 2);
    assert.equal(getDeliveries().length, writesBeforeReview, "review and acknowledgement must never submit a delivery");
    orders = orders.map((o) => (o.id === t.id ? { ...o, content_revision: 2 } : o));
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    assert.equal(await page.getByTestId("ops-rev-" + t.id).count(), 0, "the acknowledged revision clears the alert");
    // 3.7: «قيد التوصيل» opens grouped by area (the owner's default where orders are worked); the chip turns it off.
    await page.getByTestId("area-a1").waitFor();
    assert.match(norm(await page.getByTestId("area-a1").innerText()), /المزة/);
    await page.screenshot({ path: path.join(out, "ops-group-area.png") });
    await page.getByTestId("area-a1").click();
    await page.getByTestId("order-" + t.id).waitFor({ state: "detached" });
    await page.getByTestId("area-a1").click();
    await page.getByTestId("order-" + t.id).waitFor();
    await page.getByTestId("group-area").click();
    await page.getByTestId("area-a1").waitFor({ state: "detached" });
    await page.waitForTimeout(400);
    // 3.7: the lens sheet: one sort per state with a live preview; a lens that is not the default shows a gold dot.
    assert.equal(await page.getByTestId("lens-dot").count(), 1, "turning area off is already a custom lens");
    await page.getByTestId("lens-open").click();
    await page.getByTestId("lens-sheet").waitFor();
    for (const sort of ["plan", "note", "started", "amount", "manual"]) await page.getByTestId("lens-sort-" + sort).waitFor();
    await page.getByTestId("lens-sort-amount").click();
    await page.getByTestId("lens-preview").waitFor();
    await page.screenshot({ path: path.join(out, "lens-sheet.png") });
    await page.getByTestId("lens-apply").click();
    await page.getByTestId("lens-sheet").waitFor({ state: "detached" });
    await page.getByText("الأعلى مبلغاً", { exact: true }).waitFor();
    // 3.7: arranging starts after a two-second hold; a small hint above the bottom bar counts down, then the list opens.
    const second = { ...t, id: "00000000-0000-0000-0000-00000000f288", order_no: 1288, customer_name: "طلب للترتيب", total: 10, items_total: 10, created_at: now() };
    orders = [...orders, second];
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("fresh-orders").click();
    await page.getByTestId("order-" + second.id).waitFor();
    await page.waitForTimeout(700);
    await page.getByTestId("arrange-hold").scrollIntoViewIfNeeded();
    await page.getByTestId("arrange-hold").hover();
    await page.mouse.down();
    await page.getByTestId("arrange-hint").waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "arrange-hint.png") });
    await page.waitForTimeout(1700);
    await page.mouse.up();
    const arrangeScreen = page.getByTestId("arrange-screen");
    await arrangeScreen.waitFor();
    const rowOrder = () => arrangeScreen.locator('[data-testid^="arrange-"][data-testid*="-0000-"]').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute("data-testid"), top: e.getBoundingClientRect().top })).sort((a, b) => a.top - b.top).map((x) => x.id));
    const arrangedBefore = await rowOrder();
    await page.screenshot({ path: path.join(out, "arrange.png") });
    if (arrangedBefore.length >= 2) {
      // Drag the first order below the second by its handle.
      const handle = await arrangeScreen.getByLabel(/^اسحب لترتيب/).first().boundingBox();
      await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + i * 10);
      await page.mouse.up();
      await page.waitForTimeout(600);
      const arrangedAfter = await rowOrder();
      assert.deepEqual(arrangedAfter.slice(0, 2), [arrangedBefore[1], arrangedBefore[0]], "the dragged order lands below the next one");
    }
    // «N تغييرات»: the moved order is counted in the bar, which saves it.
    await page.getByTestId("arrange-bar").getByRole("button", { name: "مراجعة التغييرات", exact: true }).click();
    await page.getByTestId("arrange-review").getByText("الطلبات", { exact: true }).waitFor();
    await page.getByTestId("arrange-apply").click();
    await page.getByText("حُفظ ترتيبك", { exact: true }).waitFor();
    assert.equal(arrangedBefore.length, 2, "two orders were arranged");
    orders = orders.filter((o) => o.id !== second.id);
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("order-" + second.id).waitFor({ state: "detached" });
    if (arrangedBefore.length >= 2) await page.getByText("ترتيبي اليدوي", { exact: true }).waitFor();
    // New orders wait behind «طلبات جديدة (N)»; the list does not move.
    const fresh = { ...t, id: "00000000-0000-0000-0000-00000000f299", order_no: 1299, customer_name: "زبون جديد", content_revision: 1 };
    orders = [...orders, fresh];
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("fresh-orders").waitFor();
    assert.match(norm(await page.getByTestId("fresh-orders").innerText()), /طلب جديد · اضغط لعرضه/);
    assert.match(await page.getByTestId("fresh-orders").getAttribute("aria-label"), /طلبات جديدة \(1\)/);
    assert.equal(await page.getByTestId("order-" + fresh.id).count(), 0, "the new order is not inserted while working");
    const ordersSearch = page.getByTestId("orders-search");
    await ordersSearch.click({ timeout: 5000 });
    assert.ok(await ordersSearch.evaluate((input) => input === document.activeElement), "the new-orders badge must leave search tappable");
    await ordersSearch.blur();
    await page.screenshot({ path: path.join(out, "ops-fresh-badge.png") });
    await page.getByTestId("fresh-orders").click();
    await page.getByTestId("order-" + fresh.id).waitFor();
    // «لم يتم الرد»: the WhatsApp offer once after the save, then «ذكّرني أتصل».
    await page.getByTestId("order-" + fresh.id).getByRole("button", { name: "تغيير حالة الطلب", exact: true }).click();
    await page.getByTestId("sheet-panel").getByRole("radio", { name: "لم يتم الرد" }).click();
    await page.getByTestId("sheet-panel").getByRole("button", { name: "احفظ: لم يتم الرد", exact: true }).click();
    await page.getByText("إبلاغ الزبون عبر واتساب؟", { exact: true }).waitFor();
    assert.match(await page.getByTestId("wa-text").inputValue(), /مرحباً زبون جديد/);
    assert.match(await page.getByTestId("wa-text").inputValue(), /رقم 1299/);
    await page.screenshot({ path: path.join(out, "ops-whatsapp.png") });
    await page.getByRole("button", { name: "لاحقاً", exact: true }).click();
    await page.getByTestId("all-statuses").click();
    await page.getByTestId("filter-no_answer").click();
    await page.getByTestId("order-" + fresh.id).getByRole("button", { name: "إجراءات الطلب 1299", exact: true }).click();
    await page.getByRole("menuitem", { name: "ذكّرني أتصل" }).click().catch(() => page.getByText("ذكّرني أتصل", { exact: true }).click());
    await page.getByTestId("call-30").click();
    await page.getByTestId("call-save").click();
    await page.getByTestId("ops-call-" + fresh.id).waitFor();
    const due = calls.filter((c) => c.path.endsWith("/captain_set_call_reminder")).at(-1).body.p_due;
    const calendarDay = value => new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
    const reminderDay = calendarDay(due) === calendarDay(Date.now()) ? 'اليوم' : 'غداً';
    assert.ok(norm(await page.getByTestId("ops-call-" + fresh.id).innerText()).includes('متابعة ' + reminderDay + '، '), 'The reminder label follows its actual Damascus calendar day, including midnight');
    assert.ok(new Date(calls.filter((c) => c.path.endsWith("/captain_set_call_reminder")).at(-1).body.p_due) > new Date(Date.now() + 25 * 60000));
    assert.equal(orders.find((o) => o.id === fresh.id).status, "no_answer", "a reminder never changes the status");
    await page.screenshot({ path: path.join(out, "ops-call-reminder.png") });
    // «حسابي» as the financial centre, the day ledger with balances before/after, a receipt and a statement.
    await page.getByTestId("tab-account").click();
    await page.getByTestId("how-formed").waitFor();
    // Peer cash transfers can leave cents in custody. The real financial centre must agree visually with its
    // accessible value after a fractional -> whole -> fractional update and a superseded animation target.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    const financeBalance = async (value, period, settle = true) => {
      ops34.overview = { ...ops34.overview, balance: value, as_of: now() };
      await page.getByTestId("account-screen").getByRole("radio", { name: period, exact: true }).click();
      const expected = value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "\u00a0ل.س";
      await page.getByTestId("account-screen").getByLabel(expected, { exact: true }).waitFor();
      if (settle) await page.waitForFunction((text) => {
        const number = Array.from(document.querySelectorAll('[aria-label]')).find(el => el.getAttribute('aria-label') === text);
        // The digits and the half-size currency are separate texts (8 December 2026): compare without the space.
        return number?.textContent.replace(/\s/g, "") === text.replace(/\s/g, "");
      }, expected, { timeout: 3000 });
    };
    await financeBalance(500.25, "آخر 7 أيام");
    await financeBalance(501, "هذا الشهر");
    await financeBalance(501.75, "اليوم");
    await financeBalance(520.25, "آخر 7 أيام", false);
    await financeBalance(530.75, "هذا الشهر");
    await page.screenshot({ path: path.join(out, "ops-finance-cents.png") });
    await financeBalance(350000, "اليوم");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.screenshot({ path: path.join(out, "ops-finance.png") });
    // 3.7 «حسابي» as a bank's home screen: the custody card split into available and reserved, quick actions, the
    // period's money in and out, the wages apart from the custody, and the ledger grouped by day.
    const account = page.getByTestId("account-screen");
    await page.getByTestId("custody-split").waitFor();
    await page.getByTestId("custody-split").getByLabel(/^متاح للتحويل والتسديد 250,000.ل\.س، محجوز لتحويل معلّق 100,000.ل\.س$/).waitFor();
    await page.getByTestId("wages-card").waitFor();
    assert.match(norm(await page.getByTestId("wages-card").getAttribute("aria-label")), /أجورك: 7,000 ل\.س/);
    await page.locator('[data-testid^="day-"]').first().waitFor();
    await page.getByTestId("feed-row-12").waitFor();
    const accountSize = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 2000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "finance-full.png") });
    // The same screen in «أزرق الساحل» (the owner's theme), at 390 and on a 320 phone.
    // On a 3.4 server the preferences live behind «المزيد».
    const themeFromHub = async (theme) => {
      await page.getByTestId("open-hub").click();
      await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).click();
      await page.getByTestId("settings-look").click();
      await page.getByTestId("theme-" + theme).click();
      await applyPrefs();
      await page.getByRole("button",{name:"رجوع إلى الإعدادات",exact:true}).click();
      await leavePrefs();
      await page.getByTestId("tab-account").click();
      await page.getByTestId("custody-card").waitFor();
    };
    await themeFromHub("coast");
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "finance-full-coast.png") });
    await page.setViewportSize({ width: 320, height: 1900 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "finance-320-coast.png") });
    await page.setViewportSize(accountSize);
    await themeFromHub("night");
    // An entry opens its receipt: a ticket with the reason, the references and the balance before and after.
    await page.getByTestId("feed-row-12").click();
    await page.getByTestId("entry-receipt").getByText(/صافي 48,000 للمسوّقة وأجرة 2,000/).waitFor();
    await page.screenshot({ path: path.join(out, "finance-receipt.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("entry-receipt").waitFor({ state: "detached" });
    // «كيف تكوّن؟» builds the balance step by step and says it reconciles to the cent.
    await page.getByTestId("how-formed").click();
    await page.getByTestId("how-waterfall").waitFor();
    await page.getByTestId("how-balanced").waitFor();
    await page.screenshot({ path: path.join(out, "finance-how.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("how-waterfall").waitFor({ state: "detached" });
    // A custom period on a real calendar: a quick range, applied, reaches the server; then back to today.
    await account.getByRole("radio", { name: "فترة مخصصة", exact: true }).click();
    await page.getByTestId("range-calendar").waitFor();
    await page.getByRole("radio", { name: "آخر 30 يوماً", exact: true }).click();
    await page.screenshot({ path: path.join(out, "finance-range.png") });
    await page.getByTestId("range-apply").click();
    await page.getByTestId("range-edit").waitFor();
    const customRead = calls.filter((c) => c.path.endsWith("/captain_account_overview")).at(-1).body;
    assert.notEqual(customRead.p_from, customRead.p_to, "the custom period reaches the server");
    await account.getByRole("radio", { name: "اليوم", exact: true }).click();
    await page.getByTestId("range-edit").waitFor({ state: "detached" });
    // Hiding the amounts: the eye turns and the custody card reads ••••; showing them brings the balance back.
    await page.getByTestId("toggle-amounts").click();
    await page.getByTestId("custody-card").getByText("••••", { exact: true }).first().waitFor();
    await page.screenshot({ path: path.join(out, "finance-hidden.png") });
    await page.getByTestId("toggle-amounts").click();
    await page.getByTestId("custody-card").getByLabel(/350,000/).first().waitFor();
    await page.getByTestId("ledger-all").click();
    await page.getByTestId("ledger-row-12").waitFor();
    assert.match(norm(await page.getByTestId("ledger-row-12").innerText()), /قبل 600,000 ل\.س/);
    assert.match(norm(await page.getByTestId("ledger-row-12").innerText()), /بعد 550,000 ل\.س/);
    await page.screenshot({ path: path.join(out, "ops-ledger.png") });
    await page.getByTestId("ledger-row-12").click();
    await page.getByTestId("entry-receipt").getByText(/صافي 48,000 للمسوّقة وأجرة 2,000/).waitFor();
    await page.screenshot({ path: path.join(out, "ops-entry-receipt.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await page.getByTestId("shortcut-كشف حساب").click();
    await page.getByTestId("statement-preview").click();
    await page.getByTestId("statement-doc").getByText("NC-ST-12", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "ops-statement.png") });
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    // He closes his own round (owner, 29 December 2026): what must be with him, his count against it, then a numbered statement.
    // Nobody reviews it, and nothing moves cash or stock.
    await page.getByTestId("close-round").click();
    await page.getByTestId("round-closing").waitFor();
    assert.match(norm(await page.getByTestId("round-closing").innerText()), /350,000/);
    assert.match(norm(await page.getByTestId("round-lead").innerText()), /يجب أن يكون معك\s*350,000[\s\S]*طلب واحد[\s\S]*7,000 ل\.س/);
    await page.screenshot({ path: path.join(out, "ops-round.png") });
    // An order of the list opens over the page; closing it gives him the list he left.
    await page.getByTestId("round-open").click();
    await page.getByTestId("round-list-open").getByRole("button").filter({ hasText: /#\d+/ }).first().click();
    await page.getByTestId("round-list-open").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("round-list-open").waitFor();
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("round-list-open").waitFor({ state: "detached" });
    await page.getByTestId("round-submit").click();
    await page.getByTestId("round-ask").getByText("لم تعدّ نقدك بعد", { exact: true }).waitFor();
    await page.getByTestId("round-ask-count").click();
    await page.getByTestId("round-note-5000-count").fill("69");
    await page.getByTestId("round-count-rest").getByText("بقي 5,000 من 350,000", { exact: true }).waitFor();
    await page.getByTestId("round-note-5000-more").click();
    await page.getByTestId("round-count-rest").getByText("مطابق للمطلوب", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "ops-round-count.png") });
    await page.getByTestId("round-count-compare").click();
    await page.getByTestId("round-count-screen").waitFor({ state: "detached" });
    assert.match(norm(await page.getByTestId("round-count").innerText()), /نقدك كامل/);
    await page.getByTestId("round-submit").click();
    await page.getByTestId("round-ask").getByText("ما زالت في جولتك طلبات", { exact: true }).waitFor();
    // The connection drops under the press: he is told that it did not close, and the next press closes it under the same number.
    ops34.loseClosing = true;
    await page.getByTestId("round-ask-close").click();
    await page.getByTestId("round-notice").getByText(/ولم تُغلق جولتك بعد/).waitFor();
    await page.getByTestId("round-submit").click();
    await page.getByTestId("round-ask-close").click();
    await page.getByTestId("round-done").getByText("كشف الجولة رقم 5", { exact: true }).waitFor();
    const closings = calls.filter((c) => c.path.endsWith("/captain_close_round")).map((c) => c.body), closing = closings.at(-1);
    assert.equal(closings.length, 2);
    assert.equal(closings[0].p_request, closing.p_request, "one number for one closing");
    assert.equal(closing.p_expected_last_seq, 13);
    assert.deepEqual(closing.p_count, { notes: { 5000: 70 }, sham: 0, own: false, expected: 350000 });
    assert.doesNotMatch(norm(await page.getByTestId("round-done").innerText()), /بانتظار|المراجعة/, "a closed round waits for nobody");
    await page.screenshot({ path: path.join(out, "ops-round-done.png") });
    await page.getByTestId("round-finish").click();
    // «المزيد»: destinations that are not on the bar stay reachable.
    await page.getByTestId("open-hub").click();
    await page.getByRole("button",{name:"العمليات المالية",exact:true}).click();
    await page.getByTestId("hub-withdrawals").waitFor();
    await page.screenshot({ path: path.join(out, "ops-hub.png") });
    // Preferences opened from «الإعدادات» say where back goes, and go there.
    await page.getByTestId("hub-preferences").click();
    await page.getByRole("button", { name: "رجوع إلى الأقسام", exact: true }).click();
    await page.getByTestId("hub-screen").waitFor();
    // «جوائز NatureCare Plus»: marketers' Plus rewards use their own delivery task, without entering the sale/cash path.
    await page.getByTestId("hub-screen").getByRole("button",{name:"جوائز NatureCare Plus",exact:true}).click();
    const club=page.getByTestId("club-rewards-screen"),clubSheet=page.getByTestId("club-sheet");
    await club.getByRole("heading",{name:"جوائز NatureCare Plus",exact:true}).waitFor();
    await club.getByRole("img",{name:"NatureCare Plus",exact:true}).waitFor();
    await club.getByText("ليلى حسن",{exact:true}).waitFor();
    await club.getByText("المزة، بجانب الحديقة",{exact:true}).waitFor();
    assert.equal(norm(await club.getByTestId("club-ready-count").innerText()),"3","three ready to hand over (unknown is never shown as zero)");
    // What he can hand over now comes first; what the console still prepares comes last and cannot be confirmed.
    const clubOrder=await club.locator('[data-testid^="club-task-"]').evaluateAll((els)=>els.map((e)=>e.dataset.testid));
    assert.deepEqual(clubOrder,["club-task-900","club-task-903","club-task-902","club-task-901"]);
    await page.screenshot({path:path.join(out,"club-assigned.png")});
    await club.getByTestId("club-task-901").click();
    await clubSheet.getByText("تجهّزها الإدارة الآن؛ يصلك إشعار حين تصبح معك جاهزة للتسليم.",{exact:true}).waitFor();
    assert.equal(await clubSheet.getByTestId("club-confirm").count(),0,"a reward still being prepared cannot be confirmed");
    await clubSheet.getByRole("button",{name:"رجوع إلى الجوائز",exact:true}).click();
    await clubSheet.waitFor({state:"detached"});
    // «المسلّمة» before any delivery: an honest empty state.
    await club.getByRole("tab",{name:"المسلّمة",exact:true}).click();
    await club.getByTestId("club-empty").getByText("لم تسلّم جوائز بعد",{exact:true}).waitFor();
    await club.getByRole("tab",{name:"بانتظار التسليم",exact:true}).click();
    // The console edits the reward while he confirms: refused (stale), the changed address is shown and marked, and
    // he confirms again at the new revision. Success only after the server's answer.
    await club.getByTestId("club-task-900").click();
    await clubSheet.getByTestId("club-free-note").getByText("الجائزة مجانية للمستلمة: لا تحصّل أي مبلغ.",{exact:true}).waitFor();
    await clubSheet.getByTestId("club-free-note").getByText("يخرج المنتج من مخزونك مرة واحدة عند تأكيد التسليم.",{exact:true}).waitFor();
    // What is confirmed sits right above the control, and the control names the action.
    await clubSheet.getByText("أكّد بعد أن تستلم ليلى حسن الهدية بيدها.",{exact:true}).waitFor();
    await clubSheet.getByTestId("club-confirm").getByText("اضغط مطوّلًا لتأكيد التسليم",{exact:true}).waitFor();
    await clubSheet.getByText("تسليم باليد في عنوان المسوّقة",{exact:true}).waitFor();
    const clubHold=clubSheet.getByRole("button",{name:/تأكيد تسليم الجائزة/});
    await clubHold.click({delay:300});assert.equal(clubDeliveries,0,"a short press cannot deliver a physical prize");
    await clubHold.click({delay:3200});
    await clubSheet.getByTestId("club-refusal").getByText("تغيّرت بيانات الجائزة",{exact:true}).waitFor();
    assert.equal(norm(await clubSheet.getByTestId("club-changed-fields").innerText()),"تغيّر: عنوان التسليم","the note names what changed");
    await clubSheet.getByText("المزة، شارع الجلاء",{exact:true}).waitFor();
    await clubSheet.getByText("عدّلتها الإدارة",{exact:true}).waitFor();
    assert.equal(clubDeliveries,0,"a stale confirmation records nothing");
    assert.equal(await clubSheet.getByText("تم تسليم الجائزة #900",{exact:true}).count(),0);
    assert.equal(await clubSheet.getByTestId("club-confirm").count(),0,"confirming again waits until he has reviewed the change");
    await clubSheet.getByTestId("club-back-link").waitFor();
    await page.screenshot({path:path.join(out,"club-stale-refusal.png")});
    await clubSheet.getByRole("button",{name:"راجعت التعديل",exact:true}).click();
    await clubHold.click({delay:3200});
    await clubSheet.getByText("تم تسليم الجائزة #900",{exact:true}).waitFor();assert.equal(clubDeliveries,1);
    assert.equal(calls.filter((c)=>c.path.endsWith("/club_reward_action")).at(-1).body.p_revision,3,"confirmed at the revision he reviewed");
    await page.screenshot({path:path.join(out,"club-delivery-receipt.png")});
    await clubSheet.getByRole("button",{name:"تم",exact:true}).click();
    await clubSheet.waitFor({state:"detached"});
    assert.equal(await club.getByTestId("club-task-900").count(),0,"the delivered reward leaves the waiting list");
    // The answer is lost after the server recorded the delivery: the app re-reads and shows the server's result.
    await club.getByTestId("club-task-903").click();
    await clubSheet.getByRole("button",{name:/تأكيد تسليم الجائزة/}).click({delay:3200});
    await clubSheet.getByText("تم تسليم الجائزة #903",{exact:true}).waitFor();assert.equal(clubDeliveries,2,"recorded once");
    await clubSheet.getByRole("button",{name:"تم",exact:true}).click();
    await clubSheet.waitFor({state:"detached"});
    // Moved to another captain: refused, nothing recorded, and the way back to the list where it no longer shows.
    await club.getByTestId("club-task-902").click();
    await clubSheet.getByRole("button",{name:/تأكيد تسليم الجائزة/}).click({delay:3200});
    await clubSheet.getByTestId("club-refusal").getByText("حُوّلت هذه الجائزة إلى كابتن آخر",{exact:true}).waitFor();
    assert.equal(clubDeliveries,2);
    assert.equal(await clubSheet.getByTestId("club-confirm").count(),0,"no confirmation for a reward that is no longer his");
    await page.screenshot({path:path.join(out,"club-reassigned.png")});
    await clubSheet.getByTestId("club-refusal-back").click();
    await clubSheet.waitFor({state:"detached"});
    assert.equal(await club.getByTestId("club-task-902").count(),0);
    assert.equal(norm(await club.getByTestId("club-ready-count").innerText()),"0");
    // A refresh that fails says so in the summary's status line, with the last good update; nothing below moves.
    const tabsY=async()=>(await club.getByRole("tablist").boundingBox()).y;
    const tabsBefore=await tabsY();
    clubDown=true;
    await club.getByTestId("club-refresh").click();
    await club.getByTestId("club-refresh-error").getByText(/^تعذّر التحديث دون اتصال\s+آخر تحديث /).waitFor();
    assert.equal(await tabsY(),tabsBefore,"the failure does not push the list");
    await club.getByTestId("club-task-901").waitFor();
    clubDown=false;
    await club.getByRole("button",{name:"إعادة محاولة التحديث",exact:true}).click();
    await club.getByTestId("club-refresh-error").waitFor({state:"detached"});
    await club.getByRole("tab",{name:"المسلّمة",exact:true}).click();
    await club.getByTestId("club-task-900").getByText("ليلى حسن",{exact:true}).waitFor();
    await club.getByTestId("club-task-903").waitFor();
    assert.equal(clubDeliveries,2);
    await page.getByRole("button",{name:"رجوع إلى الأقسام",exact:true}).click();
    await page.getByTestId("hub-screen").waitFor();
    await page.getByTestId("tab-account").click();await page.getByTestId("open-hub").click();
    // Pickups: every state as a filter, the floating custody counter.
    await page.getByRole("button",{name:"العمليات المالية",exact:true}).click();
    await page.getByTestId("hub-withdrawals").click();
    await page.getByTestId("pickup-filter-new").waitFor();
    assert.equal(await page.getByTestId("pickup-filter-all").count(), 0);
    await page.getByTestId("custody-fab").waitFor();
    await page.screenshot({ path: path.join(out, "ops-pickups.png") });
    // The pickup he cancelled earlier stays in «ملغى» with its reason (a server with every state).
    await page.getByTestId("pickup-filter-cancelled").click();
    await page.getByTestId("pickup-done-8").getByText("السبب: «المسوّقة طلبت الإلغاء هاتفياً»", { exact: true }).waitFor();
    await page.getByTestId("pickup-filter-delivered").click();
    await page.getByTestId("pickup-done-7").waitFor();
    assert.equal(await page.getByTestId("pickup-done-8").count(), 0);
    // ───── «إيداعات المحفظة» (investment section): cash the captain collects for an investor's wallet ─────
    // The opposite of a pickup: cash ENTERS his custody, in full and once, when the server records what he received.
    // A server without the section (every step so far): no way in anywhere, and nothing else changes.
    await page.getByTestId("tab-home").click();
    await page.getByTestId("dashboard-screen").waitFor();
    assert.equal(await page.getByTestId("home-invest-deposits").count(), 0);
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").waitFor();
    assert.equal(await page.getByTestId("quick-invest-deposits").count(), 0);
    assert.equal(await page.getByTestId("summary-invest").count(), 0);
    assert.equal(await page.getByTestId("feed-kind-invest").count(), 0);
    await page.getByTestId("open-hub").click();
    await page.getByTestId("hub-screen").waitFor();
    const financialHub = page.getByRole("button",{name:"العمليات المالية",exact:true});
    await financialHub.click();
    await page.getByTestId("hub-payment-requests").waitFor();
    assert.equal(await page.getByTestId("hub-invest-deposits").count(), 0);
    await page.getByRole("button",{name:"العمل",exact:true}).click();
    await page.getByTestId("hub-exchanges").waitFor();
    // The section is switched on. One deposit of two days ago was corrected by the administration this morning (its
    // correction is the day's first ledger entry); seven requests wait: one taken as asked, one the console edits while
    // he confirms and of which he then takes less, one whose answer is lost, one whose answer is lost with the
    // connection, one he could not collect, one cancelled meanwhile and one moved to another captain.
    const opsBeforeInvest = { ledger: ops34.ledger, overview: ops34.overview, round: ops34.round };
    const depositRow = (no, name, amount, extra = {}) => ({ id: "dep-" + no, deposit_no: no, status: "pending", amount, revision: 1, created_at: daysAgo(0.01 * (40 - no)), name, phone: "09330000" + no, area: "المزة", ...extra });
    ops34.ledger = [{ seq: 10, at: now(), kind: "invest_deposit_reversal", title: "تصحيح إيداع محفظة", amount: -120000, currency: "ل.س", direction: "out", before: 620000, after: 500000, source: "live", status: "posted",
      invest_deposit_id: "dep-20", deposit_no: 20, party: "دانا الخطيب", why: "تغيّرت عهدتك -120,000 ل.س: تصحيح إيداع محفظة NC-DEP-20." }, ...ops34.ledger];
    ops34.overview = { ...ops34.overview, opening: 620000, flow: { count: 4, in: 100000, out: 370000, net: -270000 }, invest_deposits: { count: 0, total: -120000 }, recent: ops34.ledger.slice().reverse() };
    const heldNow = (closing) => ({ ...ops34.round.cash, custody: closing, held: closing, pocket: closing });
    ops34.round = { ...ops34.round, money: { ...ops34.round.money, opening: 620000, invest_deposits: -120000 } };
    invest = {
      custody: 350000, confirms: 0, declines: 0, down: false,
      rows: [
        depositRow(31, "ريم العلي", 200000, { phone: "0933123456", note: "بعد الخامسة مساءً" }),
        depositRow(32, "هبة عمر", 150000, { revision: 2, area: "كفرسوسة", meanwhile: "edit" }),
        depositRow(33, "سلمى خليل", 100000, { lose: true }),
        depositRow(34, "رنا يوسف", 75000, { area: "الميدان" }),
        depositRow(35, "ميس حداد", 60000, { meanwhile: "cancel" }),
        depositRow(36, "لينا سعيد", 90000, { meanwhile: "move" }),
        depositRow(37, "نور الشامي", 50000, { lose: "offline" }),
        { ...depositRow(20, "دانا الخطيب", 120000), status: "confirmed", revision: 3, received: 120000, custody_before: 100000, custody_after: 220000, confirmed_at: daysAgo(2), reversed: true, touched: 1 },
      ],
      // A confirmed deposit is posted to his custody ledger, the period's overview and the open round.
      posted(d) {
        const seq = ops34.ledger.reduce((n, r) => Math.max(n, r.seq), 0) + 1, o = ops34.overview;
        ops34.ledger = [...ops34.ledger, { seq, at: now(), kind: "invest_deposit", title: "استلام إيداع محفظة", amount: d.received, currency: "ل.س", direction: "in", before: d.custody_before, after: d.custody_after,
          source: "live", status: "posted", invest_deposit_id: d.id, deposit_no: d.deposit_no, party: d.name,
          why: "تغيّرت عهدتك +" + d.received.toLocaleString("en-US") + " ل.س: إيداع محفظة NC-DEP-" + d.deposit_no + " · " + d.name + "." }];
        ops34.overview = { ...o, balance: d.custody_after, closing: d.custody_after, peer_available: o.peer_available + d.received,
          flow: { count: o.flow.count + 1, in: o.flow.in + d.received, out: o.flow.out, net: o.flow.net + d.received },
          invest_deposits: { count: o.invest_deposits.count + 1, total: o.invest_deposits.total + d.received }, recent: ops34.ledger.slice().reverse() };
        ops34.round = { ...ops34.round, last_seq: seq, cash: heldNow(d.custody_after), money: { ...ops34.round.money, invest_deposits: ops34.round.money.invest_deposits + d.received, closing: d.custody_after } };
      },
    };
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    // References and signed amounts are wrapped in direction isolates on screen; the comparisons read the plain text.
    const inorm = (v) => norm(v).replace(/[\u2066-\u2069\u202a-\u202e]/g, "");
    const invCalls = (fn, dep) => calls.filter((c) => c.path.endsWith("/" + fn) && (!dep || c.body.p_id === dep));
    // The ways in: «الإعدادات», «اليوم» while something waits, the financial centre, and its notification.
    // The newly available tasks insert a row above the tabs. Wait for this refresh
    // to reach the screen so the control cannot move away between press and release.
    await page.getByRole("button", { name: "إيداعات المحفظة، 7", exact: true }).waitFor();
    await financialHub.click();
    await page.getByTestId("hub-invest-deposits").waitFor();
    assert.match(inorm(await page.getByTestId("hub-invest-deposits").innerText()), /إيداعات المحفظة/);
    await page.getByTestId("tab-home").click();
    const homeInvest = page.getByTestId("home-invest-deposits");
    await homeInvest.waitFor();
    assert.equal(await homeInvest.getAttribute("aria-label"), "إيداعات محفظة بانتظار استلامك (7)");
    await homeInvest.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "invest-home-card.png") });
    await homeInvest.click();
    const inv = page.getByTestId("invest-deposits-screen"), invSheet = page.getByTestId("invest-sheet");
    const invFab = async () => inorm(await page.getByTestId("custody-fab").getAttribute("aria-label"));
    const invText = async (scope, id) => inorm(await scope.getByTestId(id).innerText()).replace(/\n/g, " · ");
    await inv.getByRole("heading", { name: "إيداعات المحفظة", exact: true }).waitFor();
    await inv.getByRole("button", { name: "رجوع إلى اليوم", exact: true }).waitFor();
    await inv.getByTestId("invest-task-31").waitFor();
    assert.equal(await invText(inv, "invest-open-count"), "7", "the server's count");
    assert.equal(await invText(inv, "invest-status"), "المطلوب استلامه · 725,000 ل.س");
    assert.deepEqual(await inv.locator('[data-testid^="invest-task-"]').evaluateAll((els) => els.map((e) => e.dataset.testid)),
      [37, 36, 35, 34, 33, 32, 31].map((n) => "invest-task-" + n), "the newest request first");
    assert.equal(await invFab(), "عهدتك الآن 350,000 ل.س، افتح حسابي");
    // The card says who, where and how much, and its action is «استلام» (a pickup's is «تسليم»): no fee, no «−».
    const invCard = inorm(await inv.getByTestId("invest-task-31").innerText());
    assert.match(invCard, /بانتظار الاستلام[\s\S]*ريم العلي[\s\S]*NC-DEP-31 · المزة[\s\S]*المطلوب استلامه[\s\S]*200,000 ل\.س[\s\S]*استلام الإيداع/);
    assert.doesNotMatch(invCard, /تسليم|أجرة|صافي|−/);
    await inv.getByRole("button", { name: "اتصال بـريم العلي", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "invest-list.png") });
    // Equal amount: the requested amount is already the received one; the note says what the confirmation does.
    await inv.getByTestId("invest-collect-31").click();
    await invSheet.getByText(/NC-DEP-31/).first().waitFor();
    assert.equal(await invText(invSheet, "invest-requested"), "200,000 ل.س");
    assert.equal(await invSheet.getByTestId("invest-received-input").inputValue(), "200,000");
    await invSheet.getByTestId("invest-match").getByText("مطابق للمبلغ المطلوب", { exact: true }).waitFor();
    assert.match(await invText(invSheet, "invest-effect-note"), /عند التأكيد يُضاف 200,000 ل\.س إلى محفظتها، وتزيد عهدتك للشركة بالمبلغ نفسه\.[\s\S]*يُسجَّل المبلغ كاملاً: لا أجرة لك ولا خصم منها\./);
    assert.equal(await invText(invSheet, "invest-hint"), "يُسجَّل استلام 200,000 ل.س بعد أن تعدّها بيدك.");
    await invSheet.getByText("«بعد الخامسة مساءً»", { exact: true }).waitFor();
    // The control names its own action («استلام الإيداع»), never the pickup's «تسليم».
    const invHold = invSheet.getByTestId("invest-confirm");
    // A Playwright delay ends on the driver clock. A busy renderer can still have
    // the three-second timer queued and the hold bar partly filled at mouseup.
    const holdDeposit = async () => {
      await page.waitForFunction(() => {
        const panel = document.querySelector('[data-testid="invest-sheet"]');
        return panel && getComputedStyle(panel).opacity === "1";
      });
      await invHold.hover();
      assert.ok(await invHold.isEnabled());
      const before = invCalls("captain_confirm_invest_deposit").length;
      await page.mouse.down();
      try {
        // Keep the entire press in the browser's clock, then wait for the UI's
        // actual completion cue. Never retry a press or send a confirmation here.
        await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 3200)));
        await page.waitForFunction(() => {
          const fill = document.querySelector('[data-testid="invest-confirm"]')?.firstElementChild;
          const transform = fill && getComputedStyle(fill).transform;
          return transform && transform !== "none" && new DOMMatrixReadOnly(transform).a === 1;
        }, null, { timeout: 5000 });
        assert.equal(invCalls("captain_confirm_invest_deposit").length, before, "the full hold alone cannot collect cash before release");
      } finally {
        await page.mouse.up();
      }
    };
    await invHold.getByText("اضغط مطوّلًا لاستلام الإيداع", { exact: true }).waitFor();
    assert.equal(await invHold.getAttribute("aria-label"), "تأكيد استلام الإيداع بالضغط المطوّل");
    assert.doesNotMatch(inorm(await invSheet.innerText()), /تسليم/, "nothing in the deposit's sheet reads as a pickup delivery");
    await page.screenshot({ path: path.join(out, "invest-review.png") });
    await invHold.click({ delay: 300 });
    assert.equal(invest.confirms, 0, "a short press records nothing");
    assert.equal(invCalls("captain_confirm_invest_deposit").length, 0);
    await holdDeposit();
    // Success only after the server's receipt: requested, received, no difference, custody before and after.
    const invReceipt = invSheet.getByTestId("invest-receipt");
    await invReceipt.waitFor();
    await invSheet.getByText("وصل استلام إيداع", { exact: true }).waitFor();
    assert.equal(invest.confirms, 1);
    assert.deepEqual(invCalls("captain_confirm_invest_deposit").at(-1).body, { p_id: "dep-31", p_revision: 1, p_received: 200000, p_reason: null });
    assert.equal(await invText(invReceipt, "invest-receipt-received"), "+200,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-requested"), "200,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-difference"), "مطابق للمبلغ المطلوب");
    assert.equal(await invText(invReceipt, "invest-receipt-before"), "350,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-after"), "550,000 ل.س");
    await invReceipt.getByText("زادت عهدتك 200,000 ل.س", { exact: true }).waitFor();
    assert.equal(await invText(invReceipt, "invest-stamp"), "تم الاستلام");
    assert.equal(await invReceipt.getByTestId("invest-receipt-reason").count(), 0);
    await invSheet.getByTestId("invest-share").waitFor();
    await page.screenshot({ path: path.join(out, "invest-receipt.png") });
    await invSheet.getByTestId("invest-done").click();
    await invSheet.waitFor({ state: "detached" });
    // Back on the list: the card left, the custody counter is the server's «after» under a green «+», counts follow.
    await page.getByTestId("custody-gain").waitFor();
    assert.equal(await invText(page, "custody-gain"), "+200,000 ل.س");
    assert.equal(await invFab(), "عهدتك الآن 550,000 ل.س، افتح حسابي");
    assert.equal(await inv.getByTestId("invest-task-31").count(), 0, "the received deposit leaves the waiting list");
    assert.equal(await page.getByTestId("invest-flyer").count(), 0, "with reduced motion nothing flies");
    assert.equal(await invText(inv, "invest-open-count"), "6");
    assert.equal(await invText(inv, "invest-status"), "المطلوب استلامه · 525,000 ل.س");
    await page.screenshot({ path: path.join(out, "invest-custody-up.png") });
    await page.getByTestId("custody-gain").waitFor({ state: "detached" });
    // «المنتهية»: the receipt stays, with what was received and how it moved his custody (before ← after).
    await inv.getByRole("tab", { name: /^المنتهية/ }).click();
    await inv.getByTestId("invest-done-31").waitFor();
    assert.match(inorm(await inv.getByTestId("invest-done-31").innerText()), /ريم العلي[\s\S]*\+200,000 ل\.س[\s\S]*NC-DEP-31 · تم الاستلام/);
    assert.equal(await invText(inv, "invest-done-custody-31"), "العهدة 350,000 ل.س ← 550,000 ل.س");
    // A deposit the administration corrected later stays in the list and says so, on the row and on its receipt.
    assert.match(inorm(await inv.getByTestId("invest-done-20").innerText()), /دانا الخطيب[\s\S]*صحّحته الإدارة/);
    assert.equal(await invText(inv, "invest-done-reversed-20"), "صحّحته الإدارة بعد التسجيل: خرج المبلغ من عهدتك بقيد «تصحيح إيداع محفظة».");
    assert.equal(await invText(inv, "invest-done-custody-20"), "عند الاستلام: العهدة 100,000 ل.س ← 220,000 ل.س");
    await page.screenshot({ path: path.join(out, "invest-done-list.png") });
    await inv.getByTestId("invest-done-20").click();
    await invSheet.getByTestId("invest-receipt-reversed").getByText("صحّحت الإدارة هذا الإيداع بعد تسجيله", { exact: true }).waitFor();
    assert.equal(await invText(invSheet, "invest-stamp"), "مُصحَّح");
    assert.equal(await invText(invSheet, "invest-receipt-received"), "120,000 ل.س", "a corrected amount carries no «+»");
    await page.screenshot({ path: path.join(out, "invest-receipt-reversed.png") });
    await invSheet.getByRole("button", { name: "رجوع", exact: true }).click();
    await invSheet.waitFor({ state: "detached" });
    // A receipt opened again plays nothing: the counter does not move a second time.
    await inv.getByTestId("invest-done-31").click();
    await invSheet.getByTestId("invest-receipt").waitFor();
    assert.equal(await invText(invSheet, "invest-receipt-after"), "550,000 ل.س");
    await invSheet.getByRole("button", { name: "رجوع", exact: true }).click();
    await invSheet.waitFor({ state: "detached" });
    assert.equal(await page.getByTestId("custody-gain").count(), 0);
    assert.equal(await invFab(), "عهدتك الآن 550,000 ل.س، افتح حسابي");
    await inv.getByRole("tab", { name: /^بانتظار الاستلام/ }).click();
    // The console edits the request while he confirms: refused (NC409), nothing recorded, the new amount shown and
    // marked, and the confirm comes back only after «راجعت التعديل».
    await inv.getByTestId("invest-collect-32").click();
    assert.equal(await invText(invSheet, "invest-requested"), "150,000 ل.س");
    await holdDeposit();
    await invSheet.getByTestId("invest-refusal").getByText("تغيّر طلب الإيداع", { exact: true }).waitFor();
    assert.equal(await invText(invSheet, "invest-changed-fields"), "تغيّر: المبلغ المطلوب");
    assert.equal(await invText(invSheet, "invest-requested"), "180,000 ل.س");
    assert.equal(await invSheet.getByTestId("invest-received-input").inputValue(), "180,000", "the received amount follows the new request");
    await invSheet.getByText("عُدّل", { exact: true }).waitFor();
    assert.equal(invest.confirms, 1, "a stale confirmation records nothing");
    assert.equal(await invSheet.getByTestId("invest-receipt").count(), 0);
    assert.equal(await invHold.count(), 0, "confirming again waits until he has reviewed the change");
    assert.equal(await invFab(), "عهدتك الآن 550,000 ل.س، افتح حسابي");
    await page.screenshot({ path: path.join(out, "invest-stale.png") });
    await invSheet.getByTestId("invest-reviewed").click();
    await invSheet.getByTestId("invest-refusal").waitFor({ state: "detached" });
    await invHold.waitFor();
    // The amount he actually received: checked as he types, and a difference is named in words and needs its reason.
    const invInput = invSheet.getByTestId("invest-received-input");
    await invInput.fill("0");
    assert.match(await invText(invSheet, "invest-amount-error"), /لا يُسجَّل إيداع بمبلغ صفر/);
    assert.equal(await invHold.getAttribute("aria-disabled"), "true");
    await invInput.fill("12x");
    assert.match(await invText(invSheet, "invest-amount-error"), /اكتب المبلغ بالأرقام/);
    // More than was asked is refused before it is sent (the server refuses it too): the field says why and what to do.
    await invInput.fill("190000");
    assert.match(await invText(invSheet, "invest-amount-error"), /^المبلغ أكبر من المطلوب في الطلب\. استلم المطلوب فقط؛ الزيادة تحتاج طلب إيداع جديداً من صاحبتها\./);
    assert.equal(await invHold.getAttribute("aria-disabled"), "true");
    assert.equal(await invText(invSheet, "invest-hint"), "صحّح المبلغ المستلم ليُفعَّل التأكيد.");
    await invSheet.getByTestId("invest-reset-more").click();
    assert.equal(await invInput.inputValue(), "180,000");
    await invInput.fill("175000");
    await invSheet.getByTestId("invest-reset-amount").click();
    assert.equal(await invInput.inputValue(), "180,000");
    await invSheet.getByTestId("invest-match").waitFor();
    await invInput.fill("١٧٠٠٠٠");
    assert.equal(await invText(invSheet, "invest-difference-words"), "أقل من المطلوب بـ 10,000 ل.س", "Arabic digits are read as money");
    await invSheet.getByTestId("invest-difference").getByText("يُضاف إلى محفظتها ما استلمته فعلاً: 170,000 ل.س.", { exact: false }).waitFor();
    assert.equal(await invText(invSheet, "invest-hint"), "اكتب سبب الفرق بين المطلوب والمستلم.");
    assert.equal(await invHold.getAttribute("aria-disabled"), "true", "a difference cannot be confirmed without its reason");
    await invSheet.getByTestId("invest-difference-reason").fill("دفعت 170 ألفاً وتكمل الباقي لاحقاً");
    assert.equal(await invText(invSheet, "invest-hint"), "يُسجَّل ما استلمته بعد العدّ: 170,000 ل.س (أقل من المطلوب).");
    assert.match(await invText(invSheet, "invest-effect-note"), /عند التأكيد يُضاف 170,000 ل\.س إلى محفظتها/);
    await page.screenshot({ path: path.join(out, "invest-difference.png") });
    await holdDeposit();
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 2);
    assert.deepEqual(invCalls("captain_confirm_invest_deposit").at(-1).body, { p_id: "dep-32", p_revision: 3, p_received: 170000, p_reason: "دفعت 170 ألفاً وتكمل الباقي لاحقاً" },
      "confirmed at the revision he reviewed, with what he received and why it differs");
    assert.equal(await invText(invReceipt, "invest-receipt-requested"), "180,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-received"), "+170,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-difference"), "أقل من المطلوب بـ 10,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-reason"), "«دفعت 170 ألفاً وتكمل الباقي لاحقاً»");
    assert.equal(await invText(invReceipt, "invest-receipt-before"), "550,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-after"), "720,000 ل.س");
    await page.screenshot({ path: path.join(out, "invest-receipt-difference.png") });
    await invSheet.getByTestId("invest-done").click();
    await invSheet.waitFor({ state: "detached" });
    assert.equal(await invText(page, "custody-gain"), "+170,000 ل.س", "custody rises by what was received, not by what was asked");
    assert.equal(await invFab(), "عهدتك الآن 720,000 ل.س، افتح حسابي");
    await page.getByTestId("custody-gain").waitFor({ state: "detached" });
    // «تعذّر الاستلام»: a reason is required; it moves no money and the request leaves with its reason.
    await inv.getByTestId("invest-collect-34").click();
    await invSheet.getByTestId("invest-decline").click();
    await invSheet.getByTestId("invest-decline-step").waitFor();
    assert.equal(await invText(invSheet, "invest-decline-hint"), "اكتب سبب تعذّر الاستلام.");
    assert.equal(await invSheet.getByTestId("invest-decline-confirm").getAttribute("aria-disabled"), "true");
    await invSheet.getByTestId("invest-decline-back").click();
    await invHold.waitFor();
    await invSheet.getByTestId("invest-decline").click();
    await invSheet.getByRole("radio", { name: "لم تردّ على الاتصال", exact: true }).click();
    assert.equal(await invText(invSheet, "invest-decline-hint"), "لن يتغيّر أي رصيد.");
    await page.screenshot({ path: path.join(out, "invest-decline.png") });
    await invSheet.getByTestId("invest-decline-confirm").click();
    await invSheet.getByTestId("invest-declined").getByText("سُجّل تعذّر الاستلام", { exact: true }).waitFor();
    await invSheet.getByTestId("invest-declined").getByText("السبب: «لم تردّ على الاتصال»", { exact: true }).waitFor();
    await invSheet.getByTestId("invest-declined").getByText(/لم يُستلم أي مبلغ: لم تتغيّر عهدتك ولا محفظتها\./).waitFor();
    assert.equal(invest.declines, 1);
    assert.deepEqual(invCalls("captain_decline_invest_deposit").at(-1).body, { p_id: "dep-34", p_revision: 1, p_reason: "لم تردّ على الاتصال" });
    await page.screenshot({ path: path.join(out, "invest-declined.png") });
    await invSheet.getByTestId("invest-done").click();
    await invSheet.waitFor({ state: "detached" });
    assert.equal(await inv.getByTestId("invest-task-34").count(), 0);
    assert.equal(await page.getByTestId("custody-gain").count(), 0, "a decline moves no money");
    assert.equal(await invFab(), "عهدتك الآن 720,000 ل.س، افتح حسابي");
    assert.equal(invest.confirms, 2);
    // The answer is lost after the server recorded the receipt: the app reads the server again and shows its receipt.
    await inv.getByTestId("invest-collect-33").click();
    await holdDeposit();
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 3);
    assert.equal(invCalls("captain_confirm_invest_deposit", "dep-33").length, 1, "recorded once");
    assert.equal(await invText(invReceipt, "invest-receipt-before"), "720,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-after"), "820,000 ل.س");
    await invSheet.getByTestId("invest-done").click();
    await invSheet.waitFor({ state: "detached" });
    assert.equal(await invFab(), "عهدتك الآن 820,000 ل.س، افتح حسابي");
    // The answer is lost and so is the connection: no success is shown, the form is locked on what was sent, and
    // «إعادة المحاولة» repeats the same call; the server answers with the one receipt it kept.
    await inv.getByTestId("invest-collect-37").click();
    await holdDeposit();
    await invSheet.getByTestId("invest-refusal").getByText("لم يصل ردّ الخادم", { exact: true }).waitFor();
    await invSheet.getByTestId("invest-refusal").getByText(/لن يُسجَّل الإيداع مرتين ولن تزيد عهدتك مرتين/).waitFor();
    assert.equal(await invSheet.getByTestId("invest-receipt").count(), 0, "no success without the server's answer");
    assert.equal(await invInput.isEditable(), false, "what was sent stays as it was sent");
    assert.equal(await invHold.count(), 0);
    assert.equal(await invSheet.getByTestId("invest-decline").count(), 0, "an unknown outcome is not declined");
    assert.equal(await invFab(), "عهدتك الآن 820,000 ل.س، افتح حسابي");
    await page.screenshot({ path: path.join(out, "invest-lost-reply.png") });
    invest.down = false;
    // The resend names the amount it sends again. While it waits for the server he cannot leave the screen (the bar
    // stays in reach beside the sheet): the receipt must be seen where he asked for it.
    assert.match(await invText(invSheet, "invest-retry"), /^إعادة إرسال [\d,]+ ل\.س$/);
    invest.slow = 1500;
    await invSheet.getByTestId("invest-retry").click();
    await page.getByTestId("tab-home").click({ timeout: 1000, force: true }).catch(() => {});
    assert.equal(await inv.count(), 1, "leaving is held while the confirmation is on its way");
    invest.slow = 0;
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 4, "the retry recorded nothing new");
    const invRepeats = invCalls("captain_confirm_invest_deposit", "dep-37").map((c) => c.body);
    assert.equal(invRepeats.length, 2);
    assert.deepEqual(invRepeats[1], invRepeats[0], "the same call is repeated");
    assert.equal(await invText(invReceipt, "invest-receipt-before"), "820,000 ل.س");
    assert.equal(await invText(invReceipt, "invest-receipt-after"), "870,000 ل.س");
    await invSheet.getByTestId("invest-done").click();
    await invSheet.waitFor({ state: "detached" });
    assert.equal(await invFab(), "عهدتك الآن 870,000 ل.س، افتح حسابي");
    // Cancelled before his confirmation arrived: refused, nothing recorded, and he is told not to take the cash.
    await inv.getByTestId("invest-collect-35").click();
    await holdDeposit();
    await invSheet.getByTestId("invest-refusal").getByText("أُلغي طلب الإيداع", { exact: true }).waitFor();
    await invSheet.getByTestId("invest-refusal").getByText(/لا تستلم المبلغ/).waitFor();
    await invSheet.getByTestId("invest-cancelled-note").waitFor();
    assert.equal(invCalls("captain_confirm_invest_deposit", "dep-35").length, 1, "one confirmation of the cancelled request, never a retry");
    assert.equal(await invHold.count(), 0, "no confirmation for a cancelled request");
    assert.equal(await invSheet.getByTestId("invest-received-input").count(), 0);
    assert.equal(invest.confirms, 4);
    await page.screenshot({ path: path.join(out, "invest-cancelled.png") });
    await invSheet.getByTestId("invest-refusal-back").click();
    await invSheet.waitFor({ state: "detached" });
    assert.equal(await inv.getByTestId("invest-task-35").count(), 0);
    // Moved to another captain (the server answers «طلب الإيداع غير موجود»): the lists decide; it is no longer his.
    await inv.getByTestId("invest-collect-36").click();
    await holdDeposit();
    await invSheet.getByTestId("invest-refusal").getByText("لم يعد هذا الطلب معك", { exact: true }).waitFor();
    assert.equal(await invHold.count(), 0);
    assert.equal(await invInput.isEditable(), false);
    assert.equal(invest.confirms, 4);
    await invSheet.getByTestId("invest-refusal-back").click();
    await invSheet.waitFor({ state: "detached" });
    // Nothing waits any more: an honest empty state; the counter keeps the server's figure.
    await inv.getByTestId("invest-empty").getByText("لا إيداعات بانتظارك الآن", { exact: true }).waitFor();
    assert.equal(await invText(inv, "invest-open-count"), "0");
    assert.equal(await invText(inv, "invest-status"), "لا نقد بانتظار استلامك");
    assert.equal(await invFab(), "عهدتك الآن 870,000 ل.س، افتح حسابي");
    await page.screenshot({ path: path.join(out, "invest-empty.png") });
    // A refresh that fails says so in the summary's status line with the last good update; nothing below moves.
    await inv.getByRole("tab", { name: /^المنتهية/ }).click();
    await inv.getByTestId("invest-done-35").waitFor();
    assert.deepEqual(await inv.locator('[data-testid^="invest-done-"]').evaluateAll((els) => els.map((e) => e.dataset.testid).filter((t) => /^invest-done-\d+$/.test(t))),
      [35, 37, 33, 34, 32, 31, 20].map((n) => "invest-done-" + n), "the last finished first");
    assert.match(inorm(await inv.getByTestId("invest-done-32").innerText()), /أقل من المطلوب بـ 10,000 ل\.س · «دفعت 170 ألفاً وتكمل الباقي لاحقاً»/);
    assert.equal(await invText(inv, "invest-done-custody-32"), "العهدة 550,000 ل.س ← 720,000 ل.س");
    assert.match(inorm(await inv.getByTestId("invest-done-34").innerText()), /تعذّر الاستلام[\s\S]*السبب: «لم تردّ على الاتصال»[\s\S]*لم يُستلم مبلغ ولم تتغيّر عهدتك\./);
    assert.match(inorm(await inv.getByTestId("invest-done-35").innerText()), /أُلغي الطلب[\s\S]*لم يُستلم مبلغ ولم تتغيّر عهدتك\./);
    const invTabsY = async () => (await inv.getByRole("tablist").boundingBox()).y;
    const invTabsBefore = await invTabsY();
    invest.down = true;
    await inv.getByTestId("invest-refresh").click();
    await inv.getByTestId("invest-refresh-error").getByText(/^لا اتصال: لم تُحدَّث\s+آخر تحديث /).waitFor();
    assert.equal(await invTabsY(), invTabsBefore, "the failure does not push the list");
    await inv.getByTestId("invest-done-31").waitFor();
    await page.screenshot({ path: path.join(out, "invest-refresh-failed.png") });
    invest.down = false;
    await inv.getByRole("button", { name: "إعادة محاولة التحديث", exact: true }).click();
    await inv.getByTestId("invest-refresh-error").waitFor({ state: "detached" });
    // The counter leads to «حسابي»: the deposits are in the period's summary, the waterfall and the ledger.
    await page.getByTestId("custody-fab").click();
    await page.getByTestId("custody-card").getByLabel(/870,000/).first().waitFor();
    await page.getByTestId("quick-pickups").waitFor();
    await page.getByTestId("quick-invest-deposits").waitFor();
    await page.getByTestId("period-total-0").click();
    assert.equal(inorm(await page.getByTestId("summary-invest").getAttribute("aria-label")), "إيداعات المحفظة المستلمة: 400,000 ل.س. 4 إيداع · صافي ما دخل عهدتك منها");
    await page.getByTestId("how-formed").click();
    assert.match(inorm(await page.getByTestId("how-waterfall").innerText()), /\+ استلام إيداعات المحفظة[\s\S]*400,000 ل\.س/);
    await page.getByTestId("how-balanced").waitFor();
    await page.screenshot({ path: path.join(out, "invest-finance-how.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("how-waterfall").waitFor({ state: "detached" });
    await page.getByTestId("feed-kind-invest").click();
    await page.getByTestId("feed-row-14").waitFor();
    await page.getByTestId("feed-row-10").waitFor();
    assert.equal(await page.getByTestId("feed-row-12").count(), 0, "«إيداعات» lists the deposits and their corrections only");
    await page.getByTestId("feed-kind-invest").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "invest-finance-feed.png") });
    await page.getByTestId("feed-kind-all").click();
    // The summary line opens the ledger on the deposits: each row with the custody before and after, and its receipt.
    await page.getByTestId("summary-invest").click();
    await page.getByTestId("ledger-row-14").waitFor();
    assert.equal(invCalls("captain_custody_log").at(-1).body.p_kind, "invest_deposit");
    const invLedgerRow = inorm(await page.getByTestId("ledger-row-14").innerText());
    assert.match(invLedgerRow, /استلام إيداع محفظة · ريم العلي[\s\S]*إيداع #31[\s\S]*زيادة العهدة[\s\S]*\+200,000 ل\.س[\s\S]*قبل 350,000 ل\.س[\s\S]*بعد 550,000 ل\.س/);
    assert.equal(await page.getByTestId("ledger-row-12").count(), 0);
    await page.getByTestId("ledger-row-17").waitFor();
    // The kind it opened on is said above the list as a chip that removes itself (the shared FilterChips), even when
    // its place in the sideways kind rail is out of view.
    const ledgerChip = page.getByTestId("ledger-active-filters").getByRole("button", { name: "إزالة فلتر النوع: إيداعات المحفظة", exact: true });
    assert.equal(inorm(await ledgerChip.innerText()), "إيداعات المحفظة");
    await page.screenshot({ path: path.join(out, "invest-ledger.png") });
    await page.getByTestId("ledger-row-14").click();
    await page.getByTestId("entry-receipt").getByText("NC-DEP-31", { exact: true }).waitFor();
    await page.getByTestId("entry-receipt").getByText(/إيداع محفظة NC-DEP-31 · ريم العلي/).waitFor();
    await page.screenshot({ path: path.join(out, "invest-ledger-receipt.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("entry-receipt").waitFor({ state: "detached" });
    // Removing the chip shows every kind again, with the administration's correction as an entry that took the amount
    // out again.
    await ledgerChip.click();
    await page.getByTestId("ledger-active-filters").waitFor({ state: "detached" });
    await page.getByTestId("ledger-row-10").waitFor();
    assert.equal(invCalls("captain_custody_log").at(-1).body.p_kind ?? null, null);
    assert.match(inorm(await page.getByTestId("ledger-row-10").innerText()), /تصحيح إيداع محفظة · دانا الخطيب[\s\S]*إيداع #20[\s\S]*نقص العهدة[\s\S]*−120,000 ل\.س/);
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    // The round's money lists the deposits (net of the correction) and still adds up to what he owes.
    await page.getByTestId("close-round").click();
    await page.getByTestId("round-closing").waitFor();
    assert.match(inorm(await page.getByTestId("round-money").innerText()), /إيداعات المحفظة المستلمة\s*\+400,000 ل\.س/);
    assert.equal(await invText(page, "round-closing"), "870,000 ل.س");
    await page.getByTestId("round-money").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "invest-round.png") });
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    // Its notification has its own category and leads to the screen; «رجوع» then names where he came from.
    await page.getByTestId("notifications-button").click();
    const invPanel = page.getByTestId("sheet-panel");
    await invPanel.getByRole("button", { name: "إيداعات", exact: true }).click();
    await invPanel.getByRole("button", { name: "طلب إيداع محفظة NC-DEP-31", exact: true }).click();
    await page.screenshot({ path: path.join(out, "invest-notification.png") });
    await invPanel.getByRole("button", { name: "عرض إيداعات المحفظة", exact: true }).click();
    await inv.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await page.getByTestId("custody-card").waitFor();
    await page.getByTestId("quick-invest-deposits").click();
    await inv.getByTestId("invest-empty").waitFor();
    await inv.getByTestId("invest-back").click();
    await page.getByTestId("custody-card").waitFor();
    // Nothing waits now: the «اليوم» card is gone, the other ways in stay (the finished deposits and receipts remain).
    await page.getByTestId("tab-home").click();
    await page.getByTestId("dashboard-screen").waitFor();
    assert.equal(await page.getByTestId("home-invest-deposits").count(), 0);
    // An older server again (or the section switched off for good): every way in disappears, nothing else changes.
    invest = null;
    Object.assign(ops34, opsBeforeInvest);
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").getByLabel(/350,000/).first().waitFor();
    assert.equal(await page.getByTestId("quick-invest-deposits").count(), 0);
    assert.equal(await page.getByTestId("summary-invest").count(), 0);
    await page.getByTestId("open-hub").click();
    await page.getByTestId("hub-screen").waitFor();
    assert.equal(await page.getByTestId("hub-invest-deposits").count(), 0);
    assert.equal(errors.length, 0, errors.join("\n"));
    // 3.5.5 (#91): a purchase paid from the buyer's balance arrives in delivery.
    const personal = { ...base, id: "00000000-0000-0000-0000-0000000000a1", order_no: 1401, status: "in_delivery", order_source: "personal_wallet",
      customer_name: "مستلمة الرصيد", note: null, total: 67000, items_total: 60000, delivery_fee: 7000, fulfillment_warehouse_id: "w1",
      order_items: [{ ...base.order_items[0], id: "ia1" }] };
    orders = [...orders, personal];
    const ops34Saved = ops34;
    ops34 = null;
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة قيد التوصيل", exact: true }).click();
    await page.getByTestId("basket-button").waitFor();
    // Zero cash in the card, the delivery confirmation and the details, with the fee explanation; no price edits.
    if (await page.getByTestId("fresh-orders").count()) await page.getByTestId("fresh-orders").click();
    const personalCard = page.getByTestId("order-" + personal.id);
    await personalCard.waitFor();
    assert.doesNotMatch(norm(await personalCard.innerText()), /67,000/, "the wallet total is not shown as cash");
    await page.getByTestId("wallet-note-" + personal.id).getByText("لا تحصيل نقدي من المستلمة", { exact: true }).waitFor();
    await personalCard.getByRole("button", { name: "تم التسليم", exact: true }).click();
    await page.getByTestId("confirm-delivery-hold").waitFor();
    assert.equal(norm(await page.getByTestId("confirm-delivery-amount").innerText()), "0 ل.س");
    const walletConfirm = page.getByTestId("confirm-delivery-wallet");
    await walletConfirm.getByText("لا تحصيل نقدي من المستلمة", { exact: true }).waitFor();
    assert.match(norm(await walletConfirm.innerText()), /أجرتك 7,000 ل\.س تخصم من المستحق عليك للشركة عند التسليم/);
    assert.equal(await page.getByText(/واستلام المبلغ/).count(), 0, "no cash to receive");
    await page.screenshot({ path: path.join(out, "wallet-delivery-confirm.png") });
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إلغاء", exact: true }).click();
    await page.getByTestId("confirm-delivery-hold").waitFor({ state: "detached" });
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_deliver_order") && c.body?.p_order === personal.id).length, 0);
    await personalCard.getByRole("button", { name: "توسيع الطلب", exact: true }).click();
    await personalCard.getByRole("button", { name: /^كل تفاصيل الطلب/ }).click();
    await page.getByTestId("order-cash-due").waitFor();
    assert.equal(norm(await page.getByTestId("order-cash-due").innerText()), "المطلوب 0 ل.س");
    assert.match(norm(await page.getByTestId("order-wallet-note").innerText()), /لا تحصيل نقدي من المستلمة[\s\S]*أجرتك 7,000 ل\.س/);
    for (const label of ["طلب تعديل الإجمالي", "تعديل السعر مباشرة", "تعديل المنتجات", "إسناد لكابتن آخر"])
      assert.equal(await page.getByRole("button", { name: label, exact: true }).count(), 0, label + " is not offered on a wallet order");
    await page.screenshot({ path: path.join(out, "wallet-order-details.png") });
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).first().click();
    await page.getByTestId("sheet-panel").waitFor({ state: "hidden" });
    // Door delivery and Sham Cash prepaid (20261202150000): tags, delivery waits for «تأكيد الدفع», the method can
    // change (told to the administration and the marketer), and a paid order collects nothing at the door.
    const prepaid = { ...base, id: "00000000-0000-0000-0000-0000000000b1", order_no: 1501, status: "in_delivery", order_source: "marketer_app",
      customer_name: "زبونة شام كاش", customer_address: "المزة، شارع الفيلات، بناء 12، الطابق 3 — قرب الفرن", note: null, total: 66500, items_total: 60000,
      delivery_fee: 6500, delivery_mode: "door", door_fee: 1500, door_address: { street: "المزة، شارع الفيلات", building: "12", floor: "3", landmark: "قرب الفرن" },
      payment_method: "shamcash_prepaid", payment_status: "awaiting", fulfillment_warehouse_id: "w1", order_items: [{ ...base.order_items[0], id: "ib1" }] };
    orders = [...orders, prepaid];
    payments = { calls: [], breakdown: { from: "2026-12-02", to: "2026-12-02", awaiting: 1, currency: "ل.س",
      methods: [{ method: "cash", label: "نقداً عند الاستلام", orders: 2, company: 120000, wages: 10000, door_fees: 0, received: 130000 },
        { method: "shamcash_cod", label: "شام كاش عند الاستلام", orders: 0, company: 0, wages: 0, door_fees: 0, received: 0 },
        { method: "shamcash_prepaid", label: "شام كاش مسبقاً", orders: 1, company: 60000, wages: 6500, door_fees: 1500, received: 66500 }],
      totals: { orders: 3, company: 180000, wages: 16500, door_fees: 1500, door_orders: 1, received: 196500, cash: 130000, shamcash: 66500 } } };
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    const prepaidCard = page.getByTestId("order-" + prepaid.id);
    await page.getByTestId("fresh-orders").or(prepaidCard).first().waitFor();
    if (await page.getByTestId("fresh-orders").count()) await page.getByTestId("fresh-orders").click();
    await prepaidCard.waitFor();
    await page.getByTestId("pay-" + prepaid.id + "-door").waitFor();
    await page.getByTestId("pay-" + prepaid.id + "-awaiting").waitFor();
    await page.getByTestId("confirm-payment-" + prepaid.id).waitFor();
    assert.match(norm(await prepaidCard.innerText()), /بانتظار الدفع المسبق/);
    await prepaidCard.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "payment-card-awaiting.png") });
    // Delivery first asks for the payment confirmation; nothing is delivered.
    await prepaidCard.getByRole("button", { name: "تم التسليم", exact: true }).click();
    await page.getByTestId("payment-before-delivery").waitFor();
    await page.getByTestId("captain-shamcash-code").getByText("SC-2201-5588").waitFor();
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_deliver_order") && c.body?.p_order === prepaid.id).length, 0);
    await page.screenshot({ path: path.join(out, "payment-confirm-before-delivery.png") });
    // Change the method from the sheet: Sham Cash on delivery, with a reason.
    await page.getByTestId("payment-open-method").click();
    await page.getByTestId("payment-methods").waitFor();
    await page.getByTestId("method-shamcash_cod").click();
    await page.getByTestId("payment-method-note").fill("الزبونة تفضّل الدفع عند الوصول");
    await page.screenshot({ path: path.join(out, "payment-change-method.png") });
    await page.getByTestId("payment-method-save").click();
    await page.getByTestId("pay-" + prepaid.id + "-cod").waitFor();
    const change = payments.calls.find((c) => c.name === "captain_change_payment_method");
    assert.deepEqual([change.body.p_order, change.body.p_method, change.body.p_note], [prepaid.id, "shamcash_cod", "الزبونة تفضّل الدفع عند الوصول"]);
    assert.match(change.body.p_request, /^[0-9a-f-]{36}$/);
    assert.match(norm(await prepaidCard.innerText()), /للتحصيل بشام كاش/);
    // Back to prepaid from the card menu, then «تأكيد الدفع» on the card.
    await prepaidCard.getByRole("button", { name: "إجراءات الطلب " + prepaid.order_no, exact: true }).click();
    await page.getByRole("menuitem", { name: "تغيير طريقة الدفع", exact: true }).click();
    await page.getByTestId("method-shamcash_prepaid").click();
    await page.getByTestId("payment-method-save").click();
    await page.getByTestId("confirm-payment-" + prepaid.id).click();
    await page.getByTestId("payment-confirm").waitFor();
    assert.equal(await page.getByTestId("payment-before-delivery").count(), 0, "opened from the card, not by a delivery");
    await page.getByTestId("payment-confirm").click();
    await page.getByTestId("pay-" + prepaid.id + "-paid").waitFor();
    assert.equal(payments.calls.filter((c) => c.name === "captain_confirm_payment").length, 1);
    assert.match(norm(await prepaidCard.innerText()), /مدفوع مسبقاً · لا تحصيل/);
    assert.doesNotMatch(norm(await prepaidCard.innerText()), /66,500/, "a paid prepaid order shows nothing to collect");
    await page.screenshot({ path: path.join(out, "payment-card-paid.png") });
    // The delivery confirmation collects 0 and explains the custody.
    await prepaidCard.getByRole("button", { name: "تم التسليم", exact: true }).click();
    await page.getByTestId("confirm-delivery-hold").waitFor();
    assert.equal(norm(await page.getByTestId("confirm-delivery-amount").innerText()), "0 ل.س");
    assert.match(norm(await page.getByTestId("confirm-delivery-prepaid").innerText()), /لا تحصيل عند الباب[\s\S]*على عهدتك للإدارة/);
    await page.screenshot({ path: path.join(out, "payment-delivery-zero.png") });
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إلغاء", exact: true }).click();
    await page.getByTestId("confirm-delivery-hold").waitFor({ state: "detached" });
    // «حسابي»: the period by payment method (cash in hand, Sham Cash received, door fees within the wages).
    ops34 = ops34Saved;
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("payment-breakdown").waitFor();
    assert.match(norm(await page.getByTestId("payment-breakdown").getAttribute("aria-label")), /نقداً 130,000.ل\.س، شام كاش 66,500.ل\.س/);
    await page.getByTestId("payment-breakdown").click();
    await page.getByTestId("payment-method-shamcash_prepaid").waitFor();
    assert.match(norm(await page.getByTestId("payment-method-shamcash_prepaid").innerText()), /للإدارة 60,000.ل\.س · أجورك 6,500.ل\.س \(منها لباب المنزل 1,500.ل\.س\)/);
    assert.equal(await page.getByTestId("payment-method-shamcash_cod").count(), 0, "a method without orders is not listed");
    await page.getByTestId("payment-breakdown").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "payment-finance-breakdown.png") });
    ops34 = null;
    networkDown = true;
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByText(/تُعرض آخر نسخة محفوظة/).waitFor();
    assert.ok(
      !(await page.evaluate(() => JSON.stringify(localStorage))).includes(
        "أحمد محمد",
      ),
    );
    // Offline the stock is the saved list, read-only: search by code and the scanner still find a product.
    await page.getByTestId("tab-stock").click();
    await page.getByTestId("stock-source-notice").getByText("بلا اتصال: تعرض آخر جرد محفوظ للقراءة فقط.",{exact:true}).waitFor();
    await page.getByLabel("بحث في الجرد",{exact:true}).fill("٦٢٩١٠٤");
    await page.getByRole("button",{name:"زيت منخفض، متاح 2",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية، متاح/}).count(),0,"a typed code narrows the saved list");
    await page.screenshot({ path: path.join(out, "stock-offline.png") });
    await page.getByRole("button",{name:"مسح البحث",exact:true}).click();
    await page.getByTestId("stock-scan").click();
    await page.getByTestId("barcode-scanner").getByLabel("رقم الباركود",{exact:true}).fill("6291041500213");
    await page.getByTestId("barcode-scanner").getByRole("button",{name:"بحث",exact:true}).click();
    await page.getByTestId("barcode-scanner").waitFor({state:"detached"});
    await page.getByTestId("sheet-panel").getByText("اتصل بالإنترنت لعرض حركة هذا المنتج.",{exact:true}).waitFor();
    await page.getByTestId("sheet-panel").getByRole("button",{name:"إغلاق",exact:true}).click();
    await page.getByTestId("sheet-panel").waitFor({state:"hidden"});
    networkDown = false;
    // Stock holds: a held new order carries «بحاجة إجراء توفر»; the first confirmation finds a transfer on its way and
    // links to receiving it; the supply request is recorded with urgent rows first; the next confirmation clears it.
    orders = [...orders, heldOrder];
    stockHolds = [{ order_id: heldOrder.id, order_no: 1277, status: "assigned", customer_name: "ريم سعيد", since: now(), get eta() { return tomorrow(); }, lines: [heldLine] }];
    await page.getByTestId("tab-home").click();
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    const heldCard = page.getByTestId("order-" + heldOrder.id);
    await heldCard.getByTestId("hold-" + heldOrder.id).waitFor();
    await heldCard.getByText("بحاجة إجراء توفر", { exact: true }).waitFor();
    await heldCard.getByText(/ينقص منتج نفد ×2 · متوقع/).waitFor();
    await page.waitForTimeout(900);
    await heldCard.screenshot({ path: path.join(out, "hold-card.png") });
    await heldCard.getByTestId("hold-" + heldOrder.id).click();
    const holdSheet = page.getByTestId("sheet-panel");
    await holdSheet.getByTestId("hold-panel").waitFor();
    await holdSheet.getByTestId("hold-line-p2").getByText("نفد من مستودعك · يلزم 2", { exact: true }).waitFor();
    await holdSheet.getByText("في الطريق: مناقلة #42 · 5 قطعة", { exact: true }).waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(out, "hold-panel.png") });
    await holdSheet.getByTestId("hold-confirm").click();
    await holdSheet.getByTestId("hold-checking").waitFor();
    await page.screenshot({ path: path.join(out, "hold-checking.png") });
    await holdSheet.getByTestId("hold-still-short").waitFor();
    await holdSheet.getByTestId("hold-incoming").getByText("المناقلة #42 فيها 5 قطعة من منتج نفد. استلمها ليكتمل الطلب.", { exact: true }).waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "hold-still-short.png") });
    await holdSheet.getByTestId("hold-receive").click();
    await page.getByTestId("stock-transfers-screen").waitFor();
    await page.getByTestId("sheet-panel").getByText(/42/).first().waitFor();
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("sheet-panel").waitFor({ state: "hidden" });
    // From the stock screen as well: the supply report with urgent rows first and picked by default.
    await page.getByTestId("stock-supply").click();
    const supply = page.getByTestId("supply-screen");
    await supply.getByTestId("supply-open-picker").click();
    await supply.getByTestId("supply-row-p2").waitFor();
    assert.equal(await supply.getByTestId("supply-row-p2").getByRole("checkbox").getAttribute("aria-checked"), "true", "the urgent row is picked");
    assert.equal(await supply.getByTestId("supply-row-p3").getByRole("checkbox").getAttribute("aria-checked"), "false", "a merely low row is not");
    await supply.getByText("ينقص 2 لتغطية الطلبات · متوقع غداً", { exact: true }).waitFor();
    await page.getByTestId("supply-selection").getByText("المحدد 1 منتج · 5 قطعة", { exact: true }).waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "supply-report.png") });
    await supply.getByRole("radio", { name: "منخفض 1", exact: true }).click();
    await supply.getByTestId("supply-row-p2").waitFor({ state: "detached" });
    await supply.getByTestId("supply-row-p3").getByRole("checkbox").click();
    await page.getByTestId("supply-selection").getByText("المحدد 2 منتج · 7 قطعة", { exact: true }).waitFor();
    await supply.getByRole("radio", { name: "الكل 2", exact: true }).click();
    await supply.getByLabel("زيادة كمية منتج نفد", { exact: true }).click();
    await page.getByTestId("supply-selection").getByText("المحدد 2 منتج · 8 قطعة", { exact: true }).waitFor();
    await supply.getByLabel("ملاحظة لمسؤول التوريد", { exact: true }).fill("الطلبات بانتظار منتج نفد");
    await page.getByTestId("supply-review").click();
    await page.getByTestId("supply-send").click();
    await page.getByTestId("supply-sent").getByText("سُجّل طلب التوريد #31", { exact: true }).waitFor();
    const recorded = calls.filter((c) => c.path.endsWith("/captain_supply_request"));
    assert.equal(recorded.length, 1);
    assert.deepEqual(recorded[0].body.p_items.sort((a, b) => a.product_id.localeCompare(b.product_id)), [{ product_id: "p2", qty: 6 }, { product_id: "p3", qty: 2 }]);
    assert.equal(recorded[0].body.p_note, "الطلبات بانتظار منتج نفد");
    assert.match(recorded[0].body.p_request, /^[0-9a-f-]{36}$/i);
    await page.getByTestId("supply-sent").getByText("منها 1 عاجلة لطلبات تنتظر", { exact: true }).waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "supply-sent.png") });
    await page.getByTestId("supply-done").click();
    await page.getByTestId("stock-supply").waitFor();
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    await heldCard.getByTestId("hold-" + heldOrder.id).click();
    const confirmsBefore = calls.filter((c) => c.path.endsWith("/captain_confirm_stock")).length;
    await page.getByTestId("sheet-panel").getByTestId("hold-confirm").click();
    // A background refresh lands while the check still reads (the order no longer held): the sheet keeps its result.
    const callsOf = (name) => calls.filter((c) => c.path.endsWith("/" + name)).length;
    for (let i = 0; i < 40 && callsOf("captain_confirm_stock") === confirmsBefore; i++) await page.waitForTimeout(25);
    const holdsBefore = callsOf("captain_stock_holds");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    for (let i = 0; i < 40 && callsOf("captain_stock_holds") === holdsBefore; i++) await page.waitForTimeout(25);
    assert.ok(callsOf("captain_stock_holds") > holdsBefore, "the refresh read the holds again");
    await page.getByTestId("sheet-panel").getByTestId("hold-cleared").waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "hold-cleared.png") });
    await page.getByTestId("hold-cleared-done").click();
    await page.getByText("اكتمل مخزون الطلب #1277", { exact: true }).waitFor();
    await heldCard.getByTestId("hold-" + heldOrder.id).waitFor({ state: "detached" });
    orders = orders.filter((o) => o.id !== heldOrder.id);
    // 3.7: a finished day fills the ring and pops its check once.
    const workingOrders = orders;
    orders = orders.map((o) => (o.order_source === "captain_sale" ? o : { ...o, status: "delivered", delivered_at: now(), status_at: now() }));
    await page.getByTestId("tab-home").click();
    await page.getByRole("button", { name: "تحديث البيانات", exact: true }).click();
    await page.getByText("أنهيت كل طلبات اليوم", { exact: true }).waitFor();
    await page.waitForTimeout(1600);
    await page.getByTestId("today-pulse").screenshot({ path: path.join(out, "today-done.png") });
    orders = workingOrders;
    // Online again and still the first captain (who holds stock): a server without captain_stock_page: the saved list, silently, and the movements say they are not there yet.
    stockServer = false;
    await page.getByTestId("tab-stock").click();
    await page.getByRole("button",{name:/^زيت منخفض، متاح \d+$/}).waitFor();
    assert.equal(await page.getByTestId("stock-source-notice").count(),0,"an older server falls back without a warning");
    await page.getByRole("button",{name:/^زيت منخفض، متاح \d+$/}).click();
    await page.getByTestId("sheet-panel").getByText("سجل الحركة غير متاح بعد على الخادم.",{exact:true}).waitFor();
    await page.getByTestId("sheet-panel").getByRole("button",{name:"إغلاق",exact:true}).click();
    await page.getByTestId("sheet-panel").waitFor({state:"hidden"});
    stockServer = true;
    await page.getByTestId("tab-account").click();
    await page.getByTestId("open-hub").click();
    await page.getByTestId("hub-settings").click();
    // Settings' two inner screens: the notification check lists each link with its state; the update screen
    // leads with the version. Both name their way back.
    await page.getByTestId("settings-screen").waitFor();
    await page.getByRole("button", { name: "الإشعارات وفحص الاتصال", exact: true }).click();
    await page.getByTestId("diag-check").click();
    await page.getByText("إذن الإشعارات", { exact: true }).waitFor();
    await page.getByText("ربط الهاتف بحسابك", { exact: true }).waitFor();
    await page.getByRole("button", { name: "إعادة الفحص", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "settings-diagnostics.png") });
    await page.getByRole("button", { name: "رجوع إلى الأمان والتحديثات", exact: true }).click();
    await page.getByRole("button", { name: /^تحديث التطبيق/ }).click();
    await page.getByTestId("updates-screen").getByText("الإصدار الحالي", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "settings-updates.png") });
    await page.getByRole("button", { name: "رجوع إلى الأمان والتحديثات", exact: true }).click();
    await page.getByTestId("settings-screen").waitFor();
    await page
      .getByRole("button", { name: "تسجيل الخروج", exact: true })
      .click();
    await page.getByRole("button", { name: "نعم، خروج", exact: true }).click();
    await page.getByTestId("login-phone").waitFor({ timeout: 10000 });
    await page.reload();
    await page.getByTestId("login-phone").waitFor({ timeout: 10000 });
    assert.equal(await page.getByTestId("order-" + id).count(), 0);
    await page.getByTestId("login-phone").fill("0981234567");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
    await page.getByText("كابتن ثانٍ", { exact: true }).first().waitFor();
    // An unset province is not shown as a warning; the phone line stands in.
    assert.equal(await identity.getByText("المحافظة غير محددة", { exact: true }).count(), 0);
    // 3.7: with nothing waiting, the animated logo breathes in a calm card instead of an empty screen.
    await page.getByTestId("tab-home").click();
    await page.getByTestId("today-calm-card").waitFor();
    await page.getByTestId("today-logo").waitFor();
    await page.getByText("لا طلبات اليوم بعد", { exact: true }).waitFor();
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(out, "today-calm.png") });
    assert.equal(await page.getByTestId("order-" + id).count(), 0);
    await page.getByTestId("tab-home").click();
    allowed = false;
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByText("انتهى اشتراك الشركة", { exact: true }).waitFor();
    assert.equal(await page.getByTestId("tab-orders").count(), 0);
    assert.deepEqual(errors, []);
    // No outlines (approved design of 29 December 2026): a control in the colour of its surface would be invisible.
    assert.deepEqual(grounds.lost(), [], "every control has a ground of its own");
    assert.deepEqual(letters.lost(), [], "no amount is cut and no word is broken");
    // The app tells the server which build each device runs, once per account and app run.
    assert.ok(appReports.length >= 1, "the app reports its version");
    assert.match(appReports[0].p_device, /^[0-9a-f-]{36}$/i);
    assert.equal(appReports[0].p_platform, "web");
    assert.ok(appReports[0].p_code > 0 && typeof appReports[0].p_version === "string");
    console.log(
      "PASS Captain integration: «إيداعات المحفظة»: no entry on an older server, entries from home, hub, quick action and notice, confirm at the requested amount with a matching receipt and custody up once, done list and reversed receipt, stale edit reviewed, amount validation (zero, invalid, above the request, less with a reason), decline with a reason, lost reply recovered and retried with the same call, cancelled and reassigned refusals, empty and failed refresh, finance summary, waterfall, feed, ledger entry and round money, entries gone when the section is off; server stock paging, search, filters and grouping, product movements with paging, barcode scan by typing (stock and invoice), offline and older-server stock fallback; stock holds (tag on the card, confirm with transfer on its way and link to receive it, supply report with urgent rows, recorded request, hold cleared); 3.5.5 wallet-paid order with zero cash in card, delivery confirmation and details; «جوائز NatureCare Plus»: Plus mark, ready-first order, preparing task without confirmation, empty delivered, short-hold prevention, stale refusal naming and marking the changed address, confirm held until reviewed, re-confirmation at the new revision, lost answer recovered from the server, reassigned refusal, failed refresh in the summary line without moving the list, and history; 3.4.0 edit revisions and stale delivery refusal, area grouping, new-orders badge, WhatsApp after no answer, call reminder, financial centre, day ledger with before/after, receipt, statement, round closing, hub, pickup filters and custody counter; 3.3.0 own bottom bar and card densities, stock levels and bottom bar shapes, context menu, pull to refresh (short vs full) and sectioned preferences with one draft (change count, section dots, leave guard: keep editing or leave without saving) and live theme preview, hand-off accept/offer, withdrawal delivery with receipt, product edit awaiting marketer pricing, private sale gallery-cart-section-delivery and profits, session renewal/resume, dashboard navigation, three themes and basket layouts, hold-to-deliver and swipe to confirm (short swipe and tap refused), immediate RPC-confirmed statuses despite stalled reloads, anchored notifications/read, prices, order history, full ledger, stock invoices and partial transfer receipts, offline view, restart, account isolation and subscription expiry",
    );
  } catch (e) {
    console.error("Captain journey failure", e);
    console.error("ERRORS", errors);
    // A renderer crash must not replace the original failure with an evidence-collection timeout.
    try { console.error((await page.locator("body").innerText({ timeout: 2000 })).slice(-5000)); } catch { /* original error below */ }
    try { await page.screenshot({ path: path.join(out, "failure.png"), timeout: 5000 }); } catch { /* renderer unavailable */ }
    throw e;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
