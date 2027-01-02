/* All auth/database endpoints are local fixtures: never access a real account. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
const { watchGrounds } = require("./grounds.cjs");
const { watchLetters } = require("./letters.cjs");
const prefSteps = require("./pref-steps.cjs");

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
  let customerAsks = {}; // what the customer of the first order asked for from the page of her order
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
  let stockServer = true, stockFillers = false, stockGate = null, stockFails = false, oilSaved = 4;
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
      const loaded = owner === "u1" ? (ringing ? ringing.mine(orders) : orders) : [];
      if (orderReadBarrier) await orderReadBarrier;
      result = loaded;
    } else if (p.endsWith("/rest/v1/orders"))
      // One order read by itself, after a delivery whose answer said no or never came.
      result = orders.filter((o) => "eq." + o.id === u.searchParams.get("id"));
    else if (p.endsWith("/order_marks")) result = [];
    else if (p.endsWith("/stock"))
      result = owner !== "u1" ? [] : [
        {
          product_id: "p1",
          qty: 12,
          products: { name: "مجموعة العناية اليومية" },
        },
        { product_id: "p2", qty: 0, products: { name: "منتج نفد" } },
        { product_id: "p3", qty: oilSaved, products: { name: "زيت منخفض" } },
      ];
    // The transfer is on its way to the first captain only.
    else if (p.endsWith("/stock_transfer_page") && owner !== "u1") result = { rows: [], total: 0 };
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
        review:false,can_share:true,required:true,consent:false,revision:3,timeline:[{event:"registered",at:base.created_at}],...customerAsks,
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
    else if (p.endsWith("/rpc/captain_reference_settings")) {
      const revision = "captain-identity-1";
      assert.ok(body.p_known === null || body.p_known === revision);
      result = {
        revision, checked_return: true, live: { captain_can_edit_price: "true" },
        ...(body.p_known === revision ? {} : { display: { currency: "ل.س", business_name: "NatureCare", phone_country: "963" } }),
      };
    }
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
        ...(exchange ? exchange.notices : []),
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
      if (exchange) await exchange.read(readNotifications[0], body.p_ids);
      result = {};
    } else if (
      p.endsWith("/request_price_change") ||
      p.endsWith("/update_order_prices")
    )
      result = {};
    else if (p.endsWith("/captain_workbench")) result = owner === "u1" ? workbench : { incoming: [], outgoing: [], edits: [] };
    // Orders waiting for supply (product availability, 20261213100000): none in these journeys; wait-supply-shots.cjs covers them.
    else if (p.endsWith("/captain_wait_supply")) result = [];
    else if (p.endsWith("/captain_stock")) result = owner === "u1" ? { schema: 1, rows: [{ product_id: "p1", name: "مجموعة العناية اليومية", category: "العناية", on_hand: 12, reserved: 3, image: null }, { product_id: "p2", name: "منتج نفد", category: "الزيوت", on_hand: 0, reserved: 0, image: null }, { product_id: "p3", name: "زيت منخفض", category: "الزيوت", barcode: "6291041500213", on_hand: oilSaved, reserved: oilSaved / 2, image: null }] } : { schema: 1, rows: [] };
    else if (/\/rpc\/captain_stock_(page|movements)$/.test(p)) {
      if (!stockServer) return route.fulfill({status:404,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({code:"PGRST202",message:"Could not find the function"})});
      if (p.endsWith("/captain_stock_page") && stockGate) await stockGate;
      if (p.endsWith("/captain_stock_page") && stockFails) return route.fulfill({status:500,contentType:"application/json",headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"},body:JSON.stringify({code:"XX000",message:"تعذّر حساب المخزون"})});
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
      const rows = peerTransfer && p.endsWith("/peer_transfer_page") && body.p_filters.direction !== "incoming" ? [peerTransfer] : [];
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
      else if (name === "captain_custody_log" && o.logDown) return fail("تعذّر الاتصال بالخادم");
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
    else if (p.endsWith("/rpc/captain_payment_requests")) result = { balance: { total: ops34?.round?.money?.closing ?? 0, delivery: ops34?.round?.money?.closing ?? 0, shipping: 0, pending: 0 }, rows: [] };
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
  // What lies beside the page he is on comes in from its own side, in one way, and stands where it belongs: `side` 1 is the right.
  const comesIn = async (touch, arrives, side) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(450);
    const way = page.evaluate(async (sel) => {
      const xs = [], until = performance.now() + 6000;
      let still = 0;
      while (performance.now() < until && still < 20) {
        await new Promise(requestAnimationFrame);
        const box = [...document.querySelectorAll(sel)].find((one) => !one.closest("[aria-hidden=true]"))?.getBoundingClientRect();
        if (!box?.width) continue;
        const x = Math.round(box.x);
        still = x === xs.at(-1) ? still + 1 : 0;
        if (!still) xs.push(x);
      }
      return xs;
    }, arrives);
    await touch.click();
    const xs = await way, off = xs.map((x) => (x - xs.at(-1)) * side);
    assert.ok(off[0] > 60 && off.length > 3 && off.every((one, n) => one >= 0 && (!n || one <= off[n - 1] + 1)), arrives + " comes in from its side: " + xs);
    await page.emulateMedia({ reducedMotion: "reduce" });
  };
  // What he writes in a search stands there at once, and what is found follows when the page has a moment (the kit's SearchField). So the
  // journey reads a page it wrote in only once that moment has passed: the page is idle twice, with a picture drawn between.
  const written = Object.getPrototypeOf(page.locator("body")), fill = written.fill;
  written.fill = async function (...given) {
    await fill.apply(this, given);
    await this.page().evaluate(async () => { for (let n = 0; n < 2; n++) { await new Promise((done) => requestIdleCallback(done, { timeout: 1000 })); await new Promise((done) => requestAnimationFrame(done)); } });
  };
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
      await page.getByTestId("quick-telecom").click();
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
        asks: patch => { customerAsks = patch; },
        // Orders of no consequence, only to make the list long; 0 takes them out again.
        more: count => { orders = [...orders.filter(o => !o.id.startsWith("50000000-")), ...Array.from({ length: count }, (_, n) => (
          { ...base, id: "50000000-0000-0000-0000-" + String(n + 1).padStart(12, "0"), order_no: 1500 + n, customer_name: "زبونة القائمة " + (n + 1), customer_phone: "0944000" + (500 + n) }))]; },
      }});
      await require("./attempt-journey.cjs")({page,id,calls,out,fixture:{
        order:(patch)=>{orders=orders.map((o)=>o.id===id?{...o,...patch}:o)},
        followups:(list)=>{ops34=list?{followups:list,revisions:[],decisions:[],settings:{},areas:[],ledger:[]}:null},
      }});
      await require("./confirmation-journey.cjs")({page,id,calls,base});
      await require("./field-journey.cjs")({page,id,calls,base,out,fixture:{ order: patch => { orders = orders.map(o => o.id === id ? { ...o, ...patch } : o); } }});
      assert.deepEqual(errors,[]);
      console.log("PASS Captain customer's answer from the order's page, consent and read-only watch");
      return;
    }
    const home = page.getByTestId("dashboard-screen");
    const norm = (v) => v.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/[\u200e\u200f\u061c\u2066-\u2069]/g, "");
    /** What must hold once the screen has settled (a change of its size takes a frame or two). */
    const eventually = async (ok, label) => {
      // Once it holds it is not asked again: a second look may meet a part that is being changed for another.
      for (let tries = 0; tries < 150; tries++) { if (await ok()) return; await page.waitForTimeout(100); }
      assert.ok(await ok(), typeof label === "function" ? label() : label);
    };
    // An amount is drawn digit by digit and read as one word.
    const amountIn = async (part) => norm(await part.locator('[aria-label*="ل.س"]').first().getAttribute("aria-label"));
    // Fresh data without a button: he comes back to the app and it reads again. Drawing the page down has a check of its own.
    const refresh = () => page.evaluate(() => {
      for (const value of ["hidden", "visible"]) {
        Object.defineProperty(document, "visibilityState", { configurable: true, value });
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    // The settings: every section is a page of its own, all of them one draft, saved from the bar at the foot (pref-steps.cjs).
    const prefSection = (id) => prefSteps.prefSection(page, id), openPrefs = (id) => prefSteps.openPrefs(page, id), leavePrefs = () => prefSteps.leavePrefs(page), applyPrefs = () => prefSteps.applyPrefs(page);
    const backFromPrefs = () => page.getByTestId("preferences-screen").getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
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
      await prefSection("sale");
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
    await page.getByTestId("prefs-save").click();
    await page.getByTestId("prefs-error").getByText("تعذّر حفظ الإعدادات على هذا الهاتف. بقيت تغييراتك هنا، أعد المحاولة.", { exact: true }).waitFor();
    await page.getByTestId("changes-bar").waitFor();
    await page.waitForTimeout(1700);
    await page.screenshot({ path: path.join(out, "preferences-error.png") });
    await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; });
    await applyPrefs();
    assert.equal(await page.getByTestId("prefs-error").count(), 0, "a successful retry clears the error");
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
    const identityCard = page.getByTestId("profile-identity");
    const showProfile = async () => {await page.getByTestId("store-card").click();await identityCard.waitFor();};
    const closeProfile = async () => {await page.getByTestId("profile-screen").getByRole("button",{name:"رجوع إلى كل الأقسام",exact:true}).click();await identityCard.waitFor({state:"detached"});};
    // The page that leaves is kept for the length of the motion: what is pressed belongs to the page that stands.
    const standing = page.getByTestId("captain-screen-motion");
    const openSettings = standing.getByTestId("open-hub");
    const backToAccount = standing.getByRole("button", { name: "رجوع إلى حسابي", exact: true });
    const observeTransition = (destination) => page.evaluate(async (id) => {
      const readFrame = () => {
        const motionView = document.querySelector('[data-testid="captain-screen-motion"]');
        const destination = motionView?.querySelector('[data-testid="' + id + '"]');
        if (!destination) return null;
        const style = getComputedStyle(motionView), paper = motionView.querySelector('[data-testid="page-paper"]');
        let custodyOpacity = null;
        const custodyCard = destination.querySelector('[data-testid="custody-card"]');
        if (custodyCard) {
          custodyOpacity = 1;
          for (let element = custodyCard; element && element !== motionView; element = element.parentElement) {
            custodyOpacity *= Number(getComputedStyle(element).opacity);
          }
        }
        return { x: new DOMMatrixReadOnly(style.transform).m41, opacity: Number(style.opacity), custodyOpacity, paper: paper ? new DOMMatrixReadOnly(getComputedStyle(paper).transform).m42 : 0,
          edges: [...motionView.parentElement.querySelectorAll('[data-testid="page-paper"]')].map((el) => el.getBoundingClientRect().top) };
      };
      const frames = [];
      const deadline = performance.now() + 2000;
      while (performance.now() < deadline && frames.length < 45) {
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
    await refresh();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").waitFor();
    const entering = observeTransition("hub-screen");
    await openSettings.click();
    const entranceFrames = await entering;
    assert.ok(entranceFrames.some(({ x }) => x < -1), "settings enter from the left in RTL");
    assert.ok(entranceFrames.every(({ opacity }) => opacity >= 0.87), "content stays visible throughout the opening");
    await showProfile();
    await identityCard.getByText("محمد التجريبي", { exact: true }).waitFor();
    await identityCard.getByText("حلب", { exact: true }).waitFor();
    await identityCard.getByText("0991234567", { exact: true }).waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await page.screenshot({ path: path.join(out, "captain-settings-identity.png") });
    await page.setViewportSize({ width: 812, height: 375 });
    await identityCard.getByText("0991234567", { exact: true }).waitFor();
    await closeProfile();
    await page.setViewportSize({ width: 390, height: 844 });
    const returning = observeTransition("account-screen");
    await backToAccount.click();
    const returnFrames = await returning;
    assert.ok(returnFrames.some(({ x }) => x > 1), "back enters from the right in RTL");
    assert.ok(returnFrames.every(({ custodyOpacity }) => custodyOpacity === 1), "the custody card stays visible while returning to the account");
    assert.ok(Math.abs(returnFrames.at(-1).x) < 1, "back settles in place");
    const switching = observeTransition("dashboard-screen");
    await page.getByTestId("tab-home").click();
    const tabFrames = await switching;
    // Between the places of the bar the green leaf stays where it is, and the white paper of the one becomes that of the other: the two have one
    // edge on the whole way, which goes from the place it had to the place it gets.
    const oneEdge = (frames, name) => {
      assert.ok(frames.every(({ x }) => x === 0), name + ": nothing slides across the screen");
      assert.ok(frames.some(({ paper }) => Math.abs(paper) > 1), name + ": its paper begins where the other one's was");
      for (const { edges } of frames) if (edges.length === 2) assert.ok(Math.abs(edges[0] - edges[1]) < 2, name + ": both papers have one edge, not " + edges);
      assert.ok(Math.abs(frames.at(-1).paper) < 1 && frames.at(-1).opacity === 1, name + ": it settles in its place");
    };
    oneEdge(tabFrames, "from Account to Home");
    const opposite = observeTransition("account-screen");
    await page.getByTestId("tab-account").click();
    const oppositeFrames = await opposite;
    oneEdge(oppositeFrames, "from Home to Account");
    // The browser's Back does what the phone's does: one page back, and from a place of the bar to the first one. The site stays open.
    const browserBack = () => page.evaluate(() => history.back());
    await openSettings.click();
    await page.getByTestId("hub-screen").waitFor();
    await browserBack();
    await page.getByTestId("hub-screen").waitFor({ state: "detached" });
    await openSettings.waitFor();
    await browserBack();
    await page.getByTestId("dashboard-screen").waitFor();
    await page.getByTestId("account-screen").waitFor({ state: "detached" });
    // The same where nothing stood before the app in its tab (its icon, a link that opens a tab): a Back on the first page leads nowhere, and
    // the next ones still close the page that stands over another. The app's own moves and a reload keep the browser's own step under it.
    const [alone] = await Promise.all([context.waitForEvent("page"), page.evaluate(() => { window.open(location.origin + "/"); })]);
    await alone.getByTestId("dashboard-screen").waitFor();
    await alone.getByTestId("tab-home").click();
    await alone.waitForTimeout(300);
    await alone.evaluate(() => history.back());
    await alone.waitForTimeout(600);
    await alone.getByTestId("tab-account").click();
    for (const way of ["first", "second"]) {
      await alone.getByTestId("open-hub").click();
      await alone.getByTestId("hub-screen").waitFor();
      await alone.waitForTimeout(200);
      assert.ok(await alone.evaluate(() => !!history.state?.nc), `the step under the app is known after a move: ${way}`);
      await alone.evaluate(() => history.back());
      assert.ok(await alone.getByTestId("hub-screen").waitFor({ state: "detached", timeout: 4000 }).then(() => true, () => false), `Back closes the page over his account: ${way}`);
      if (await alone.getByTestId("hub-screen").count()) await alone.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
      await alone.getByTestId("open-hub").waitFor();
    }
    const steps = await alone.evaluate(() => history.length);
    await alone.reload();
    await alone.getByTestId("bottom-bar").waitFor();
    await alone.waitForTimeout(300);
    assert.equal(await alone.evaluate(() => history.length), steps, "a reload adds no step");
    await alone.close();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("tab-stock").click();
    await page.getByTestId("tab-account").click();
    await openSettings.waitFor();
    // Turn a forward transition round again and again, and resize during it: the screen settles at its layout origin.
    for (let i = 0; i < 3; i++) {
      await openSettings.click();
      await page.getByTestId("hub-screen").waitFor();
      await backToAccount.click();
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
    await backToAccount.click();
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
    await page.getByTestId("hub-refresh").click();
    await showProfile();
    await identityCard.getByText("حمص", { exact: true }).waitFor();
    await identityCard.getByText("0991234567", { exact: true }).waitFor();
    await closeProfile();
    staffProvince = "حلب";
    await page.getByTestId("hub-refresh").click();
    await showProfile();
    await identityCard.getByText("حلب", { exact: true }).waitFor();
    await closeProfile();
    await backToAccount.click();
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
    // «الجولة»: the customer he is on his way to stands on the leaf, with what he takes there and the act that comes next.
    const lead = home.getByTestId("today-next");
    await lead.getByText("سارة أحمد", { exact: true }).waitFor();
    assert.match(await amountIn(home.getByTestId("today-amount")), /65,000 ل\.س/);
    await home.getByRole("button", { name: /^أنا عند الزبون/ }).waitFor();
    await home.getByTestId("today-call").waitFor();
    await home.getByRole("heading", { name: "بقي طلب واحد", exact: true }).waitFor();
    assert.equal(await home.getByTestId("today-calm").count(), 0, "nothing says that all is quiet while an order is on its way");
    await page.setViewportSize({ width: 390, height: 2000 });
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(out, "today-main.png") });
    await page.setViewportSize({ width: 360, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, "today-360.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    // The three parts of his day: the bags before it, the way, and closing it at the end.
    await home.getByTestId("phase-prep").click();
    await home.getByTestId("prep-1234").waitFor();
    await page.screenshot({ path: path.join(out, "today-bags.png") });
    await comesIn(home.getByTestId("phase-close"), "[data-testid=close-lead]", -1);
    await home.getByTestId("close-lead").waitFor();
    await page.screenshot({ path: path.join(out, "today-close.png") });
    await home.getByTestId("phase-round").click();
    await lead.waitFor();
    // On a long screen the foot of the gliding paper is in view: it is white from the first frame, and nothing of the leaf shows through under it.
    await page.setViewportSize({ width: 390, height: 1400 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(700);
    // Touch after touch, every frame: where the white ends (the paper, what stands under it, and what is cut from it), and how white that is.
    const whiteTo = (touches) => page.evaluate(async (ids) => {
      const papers = [];
      for (const [at, id] of ids.entries()) {
        const until = performance.now() + (at === ids.length - 1 ? 500 : 150);
        document.querySelector(`[data-testid=${id}]`).click();
        while (performance.now() < until) {
          await new Promise(requestAnimationFrame);
          for (const paper of document.querySelectorAll("[data-testid=page-paper][data-moving=glide]")) {
            const foot = paper.getBoundingClientRect().bottom, more = [...paper.children].find((one) => Math.abs(one.getBoundingClientRect().top - foot) < 2);
            let roll = paper.parentElement;
            while (!/auto|scroll/.test(getComputedStyle(roll).overflowY)) roll = roll.parentElement;
            // How far he could scroll past the page's own end.
            const longer = roll.scrollHeight - Math.max(roll.clientHeight, roll.firstElementChild.offsetHeight);
            papers.push({ at, white: more ? +getComputedStyle(more).opacity : 0, cut: getComputedStyle(paper).clipPath, short: Math.max(0, Math.round(innerHeight - (more ? more.getBoundingClientRect().bottom : foot))), longer });
          }
        }
      }
      return { frames: papers.length, white: Math.min(...papers.map((one) => one.white)), cut: papers.filter((one) => one.cut !== "none").length, short: Math.max(...papers.map((one) => one.short)), longer: Math.max(...papers.map((one) => one.longer)), touches: new Set(papers.map((one) => one.at)).size };
    }, touches);
    const under = await whiteTo(["phase-close"]);
    assert.ok(under.frames > 3 && under.white === 1 && !under.cut && !under.longer, "the paper that glides is white to the foot of the screen: " + JSON.stringify(under));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForTimeout(700);
    for (const touches of [["phase-round"], ["phase-close"], ["phase-round", "phase-close", "phase-round"]]) {
      const wide = await whiteTo(touches);
      assert.ok(wide.frames > 3 && wide.touches === touches.length && wide.white === 1 && !wide.cut && !wide.short && !wide.longer, `on a wide screen too, and when he touches again on the way (${touches.join(", ")}): ` + JSON.stringify(wide));
      await page.waitForTimeout(500);
    }
    // From the longest part of the day to the shortest, and a hard scroll at once: he stops at the end of the page that comes, until the old one is gone.
    await page.setViewportSize({ width: 320, height: 640 });
    await home.getByTestId("phase-prep").click();
    await page.waitForTimeout(900);
    // As long as a morning with many bags.
    await home.getByTestId("prep-1234").evaluate((bag) => { bag.style.marginBottom = "1600px"; });
    await page.mouse.move(160, 420);
    const hard = page.evaluate(async () => {
      const spots = [], until = performance.now() + 1500;
      let roll = document.querySelector("[data-testid=page-paper]");
      while (!/auto|scroll/.test(getComputedStyle(roll).overflowY)) roll = roll.parentElement;
      document.querySelector("[data-testid=phase-close]").click();
      while (performance.now() < until) { await new Promise(requestAnimationFrame); spots.push(roll.scrollTop); }
      const end = roll.scrollHeight - roll.clientHeight;
      return { end, last: spots.at(-1), past: Math.round(Math.max(...spots) - end), back: Math.round(Math.max(...spots.map((y, at) => (spots[at - 1] ?? 0) - y))) };
    });
    for (let at = 0; at < 4; at++) { await page.mouse.wheel(0, 600); await page.waitForTimeout(60); }
    const rolled = await hard;
    assert.ok(rolled.last > 0 && rolled.past <= 1 && rolled.back <= 1, "a hard scroll on the way does not run past the page and jump back: " + JSON.stringify(rolled));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
    await home.getByTestId("phase-round").click();
    await lead.waitFor();
    // «ينتظرك» names what he cannot give any more, and opens his stock on it.
    const alert=home.getByTestId("need-stock");
    await alert.getByText("منتج نفد: لا متاح منه",{exact:true}).waitFor();
    await alert.getByText("وصنف واحد قارب على النفاد",{exact:true}).waitFor();
    await alert.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "home-stock-alert.png") });
    await alert.click();
    // The stock of the approved design: chips narrow it by state, a window of pictures by kind, and a product opens a page of its own.
    const chip=(name)=>page.getByTestId("stock-filters").getByRole("button",{name,exact:true}),product=(name)=>page.getByRole("button",{name,exact:true});
    const back=async()=>{await page.getByRole("button",{name:/^رجوع|^إغلاق$/}).last().click();await page.waitForTimeout(350);};
    await chip("نفد 1").waitFor();
    await product("منتج نفد، متاح 0").waitFor();
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية/}).count(),0,"the alert opens the stock on what ran out");
    await page.getByTestId("tab-home").click();
    await home.waitFor();
    await page.getByTestId("tab-stock").click();
    // 3.6.0: no store-wide totals; each product carries its own numbers, and the list filters by state and category.
    for (const gone of ["المتاح للبيع معي","إجمالي القطع معي"]) assert.equal(await page.getByText(gone,{exact:true}).count(),0,gone+" is gone");
    await product("مجموعة العناية اليومية، متاح 9").waitFor();
    await product("مجموعة العناية اليومية، متاح 9").getByText("من 12",{exact:true}).waitFor();
    await product("مجموعة العناية اليومية، متاح 9").getByText("3 محجوزة",{exact:true}).waitFor();
    await product("مجموعة العناية اليومية، متاح 9").click();
    const itemPage=page.getByTestId("sheet-panel");
    await itemPage.getByLabel("المتاح 9، المحجوز 3",{exact:true}).waitFor();
    for (const label of ["متاح لك الآن","تستطيع بيعه أو إعطاءه","محجوز"]) await itemPage.getByText(label,{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock-detail.png") });
    assert.equal(await itemPage.getByRole("button",{name:/أدخل فاتورة وصلتك/}).count(),0,"a healthy product has no restock action");
    await back();
    await itemPage.waitFor({state:"hidden"});
    await chip("قارب 1").click();
    await product("زيت منخفض، متاح 2").waitFor();
    await product("منتج نفد، متاح 0").waitFor({state:"detached"});
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية|منتج نفد/}).count(),0,"the low filter shows only low stock");
    await chip("نفد 1").click();
    await product("منتج نفد، متاح 0").waitFor();
    // Pressed again, a chip gives the whole list back.
    await chip("نفد 1").click();
    await product("مجموعة العناية اليومية، متاح 9").waitFor();
    const kind=async(name)=>{await page.getByTestId("stock-kinds").click();await page.getByRole("radio",{name,exact:true}).click();await page.getByRole("radio",{name,exact:true}).waitFor({state:"detached"});};
    await kind("الزيوت 2");
    await product("زيت منخفض، متاح 2").waitFor();
    await product("مجموعة العناية اليومية، متاح 9").waitFor({state:"detached"});
    await chip("قارب 1").click();
    await chip("نفد 1").waitFor();
    await chip("قارب 1").click();
    await page.getByTestId("stock-kinds").click();
    await page.getByRole("button",{name:"كل التصنيفات",exact:true}).last().click();
    // By kind: chosen in «العرض والترتيب», a kind folds its products away and brings them back.
    const shape=async(name)=>{await page.getByTestId("stock-work").click();await page.getByTestId("stock-display").click();await page.getByRole("radio",{name}).click();await page.getByRole("button",{name:"اعرض مخزوني",exact:true}).click();await page.waitForTimeout(400);};
    await shape(/^حسب التصنيف/);
    await page.getByRole("button",{name:/^الزيوت، صنفان/}).waitFor();
    await page.getByRole("button",{name:/^العناية، صنف واحد/}).click();
    await product("مجموعة العناية اليومية، متاح 9").waitFor({state:"detached"});
    await page.getByRole("button",{name:/^العناية، صنف واحد/}).click();
    await product("مجموعة العناية اليومية، متاح 9").waitFor();
    // A low product opens with the ways to more of it; an empty search says so and offers a way on.
    await product("زيت منخفض، متاح 2").click();
    await itemPage.getByRole("button",{name:/أدخل فاتورة وصلتك/}).waitFor();
    await back();
    await itemPage.waitFor({state:"hidden"});
    await page.getByTestId("stock-find").click();
    await page.getByLabel("بحث في الجرد",{exact:true}).fill("لا يوجد هذا");
    // The phone answers at once; the server is still asked, and its answer is the one that counts.
    const askedFor=page.waitForRequest((r)=>r.url().endsWith("/captain_stock_page")&&r.postDataJSON().p_filters?.search==="لا يوجد هذا");
    await page.getByText("لا صنف بهذا الاسم أو الرقم",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock-empty.png") });
    await askedFor;
    await page.getByRole("button",{name:"أغلق البحث",exact:true}).click();
    await product("زيت منخفض، متاح 2").waitFor();
    await shape(/^قائمة واحدة/);
    await page.screenshot({ path: path.join(out, "stock.png") });
    // Owner batch 6: the stock comes from the server. Filters and the search are asked of it, not of the phone.
    const stockCalls = () => calls.filter((c) => c.path.endsWith("/captain_stock_page"));
    assert.ok(stockCalls().some((c) => c.body.p_filters?.state === "low"), "the state filter goes to the server");
    assert.ok(stockCalls().some((c) => c.body.p_filters?.category === "c-oil"), "the category goes to the server by id");
    assert.ok(stockCalls().some((c) => c.body.p_filters?.grouped === true), "grouping goes to the server");
    assert.ok(stockCalls().some((c) => c.body.p_filters?.search === "لا يوجد هذا"), "the search goes to the server");
    // Each product's movements: the last three on its page, then the whole record, newest first, 30 at a time.
    await product("مجموعة العناية اليومية، متاح 9").click();
    const lastMoves=itemPage.getByTestId("stock-movements");
    await lastMoves.getByText("تسليم الطلب 1235",{exact:true}).waitFor();
    assert.equal(await lastMoves.getByLabel(/^(تسليم الطلب 1235|الفاتورة 81|.*المناقلة 7|تعديل)/).count(),3,"the last three stand on the page");
    await itemPage.getByRole("button",{name:"السجل كله، حركات الصنف",exact:true}).click();
    const record=page.getByTestId("product-record");
    await record.getByLabel(/^تسليم الطلب 1235، −2، .*من 14 إلى 12$/).waitFor();
    for (const qty of ["−2","+10","+4"]) await record.getByText(qty,{exact:true}).first().waitFor();
    await page.screenshot({ path: path.join(out, "stock-movements.png") });
    await record.getByRole("button",{name:/أقدم/}).click();
    await record.getByRole("button",{name:/أقدم/}).waitFor({state:"detached"});
    assert.equal(calls.filter((c)=>c.path.endsWith("/captain_stock_movements")).at(-1).body.p_offset,30,"older movements are the next page");
    await back();
    await record.waitFor({state:"detached"});
    await back();
    await itemPage.waitFor({state:"hidden"});
    await product("منتج نفد، متاح 0").click();
    await itemPage.getByText("لم يدخل مستودعك من قبل.",{exact:true}).waitFor();
    await back();
    await itemPage.waitFor({state:"hidden"});
    // More than one page: 50 first, then the rest on request.
    stockFillers=true;
    await chip("قارب 1").click();
    await product("مجموعة العناية اليومية، متاح 9").waitFor({state:"detached"});
    await chip("قارب 1").click();
    await product("منتج تجريبي 01، متاح 20").waitFor();
    const inventoryList=page.getByTestId("stock-list");
    // Far down the list a filter begins at its top: what stood above him does not show itself on the way out.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // Every frame after the touch: which of the first four products of the old list are seen, and whether any line leaves with its trace.
    const unread=()=>page.evaluate(async()=>{
      const list=document.querySelector("[data-testid=stock-list]"),seen=new Set(),until=performance.now()+1500;let traces=0,moving=0;
      const area=list.getBoundingClientRect(),drawn=()=>[...list.querySelectorAll("*")].filter((one)=>{
        if(one.childElementCount||!/^منتج تجريبي 0[1-4]$/.test(one.textContent))return false;
        const box=one.getBoundingClientRect();return box.height>0&&box.bottom>area.top&&box.top<area.bottom;
      }).map((one)=>one.textContent);
      const before=drawn().length;
      while(performance.now()<until){await new Promise(requestAnimationFrame);for(const name of drawn())seen.add(name);if(list.querySelector("[data-testid=lines-left]"))traces++;if(list.querySelector("[data-moving]"))moving++;}
      return {before,seen:[...seen],traces,moving};
    });
    const goDown=async()=>{
      await inventoryList.evaluate(async(el)=>{for(const end=Date.now()+10000;Date.now()<end&&el.scrollTop<890;){el.scrollTop=900;await new Promise((go)=>setTimeout(go,80));}});
      await page.waitForTimeout(500);
    };
    await goDown();
    let frames=unread();
    await chip("قارب 1").click();
    assert.deepEqual(await frames,{before:0,seen:[],traces:0,moving:0},"the filter does not show the top of the list he came from");
    await product("زيت منخفض، متاح 2").waitFor();
    await chip("قارب 1").click();
    await product("منتج تجريبي 01، متاح 20").waitFor();
    await goDown();
    await page.getByTestId("stock-kinds").click();
    await page.waitForTimeout(400);
    frames=unread();
    await page.getByRole("radio",{name:"الزيوت 2",exact:true}).click();
    assert.deepEqual(await frames,{before:0,seen:[],traces:0,moving:0},"nor does a kind");
    await product("زيت منخفض، متاح 2").waitFor();
    await page.getByTestId("stock-kinds").click();
    await page.getByRole("button",{name:"كل التصنيفات",exact:true}).last().click();
    await product("منتج تجريبي 01، متاح 20").waitFor();
    await page.waitForTimeout(600);
    frames=unread();
    await chip("قارب 1").click();
    const atTop=await frames;
    assert.ok(atTop.traces>1,"at the top of the list the lines still leave with their trace");
    // Back to everything from far down one kind: a longer list, and it too begins where it belongs.
    await chip("قارب 1").click();
    await product("منتج تجريبي 01، متاح 20").waitFor();
    await page.getByTestId("stock-kinds").click();
    await page.getByRole("radio",{name:/ 52$/}).click();
    await product("مجموعة العناية اليومية، متاح 9").waitFor({state:"detached"});
    await goDown();
    await page.getByTestId("stock-kinds").click();
    await page.waitForTimeout(400);
    frames=unread();
    await page.getByRole("button",{name:"كل التصنيفات",exact:true}).last().click();
    const cleared=await frames;
    assert.deepEqual([cleared.before,cleared.traces,cleared.moving],[0,0,0],"clearing the kind moves no line: "+JSON.stringify(cleared));
    await product("مجموعة العناية اليومية، متاح 9").waitFor();
    await chip("قارب 1").click();
    await product("زيت منخفض، متاح 2").waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await chip("قارب 1").click();
    await product("منتج تجريبي 01، متاح 20").waitFor();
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
    await page.getByRole("button",{name:"عرض المزيد (5)",exact:true}).waitFor({state:"detached"});
    assert.equal(stockCalls().at(-1).body.p_offset,50,"the next page starts after the rows shown");
    assert.ok(await inventoryList.evaluate(el=>el.scrollTop>0),"appending stock keeps the captain's scroll position");
    await bottomInventory("منتج تجريبي 52، متاح 20");
    await page.getByRole("button",{name:"منتج تجريبي 52، متاح 20",exact:true}).waitFor();
    const mountedProducts=await page.getByRole("button",{name:/^منتج تجريبي \d+، متاح 20$/}).count();
    assert.ok(mountedProducts < 52,"only the window around the captain is mounted");
    await inventoryList.evaluate(el=>el.scrollTop=0);
    stockFillers=false;
    await chip("قارب 1").click();
    await chip("قارب 1").click();
    await product("منتج تجريبي 01، متاح 20").waitFor({state:"detached"});
    // The server is slow or says no: «more» belongs to the list it was read for, and a product keeps the newest number the phone has.
    const holdStock=()=>{let open;stockGate=new Promise((go)=>{open=go;});return ()=>{stockGate=null;open();};};
    stockFillers=true;
    await chip("قارب 1").click();
    await chip("قارب 1").click();
    await product("منتج تجريبي 01، متاح 20").waitFor();
    const moreOfThem=page.getByRole("button",{name:/^عرض المزيد/});
    await page.getByTestId("stock-find").click();
    let answer=holdStock();
    await page.getByLabel("بحث في الجرد",{exact:true}).fill("زيت منخفض");
    await product("زيت منخفض، متاح 2").waitFor();
    assert.equal(await moreOfThem.count(),0,"what was left of the whole list is not left of the search");
    stockFails=true;
    answer();
    const tryAgain=page.getByRole("button",{name:"إعادة المحاولة",exact:true});
    await tryAgain.waitFor();
    assert.equal(await moreOfThem.count(),0);
    stockFails=false;
    const askedAgain=page.waitForRequest((r)=>r.url().endsWith("/captain_stock_page"));
    await tryAgain.click();
    const again=(await askedAgain).postDataJSON();
    assert.deepEqual([again.p_filters.search,again.p_offset],["زيت منخفض",0],"another try asks for the first page of the search");
    await tryAgain.waitFor({state:"detached"});
    await product("زيت منخفض، متاح 2").waitFor();
    stockFillers=false;
    await page.getByRole("button",{name:"أغلق البحث",exact:true}).click();
    await product("منتج تجريبي 01، متاح 20").waitFor({state:"detached"});
    // He is on another page while the phone learns that the oil is gone: the stock opens with that, not with what the server said before.
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").waitFor();
    oilSaved=0;
    const savedAgain=page.waitForResponse((r)=>r.url().endsWith("/captain_stock"));
    await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
    await savedAgain;
    await page.waitForTimeout(600);
    answer=holdStock();
    await page.getByTestId("tab-stock").click();
    await product("زيت منخفض، متاح 0").waitFor();
    assert.equal(await product("زيت منخفض، متاح 2").count(),0);
    await chip("نفد 2").click();
    await product("زيت منخفض، متاح 0").waitFor();
    await chip("نفد 2").click();
    oilSaved=4;
    answer();
    await product("زيت منخفض، متاح 2").waitFor();
    // And while he is on it: the server's list stays until its next answer, but when that is an error the phone's newer number stands.
    oilSaved=0;
    stockFails=true;
    await page.getByTestId("stock-work").click();
    await page.getByRole("button",{name:/^حدّث الأرقام الآن/}).click();
    await product("زيت منخفض، متاح 0").waitFor();
    await chip("نفد 2").click();
    await product("زيت منخفض، متاح 0").waitFor();
    await chip("نفد 2").click();
    await product("زيت منخفض، متاح 0").waitFor();
    assert.equal(await product("زيت منخفض، متاح 2").count(),0,"an older number does not come back with another filter");
    oilSaved=4;
    stockFails=false;
    await page.getByTestId("stock-work").click();
    await page.getByRole("button",{name:/^حدّث الأرقام الآن/}).click();
    await product("زيت منخفض، متاح 2").waitFor();
    await tryAgain.waitFor({state:"detached"});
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
    await scanner.getByText("لا صنف بهذا الباركود",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock-scanner.png") });
    await typeCode("٦٢٩١٠٤١٥٠٠٢١٣");
    await scanner.waitFor({state:"detached"});
    await itemPage.getByLabel("المتاح 2، المحجوز 2",{exact:true}).waitFor();
    await itemPage.getByRole("button",{name:"رقم الباركود 6291041500213",exact:true}).waitFor();
    assert.equal(stockCalls().filter((c)=>c.body.p_filters?.barcode==="6291041500213").length,1,"the scan asks the server for the exact code");
    await back();
    await itemPage.waitFor({state:"hidden"});
    // Invoices: each row opens a page of its own, and his own invoice is a page of products he only counts.
    const stockPart=async(name)=>{await page.getByRole("tab",{name}).first().click();};
    await stockPart(/^الفواتير/);
    const invoiceScreen=page.getByTestId("stock-invoice-screen"),invoicePage=page.getByTestId("invoice-page"),invoiceForm=page.getByTestId("invoice-form");
    await invoiceScreen.getByText("الفاتورة 81",{exact:true}).waitFor();
    await invoiceScreen.getByText(/من الإدارة/).waitFor();
    await invoiceScreen.getByRole("button",{name:/^تفاصيل الفاتورة 81/}).click();
    await invoicePage.getByText(/^من الإدارة/).first().waitFor();
    await back();
    await invoicePage.waitFor({state:"detached"});
    await invoiceScreen.getByTestId("invoice-new").click();
    // 3.3.0: the captain picks from the products and only counts; no reference, source, date or note to type.
    const gallery=invoiceForm.getByTestId("invoice-gallery");
    await gallery.getByRole("button",{name:"إضافة زيت الأرغان",exact:true}).waitFor();
    for (const label of ["مرجع الفاتورة","مصدر البضاعة","تاريخ الاستلام","ملاحظة اختيارية"])
      assert.equal(await invoiceForm.getByLabel(label,{exact:true}).count(),0,label+" is gone");
    // With nothing chosen the main button says what is missing and leads nowhere else.
    await invoiceForm.getByTestId("invoice-review").getByText("اختر ما وصلك",{exact:true}).waitFor();
    await invoiceForm.getByTestId("invoice-review").click();
    await page.getByTestId("toast").getByText(/^اختر ما وصلك أولاً\./).waitFor();
    assert.equal(await page.getByTestId("invoice-send").count(),0);
    await gallery.getByRole("button",{name:"إضافة مجموعة العناية اليومية",exact:true}).click();
    await gallery.getByRole("button",{name:"زيادة مجموعة العناية اليومية",exact:true}).click();
    assert.equal(await gallery.getByLabel("كمية مجموعة العناية اليومية",{exact:true}).inputValue(),"2");
    await gallery.getByRole("button",{name:"إنقاص مجموعة العناية اليومية",exact:true}).click();
    await gallery.getByRole("button",{name:"زيادة مجموعة العناية اليومية",exact:true}).click();
    const chosenSays=(text)=>invoiceForm.getByTestId("invoice-review").getByText(text,{exact:true}).waitFor();
    await chosenSays("راجع الفاتورة: صنف واحد، قطعتان");
    // The window of kinds narrows the products.
    const formKind=async(name,role="radio")=>{await invoiceForm.getByTestId("stock-kinds").click();await page.getByRole(role,{name,exact:true}).last().click();await page.waitForTimeout(350);};
    await formKind("الزيوت 1");
    assert.equal(await gallery.getByLabel("كمية مجموعة العناية اليومية",{exact:true}).count(),0);
    await formKind("كل التصنيفات","button");
    // A scan in the invoice adds a piece of the product and waits for the next pack.
    await invoiceForm.getByTestId("invoice-scan").click();
    const invoiceScanner=page.getByTestId("barcode-scanner");
    await invoiceScanner.getByLabel("رقم الباركود",{exact:true}).fill("٦٢٩١٠٤١٥٠٠٢١٣");
    await invoiceScanner.getByRole("button",{name:"بحث",exact:true}).click();
    await invoiceScanner.getByText("أُضيف زيت الأرغان",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "invoice-scan.png") });
    await page.getByRole("button",{name:"إغلاق",exact:true}).last().click();
    await invoiceScanner.waitFor({state:"detached"});
    await chosenSays("راجع الفاتورة: صنفان، 3 قطع");
    await gallery.getByRole("button",{name:/^(إنقاص|إزالة) زيت الأرغان$/}).click();
    await chosenSays("راجع الفاتورة: صنف واحد، قطعتان");
    await invoiceForm.getByLabel("بحث عن منتج",{exact:true}).fill("6291041");
    await gallery.getByRole("button",{name:"إضافة زيت الأرغان",exact:true}).waitFor();
    assert.equal(await gallery.getByRole("button").count(),1,"a typed barcode narrows the products");
    await invoiceForm.getByLabel("بحث عن منتج",{exact:true}).fill("");
    await page.screenshot({ path: path.join(out, "invoice-gallery.png") });
    // Leaving keeps what he chose as a draft; nothing was sent.
    await page.waitForTimeout(500);
    await back();
    await invoiceForm.waitFor({state:"detached"});
    assert.equal(calls.filter(c=>c.path.endsWith("/inventory_submit_invoice")).length,0);
    await invoiceScreen.getByTestId("invoice-draft").click();
    assert.equal(await gallery.getByLabel("كمية مجموعة العناية اليومية",{exact:true}).inputValue(),"2");
    await invoiceForm.getByTestId("invoice-review").click();
    await page.getByRole("button",{name:"إرسال للإدارة للمراجعة",exact:true}).click();
    await invoiceScreen.getByText("بانتظار اعتماد الإدارة",{exact:true}).waitFor();
    assert.equal(invoices.length,2);
    assert.deepEqual(invoices[1].items.map(item=>[item.product_id,item.qty]),[["p1",2]]);
    const sent=calls.filter(c=>c.path.endsWith("/inventory_submit_invoice")).at(-1).body;
    assert.equal(sent.p_source,"فاتورة ذاتية من الكابتن");
    assert.match(sent.p_reference,/^ذاتية-[0-9A-F]{8}$/);
    assert.equal(sent.p_note,"");
    await invoiceScreen.getByText("الفاتورة 82",{exact:true}).waitFor();
    await invoiceScreen.getByText(/أرسلتها أنت/).waitFor();
    await invoiceScreen.getByRole("button",{name:/^تفاصيل الفاتورة 82/}).click();
    await invoicePage.getByText("مجموعة العناية اليومية",{exact:true}).waitFor();
    await invoicePage.getByText(/أرسلتها أنت/).first().waitFor();
    await back();
    await invoicePage.waitFor({state:"detached"});
    // A transfer on its way opens on counting: matched lines, the differences in a window, the review, a deliberate hold.
    await stockPart(/^الوارد/);
    const transferScreen=page.getByTestId("stock-transfers-screen");
    await transferScreen.getByTestId("transfer-row-transfer-42").click();
    const transferPage=page.getByTestId("transfer-page");
    // Receipt is confirmed with the same deliberate hold as a delivery (default 3 seconds).
    const receiveHold=transferPage.getByTestId("transfer-receive-hold");
    const receive=()=>receiveHold.click({delay:3300});
    const difference=async(product,values)=>{
      await transferPage.getByTestId("receive-edit-"+product).click();
      for (const [label,value] of values) await page.getByLabel("كمية "+label+" من مجموعة العناية اليومية",{exact:true}).fill(value);
      await page.getByTestId("receive-line-save").click();
      await page.getByTestId("receive-line-save").waitFor({state:"detached"});
    };
    await transferPage.getByTestId("receive-edit-p1").waitFor();
    await page.screenshot({path: path.join(out, "receive-thirty-items.png")});
    // 65 of 100 came: the other 35 stay on their way.
    await difference("p1",[["لم تصل بعد","٣٥"]]);
    await transferPage.getByTestId("receive-review").click();
    await transferPage.getByText("لم تصل بعد، تبقى في الطريق",{exact:true}).waitFor();
    await transferPage.getByText("325",{exact:true}).waitFor();
    // The answer is lost after the server wrote it: the app asks for the result itself, and the receipt is never sent twice.
    await receive();
    await transferPage.getByTestId("transfer-result").waitFor();
    await transferPage.getByText("دخلت 65 قطعة إلى مخزونك",{exact:true}).waitFor();
    const receipts=()=>calls.filter(c=>c.path.endsWith("/stock_transfer_action"));
    assert.equal(receipts().length,1);
    assert.equal(receipts()[0].body.p_payload.items.length,1);
    await transferPage.getByTestId("transfer-receive-open").click();
    await transferPage.getByTestId("receive-match-p1").click();
    await transferPage.getByTestId("receive-all").click();
    await page.getByTestId("receive-all-yes").click();
    await transferPage.getByRole("tab",{name:/^سليم/}).click();
    await difference("p1",[["تالفة","٢"],["ناقصة","٢"]]);
    await transferPage.getByTestId("receive-review").click();
    await transferPage.getByText("ما سبب الفرق؟",{exact:true}).waitFor();
    await transferPage.getByText("321",{exact:true}).first().waitFor();
    await transferPage.getByTestId("receive-adjust").click();
    await transferPage.getByTestId("receive-review").click();
    // A discrepancy needs a reason before confirmation: the hold leads to its field instead.
    await receive();
    assert.equal(receipts().length,1,"a discrepancy needs a note before confirmation");
    await transferPage.getByLabel("سبب الفرق أو ملاحظة الاستلام",{exact:true}).fill("قطعتان تالفتان وقطعتان ناقصتان");
    await receive();
    await transferPage.getByText("دخلت 321 قطعة إلى مخزونك",{exact:true}).waitFor();
    assert.equal(committedReceipts.size,2);
    assert.equal(receipts().at(-1).body.p_payload.items.length,30);
    assert.ok(transfer.items.every(i => i.remaining === 0));
    assert.equal(await transferPage.getByTestId("transfer-receive-open").count(),0);
    await back();
    await transferPage.waitFor({state:"detached"});
    await page.getByRole("tab",{name:"الجولة",exact:true}).click();
    await home.waitFor();
    await page.screenshot({ path: path.join(out, "dashboard-cedar.png") });
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-assigned").click();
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
      // The bar of this width has come: at the foot of a phone, at the side from 600 points on.
      await page.getByTestId(page.viewportSize().width >= 600 ? "side-bar" : "bottom-bar").waitFor();
      for (const key of ["home", "orders", "stock", "account"]) {
        let stands = "";
        await eventually(async () => {
          const r = await page.getByTestId("tab-" + key).boundingBox(), { width, height } = page.viewportSize();
          stands = `${key} at ${JSON.stringify(r)}, the page sees ${await page.evaluate(() => [innerWidth, innerHeight, Math.round(visualViewport.width), Math.round(visualViewport.height)].join(" "))}`;
          return !!r && r.x >= 0 && r.y >= 0 && r.x + r.width <= width + 1 && r.y + r.height <= height + 1;
        }, () => label + ": navigation remains reachable, " + stands);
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
            // Word by word: the space at the end of a line hangs outside it, and the box of a font is taller than its letters.
            const air = parseFloat(getComputedStyle(n.parentElement).fontSize) * 0.15 + 2;
            for (const word of n.textContent.matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(n, word.index);
              range.setEnd(n, word.index + word[0].length);
              const t = range.getBoundingClientRect();
              // What a line leaves out whole when it has no room for it (the kit's Cut) is not cut: nothing of it is seen.
              let out = false;
              for (let at = n.parentElement; at && at !== button && !out; at = at.parentElement) {
                const box = at.getBoundingClientRect();
                out = getComputedStyle(at).overflowY === "hidden" && (t.top >= box.bottom - air || t.bottom <= box.top + air);
              }
              if (out) continue;
              if (t.width && (t.left < b.left - 2 || t.right > b.right + 2 || t.top < b.top - air || t.bottom > b.bottom + air))
                return [button.getAttribute("aria-label") || button.textContent];
            }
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
    // An order in the list: its number, the customer, where, and what he takes there. The rest is one press away.
    const ordersPage = page.getByTestId("orders-page"), orderCard = ordersPage.getByTestId("order-" + id);
    assert.equal(await orderCard.getByText(base.customer_phone, { exact: true }).count(), 0, "the customer's phone is not on the card");
    await orderCard.getByText(base.customer_name, { exact: true }).waitFor();
    await orderCard.getByText(/المزة، بجانب المركز التجاري/).waitFor();
    await orderCard.getByText("65,000", { exact: true }).waitFor();
    assert.match(norm(await orderCard.getAttribute("aria-label")), /أحمد محمد.*65,000 ل\.س/, "the whole order is read as one line");
    for (const width of [320, 360, 480, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await layout("an order's line " + width);
      const call = await page.getByTestId("tag-call-" + id).boundingBox();
      assert.ok(call && call.width >= 44 && call.height >= 44, "his call stands whole at " + width);
    }
    // The page of one order, and its menu: a long press on the line opens the menu from the list itself.
    const orderPage = page.getByTestId("order-page"), menu = page.getByTestId("order-menu");
    const openOrder = async (which = id) => { await ordersPage.getByTestId("order-" + which).click(); await orderPage.waitFor(); };
    const closeOrder = async () => { await orderPage.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).click(); await orderPage.waitFor({ state: "detached" }); };
    /** The window on top, closed from its head. */
    const closeSheet = () => page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await orderCard.click({ delay: 900 });
    await menu.waitFor();
    assert.equal(await orderPage.count(), 0, "a long press opens the menu, not the page");
    await closeSheet();
    await menu.waitFor({ state: "detached" });
    // The same with a finger. A phone's browser has a long press of its own (its menu, its selection of words), and Chrome sends no click after
    // it: a finger that stays must still do here what it does in the app, and must not start the browser's.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
    /** A finger that rests on `at` for `ms`. The browser tells its long press half a second in, as Chrome on Android does. */
    const rest = async (at, ms) => {
      const box = await at.boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await page.waitForTimeout(550);
      const own = await page.evaluate(([x, y]) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, pointerType: "touch", clientX: x, clientY: y })), [x, y]);
      const words = await at.evaluate((el) => [...el.querySelectorAll("*")].filter((x) => [...x.childNodes].some((n) => n.nodeType === 3) && getComputedStyle(x).userSelect !== "none").map((x) => x.textContent));
      await page.waitForTimeout(ms - 550);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      return { menu: own, words };
    };
    const unseen = { menu: false, words: [] };
    assert.deepEqual(await rest(orderCard, 900), unseen, "a finger on an order starts nothing of the browser's");
    await menu.waitFor();
    assert.equal(await orderPage.count(), 0);
    await closeSheet();
    await menu.waitFor({ state: "detached" });
    // The flower of the bar, held: it opens into the bags of his round, under the finger and before it leaves. Let go anywhere else, they close
    // again, and nothing opened.
    const pocket = page.getByTestId("pocket"), fan = page.getByTestId("bag-fan"), flower = page.getByTestId("bar-flower");
    const touch = (type, at) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
    const heartOf = async () => { const box = await flower.boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
    assert.deepEqual(await rest(flower, 900), unseen, "a finger on the flower starts nothing of the browser's");
    await fan.waitFor({ state: "detached" });
    assert.equal(await pocket.count(), 0, "a finger let go on the flower itself opened nothing");
    await touch("touchStart", await heartOf());
    await fan.waitFor({ timeout: 4000 });
    await page.waitForTimeout(700);
    const bags = fan.locator('[data-testid^="fan-"]'), bag = bags.first(), spot = await bag.boundingBox(), bagNo = (await bag.getAttribute("data-testid")).slice(4);
    const said = await page.getByTestId("bag-fan-says").innerText();
    await page.screenshot({ path: path.join(out, "flower-held.png") });
    // Moving to a bag names its customer, and letting go opens that customer's page.
    await touch("touchMove", { x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 });
    await page.waitForFunction((was) => document.querySelector('[data-testid="bag-fan-says"]')?.innerText !== was, said);
    await touch("touchEnd");
    await orderPage.waitFor({ timeout: 4000 });
    assert.ok((await orderPage.innerText()).includes(bagNo), "the bag he let go on is the one that opened");
    assert.equal(await page.getByTestId("face-customer").getAttribute("aria-selected"), "true", "at the customer, where he asks what to take");
    await fan.waitFor({ state: "detached" });
    await closeOrder();
    // A touch that the phone took away (a call, a gesture of the system) closes it too.
    await touch("touchStart", await heartOf());
    await fan.waitFor({ timeout: 4000 });
    await touch("touchCancel");
    await fan.waitFor({ state: "detached" });
    assert.equal(await pocket.count(), 0, "a touch that was taken away opened nothing");
    // A short touch, and one that is only slow, open «من الكيس».
    for (const ms of [80, 300]) {
      await touch("touchStart", await heartOf());
      await page.waitForTimeout(ms);
      await touch("touchEnd");
      await pocket.waitFor({ timeout: 4000 });
      await page.waitForTimeout(400);
      assert.equal(await pocket.count(), 1);
      await closeSheet();
      await pocket.waitFor({ state: "detached" });
    }
    // A finger that slides away from it at once presses nothing.
    const slid = await heartOf();
    await touch("touchStart", slid);
    await page.waitForTimeout(100);
    for (const up of [20, 60, 120]) await touch("touchMove", { x: slid.x, y: slid.y - up });
    await touch("touchEnd");
    await page.waitForTimeout(600);
    assert.equal(await pocket.count() + await fan.count(), 0, "a finger that slid away opened nothing");
    // A finger that slides along the bar takes its light with it: the place under it is lit on the way, and he is in the one where he lets go.
    const places = page.getByTestId("bottom-bar").getByRole("tab"), chosenTab = () => page.locator('[data-testid="bottom-bar"] [role="tab"][aria-selected="true"]').getAttribute("data-testid");
    const fromTab = await chosenTab(), middle = async (tab) => { const box = await page.getByTestId(tab).boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
    const names = await places.evaluateAll((all) => all.map((el) => el.getAttribute("data-testid"))), toTab = names.find((name) => name !== fromTab);
    for (const [goal, lost] of [[toTab, true], [toTab, false], [fromTab, false]]) {
      const a = await middle(await chosenTab()), b = await middle(goal), was = await chosenTab();
      await touch("touchStart", a);
      for (let i = 1; i <= 8; i++) await touch("touchMove", { x: a.x + ((b.x - a.x) * i) / 8, y: a.y });
      await page.waitForTimeout(150);
      assert.equal(await chosenTab(), was, "nothing is chosen while the finger is still on the bar");
      await touch(lost ? "touchCancel" : "touchEnd");
      await page.waitForFunction((tab) => document.querySelector(`[data-testid="${tab}"]`)?.getAttribute("aria-selected") === "true", lost ? was : goal);
    }
    assert.equal(await pocket.count() + await fan.count(), 0, "sliding over the flower opens nothing of its own");
    // Nor does a finger that stops a page while it glides. These touches are told by the page itself, so the browser sends no click of its own
    // after them, as Chrome on Android sends none after a long touch: what opens is opened by the app.
    const place = page.getByTestId("tab-account"), there = () => place.getAttribute("aria-selected");
    const told = (gliding) => place.evaluate(async (button, gliding) => {
      const box = button.getBoundingClientRect(), at = { identifier: 1, target: button, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
      const tell = (type, touches) => button.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, composed: true, touches, targetTouches: touches, changedTouches: [new Touch(at)] }));
      if (gliding) document.querySelector("[data-testid=orders-page]").dispatchEvent(new Event("scroll"));
      tell("touchstart", [new Touch(at)]);
      await new Promise((done) => setTimeout(done, 700));
      tell("touchend", []);
      await new Promise((done) => setTimeout(done, 500));
    }, gliding);
    await told(true);
    assert.equal(await there(), "false", "a finger that stopped a gliding page pressed nothing");
    await told(false);
    assert.equal(await there(), "true", "the same finger on a page that rests presses what is under it");
    await page.getByTestId("tab-orders").click();
    await ordersPage.waitFor();
    // The page of an order opens out of its number in the list, and goes back into it: by its own arrow and by the browser's Back.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(400);
    const way = (from) => page.evaluate(async (from) => {
      const frames = [], until = performance.now() + 900, seen = (el) => { const box = el.getBoundingClientRect(); return [box.left, box.top, box.right, box.bottom]; };
      if (from === "back") history.back(); else document.querySelector(`[data-testid="${from}"]`).click();
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame);
        const outer = document.querySelector('[data-testid="order-opening"]'), inner = outer?.firstElementChild;
        if (!outer) { frames.push(null); continue; }
        const a = seen(outer), b = seen(inner), cut = getComputedStyle(outer).overflowX === "hidden" || getComputedStyle(outer).overflow === "hidden";
        frames.push({ cut, box: [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])] });
      }
      return frames;
    }, from);
    const card = await orderCard.getAttribute("data-testid"), from = await orderCard.boundingBox();
    const small = (frame) => frame?.cut && frame.box[3] - frame.box[1] < 260 && frame.box[1] > from.y - 60 && frame.box[3] < from.y + from.height + 220;
    const opens = (await way(card)).filter(Boolean);
    assert.ok(opens.some(small), "the page begins as the leaf of that number: " + JSON.stringify(opens.slice(0, 6)));
    assert.ok(!opens.at(-1).cut && opens.at(-1).box[1] === 0, "and ends as a page that nothing cuts");
    const goes = await way("back");
    assert.ok(goes.some(small), "the browser's Back takes it home into the number: " + JSON.stringify(goes.filter(Boolean).slice(-6)));
    assert.equal(goes.at(-1), null, "and nothing of it is left");
    await ordersPage.waitFor();
    // With the finger too: he pulls its leaf down, or draws it in from either edge. Let go early, it stands again as it was.
    const takeBack = async (from, dx, dy) => {
      await touch("touchStart", from);
      for (let i = 1; i <= 10; i++) { await touch("touchMove", { x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 }); await page.waitForTimeout(12); }
      await page.waitForTimeout(120);
      const held = await page.getByTestId("held-page").evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
      await touch("touchEnd");
      return held;
    };
    for (const [from, dx, dy] of [[{ x: 200, y: 150 }, 0, 300], [{ x: 6, y: 420 }, 260, 0], [{ x: 384, y: 420 }, -260, 0]]) {
      await orderCard.click();
      await orderPage.waitFor();
      await page.waitForTimeout(700);
      assert.ok((await takeBack(from, dx / 8, dy / 8)) < 1, "it gets smaller under the finger");
      await page.waitForTimeout(900);
      assert.equal(await page.getByTestId("held-page").evaluate((el) => getComputedStyle(el).transform), "none", "let go early, it stands again");
      assert.ok((await takeBack(from, dx, dy)) < 0.9);
      await orderPage.waitFor({ state: "detached", timeout: 3000 });
    }
    // Let go far enough, the page under it comes forward with it, and the leaf lands on the line it came from.
    await orderCard.click();
    await orderPage.waitFor();
    await page.waitForTimeout(700);
    const comesForward = () => page.evaluate(async (id) => {
      const frames = [], until = performance.now() + 2600, behind = () => { for (let el = document.querySelector('[data-testid="captain-screen-motion"]'); el; el = el.parentElement) { const s = new DOMMatrixReadOnly(getComputedStyle(el).transform).a; if (s !== 1) return s; } return 1; };
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame);
        const outer = document.querySelector('[data-testid="order-opening"]'), inner = outer?.firstElementChild, row = document.querySelector(`[data-testid="${id}"]`);
        let stub = row && [...row.querySelectorAll("*")].find((el) => !el.children.length && /^\d+$/.test(el.textContent.trim()));
        while (stub && stub !== row && getComputedStyle(stub).backgroundColor === "rgba(0, 0, 0, 0)") stub = stub.parentElement;
        const line = stub?.getBoundingClientRect();
        const a = outer?.getBoundingClientRect(), b = inner?.getBoundingClientRect(), cut = !!outer && getComputedStyle(outer).overflowX === "hidden";
        frames.push({ behind: +behind().toFixed(4), leaf: cut && line ? [Math.round(Math.min(a.right, b.right) - line.right), Math.round(Math.max(a.top, b.top) - line.top)] : null });
      }
      return frames;
    }, card);
    const noJump = (frames, of) => { const all = frames.map((f) => f.behind), from = all.slice(all.lastIndexOf(0.95)); assert.ok(all.includes(0.95) && from.every((v, i) => !i || v - from[i - 1] < 0.03), `the page under it comes forward without a jump, ${of}: ${JSON.stringify([...new Set(all)])}`); };
    const landing = comesForward();
    await takeBack({ x: 200, y: 150 }, 0, 300);
    const landed = await landing, leaves = landed.map((f) => f.leaf).filter(Boolean);
    await orderPage.waitFor({ state: "detached", timeout: 3000 });
    noJump(landed, "from the list");
    assert.ok(leaves.length > 3 && leaves.at(-1).every((off) => Math.abs(off) <= 4), "and its leaf lands on the line: " + JSON.stringify(leaves.slice(-4)));
    // The other face of the order: the paper glides to its new place, it does not jump there.
    await orderCard.click();
    await orderPage.waitFor();
    await page.waitForTimeout(700);
    const glides = (name) => orderPage.evaluate(async (root, id) => {
      root.querySelector(`[data-testid="${id}"]`).click();
      const tops = [], solid = [], until = performance.now() + 900;
      // How strong the button at the foot is where two lie over each other: what one leaves out, the other covers.
      const strong = () => { let open = 1; for (const button of root.querySelectorAll('[data-testid="order-act"],[data-testid="door-primary"]')) { let own = 1; for (let el = button; el && el !== root; el = el.parentElement) own *= +getComputedStyle(el).opacity; open *= 1 - own; } return +(1 - open).toFixed(2); };
      while (performance.now() < until) { await new Promise(requestAnimationFrame); tops.push(Math.round(root.querySelector('[data-testid="page-paper"]').getBoundingClientRect().y)); solid.push(strong()); }
      return { tops, solid };
    }, name);
    for (const face of ["face-customer", "face-order"]) {
      const { tops, solid } = await glides(face), way = tops.at(-1) - tops[0], steps = new Set(tops);
      assert.ok(Math.abs(way) < 8 || steps.size > 5, `${face}: the paper has to glide: ${JSON.stringify(tops)}`);
      assert.ok(solid.every((v) => v > 0.9), `${face}: the button at the foot keeps its body while its words change: ${JSON.stringify(solid.slice(0, 30))}`);
    }
    await page.goBack();
    await orderPage.waitFor({ state: "detached", timeout: 3000 });
    // Out of «الزبون الآن» too: its large number goes its way into the page, and back.
    await page.getByTestId("tab-home").click();
    const nowLine = page.getByTestId("today-next").locator('[data-testid^="order-"]').first();
    await nowLine.waitFor();
    await page.waitForTimeout(700);
    const travels = (back) => page.evaluate(async (back) => {
      const tops = [], until = performance.now() + 900;
      if (back) history.back(); else document.querySelector('[data-testid="today-next"] [data-testid^="order-"]').click();
      while (performance.now() < until) { await new Promise(requestAnimationFrame); const el = document.querySelector('[data-testid="order-lead"]'); const no = el && [...el.querySelectorAll("*")].find((x) => !x.children.length && /^\d+$/.test(x.textContent.trim())); if (no) tops.push(Math.round(no.getBoundingClientRect().y)); }
      return tops;
    }, back);
    for (const back of [false, true]) {
      const tops = await travels(back);
      assert.ok(new Set(tops).size > 5, `the number of the customer he is at travels${back ? " back" : ""}: ${JSON.stringify(tops.slice(0, 12))}`);
    }
    await orderPage.waitFor({ state: "detached", timeout: 3000 });
    await nowLine.click();
    await orderPage.waitFor();
    await page.waitForTimeout(700);
    const goesHome = comesForward();
    await takeBack({ x: 200, y: 150 }, 0, 300);
    noJump(await goesHome, "from the customer he is at");
    await orderPage.waitFor({ state: "detached", timeout: 3000 });
    await page.getByTestId("tab-orders").click();
    await ordersPage.waitFor();
    await page.waitForTimeout(500);
    // Two fingers drawn together gather the list into a statement; drawn apart they open it again.
    const pinch = async (wide, narrow) => {
      const two = (d) => [{ x: 195 - d / 2, y: 470 - d, id: 1 }, { x: 195 + d / 2, y: 470 + d, id: 2 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: two(wide) });
      for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: two(wide + ((narrow - wide) * i) / 12) }); await page.waitForTimeout(16); }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await page.waitForTimeout(700);
      return (await orderCard.boundingBox()).height;
    };
    const roomy = (await orderCard.boundingBox()).height, gathered = await pinch(150, 50);
    assert.ok(gathered < roomy - 6, `two fingers together gather the list: ${roomy} ${gathered}`);
    assert.equal(await orderPage.count(), 0, "they press nothing");
    assert.ok(Math.abs((await pinch(50, 150)) - roomy) < 2, "two fingers apart open it again");
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Without motion the finger leads all the same: what he pulls follows it, and is where it belongs at once when he lets go.
    for (const [from, dx, dy] of [[{ x: 200, y: 150 }, 0, 300], [{ x: 384, y: 420 }, -260, 0]]) {
      await orderCard.click();
      await orderPage.waitFor();
      await page.waitForTimeout(300);
      assert.ok((await takeBack(from, dx / 8, dy / 8)) < 1);
      await page.waitForTimeout(100);
      assert.equal(await page.getByTestId("held-page").evaluate((el) => getComputedStyle(el).transform), "none");
      await takeBack(from, dx, dy);
      await orderPage.waitFor({ state: "detached", timeout: 3000 });
    }
    // Drawn in from the left the browser would go back by the same touch: he is where he came from, one step and not two. The headless shell has
    // no such gesture of its own, so what switches it off is read as well.
    assert.deepEqual(await page.evaluate(() => [document.documentElement, document.body].map((el) => getComputedStyle(el).overscrollBehaviorX)), ["none", "none"], "the browser's own way back by a finger is off");
    for (const [place, open, stood] of [["tab-home", nowLine, page.getByTestId("today-next")], ["tab-orders", orderCard, ordersPage]]) {
      await page.getByTestId(place).click();
      await open.click();
      await orderPage.waitFor();
      await page.waitForTimeout(300);
      await takeBack({ x: 6, y: 420 }, 260, 0);
      await page.waitForTimeout(900);
      assert.ok(await stood.isVisible().catch(() => false) && !(await orderPage.count()), `a page drawn in from the left goes one step back, to ${place}: ${page.url()}`);
    }
    await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
    await orderCard.click({ delay: 900 });
    await menu.waitFor();
    await page.screenshot({ path: path.join(out, "order-menu.png") });
    await menu.getByTestId("menu-result").click();
    await page.getByTestId("status-choice-no_answer").click();
    await page.getByTestId("status-message").or(page.getByTestId("status-note")).first().waitFor();
    await closeSheet();
    await page.getByTestId("status-choice-no_answer").waitFor({ state: "detached" });
    await page.getByTestId("status-chosen").waitFor({ state: "detached" });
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
    await refresh();
    // An order of a marketer: its prices are hers, and his page says so instead of offering to change them.
    await openOrder();
    await orderPage.getByText("أحمد محمد", { exact: true }).first().waitFor();
    await orderPage.getByTestId("order-note").getByText(base.note, { exact: true }).waitFor();
    await orderPage.getByText("السعر ثابت من المسوّقة", { exact: true }).waitFor();
    assert.equal(await orderPage.getByTestId("order-price").count(), 0);
    assert.equal(await orderPage.getByTestId("order-price-direct").count(), 0);
    await closeOrder();
    orders = orders.map((o) =>
      o.id === id ? { ...o, status: "cancelled" } : o,
    );
    await refresh();
    await page.getByTestId("all-statuses").click();
    await page.getByTestId("state-cancelled").click();
    await page.getByTestId("filter-list").waitFor({ state: "detached" });
    await orderCard.waitFor();
    await openOrder();
    await orderPage.getByText("هذا الطلب ملغى", { exact: true }).waitFor();
    assert.equal(await orderPage.getByRole("button", { name: "استرجاع الطلب", exact: true }).count(), 1, "a cancelled marketer order can be restored by its captain");
    await orderPage.getByRole("button", { name: "استرجاع الطلب", exact: true }).click();
    await page.getByText("يعود إلى طلباتك الجديدة، ولا تبدأ جولته قبل أن تبدأ توصيله.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "أعده إلى الجديدة", exact: true }).click();
    await page.getByText("الطلب 1234 صار في «جديد»", { exact: true }).waitFor();
    const restored = calls.filter((c) => c.path.endsWith("/restore_order"));
    assert.deepEqual(restored.map(c => c.body), [{ p_order: id, p_note: null }]);
    assert.equal(orders.find(o => o.id === id).status, "assigned");
    if (await orderPage.count()) await closeOrder();
    // Its line stands where it stood and says where the order is now, until he goes on.
    assert.match(await orderCard.getAttribute("aria-label"), /صار في «جديد»/);
    await page.getByRole("button", { name: "عرضه", exact: true }).click();
    await page.getByTestId("filter-assigned").and(page.getByRole("tab", { selected: true })).waitFor();
    orders = originalOrders;
    await refresh();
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
    await refresh();
    await page.getByText(longName, { exact: true }).first().waitFor();
    for (const viewport of [
      { width: 320, height: 640 },
      { width: 360, height: 740 },
      { width: 430, height: 932 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await layout("orders " + viewport.width);
      const cardTotal = orderCard.getByText("9,875,321,500", { exact: true });
      assert.ok(await cardTotal.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "the order's amount fits at " + viewport.width);
      await page.screenshot({
        path: path.join(out, "audit-orders-" + viewport.width + ".png"),
      });
    }
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByTestId("tab-account").click();
    await layout("account long amounts");
    assert.ok(await page.getByTestId("custody-card").locator('[aria-label*="ل.س"]').first().evaluate((el) => {
      const box = el.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1;
    }), "large balance fits without cutting digits");
    await page.screenshot({ path: path.join(out, "audit-account.png") });
    // How the list looks is chosen from the list; what a card shows is in the settings, and back leads to the orders again.
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("orders-view").click();
    await page.getByTestId("orders-view-sheet").waitFor();
    await page.screenshot({ path: path.join(out, "orders-view.png") });
    await page.getByTestId("view-prefs").click();
    await page.getByRole("button", { name: "رجوع إلى الطلبات", exact: true }).click();
    await page.getByTestId("orders-page").waitFor();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("account-preferences").click();
    await backFromPrefs();
    await page.getByTestId("account-preferences").click();
    // One draft for every setting: choosing colours changes only what is tried on the page; the bar at the foot says what
    // waits, and its section carries a golden leaf. Leaving with it asks first, and «اخرج دون حفظها» drops it.
    await page.getByTestId("pref-sections").waitFor();
    assert.equal(await page.getByTestId("prefs-footer").count(), 0, "no change: no bar (it shows only while something waits)");
    await prefSection("look");
    await page.getByTestId("theme-night").click();
    await page.getByTestId("theme-preview").waitFor();
    assert.equal(await page.getByTestId("captain-theme-cedar").count(), 1);
    const bg = (id) => page.getByTestId(id).evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(await bg("theme-preview"), await bg("captain-theme-cedar"), "the line on the page wears the night colours before they are saved");
    await page.getByTestId("changes-bar").getByText("ألوان التطبيق", { exact: true }).waitFor();
    await page.getByTestId("changes-bar").getByLabel("من الأخضر إلى الليل", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "preferences-draft.png") });
    // One change is taken back from the bar itself; several are read before ← after, each with its own undo.
    await page.getByTestId("changes-bar").getByRole("button", { name: "تراجع عن ألوان التطبيق", exact: true }).click();
    await page.getByTestId("changes-bar").waitFor({ state: "detached" });
    await page.getByTestId("theme-night").click();
    await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    await page.getByTestId("changes-bar").getByText("تغييران لم يُحفظا", { exact: true }).waitFor();
    await page.getByTestId("prefs-review-open").click();
    await page.getByTestId("change-theme").getByLabel("من الأخضر إلى الليل", { exact: true }).waitFor();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, "preferences-review.png") });
    await page.getByTestId("prefs-review").getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("prefs-review").waitFor({ state: "detached" });
    await page.getByTestId("pref-section-look").getByRole("button", { name: "رجوع إلى الإعدادات", exact: true }).click();
    await page.getByRole("button", { name: /^المظهر وحجم النص، .*تغيير لم يُحفظ/ }).waitFor();
    // Design evidence on two common phones: the bar, the review and the leave question.
    const draftsSize = page.viewportSize();
    for (const viewport of [{ width: 390, height: 844 }, { width: 360, height: 740 }]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(out, `drafts-bar-${viewport.width}.png`) });
      await page.getByTestId("prefs-review-open").click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(out, `drafts-review-${viewport.width}.png`) });
      await page.getByTestId("prefs-review").getByRole("button", { name: "إغلاق", exact: true }).click();
      await page.getByTestId("prefs-review").waitFor({ state: "detached" });
      await backFromPrefs();
      await page.getByTestId("prefs-leave-apply").waitFor();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, `drafts-leave-${viewport.width}.png`) });
      await page.getByTestId("prefs-leave-stay").click();
      await page.getByTestId("prefs-leave").waitFor({ state: "detached" });
      await page.getByTestId("changes-bar").waitFor();
    }
    await page.setViewportSize(draftsSize);
    // Taking a row back in the review never moves its foot: the window keeps its height and only the rows move.
    await page.getByTestId("prefs-review-open").click();
    await page.getByTestId("prefs-review-apply").waitFor();
    await page.waitForTimeout(500);
    const prefsApplyBefore = await page.getByTestId("prefs-review-apply").boundingBox();
    await page.getByRole("button", { name: "تراجع عن حجم النص", exact: true }).click();
    await page.waitForTimeout(90);
    await page.screenshot({ path: path.join(out, "drafts-undo-mid.png") });
    const prefsApplyMid = await page.getByTestId("prefs-review-apply").boundingBox();
    await page.waitForTimeout(400);
    const prefsApplyAfter = await page.getByTestId("prefs-review-apply").boundingBox();
    assert.ok(Math.abs(prefsApplyMid.y - prefsApplyBefore.y) < 2 && Math.abs(prefsApplyAfter.y - prefsApplyBefore.y) < 2, "the review footer stays put on undo");
    await page.getByTestId("prefs-review").getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("prefs-review").waitFor({ state: "detached" });
    await page.getByTestId("changes-bar").getByText("ألوان التطبيق", { exact: true }).waitFor();
    // The settings are a task of their own: the bottom bar is not on them, so the save button is the last thing.
    const hiddenTab = await page.getByTestId("tab-orders").boundingBox();
    assert.ok(!hiddenTab || hiddenTab.y >= page.viewportSize().height, "the bottom bar has left the foot of the settings");
    await backFromPrefs();
    await page.getByTestId("prefs-leave-discard").waitFor();
    await page.screenshot({ path: path.join(out, "preferences-leave.png") });
    await page.getByTestId("prefs-leave-discard").click();
    await page.getByTestId("account-preferences").waitFor();
    assert.equal(await page.getByTestId("captain-theme-cedar").count(), 1, "leaving without saving keeps the colours he had");
    await openPrefs("look");
    await page.waitForFunction(() => {
      const c = (id) => getComputedStyle(document.querySelector('[data-testid="' + id + '"]')).backgroundColor;
      return c("theme-preview") === c("captain-theme-cedar");
    });
    await page.screenshot({ path: path.join(out, "theme-preview.png") });
    // The shape of the bottom bar: tried on the page, then kept.
    await prefSection("nav");
    await page.getByTestId("nav-orb").click();
    await page.getByTestId("nav-editor-bar").waitFor();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("bottom-bar").waitFor();
    await page.screenshot({ path: path.join(out, "nav-orb.png") });
    await openPrefs("nav");
    await page.getByTestId("nav-compact").click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("bottom-bar").waitFor();
    assert.equal(await page.getByTestId("bottom-bar").getByText("الطلبات", { exact: true }).count(), 0, "the compact bar shows its icons alone");
    await page.screenshot({ path: path.join(out, "nav-compact.png") });
    await openPrefs("nav");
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
    await openPrefs("nav");
    await page.getByTestId("nav-default").click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-stock").waitFor();
    await openPrefs();
    // How large an order stands in the list: a line of the ledger, or a card with what waits under its name.
    const cardHeight = async () => (await page.locator('[data-testid^="order-0000"]').first().boundingBox()).height;
    const sizeBefore = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    await prefSection("look");
    const largeText = (await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).getAttribute("aria-checked")) === "true";
    if (largeText) await page.getByRole("radio", { name: "حجم النص عادي", exact: true }).click();
    await prefSection("cards");
    for (const [density, most, shot] of [["كشف", 76, "dense"], ["متوازن", 190, "compact"]]) {
      await page.getByRole("radio", { name: "حجم البطاقة " + density, exact: true }).click();
      await page.getByTestId("card-preview").waitFor();
      await applyPrefs();
      await leavePrefs();
      await page.getByTestId("tab-orders").click();
      await page.getByTestId("filter-in_delivery").click();
      const h = await cardHeight();
      assert.ok(h >= 44 && h <= most, density + " order is " + Math.round(h) + " high");
      await page.screenshot({ path: path.join(out, "cards-" + shot + ".png") });
      await openPrefs("cards");
    }
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-assigned").click();
    await openPrefs("cards");
    if (largeText) {
      await prefSection("look");
      await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    }
    if (largeText) await applyPrefs();
    await page.setViewportSize(sizeBefore);
    await prefSection("look");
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
        // The settings in the night colours: the chosen tile, the bar at the foot and the main button stay legible.
        await openPrefs("look");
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
      await openPrefs("look");
    }
    await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    await applyPrefs();
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(out, "preferences-large-text.png") });
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    await layout("large text detailed cards");
    await openOrder();
    for (const height of [360, 480, 640]) {
      await page.setViewportSize({ width: 320, height });
      await eventually(async () => {
        const r = await orderPage.boundingBox(), act = await orderPage.getByTestId("order-act").boundingBox();
        return r && r.x >= 0 && r.y >= 0 && r.x + r.width <= 321 && r.y + r.height <= height + 1 && act && act.y + act.height <= height;
      }, "the order's page fits " + height + " with its main act in reach");
      assert.ok(await orderPage.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).isVisible());
    }
    await page.screenshot({ path: path.join(out, "audit-details-large-text.png") });
    await closeOrder();
    // Long amounts and names in the large letters, on the pages he looks at all day: `letters` reads each of them.
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const tab of ["home", "stock", "account", "orders"]) {
        await page.getByTestId("tab-" + tab).click();
        await layout(tab + " in the large letters at " + width);
        await page.waitForTimeout(950);
      }
    }
    await openPrefs("look");
    await page.getByRole("radio", { name: "حجم النص عادي", exact: true }).click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-orders").click();
    orders = originalOrders;
    Object.assign(balance, originalBalance);
    await refresh();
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
    const toolBefore = await page.getByTestId("orders-view").boundingBox(), orderBefore = await orderCard.boundingBox();
    await page.evaluate(() => {
      document.documentElement.dir = "rtl";
    });
    await page.evaluate(
      () =>
        new Promise((resolve) => requestAnimationFrame(() => resolve(null))),
    );
    const toolAfter = await page.getByTestId("orders-view").boundingBox(), orderAfter = await orderCard.boundingBox();
    assert.deepEqual([toolAfter.x, orderAfter.x].map(Math.round), [toolBefore.x, orderBefore.x].map(Math.round), "Arabic device direction must not mirror the explicit Arabic layout twice");
    // The page of the order: what happened to it, and its price through the administration or, where they allow it, by his own hand.
    await openOrder();
    await orderPage.getByTestId("order-history").click();
    const history = page.getByTestId("history-window");
    await history.getByText("تم إسناد الطلب", { exact: true }).waitFor();
    await closeSheet();
    await history.waitFor({ state: "detached" });
    await orderPage.getByTestId("order-price").click();
    await page.getByTestId("requested-total").fill("٧٠٠٠٠");
    await page.getByTestId("price-reason").fill("تصحيح تجريبي");
    await page.getByRole("button", { name: "أرسل الطلب إلى الإدارة", exact: true }).click();
    await page.getByTestId("requested-total").waitFor({ state: "detached" });
    assert.equal(calls.find((c) => c.path.endsWith("/request_price_change")).body.p_new_total, 70000);
    await orderPage.getByTestId("order-price-direct").click();
    await page.getByRole("textbox", { name: "سعر مجموعة العناية اليومية", exact: true }).fill("35000");
    await page.getByTestId("price-reason").fill("تعديل مسموح");
    await page.getByRole("button", { name: "احفظ السعر الجديد", exact: true }).click();
    await page.getByTestId("price-reason").waitFor({ state: "detached" });
    assert.deepEqual(calls.find((c) => c.path.endsWith("/update_order_prices")).body.p_prices, [{ item_id: "i1", unit_price: 35000 }]);
    await closeOrder();
    // Starting it from the list: his private note and his time are offered first; with neither it just starts.
    const openMenu = async (which = id) => { await ordersPage.getByTestId("order-" + which).click({ delay: 900 }); await menu.waitFor(); };
    const start = async () => { await openMenu(); await menu.getByRole("button", { name: "ابدأ التوصيل", exact: true }).click(); await planSheet.waitFor(); };
    const planSheet = page.getByTestId("plan-sheet");
    rejectStatus = true;
    await start();
    assert.equal(await page.getByTestId("plan-skip").count(), 0, "nothing written, nothing to skip");
    await page.getByTestId("plan-save").click();
    await page.getByText("رفض تجريبي لتغيير الحالة", { exact: true }).first().waitFor();
    await closeSheet();
    await planSheet.waitFor({ state: "detached" });
    assert.equal(await orderCard.isVisible(), true, "a refused start leaves the order where it was");
    rejectStatus = false;
    let finishOrderRead;
    orderReadBarrier = new Promise((resolve) => {
      finishOrderRead = resolve;
    });
    try {
      await start();
      await page.getByTestId("plan-note").fill("المزة");
      await page.getByTestId("plan-time-custom").click();
      await page.getByTestId("plan-clock").waitFor();
      await page.getByRole("button", { name: "زيادة الساعة", exact: true }).click();
      assert.match(await planSheet.getByTestId("plan-at").innerText(), /^الوصول: (اليوم|غداً) \d{1,2}:\d{2} [صم]$/);
      await page.screenshot({ path: path.join(out, "plan-sheet.png") });
      await page.getByTestId("plan-save").click();
      await page.getByText("الطلب الآن قيد التوصيل، ومعه ملاحظتك ووقتك", { exact: true }).waitFor({ timeout: 2500 });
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
    await page.getByTestId("tab-home").click();
    const bell = home.getByTestId("notifications-button");
    // «الإشعارات» is a page: what he has not seen first, all of it seen with one touch, and back to where the bell was.
    await bell.click();
    const noticesPage = page.getByTestId("notifications-screen");
    await noticesPage.getByText("جديدة", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "notifications.png") });
    await page.getByTestId("notices-read-all").click();
    await page.getByTestId("notices-read-all").waitFor({ state: "detached" });
    // What he has just read keeps its place while he is on the page, and stands among the earlier ones when he comes back.
    assert.equal(await noticesPage.getByText("سابقة", { exact: true }).count(), 0, "a notice he has read does not move under his eyes");
    const leaveNotices = async () => { await noticesPage.getByRole("button", { name: /^رجوع إلى / }).click(); await noticesPage.waitFor({ state: "detached" }); };
    await leaveNotices();
    await bell.click();
    await noticesPage.getByText("سابقة", { exact: true }).waitFor();
    assert.equal(await noticesPage.getByText("جديدة", { exact: true }).count(), 0, "nothing new is left after he has seen it all");
    await leaveNotices();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-in_delivery").click();
    // His note and his time read under the order in the list, and in its page one press opens them to change.
    assert.match(norm(await orderCard.getAttribute("aria-label")), /\d{1,2}:\d{2} [صم]، المزة/);
    await orderCard.screenshot({ path: path.join(out, "plan-line.png") });
    await openOrder();
    await orderPage.getByTestId("order-plan").click();
    await page.getByText("ملاحظتي ووقتي", { exact: true }).last().waitFor();
    assert.match(await planSheet.getByLabel(/^الدقائق: /).getAttribute("aria-label"), /^الدقائق: \d\d$/, "minutes are written with two figures");
    await page.getByTestId("plan-clear").waitFor();
    await closeSheet();
    await planSheet.waitFor({ state: "detached" });
    await closeOrder();
    // The bags before the round: each order's own bag, piece by piece, or one product for all of them.
    await page.getByTestId("tab-home").click();
    await home.getByTestId("phase-prep").click();
    await home.getByTestId("prep-1234").click();
    const bagSheet = page.getByTestId("bag-sheet"), line = bagSheet.locator('[data-testid^="bag-line-"]').first();
    await bagSheet.waitFor();
    assert.doesNotMatch(await bagSheet.innerText(), /باركود|المسح|كاميرا/);
    await line.click();
    await bagSheet.getByText("في الكيس 1 من 2", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "bag-half.png") });
    await bagSheet.getByTestId("bag-all").click();
    await bagSheet.getByTestId("bag-next").or(bagSheet.getByTestId("bag-done")).waitFor();
    await closeSheet();
    await bagSheet.waitFor({ state: "detached" });
    await home.getByTestId("prep-by-item").click();
    await home.locator('[data-testid^="pick-"]').first().waitFor();
    await page.screenshot({ path: path.join(out, "bags-by-item.png") });
    await home.getByTestId("prep-by-bag").click();
    await home.getByTestId("phase-round").click();
    // His round as a statement and back: the number he is going to walks between the leaf and its line, and nothing of the way stays.
    if (await home.getByTestId("today-dense").count()) {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForTimeout(400);
      for (const stands of ["today-ledger", "today-next"]) {
        const walks = page.getByTestId("order-walks").waitFor({ state: "attached", timeout: 2000 });
        await home.getByTestId("today-dense").click();
        await walks;
        await page.getByTestId("order-walks").waitFor({ state: "detached" });
        await home.getByTestId(stands).waitFor();
        assert.equal(await home.getByTestId(stands).count(), 1);
      }
      await page.emulateMedia({ reducedMotion: "reduce" });
    } else assert.fail("the round can be seen as a statement");
    // At the customer: what he takes, what is handed over, and the press held to the end.
    await page.getByTestId("tab-orders").click();
    await openOrder();
    await orderPage.getByRole("button", { name: "أنا عند الزبون", exact: true }).click();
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
      // With a finger: the browser's own long press comes half a second in, and the light goes on.
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
      assert.deepEqual(await rest(hold, 3300), unseen, "a finger that holds to deliver starts nothing of the browser's");
      await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: false });
      await hold.getByText("يُسجَّل التسليم", { exact: true }).waitFor();
      // While it is being written the page stays: back asks nothing of him and leads nowhere yet.
      await orderPage.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).click();
      assert.equal(await hold.isVisible(), true);
      // Its leaf falls into the flower of the day while the receipt rises, and nothing of the page it came from stays.
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForTimeout(400);
      const falls = page.getByTestId("leaf-falls").waitFor({ timeout: 4000 });
      finishDelivery();
      await falls;
      await page.getByTestId("delivery-done").waitFor({ timeout: 2500 });
      await hold.waitFor({ state: "detached", timeout: 3000 });
      await page.getByTestId("leaf-falls").waitFor({ state: "detached", timeout: 3000 });
      assert.equal(await orderPage.count(), 0, "the page of the order has gone with its leaf");
      assert.equal(await page.getByTestId("delivery-receipt").evaluate((el) => Math.round(el.getBoundingClientRect().y)), 0, "the receipt stands");
      await page.emulateMedia({ reducedMotion: "reduce" });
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
    await page.getByTestId("delivery-custody").waitFor();
    await page.screenshot({ path: path.join(out, "delivery-receipt.png") });
    await page.getByTestId("receipt-back").click();
    await orderPage.waitFor({ state: "detached" });
    assert.match(await orderCard.getAttribute("aria-label"), /سُلّم/, "its line stays where it stood and says that it was handed over");
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "مجموع الطلبات المسلّمة", exact: true }).click();
    await page.getByText("الطلب 1234، أحمد محمد", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "full-ledger.png") });
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await openPrefs("delivery");
    await page.getByRole("radio", { name: "القطع", exact: true }).click();
    // The next pickup payment and private sale confirm with a swipe.
    await page.getByRole("radio", { name: "سحب المقبض", exact: true }).click();
    await applyPrefs();
    await leavePrefs();
    // ---- Captain 3.x: hand-off, withdrawal delivery, product edit, private sale ----
    // An order a colleague offers him waits on the round, and opens in a window of its own.
    await page.getByTestId("tab-home").click();
    await home.getByTestId("need-handoffs").click();
    await page.getByTestId("incoming-handoffs").waitFor();
    await page.screenshot({ path: path.join(out, "handoff-incoming.png") });
    await page.getByTestId("handoff-accept-h1").click();
    await page.getByTestId("incoming-handoffs").waitFor({ state: "detached" });
    assert.ok(calls.some((c) => c.path.endsWith("/captain_handoff_decide") && c.body.p_accept === true));
    // «طلبات القبض» (redesign, 30 December 2026): the list says whom, how much and where; each request is a page of its own.
    await page.getByTestId("tab-account").click();
    await page.getByTestId("quick-pickups").click();
    await page.getByTestId("withdrawal-7").waitFor();
    assert.equal(await page.getByTestId("pickup-filter-all").count(), 0);
    assert.match(await page.getByTestId("withdrawal-7").getAttribute("aria-label"), /ادفع لميرا 95,000.ل\.س، المزة/);
    // Two more pickups reach him while he pays this one: one a colleague handed him with a note, one he will hand on.
    withdrawals.open = [...withdrawals.open,
      { id: "w8", revision: 1, request_no: 8, name: "سلمى", phone: "0900000202", area: "المزة", amount: 40000, fee: 2000, net: 38000, stage: null, stage_note: null,
        requested_at: now(), assigned_at: now(), handoff_from: "نور", handoff_note: "المسوّقة تنتظر بعد الخامسة" },
      { id: "w9", revision: 1, request_no: 9, name: "هبة", phone: "0900000203", area: "كفرسوسة", amount: 30000, fee: 1500, net: 28500, stage: null, stage_note: null,
        requested_at: now(), assigned_at: now() }];
    await page.screenshot({ path: path.join(out, "withdrawal.png") });
    await page.getByTestId("withdrawal-7").click();
    await page.getByTestId("withdrawal-page-7").waitFor();
    assert.match((await page.getByTestId("withdrawal-net").getAttribute("aria-label")).replace(/\u00a0/g, " "), /95,000 ل\.س/);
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
    await page.getByTestId("withdrawal-done").click();
    // A handed-over pickup says who handed it and why (owner, 2 December 2026).
    await page.getByTestId("withdrawal-8").click();
    await page.getByTestId("withdrawal-handoff-8").getByText("أسنده إليك نور", { exact: true }).waitFor();
    await page.getByTestId("withdrawal-handoff-8").getByText("المسوّقة تنتظر بعد الخامسة", { exact: true }).waitFor();
    // Cancelling replaces «إرجاع للإدارة», and never goes without a written reason.
    assert.equal(await page.getByRole("button", { name: "إرجاع للإدارة" }).count(), 0, "return to the administration is gone");
    await page.getByTestId("withdrawal-cancel-8").click();
    await page.getByTestId("withdrawal-cancel-form-8").waitFor();
    await page.getByTestId("withdrawal-cancel-confirm-8").click();
    await page.getByTestId("withdrawal-cancel-form-8").getByText("اكتب سبب الإلغاء", { exact: true }).waitFor();
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_cancel_withdrawal")).length, 0, "no reason, no cancellation");
    await page.getByTestId("withdrawal-cancel-reason-8").fill("المسوّقة طلبت الإلغاء هاتفياً");
    await page.screenshot({ path: path.join(out, "withdrawal-cancel.png") });
    await page.getByTestId("withdrawal-cancel-confirm-8").click();
    await page.getByText("أُلغي طلب القبض وعاد المبلغ لرصيد المسوّقة", { exact: true }).waitFor();
    assert.deepEqual(calls.filter((c) => c.path.endsWith("/captain_cancel_withdrawal")).map((c) => [c.body.p_id, c.body.p_reason]), [["w8", "المسوّقة طلبت الإلغاء هاتفياً"]]);
    await page.getByTestId("withdrawal-8").waitFor({ state: "detached" });
    // Handing a pickup on: a colleague of his province and a note for him, both required.
    await page.getByTestId("withdrawal-9").click();
    await page.getByTestId("withdrawal-assign-9").click();
    await page.getByTestId("withdrawal-peer-c3").waitFor();
    await page.getByTestId("withdrawal-assign-note-9").fill("أنا خارج المنطقة اليوم");
    await page.getByTestId("withdrawal-assign-confirm-9").click();
    await page.getByTestId("withdrawal-assign-form-9").getByText("اختر الكابتن أولاً", { exact: true }).waitFor();
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_assign_withdrawal")).length, 0, "no colleague chosen, nothing is sent");
    await page.getByTestId("withdrawal-peer-c3").click();
    await page.getByRole("button", { name: "أسنده إلى رامي", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "withdrawal-assign.png") });
    await page.getByTestId("withdrawal-assign-confirm-9").click();
    await page.getByText("أُسند طلب القبض إلى رامي", { exact: true }).waitFor();
    assert.deepEqual(calls.filter((c) => c.path.endsWith("/captain_assign_withdrawal")).map((c) => [c.body.p_id, c.body.p_captain, c.body.p_note]), [["w9", "c3", "أنا خارج المنطقة اليوم"]]);
    await page.getByTestId("withdrawal-9").waitFor({ state: "detached" });
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-assigned").click();
    await openOrder(handoffOrder.id);
    await orderPage.getByTestId("edit-items").click();
    await page.getByTestId("edit-add").click();
    await page.getByTestId("add-p3").click();
    await page.getByTestId("edit-line-p3").getByText("بانتظار تسعير المسوّقة", { exact: true }).waitFor();
    await page.getByRole("button", { name: "راجع التعديل، تغيير واحد", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "edit-items.png") });
    // Leaving with the change asks first; «ابقَ في التعديل» keeps it, and the review lists it before saving.
    await page.getByTestId("edit-page").getByRole("button", { name: "رجوع", exact: true }).click();
    await page.getByTestId("edit-leave").waitFor();
    await page.screenshot({ path: path.join(out, "edit-items-leave.png") });
    await page.getByRole("button", { name: "ابقَ في التعديل", exact: true }).click();
    await page.getByTestId("edit-leave").waitFor({ state: "detached" });
    await page.getByTestId("edit-review-open").click();
    await page.getByTestId("edit-review").waitFor();
    await page.screenshot({ path: path.join(out, "edit-items-review.png") });
    // A second change, taken back in the review: the footer («احفظ التعديل») stays put while its row goes.
    await page.getByRole("button", { name: "ارجع إلى التعديل", exact: true }).click();
    await page.getByTestId("edit-review").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "زيادة مجموعة العناية اليومية", exact: true }).click();
    await page.getByRole("button", { name: "راجع التعديل، تغييران", exact: true }).click();
    await page.getByTestId("edit-review").waitFor();
    await page.waitForTimeout(500);
    const editSaveBefore = await page.getByTestId("edit-save").boundingBox();
    await page.getByRole("button", { name: "تراجع عن تغيير مجموعة العناية اليومية", exact: true }).click();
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
    await page.getByTestId("edit-page").waitFor({ state: "detached" });
    await orderPage.getByTestId("edit-pending").waitFor();
    await page.screenshot({ path: path.join(out, "order-details.png") });
    await orderPage.getByTestId("handoff").click();
    await page.getByTestId("candidate-c2").click();
    await page.getByTestId("handoff-send").click();
    await page.getByText("أُرسل الطلب إلى نور بانتظار قبوله", { exact: true }).waitFor();
    assert.ok(calls.some((c) => c.path.endsWith("/captain_handoff_offer") && c.body.p_to === "c2"));
    await closeOrder();
    // Private sale: + opens the gallery, products fly to the cart, the order lands in "my private orders".
    await openPrefs();
    await page.getByText("أُرسل الطلب إلى نور بانتظار قبوله", { exact: true }).waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(out, "preferences.png") });
    // Every section whole, on a tall phone, for the design review.
    const prefsSize = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 1800 });
    for (const key of ["look", "touch", "nav", "cards", "orders", "delivery", "sale", "money"]) {
      await prefSection(key);
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(out, "preferences-" + key + ".png") });
    }
    // Landscape: the head and the foot leave the section room to scroll.
    await page.setViewportSize({ width: 844, height: 390 });
    await prefSection("look");
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "preferences-landscape.png") });
    await page.setViewportSize(prefsSize);
    await prefSection("money");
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
    await comesIn(page.getByTestId("sale-category-0"), "[data-testid=sale-page] [role=radiogroup] [role=radio]", -1);
    await page.getByTestId("sale-product-p1").waitFor();
    assert.equal(selections().at(-1).body.p_filter.category, "العناية");
    assert.equal(await page.getByTestId("sale-product-p3").count(), 0);
    await page.screenshot({ path: path.join(out, "sale-gallery.png") });
    await page.getByTestId("sale-product-p1").click();
    await page.getByTestId("sale-product-p1").click();
    // «رصيده وحركاته»: the product's own page of the stock lies over the sale, which stays where he stood with its cart.
    const cartBar = page.getByTestId("sale-cart").and(page.getByRole("button", { name: /^السلة، قطعتان/ }));
    await cartBar.waitFor();
    const basket = await cartBar.innerText();
    await page.getByTestId("sale-open-p1").click();
    await page.getByTestId("sale-moves").click();
    await page.getByTestId("stock-movements").waitFor();
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).first().click();
    await page.getByTestId("sheet-panel").waitFor({ state: "detached" });
    await page.getByTestId("sale-product-p1").waitFor();
    assert.equal(await cartBar.innerText(), basket, "reading a product's movements leaves the cart as it was");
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
    // A browser or a phone may draw the figures a little wider than they were measured: the column gives, and «ل.س» is not broken in two.
    // (A browser that hints its letters, as `--font-render-hinting=full` does, gives each a whole number of pixels: a small change may not show, so this one is large.)
    const drawn = await page.getByTestId("cart-owed").evaluate((row) => {
      const amount = [...row.children].at(-1), range = document.createRange(), tops = () => { range.selectNodeContents(amount.querySelector("span")); return new Set([...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top))).size; };
      const wide = () => { range.selectNodeContents(amount); const all = [...range.getClientRects()]; return Math.max(...all.map((r) => r.right)) - Math.min(...all.map((r) => r.left)); };
      const before = wide();
      const parts = [amount, ...amount.querySelectorAll("*")], sizes = parts.map((part) => [part.style.fontSize, parseFloat(getComputedStyle(part).fontSize)]);
      parts.forEach((part, i) => { part.style.fontSize = sizes[i][1] * 1.2 + "px"; });
      const found = { grew: wide() - before, lines: tops() };
      parts.forEach((part, i) => { part.style.fontSize = sizes[i][0]; });
      return found;
    });
    assert.equal(drawn.lines, 1, "the currency of an amount stays whole when its letters are drawn wider");
    assert.ok(drawn.grew > 4, "the letters of the amount are wider: " + drawn.grew);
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
    await openPrefs("delivery");
    await page.getByRole("radio", { name: "3 ثوانٍ", exact: true }).click();
    await applyPrefs();
    await leavePrefs();
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "أرباحي", exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="private-profit"]')?.textContent.includes("5,000"));
    await page.screenshot({ path: path.join(out, "private-profits.png") });
    // ---- The order's menu, the check of its bag, pulling the list, and coming back to the app ----
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-in_delivery").click();
    const moving = orders.find((o) => o.order_no === 1235).id;
    // A long press lists what can be done with an order: its number is copied from there, and its page opens from there.
    await openMenu(moving);
    for (const name of ["انسخ رقم الزبون", "انسخ العنوان"]) await menu.getByRole("button", { name, exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "order-menu.png") });
    await page.getByTestId("menu-open").click();
    await orderPage.waitFor();
    // The pieces he ticks in front of the customer are for his own eye: ticking records nothing.
    await orderPage.getByTestId("face-customer").click();
    const piece = orderPage.getByTestId("check-0");
    const deliveries = () => calls.filter(c => /\/(captain_deliver_order|set_order_status)$/.test(c.path)).length;
    const beforeInspection = deliveries();
    assert.equal(await piece.getAttribute("aria-checked"), "false");
    await piece.click();
    await page.waitForFunction(() => document.querySelector('[data-testid="check-0"]')?.getAttribute("aria-checked") === "true");
    await page.screenshot({ path: path.join(out, "customer-pieces.png") });
    await piece.click();
    await page.waitForFunction(() => document.querySelector('[data-testid="check-0"]')?.getAttribute("aria-checked") === "false");
    assert.equal(deliveries(), beforeInspection);
    await closeOrder();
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
    await eventually(async () => await page.getByTestId("pull-indicator").evaluate((e) => Number(getComputedStyle(e).opacity)) === 0, "the list settles back after the refresh");
    await openPrefs("look");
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
    // Still in the settings after the renewal, on the page he was on.
    await page.getByTestId("pref-section-look").getByRole("heading", { name: "ألوان التطبيق", exact: true }).waitFor();
    await page.reload();
    await home.waitFor();
    await page.getByTestId("captain-theme-night").waitFor();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-in_delivery").click();
    await ordersPage.getByTestId("order-" + moving).waitFor();

    // ───── Captain 3.4 on an updated server ─────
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
    // The administration changed the order while his page still shows what it was: the server refuses the old amount, nothing is
    // written, and the page says so where he stands.
    const atCustomer = async (which) => { await openOrder(which); await orderPage.getByTestId("face-customer").click(); };
    const writesBeforeReview = getDeliveries().length;
    orderReadBarrier = new Promise((resolve) => { finishOrderRead = resolve; });
    try {
      await atCustomer(t.id);
      await hold.click({ delay: 3200 });
      for (let tries = 0; tries < 50 && getDeliveries().length === writesBeforeReview; tries++) await page.waitForTimeout(100);
    } finally {
      orderReadBarrier = null;
      finishOrderRead();
    }
    await page.getByTestId("delivery-refused").getByText(/تغيّر الطلب أثناء التأكيد/).waitFor();
    assert.equal(getDeliveries().length, writesBeforeReview + 1, "the old amount went once, and was refused");
    assert.equal(orders.find((o) => o.id === t.id).status, "in_delivery", "the stale confirmation collects nothing");
    await page.screenshot({ path: path.join(out, "ops-revision-conflict.png") });
    // Once the change is known here, there is nothing to hold until he has read it.
    await refresh();
    await orderPage.getByTestId("order-change").waitFor();
    await hold.waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(out, "ops-revision.png") });
    await closeOrder();
    // In the list the line itself says what it was and what it is now.
    const changedLine = ordersPage.getByTestId("order-" + t.id);
    const lineSays = async (pattern, line = changedLine) => pattern.test(norm(await line.getAttribute("aria-label")));
    await eventually(() => lineSays(/ 60,000 ل\.س، .*كان 65,000/), "the line of a changed order says its old amount");
    await page.screenshot({ path: path.join(out, "ops-revision-line.png") });
    await atCustomer(t.id);
    await orderPage.getByRole("button", { name: "اطّلعت على التعديل", exact: true }).last().click();
    await orderPage.getByTestId("order-change").waitFor({ state: "detached" });
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_ack_revision")).at(-1).body.p_revision, 2);
    assert.equal(getDeliveries().length, writesBeforeReview + 1, "reading a change must never submit a delivery");
    orders = orders.map((o) => (o.id === t.id ? { ...o, content_revision: 2 } : o));
    await refresh();
    await hold.waitFor();
    await closeOrder();
    await eventually(async () => !await lineSays(/كان 65,000/), "the acknowledged revision clears the line");
    // «قيد التوصيل» stands by area: the head of an area folds it, and the view turns the areas off.
    const area = ordersPage.getByTestId("area-a1");
    await area.waitFor();
    assert.match(norm(await area.getAttribute("aria-label")), /^المزة، /);
    await page.screenshot({ path: path.join(out, "ops-group-area.png") });
    // Folded, its number walks from its line up to the name.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(400);
    const walked = await area.evaluate(async (head) => {
      head.click();
      const far = [], until = performance.now() + 700;
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame);
        const leaf = [...head.querySelectorAll("*")].find((el) => el.children.length === 1 && /^\d+$/.test(el.textContent) && getComputedStyle(el).position !== "static" && el.getBoundingClientRect().height < 70 && /rgb/.test(getComputedStyle(el).boxShadow));
        if (leaf) far.push(Math.round(leaf.getBoundingClientRect().y - head.getBoundingClientRect().y));
      }
      return far;
    });
    assert.ok(walked.length > 5 && walked[0] > 40 && walked.at(-1) < 30, `the number has to walk up: ${JSON.stringify(walked)}`);
    await changedLine.waitFor({ state: "detached" });
    // Opened, it walks down again to the line it stands in.
    const descends = await area.evaluate(async (head) => {
      const first = head.getBoundingClientRect().y, far = [], until = performance.now() + 700;
      head.click();
      while (performance.now() < until) {
        await new Promise(requestAnimationFrame);
        const flies = [...head.querySelectorAll("*")].find((el) => !el.children.length && /^\d+$/.test(el.textContent)), y = flies?.getBoundingClientRect().y;
        if (y) far.push(Math.round(y - first));
      }
      return far;
    });
    assert.ok(descends.length > 5 && descends[0] < 30 && descends.at(-1) > 40 && new Set(descends).size > 5, `the number has to walk down: ${JSON.stringify(descends)}`);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await changedLine.waitFor();
    // An order that comes in while he works waits behind one pill: the list does not move under his finger.
    const second = { ...t, area_id: "a1", id: "00000000-0000-0000-0000-00000000f288", order_no: 1288, customer_name: "طلب للترتيب", total: 10, items_total: 10, created_at: now(), content_revision: 1 };
    const secondLine = ordersPage.getByTestId("order-" + second.id);
    orders = [...orders, second];
    await refresh();
    await page.getByTestId("fresh-orders").click();
    await secondLine.waitFor();
    // One that goes leaves its room to the next, which glides into it, and the light under his finger is where he pressed.
    const glideWas = orders, glideTop = Math.round((await secondLine.boundingBox()).y);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(400);
    const glided = secondLine.evaluate(async (line) => {
      const tops = [], until = performance.now() + 9000;
      let still = 0;
      while (performance.now() < until && still < 20) {
        await new Promise(requestAnimationFrame);
        const y = Math.round(line.getBoundingClientRect().y);
        still = tops.length && y !== tops[0] && y === tops.at(-1) ? still + 1 : 0;
        if (y !== tops.at(-1)) tops.push(y);
      }
      return tops;
    });
    orders = orders.filter((o) => o.id !== t.id);
    await refresh();
    const tops = await glided;
    assert.ok(tops[0] === glideTop && tops.at(-1) < glideTop - 30 && tops.length > 6, "the next line glides into the room: " + tops);
    orders = glideWas;
    await refresh();
    if (await page.getByTestId("fresh-orders").isVisible().catch(() => false)) await page.getByTestId("fresh-orders").click();
    await changedLine.waitFor();
    await page.emulateMedia({ reducedMotion: "reduce" });
    // How the list stands is chosen over the list itself, one way for each state, and holds at once.
    await page.getByTestId("orders-view").click();
    const view = page.getByTestId("orders-view-sheet");
    await view.waitFor();
    await view.getByTestId("layout-single").click();
    await area.waitFor({ state: "detached" });
    for (const sort of ["plan", "note", "started", "amount", "manual"]) await view.getByTestId("sort-" + sort).waitFor();
    await view.getByTestId("sort-amount").click();
    await page.screenshot({ path: path.join(out, "orders-view.png") });
    await view.getByTestId("orders-view-done").click();
    await view.waitFor({ state: "detached" });
    const lines = () => ordersPage.locator('[data-testid^="order-0000"]:not([data-testid$="-number"])').evaluateAll((els) => els.map((e) => ({ id: e.dataset.testid.slice(6), top: e.getBoundingClientRect().top })).sort((a, b) => a.top - b.top).map((x) => x.id));
    await eventually(async () => String(await lines()) === String([t.id, second.id]), "the highest amount stands first");
    // His own order of them: one is dragged under the other, and kept at once.
    await page.getByTestId("orders-view").click();
    await view.getByTestId("view-arrange").click();
    const arrange = page.getByTestId("arrange-screen");
    await arrange.waitFor();
    const rowOrder = () => arrange.locator('[data-testid^="arrange-0000"]').evaluateAll((els) => els.map((e) => ({ id: e.dataset.testid.slice(8), top: e.getBoundingClientRect().top })).sort((a, b) => a.top - b.top).map((x) => x.id));
    await eventually(async () => String(await rowOrder()) === String([t.id, second.id]), "arranging begins from what the list shows");
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, "arrange.png") });
    const handle = await arrange.getByTestId("area-grip-" + t.id).boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) { await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2 + i * 9); await page.waitForTimeout(20); }
    await page.mouse.up();
    await eventually(async () => String(await rowOrder()) === String([second.id, t.id]), "the dragged order lands below the next one");
    await arrange.getByTestId("arrange-undo").waitFor();
    await arrange.getByTestId("arrange-close").click();
    await arrange.waitFor({ state: "detached" });
    if (await view.count()) { await view.getByTestId("orders-view-done").click(); await view.waitFor({ state: "detached" }); }
    await eventually(async () => String(await lines()) === String([second.id, t.id]), "the list stands as he arranged it");
    orders = orders.filter((o) => o.id !== second.id);
    await refresh();
    await secondLine.waitFor({ state: "detached" });
    const fresh = { ...t, id: "00000000-0000-0000-0000-00000000f299", order_no: 1299, customer_name: "زبون جديد", content_revision: 1 };
    const freshLine = ordersPage.getByTestId("order-" + fresh.id);
    orders = [...orders, fresh];
    await refresh();
    await page.getByTestId("fresh-orders").waitFor();
    assert.equal(await page.getByTestId("fresh-orders").getAttribute("aria-label"), "وصل طلب جديد، اعرضه");
    assert.equal(await freshLine.count(), 0, "the new order is not inserted while working");
    await page.screenshot({ path: path.join(out, "ops-fresh-badge.png") });
    // The pill hangs under the leaf and covers none of its tools.
    await page.getByTestId("orders-find").click({ timeout: 5000 });
    const ordersSearch = page.getByTestId("orders-search");
    await ordersSearch.waitFor();
    assert.ok(await ordersSearch.evaluate((input) => input === document.activeElement), "the search takes his letters at once");
    await ordersPage.getByRole("button", { name: "أغلق البحث", exact: true }).click();
    await page.getByTestId("fresh-orders").click();
    await freshLine.waitFor();
    // «لم يرد»: the message for the customer is read before the save, which records with it or without it; then «ذكّرني أن أتصل».
    await openMenu(fresh.id);
    await menu.getByTestId("menu-result").click();
    await page.getByTestId("status-choice-no_answer").click();
    await page.getByTestId("status-message").waitFor();
    assert.match(await page.getByTestId("status-message").innerText(), /مرحباً زبون جديد/);
    assert.match(await page.getByTestId("status-message").innerText(), /رقم 1299/);
    await page.screenshot({ path: path.join(out, "ops-whatsapp.png") });
    await page.getByRole("button", { name: "سجّل فقط", exact: true }).click();
    await page.getByTestId("status-message").waitFor({ state: "detached" });
    await page.getByTestId("all-statuses").click();
    await page.getByTestId("state-no_answer").click();
    await openMenu(fresh.id);
    await menu.getByTestId("menu-remind").click();
    await page.getByTestId("call-30").click();
    await page.getByTestId("call-save").click();
    await page.getByTestId("call-save").waitFor({ state: "detached" });
    const due = calls.filter((c) => c.path.endsWith("/captain_set_call_reminder")).at(-1).body.p_due;
    const day = (value) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Damascus", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
    // Today the clock alone; past midnight in Damascus, the day with it.
    await eventually(() => lineSays(day(due) === day(Date.now()) ? /اتصل به \d{1,2}:\d{2} [صم]/ : /اتصل به غداً \d{1,2}:\d{2} [صم]/, freshLine), "the line says when he calls, by the day in Damascus");
    assert.ok(new Date(due) > new Date(Date.now() + 25 * 60000));
    assert.equal(orders.find((o) => o.id === fresh.id).status, "no_answer", "a reminder never changes the status");
    await page.screenshot({ path: path.join(out, "ops-call-reminder.png") });
    // «حسابي» as the financial centre, the day ledger with balances before/after, a receipt and a statement.
    await page.getByTestId("tab-account").click();
    await page.getByTestId("how-formed").waitFor();
    // Peer cash transfers can leave cents in custody. The real financial centre must agree visually with its
    // accessible value after a fractional -> whole -> fractional update and a superseded animation target.
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // The log does not arrive: the figure stays, and asking again reads the whole page where it stands, so a new balance turns in its place.
    ops34.logDown = true;
    await page.getByTestId("tab-orders").click(); await page.getByTestId("account-screen").waitFor({ state: "detached" });
    await page.getByTestId("tab-account").click();
    const askAgain = async () => {
      await page.getByTestId("account-screen").getByRole("alert").getByText("تعذّر تحميل الحركات.").waitFor();
      await page.getByTestId("account-screen").getByRole("button", { name: "أعد المحاولة", exact: true }).click();
    };
    const balanceBefore = balance.balance;
    const financeBalance = async (value, settle = true) => {
      ops34.overview = { ...ops34.overview, balance: value, as_of: now() };
      balance.balance = value;
      await askAgain();
      const figure = value.toLocaleString("en-US", { maximumFractionDigits: 2 }), expected = "بقي أن تسدّد للإدارة: " + figure + "\u00a0ل.س";
      await page.getByTestId("account-screen").getByLabel(expected, { exact: true }).waitFor();
      if (settle) await page.waitForFunction(([text, digits]) => {
        const number = Array.from(document.querySelectorAll('[aria-label]')).find(el => el.getAttribute('aria-label') === text);
        // Each figure stands in its own place, over the one that has just left it: read the ones that stand now, once they have arrived.
        const standing = [...(number?.firstElementChild?.children ?? [])].map((place) => place.firstElementChild);
        return standing.every((x) => Number(getComputedStyle(x).opacity) > 0.99) && standing.map((x) => x.textContent).join("") === digits;
      }, [expected, figure], { timeout: 3000 });
    };
    await financeBalance(500.25);
    await financeBalance(501);
    await financeBalance(501.75);
    await financeBalance(520.25, false);
    await financeBalance(530.75);
    await page.screenshot({ path: path.join(out, "ops-finance-cents.png") });
    ops34.logDown = false;
    await financeBalance(350000);
    balance.balance = balanceBefore;
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Coming back draws the page as he left it while the figures are read again: no line moves under his finger, however late each answer is.
    const figures = /\/rpc\/captain_(payment_requests|custody_log|rounds|payment_breakdown|account_overview)$/;
    let asked = 0;
    await page.route(figures, async (route) => { await new Promise((done) => setTimeout(done, 250 + 200 * (asked++ % 5))); await route.fallback(); });
    await page.getByTestId("tab-orders").click(); await page.getByTestId("account-screen").waitFor({ state: "detached" });
    await page.evaluate(() => {
      const places = (window.accountPlaces = new Set());
      const look = () => { const line = document.querySelector('[data-testid="account-screen"] [data-testid="quick-incentives"]'); if (line) places.add(Math.round(line.getBoundingClientRect().top)); if (window.accountPlaces) requestAnimationFrame(look); };
      look();
    });
    await page.getByTestId("tab-account").click();
    await page.getByTestId("account-screen").getByText("جارٍ التحديث", { exact: true }).waitFor();
    await page.getByTestId("account-screen").getByText(/^محدّث /).waitFor();
    await page.waitForTimeout(300);
    assert.equal((await page.evaluate(() => { const seen = [...window.accountPlaces]; window.accountPlaces = null; return seen; })).length, 1, "the account's lines stay where they were while its figures arrive");
    await page.unroute(figures);
    await page.screenshot({ path: path.join(out, "ops-finance.png") });
    // «حسابي» (redesign, 30 December 2026): the leaf says what is left to settle and what of it waits, the paper his wages, the four
    // daily keys, the last movements and every way on.
    const account = page.getByTestId("account-screen");
    assert.match(norm(await account.getByTestId("custody-split").innerText()), /ومنها 100,000 سلّمتها لكابتن وتنتظر تأكيده/);
    await page.getByTestId("wages-card").waitFor();
    assert.match(norm(await page.getByTestId("wages-card").getAttribute("aria-label")), /7,000 ل\.س/);
    await page.getByTestId("feed-row-12").waitFor();
    const accountSize = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 2000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "finance-full.png") });
    // The same screen in «أزرق الساحل» (the owner's theme), at 390 and on a 320 phone.
    // On a 3.4 server the preferences live behind «المزيد».
    const themeFromHub = async (theme) => {
      await page.getByTestId("open-hub").click();
      await page.getByTestId("hub-preferences").click();
      await prefSection("look");
      await page.getByTestId("theme-" + theme).click();
      await applyPrefs();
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
    // An entry opens its receipt: the amount, the custody before and after it, and the references.
    await page.getByTestId("feed-row-12").click();
    await page.getByTestId("entry-receipt").getByText(/صافي 48,000 للمسوّقة وأجرة 2,000/).waitFor();
    await page.screenshot({ path: path.join(out, "finance-receipt.png") });
    await page.getByRole("button", { name: "حسناً", exact: true }).click();
    await page.getByTestId("entry-receipt").waitFor({ state: "detached" });
    // «كيف حُسب؟» builds the balance step by step and says it reconciles to the cent.
    await page.getByTestId("how-formed").click();
    await page.getByTestId("how-waterfall").waitFor();
    await page.getByTestId("how-balanced").waitFor();
    await page.screenshot({ path: path.join(out, "finance-how.png") });
    await page.getByRole("button", { name: "فهمت", exact: true }).click();
    await page.getByTestId("how-waterfall").waitFor({ state: "detached" });
    // A period of his own in the window of his wages: a quick range, applied, reaches the server; then back to today.
    await page.getByTestId("wages-card").click();
    await page.getByTestId("wages-total").waitFor();
    await page.getByTestId("range-open").click();
    await page.getByTestId("range-calendar").waitFor();
    await page.getByRole("radio", { name: "آخر 30 يوماً", exact: true }).click();
    await page.screenshot({ path: path.join(out, "finance-range.png") });
    await page.getByTestId("range-apply").click();
    await page.getByTestId("range-calendar").waitFor({ state: "detached" });
    await page.waitForFunction(() => !document.querySelector('[data-testid="range-calendar"]'));
    const customRead = calls.filter((c) => c.path.endsWith("/captain_account_overview")).at(-1).body;
    assert.notEqual(customRead.p_from, customRead.p_to, "the custom period reaches the server");
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("wages-total").waitFor({ state: "detached" });
    // Hiding the amounts: the eye turns and the leaf reads ••••; showing them brings the balance back.
    await page.getByTestId("toggle-amounts").click();
    await page.getByTestId("custody-card").getByText("••••", { exact: true }).first().waitFor();
    await page.screenshot({ path: path.join(out, "finance-hidden.png") });
    await page.getByTestId("toggle-amounts").click();
    await page.getByTestId("custody-card").getByLabel(/350,000/).first().waitFor();
    await page.getByTestId("ledger-all").click();
    await page.getByTestId("ledger-row-12").waitFor();
    await page.locator('[data-testid^="day-"]').first().waitFor();
    assert.match(norm(await page.getByTestId("ledger-row-12").innerText()), /نقصت إلى 550,000 ل\.س/);
    assert.match(norm(await page.getByTestId("ledger-row-12").getAttribute("aria-label")), /الرصيد قبلها 600,000 ل\.س وبعدها 550,000 ل\.س/);
    await page.screenshot({ path: path.join(out, "ops-ledger.png") });
    await page.getByTestId("ledger-row-12").click();
    await page.getByTestId("entry-receipt").getByText(/صافي 48,000 للمسوّقة وأجرة 2,000/).waitFor();
    await page.screenshot({ path: path.join(out, "ops-entry-receipt.png") });
    await page.getByRole("button", { name: "حسناً", exact: true }).click();
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await page.getByTestId("shortcut-كشف حساب").click();
    await page.getByTestId("statement-preview").click();
    await page.getByTestId("statement-doc").getByText("NC-ST-12", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "ops-statement.png") });
    // The issued statement is a page over the choices: one step back to them, one more to the account.
    await page.getByRole("button", { name: /^رجوع إلى / }).click();
    await page.getByTestId("statement-preview").waitFor();
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    // He closes his own round (owner, 29 December 2026): what must be with him, his count against it, then a numbered statement.
    // Nobody reviews it, and nothing moves cash or stock.
    await page.getByTestId("close-round").click();
    await page.getByTestId("round-closing").waitFor();
    assert.match(norm(await page.getByTestId("round-money").innerText()), /350,000/);
    await page.getByTestId("round-lead").getByLabel("يجب أن يكون معك: 350,000\u00a0ل.س", { exact: true }).waitFor();
    await page.getByTestId("round-delivered").getByText("سُلّم طلب واحد", { exact: true }).waitFor();
    assert.match(norm(await page.getByTestId("round-wages").innerText()), /أجورك 7,000 ل\.س/);
    await page.screenshot({ path: path.join(out, "ops-round.png") });
    // An order of the list opens over the page; closing it gives him the list he left.
    await page.getByTestId("round-open").click();
    await page.getByTestId("round-list-open").locator('[data-testid^="round-item-"]').first().click();
    await page.getByTestId("round-list-open").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).click();
    await page.getByTestId("round-list-open").waitFor();
    await page.getByRole("button", { name: "حسناً", exact: true }).click();
    await page.getByTestId("round-list-open").waitFor({ state: "detached" });
    await page.getByTestId("round-submit").click();
    await page.getByTestId("round-ask").getByText("لم تعدّ نقدك بعد", { exact: true }).waitFor();
    await page.getByTestId("round-ask-count").click();
    // The count is a page of its own.
    await page.getByTestId("round-count-screen").waitFor();
    await page.getByTestId("round-note-500-count").fill("699");
    await page.getByTestId("round-count-rest").getByText("بقي 500 من 350,000", { exact: true }).waitFor();
    await page.getByTestId("round-note-500-more").click();
    await page.getByTestId("round-count-rest").getByText("مطابق للمطلوب", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "ops-round-count.png") });
    await page.getByTestId("round-count-compare").click();
    await page.getByTestId("round-count-screen").waitFor({ state: "detached" });
    await page.getByTestId("round-count").getByText("نقدك كامل", { exact: true }).waitFor();
    await page.getByTestId("round-submit").click();
    await page.getByTestId("round-ask").getByText("ما زالت في جولتك طلبات", { exact: true }).waitFor();
    // The connection drops under the press: he is told that it did not close, and the next press closes it under the same number.
    ops34.loseClosing = true;
    await page.getByTestId("round-ask-close").click();
    await page.getByTestId("round-notice").getByText(/ولم تُغلق جولتك بعد/).waitFor();
    await page.getByTestId("round-submit").click();
    await page.getByTestId("round-ask-close").click();
    await page.getByTestId("round-done").getByText("أُغلقت جولتك", { exact: true }).waitFor();
    assert.match(norm(await page.getByTestId("round-done").innerText()), /(^|\s)5(\s|$)/, "the statement carries its number");
    const closings = calls.filter((c) => c.path.endsWith("/captain_close_round")).map((c) => c.body), closing = closings.at(-1);
    assert.equal(closings.length, 2);
    assert.equal(closings[0].p_request, closing.p_request, "one number for one closing");
    assert.equal(closing.p_expected_last_seq, 13);
    assert.deepEqual(closing.p_count, { notes: { 500: 700 }, sham: 0, own: false, expected: 350000 });
    assert.doesNotMatch(norm(await page.getByTestId("round-done").innerText()), /بانتظار|المراجعة/, "a closed round waits for nobody");
    await page.screenshot({ path: path.join(out, "ops-round-done.png") });
    await page.getByTestId("round-finish").click();
    // «المزيد»: destinations that are not on the bar stay reachable.
    await page.getByTestId("open-hub").click();
    await page.getByTestId("hub-withdrawals").waitFor();
    await page.screenshot({ path: path.join(out, "ops-hub.png") });
    // Preferences opened from «الإعدادات» say where back goes, and go there.
    await page.getByTestId("hub-preferences").click();
    await page.getByRole("button", { name: "رجوع إلى كل الأقسام", exact: true }).click();
    await page.getByTestId("hub-screen").waitFor();
    // «جوائز NatureCare Plus»: marketers' Plus rewards use their own delivery task, without entering the sale/cash path.
    await page.getByTestId("hub-screen").getByRole("button",{name:"جوائز Plus",exact:true}).click();
    const club=page.getByTestId("club-rewards-screen"),gift=page.getByTestId("club-gift");
    await club.getByRole("heading",{name:"هدايا المسوّقات",exact:true}).waitFor();
    await club.getByText("ليلى حسن",{exact:true}).waitFor();
    await club.getByText("المزة، بجانب الحديقة",{exact:true}).waitFor();
    assert.match(norm(await club.getByTestId("club-tab-waiting").innerText()),/3/,"three ready to hand over");
    // What he can hand over now comes first; what the console still prepares comes last and cannot be confirmed.
    const clubOrder=await club.locator('[data-testid^="club-task-"]').evaluateAll((els)=>els.map((e)=>e.dataset.testid));
    assert.deepEqual(clubOrder,["club-task-900","club-task-903","club-task-902","club-task-901"]);
    await page.screenshot({path:path.join(out,"club-assigned.png")});
    await club.getByTestId("club-task-901").click();
    await gift.getByText("تجهّزها الإدارة الآن، ويصلك إشعار حين تصبح معك.",{exact:true}).waitFor();
    assert.equal(await gift.getByTestId("club-confirm").count(),0,"a reward still being prepared cannot be confirmed");
    await gift.getByTestId("club-page-back").click();
    await gift.waitFor({state:"detached"});
    // «المنتهية» before any delivery: an honest empty state.
    await club.getByTestId("club-tab-finished").click();
    await club.getByTestId("club-empty").getByText("لم تسلّم هدايا بعد",{exact:true}).waitFor();
    await club.getByTestId("club-tab-waiting").click();
    // The console edits the reward while he confirms: refused (stale), the changed address is shown and marked, and
    // he confirms again at the new revision. Success only after the server's answer.
    await club.getByTestId("club-task-900").click();
    await gift.getByText("لا تحصّل شيئاً",{exact:true}).waitFor();
    await gift.getByText("الهدية مجانية بالكامل، والتوصيل أيضاً.",{exact:true}).waitFor();
    // The control names the action, and to whom.
    await gift.getByTestId("club-confirm").getByText("سلّمت الهدية لليلى دون تحصيل",{exact:true}).waitFor();
    await gift.getByText("تسليم باليد في عنوان المسوّقة",{exact:true}).waitFor();
    const clubHold=gift.getByTestId("club-confirm");
    assert.equal(await clubHold.getAttribute("aria-label"),"سلّمت الهدية لليلى دون تحصيل بالضغط المطوّل","the reader hears the words he sees");
    await clubHold.click({delay:300});assert.equal(clubDeliveries,0,"a short press cannot deliver a physical prize");
    await clubHold.click({delay:3200});
    await gift.getByTestId("club-refusal").getByText("تغيّرت بيانات الهدية",{exact:true}).waitFor();
    assert.equal(norm(await gift.getByTestId("club-changed-fields").innerText()),"عنوان التسليم: المزة، شارع الجلاء","the note names what changed, and to what");
    assert.equal(clubDeliveries,0,"a stale confirmation records nothing");
    assert.equal(await gift.getByTestId("club-delivered").count(),0);
    assert.equal(await gift.getByTestId("club-confirm").count(),0,"confirming again waits until he has reviewed the change");
    await page.screenshot({path:path.join(out,"club-stale-refusal.png")});
    await gift.getByRole("button",{name:"راجعت التعديل",exact:true}).click();
    await clubHold.click({delay:3200});
    await gift.getByTestId("club-delivered").getByText("سُلّمت الهدية",{exact:true}).waitFor();assert.equal(clubDeliveries,1);
    assert.equal(calls.filter((c)=>c.path.endsWith("/club_reward_action")).at(-1).body.p_revision,3,"confirmed at the revision he reviewed");
    await page.screenshot({path:path.join(out,"club-delivery-receipt.png")});
    await gift.getByTestId("club-done").click();
    await gift.waitFor({state:"detached"});
    assert.equal(await club.getByTestId("club-task-900").count(),0,"the delivered reward leaves the waiting list");
    // The answer is lost after the server recorded the delivery: the app re-reads and shows the server's result.
    await club.getByTestId("club-task-903").click();
    await clubHold.click({delay:3200});
    await gift.getByTestId("club-delivered").waitFor();assert.equal(clubDeliveries,2,"recorded once");
    await gift.getByTestId("club-done").click();
    await gift.waitFor({state:"detached"});
    // Moved to another captain: refused, nothing recorded, and the way back to the list where it no longer shows.
    await club.getByTestId("club-task-902").click();
    await clubHold.click({delay:3200});
    await gift.getByTestId("club-refusal").getByText("أُسندت الهدية إلى كابتن آخر",{exact:true}).waitFor();
    assert.equal(clubDeliveries,2);
    assert.equal(await gift.getByTestId("club-confirm").count(),0,"no confirmation for a reward that is no longer his");
    await page.screenshot({path:path.join(out,"club-reassigned.png")});
    await gift.getByTestId("club-refusal-back").click();
    await gift.waitFor({state:"detached"});
    assert.equal(await club.getByTestId("club-task-902").count(),0);
    assert.doesNotMatch(norm(await club.getByTestId("club-tab-waiting").innerText()),/\d/,"nothing ready waits any more");
    // A read that fails when he comes back says so above the last good list, and the way on is beside it.
    clubDown=true;
    await page.getByRole("button",{name:"رجوع إلى كل الأقسام",exact:true}).click();
    await page.getByTestId("hub-screen").getByRole("button",{name:"جوائز Plus",exact:true}).click();
    await club.getByTestId("club-load-error").getByText("أنت غير متصل بالإنترنت",{exact:true}).waitFor();
    clubDown=false;
    await club.getByRole("button",{name:/^أعد المحاولة/}).click();
    await club.getByTestId("club-task-901").waitFor();
    await club.getByTestId("club-tab-finished").click();
    await club.getByTestId("club-task-900").getByText("ليلى حسن",{exact:true}).waitFor();
    await club.getByTestId("club-task-903").waitFor();
    assert.equal(clubDeliveries,2);
    await page.getByRole("button",{name:"رجوع إلى كل الأقسام",exact:true}).click();
    await page.getByTestId("hub-screen").waitFor();
    await page.getByTestId("tab-account").click();await page.getByTestId("open-hub").click();
    // Pickups: what waits and what ended, each a part of the page.
    await page.getByTestId("hub-withdrawals").click();
    await page.getByTestId("pickup-filter-waiting").waitFor();
    assert.equal(await page.getByTestId("pickup-filter-all").count(), 0);
    await page.screenshot({ path: path.join(out, "ops-pickups.png") });
    // The pickup he cancelled earlier stays among the ended with its reason (a server with every state).
    await page.getByTestId("pickup-filter-done").click();
    await page.getByTestId("pickup-done-8").getByText("ملغى، المسوّقة طلبت الإلغاء هاتفياً. لم تتغيّر عهدتك", { exact: true }).waitFor();
    await page.getByTestId("pickup-done-7").getByText("دفعت لميرا", { exact: true }).waitFor();
    // ───── «إيداعات المحفظة» (investment section): cash the captain collects for an investor's wallet ─────
    // The opposite of a pickup: cash ENTERS his custody, in full and once, when the server records what he received.
    // A server without the section (every step so far): no way in anywhere, and nothing else changes.
    await page.getByTestId("tab-home").click();
    await page.getByTestId("dashboard-screen").waitFor();
    assert.equal(await page.getByTestId("home-invest-deposits").count(), 0);
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").waitFor();
    assert.equal(await page.getByTestId("quick-invest-deposits").count(), 0);
    await page.getByTestId("open-hub").click();
    await page.getByTestId("hub-screen").waitFor();
    await page.getByTestId("hub-payment-requests").waitFor();
    assert.equal(await page.getByTestId("hub-invest-deposits").count(), 0);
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
    await refresh();
    // References and signed amounts are wrapped in direction isolates on screen; the comparisons read the plain text.
    const inorm = (v) => norm(v).replace(/[\u2066-\u2069\u202a-\u202e]/g, "");
    const invCalls = (fn, dep) => calls.filter((c) => c.path.endsWith("/" + fn) && (!dep || c.body.p_id === dep));
    // The ways in: «الإعدادات», «اليوم» while something waits, the financial centre, and its notification.
    // The newly available tasks insert a row above the tabs. Wait for this refresh
    // to reach the screen so the control cannot move away between press and release.
    await page.getByRole("button", { name: "إيداعات المحفظة، 7 إيداعات تنتظرك", exact: true }).waitFor();
    await page.getByTestId("hub-invest-deposits").waitFor();
    assert.match(inorm(await page.getByTestId("hub-invest-deposits").innerText()), /إيداعات المحفظة/);
    await page.getByTestId("tab-account").click();
    const accountInvest = page.getByTestId("quick-invest-deposits");
    await accountInvest.waitFor();
    assert.match(await accountInvest.getAttribute("aria-label"), /^إيداعات المحفظة، 7 بانتظارك/);
    await accountInvest.click();
    const inv = page.getByTestId("invest-deposits-screen"), invPage = page.getByTestId("invest-page"), invReceipt = page.getByTestId("invest-receipt");
    const invText = async (scope, id) => inorm(await scope.getByTestId(id).innerText()).replace(/\n/g, " · ");
    const openDeposit = async (no) => { await inv.getByTestId("invest-task-" + no).click(); await invPage.waitFor(); };
    await inv.getByRole("heading", { name: "إيداعات المحفظة", exact: true }).waitFor();
    await inv.getByTestId("invest-task-31").waitFor();
    assert.match(await invText(inv, "invest-tab-open"), /7/, "the server's count");
    assert.match(await invText(inv, "invest-status"), /^مجموع ما تستلمه 725,000 ل\.س\. تستلم المبلغ نقداً لمحفظتها\. لا أجرة لك من الإيداع/);
    assert.deepEqual(await inv.locator('[data-testid^="invest-task-"]').evaluateAll((els) => els.map((e) => e.dataset.testid)),
      [37, 36, 35, 34, 33, 32, 31].map((n) => "invest-task-" + n), "the newest request first");
    // The line says from whom, how much and where, and its word is «استلم» (a pickup's is «ادفع»): no fee, no «−».
    const invCard = inorm(await inv.getByTestId("invest-task-31").innerText());
    assert.match(invCard, /استلم/); assert.match(invCard, /ريم العلي/); assert.match(invCard, /200,000/); assert.match(invCard, /المزة/); assert.match(invCard, /بعد الخامسة مساءً/);
    assert.doesNotMatch(invCard, /تسليم|ادفع|أجرة|صافي|−/);
    await inv.getByRole("button", { name: "اتصل بريم العلي", exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "invest-list.png") });
    // He says first what he counted in his hand; only then the control names what it confirms.
    await openDeposit(31);
    assert.match(inorm(await invPage.getByTestId("invest-requested").getAttribute("aria-label")), /200,000 ل\.س/);
    const invHold = invPage.getByTestId("invest-confirm");
    assert.equal(await invHold.count(), 0, "nothing to confirm before he said what he counted");
    await invPage.getByTestId("invest-missing").click();
    await invPage.getByText("عدّ المبلغ ثم اختر ما عددته", { exact: true }).first().waitFor();
    await invPage.getByTestId("invest-full").click();
    assert.match(await invText(invPage, "invest-flow"), /350,000[\s\S]*550,000[\s\S]*تزيد 200,000 ل\.س، ويدخل[\s\S]*المبلغ نفسه محفظتها\. لا أجرة لك/);
    await invPage.getByTestId("invest-note").getByText("بعد الخامسة مساءً", { exact: true }).waitFor();
    // A Playwright delay ends on the driver clock. A busy renderer can still have
    // the three-second timer queued and the hold bar partly filled at mouseup.
    const holdDeposit = async () => {
      await invHold.scrollIntoViewIfNeeded();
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
    await invHold.getByText("استلمت من ريم 200,000 ل.س", { exact: false }).waitFor();
    assert.match(await invHold.getAttribute("aria-label"), /^استلمت من .* بالضغط المطوّل$/);
    assert.doesNotMatch(inorm(await invPage.innerText()), /تسليم/, "nothing on the deposit's page reads as a pickup delivery");
    await page.screenshot({ path: path.join(out, "invest-review.png") });
    await invHold.click({ delay: 300 });
    assert.equal(invest.confirms, 0, "a short press records nothing");
    assert.equal(invCalls("captain_confirm_invest_deposit").length, 0);
    await holdDeposit();
    // Success only after the server's receipt: received, no difference, custody before and after.
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 1);
    assert.deepEqual(invCalls("captain_confirm_invest_deposit").at(-1).body, { p_id: "dep-31", p_revision: 1, p_received: 200000, p_reason: null });
    assert.match(inorm(await invReceipt.getByTestId("invest-receipt-received").getAttribute("aria-label")), /200,000 ل\.س/);
    assert.match(await invText(invReceipt, "invest-receipt-custody"), /350,000[\s\S]*550,000[\s\S]*زادت 200,000 ل\.س/);
    assert.equal(await invReceipt.getByTestId("invest-receipt-difference").count(), 0);
    await invReceipt.getByTestId("invest-share").waitFor();
    await page.screenshot({ path: path.join(out, "invest-receipt.png") });
    await invReceipt.getByTestId("invest-done").click();
    await invReceipt.waitFor({ state: "detached" });
    // Back on the list: the request left, the count and the sum follow.
    await inv.getByTestId("invest-status").waitFor();
    assert.equal(await inv.getByTestId("invest-task-31").count(), 0, "the received deposit leaves the waiting list");
    assert.match(await invText(inv, "invest-tab-open"), /6/);
    assert.match(await invText(inv, "invest-status"), /^مجموع ما تستلمه 525,000 ل\.س/);
    await page.screenshot({ path: path.join(out, "invest-custody-up.png") });
    // «المنتهية»: the receipt stays, with what was received and what it added to his custody.
    await inv.getByTestId("invest-tab-done").click();
    await inv.getByTestId("invest-done-31").waitFor();
    assert.match(await invText(inv, "invest-done-31"), /استلمت من ريم العلي[\s\S]*زادت عهدتك 200,000 ل\.س/);
    // A deposit the administration corrected later stays in the list and says so, on the row and on its receipt.
    assert.match(await invText(inv, "invest-done-20"), /دانا الخطيب[\s\S]*صحّحته الإدارة، فخرج المبلغ من عهدتك/);
    await page.screenshot({ path: path.join(out, "invest-done-list.png") });
    await inv.getByTestId("invest-done-20").click();
    await invReceipt.getByTestId("invest-receipt-reversed").getByText("صحّحته الإدارة بعد ذلك", { exact: true }).waitFor();
    assert.match(inorm(await invReceipt.getByTestId("invest-receipt-received").getAttribute("aria-label")), /120,000 ل\.س/);
    assert.match(await invText(invReceipt, "invest-receipt-custody"), /100,000[\s\S]*220,000/);
    await page.screenshot({ path: path.join(out, "invest-receipt-reversed.png") });
    await invReceipt.getByTestId("invest-done").click();
    await invReceipt.waitFor({ state: "detached" });
    await inv.getByTestId("invest-done-31").click();
    assert.match(await invText(invReceipt, "invest-receipt-custody"), /350,000[\s\S]*550,000/);
    await invReceipt.getByTestId("invest-done").click();
    await invReceipt.waitFor({ state: "detached" });
    await inv.getByTestId("invest-tab-open").click();
    // The console edits the request while he confirms: refused (NC409), nothing recorded, the new amount shown and
    // marked, and he counts again only after «راجعت التعديل».
    await openDeposit(32);
    await invPage.getByTestId("invest-full").click();
    await holdDeposit();
    await invPage.getByTestId("invest-refusal").getByText("تغيّر طلب الإيداع", { exact: true }).waitFor();
    assert.match(await invText(invPage, "invest-refusal"), /تغيّر: المبلغ المطلوب\./);
    assert.match(inorm(await invPage.getByTestId("invest-requested").getAttribute("aria-label")), /180,000 ل\.س/);
    assert.equal(invest.confirms, 1, "a stale confirmation records nothing");
    assert.equal(await invReceipt.count(), 0);
    assert.equal(await invHold.count(), 0, "confirming again waits until he has reviewed the change");
    await page.screenshot({ path: path.join(out, "invest-stale.png") });
    await invPage.getByTestId("invest-reviewed").click();
    await invPage.getByTestId("invest-refusal").waitFor({ state: "detached" });
    assert.equal(await invHold.count(), 0, "what he counted for the old amount is not carried to the new one");
    // The amount he actually received: checked as he types, and a difference is named in words and needs its reason.
    await invPage.getByTestId("invest-part").click();
    const invInput = invPage.getByTestId("invest-received-input");
    await invInput.fill("0");
    await invPage.getByText(/لا يُسجَّل إيداع بمبلغ صفر/).waitFor();
    assert.equal(await invHold.count(), 0);
    await invInput.fill("12x");
    await invPage.getByText(/اكتب المبلغ بالأرقام/).waitFor();
    // More than was asked is refused before it is sent (the server refuses it too): the field says why and what to do.
    await invInput.fill("190000");
    await invPage.getByText(/^المبلغ أكبر من المطلوب في الطلب\. استلم المطلوب فقط؛ الزيادة تحتاج طلب إيداع جديداً من صاحبتها\./).waitFor();
    assert.equal(await invHold.count(), 0);
    assert.equal(await invText(invPage, "invest-missing"), "المبلغ أكبر من المطلوب");
    await invInput.fill("١٧٠٠٠٠");
    assert.equal(await invText(invPage, "invest-difference-words"), "أقل من المطلوب بـ 10,000 ل.س", "Arabic digits are read as money");
    assert.match(await invText(invPage, "invest-flow"), /تزيد 170,000 ل\.س/);
    assert.equal(await invText(invPage, "invest-missing"), "اختر سبب الفرق أولاً", "a difference cannot be confirmed without its reason");
    await invPage.getByTestId("invest-difference-other").click();
    await invPage.getByTestId("invest-difference-reason").fill("دفعت 170 ألفاً وتكمل الباقي لاحقاً");
    await invHold.getByText(/170,000/).waitFor();
    await page.screenshot({ path: path.join(out, "invest-difference.png") });
    await holdDeposit();
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 2);
    assert.deepEqual(invCalls("captain_confirm_invest_deposit").at(-1).body, { p_id: "dep-32", p_revision: 3, p_received: 170000, p_reason: "دفعت 170 ألفاً وتكمل الباقي لاحقاً" },
      "confirmed at the revision he reviewed, with what he received and why it differs");
    assert.match(inorm(await invReceipt.getByTestId("invest-receipt-received").getAttribute("aria-label")), /170,000 ل\.س/);
    assert.match(await invText(invReceipt, "invest-receipt-difference"), /أقل من المطلوب بـ 10,000 ل\.س[\s\S]*طلبت إيداع 180,000 ل\.س\. السبب: دفعت 170 ألفاً وتكمل الباقي لاحقاً/);
    assert.match(await invText(invReceipt, "invest-receipt-custody"), /550,000[\s\S]*720,000[\s\S]*زادت 170,000 ل\.س/, "custody rises by what was received, not by what was asked");
    await page.screenshot({ path: path.join(out, "invest-receipt-difference.png") });
    await invReceipt.getByTestId("invest-done").click();
    await invReceipt.waitFor({ state: "detached" });
    // «لم أستلم المبلغ»: a reason is required; it moves no money and the request leaves with its reason.
    await openDeposit(34);
    await invPage.getByTestId("invest-decline").click();
    const invDecline = page.getByTestId("invest-decline-step");
    await invDecline.waitFor();
    await invDecline.getByTestId("invest-decline-confirm").click();
    assert.equal(await invText(invDecline, "invest-decline-hint"), "اختر السبب أولاً");
    assert.equal(invest.declines, 0);
    await invDecline.getByTestId("invest-decline-back").click();
    await invDecline.waitFor({ state: "detached" });
    await invPage.getByTestId("invest-decline").click();
    await invDecline.getByRole("radio", { name: "لم تردّ على الاتصال", exact: true }).click();
    await page.screenshot({ path: path.join(out, "invest-decline.png") });
    await invDecline.getByTestId("invest-decline-confirm").click();
    const invDeclined = page.getByTestId("invest-declined");
    await invDeclined.getByText("سجّلت تعذّر الاستلام", { exact: true }).waitFor();
    await invDeclined.getByText("لم تردّ على الاتصال. لم تتغيّر عهدتك ولا محفظتها.", { exact: true }).waitFor();
    assert.equal(invest.declines, 1);
    assert.deepEqual(invCalls("captain_decline_invest_deposit").at(-1).body, { p_id: "dep-34", p_revision: 1, p_reason: "لم تردّ على الاتصال" });
    await page.screenshot({ path: path.join(out, "invest-declined.png") });
    await invDeclined.getByTestId("invest-done").click();
    await invDeclined.waitFor({ state: "detached" });
    assert.equal(await inv.getByTestId("invest-task-34").count(), 0);
    assert.equal(invest.confirms, 2);
    // The answer is lost after the server recorded the receipt: the app reads the server again and shows its receipt.
    await openDeposit(33);
    await invPage.getByTestId("invest-full").click();
    await holdDeposit();
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 3);
    assert.equal(invCalls("captain_confirm_invest_deposit", "dep-33").length, 1, "recorded once");
    assert.match(await invText(invReceipt, "invest-receipt-custody"), /720,000[\s\S]*820,000/);
    await invReceipt.getByTestId("invest-done").click();
    await invReceipt.waitFor({ state: "detached" });
    // The answer is lost and so is the connection: no success is shown, the page is locked on what was sent, and
    // the one button repeats the same call; the server answers with the one receipt it kept.
    await openDeposit(37);
    await invPage.getByTestId("invest-full").click();
    await holdDeposit();
    await invPage.getByTestId("invest-refusal").getByText("لم يصل ردّ الخادم", { exact: true }).waitFor();
    await invPage.getByTestId("invest-refusal").getByText(/لن يُسجَّل الإيداع مرتين ولن تزيد عهدتك مرتين/).waitFor();
    assert.equal(await invReceipt.count(), 0, "no success without the server's answer");
    assert.equal(await invPage.getByTestId("invest-full").count(), 0, "what was sent stays as it was sent");
    assert.equal(await invHold.count(), 0);
    assert.equal(await invPage.getByTestId("invest-decline").count(), 0, "an unknown outcome is not declined");
    await page.screenshot({ path: path.join(out, "invest-lost-reply.png") });
    invest.down = false;
    // The resend names the amount it sends again. While it waits for the server he cannot leave the screen (the bar
    // stays in reach under the page): the receipt must be seen where he asked for it.
    assert.match(await invText(invPage, "invest-retry"), /^أعد إرسال 50,000 ل\.س$/);
    invest.slow = 1500;
    await invPage.getByTestId("invest-retry").click();
    await page.getByTestId("tab-home").click({ timeout: 1000, force: true }).catch(() => {});
    assert.equal(await inv.count(), 1, "leaving is held while the confirmation is on its way");
    invest.slow = 0;
    await invReceipt.waitFor();
    assert.equal(invest.confirms, 4, "the retry recorded nothing new");
    const invRepeats = invCalls("captain_confirm_invest_deposit", "dep-37").map((c) => c.body);
    assert.equal(invRepeats.length, 2);
    assert.deepEqual(invRepeats[1], invRepeats[0], "the same call is repeated");
    assert.match(await invText(invReceipt, "invest-receipt-custody"), /820,000[\s\S]*870,000/);
    await invReceipt.getByTestId("invest-done").click();
    await invReceipt.waitFor({ state: "detached" });
    // Cancelled before his confirmation arrived: refused, nothing recorded, and he is told not to take the cash.
    await openDeposit(35);
    await invPage.getByTestId("invest-full").click();
    await holdDeposit();
    await invPage.getByTestId("invest-refusal").getByText("أُلغي طلب الإيداع", { exact: true }).waitFor();
    await invPage.getByTestId("invest-refusal").getByText(/لا تستلم المبلغ/).waitFor();
    await invPage.getByTestId("invest-cancelled-note").waitFor();
    assert.equal(invCalls("captain_confirm_invest_deposit", "dep-35").length, 1, "one confirmation of the cancelled request, never a retry");
    assert.equal(await invHold.count(), 0, "no confirmation for a cancelled request");
    assert.equal(await invPage.getByTestId("invest-full").count(), 0);
    assert.equal(invest.confirms, 4);
    await page.screenshot({ path: path.join(out, "invest-cancelled.png") });
    await invPage.getByTestId("invest-refusal-back").click();
    await invPage.waitFor({ state: "detached" });
    assert.equal(await inv.getByTestId("invest-task-35").count(), 0);
    // Moved to another captain (the server answers «طلب الإيداع غير موجود»): the lists decide; it is no longer his.
    await openDeposit(36);
    await invPage.getByTestId("invest-full").click();
    await holdDeposit();
    await invPage.getByTestId("invest-refusal").getByText("لم يعد هذا الطلب معك", { exact: true }).waitFor();
    assert.equal(await invHold.count(), 0);
    assert.equal(await invPage.getByTestId("invest-full").count(), 0);
    assert.equal(invest.confirms, 4);
    await invPage.getByTestId("invest-refusal-back").click();
    await invPage.waitFor({ state: "detached" });
    // Nothing waits any more: an honest empty state.
    await inv.getByTestId("invest-empty").getByText("لا إيداعات بانتظارك الآن", { exact: true }).waitFor();
    assert.doesNotMatch(await invText(inv, "invest-tab-open"), /\d/);
    await page.screenshot({ path: path.join(out, "invest-empty.png") });
    await inv.getByTestId("invest-tab-done").click();
    await inv.getByTestId("invest-done-35").waitFor();
    assert.deepEqual(await inv.locator('[data-testid^="invest-done-"]').evaluateAll((els) => els.map((e) => e.dataset.testid).filter((t) => /^invest-done-\d+$/.test(t))),
      [35, 37, 33, 34, 32, 31, 20].map((n) => "invest-done-" + n), "the last finished first");
    assert.match(await invText(inv, "invest-done-32"), /زادت عهدتك 170,000 ل\.س\. أقل من المطلوب بـ 10,000 ل\.س/);
    assert.match(await invText(inv, "invest-done-34"), /رنا يوسف[\s\S]*تعذّر الاستلام، لم تردّ على الاتصال\. لم تتغيّر عهدتك/);
    assert.match(await invText(inv, "invest-done-35"), /ميس حداد[\s\S]*لم تتغيّر عهدتك/);
    // A part that cannot be read again says so above its last lines, with the last good update.
    invest.down = true;
    await inv.getByTestId("invest-tab-open").click();
    await inv.getByTestId("invest-refresh-error").getByText("لا اتصال، لم تُحدَّث", { exact: true }).waitFor();
    await inv.getByTestId("invest-refresh-error").getByText(/^آخر تحديث /).waitFor();
    await page.screenshot({ path: path.join(out, "invest-refresh-failed.png") });
    invest.down = false;
    await inv.getByTestId("invest-refresh-error").getByRole("button", { name: /^أعد المحاولة/ }).click();
    await inv.getByTestId("invest-refresh-error").waitFor({ state: "detached" });
    // «حسابي» follows: the deposits are in what he owes, in how it was counted and among its movements.
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").getByLabel(/870,000/).first().waitFor();
    await page.getByTestId("quick-pickups").waitFor();
    await page.getByTestId("quick-invest-deposits").waitFor();
    await page.getByTestId("how-formed").click();
    assert.match(inorm(await page.getByTestId("how-waterfall").innerText()), /إيداعات محفظة استلمتها[\s\S]*\+\s*400,000/);
    await page.getByTestId("how-balanced").waitFor();
    await page.screenshot({ path: path.join(out, "invest-finance-how.png") });
    // Its step opens the movements on the deposits: each line with what it left in his custody, and its receipt.
    await page.getByTestId("how-waterfall").getByRole("button", { name: /^إيداعات محفظة استلمتها: / }).click();
    await page.getByTestId("how-waterfall").waitFor({ state: "detached" });
    await page.getByTestId("ledger-row-14").waitFor();
    assert.equal(invCalls("captain_custody_log").at(-1).body.p_kind, "invest_deposit");
    const invLedgerRow = inorm(await page.getByTestId("ledger-row-14").innerText());
    assert.match(invLedgerRow, /ريم العلي/); assert.match(invLedgerRow, /\+200,000/); assert.match(invLedgerRow, /زادت إلى 550,000 ل\.س/);
    assert.equal(await page.getByTestId("ledger-row-12").count(), 0);
    await page.getByTestId("ledger-row-17").waitFor();
    // What the list is narrowed to stands above it, and is lifted there.
    const ledgerFilter = page.getByTestId("ledger-active-filters");
    await ledgerFilter.waitFor();
    await page.screenshot({ path: path.join(out, "invest-ledger.png") });
    await page.getByTestId("ledger-row-14").click();
    await page.getByTestId("entry-receipt").getByText(/NC-DEP-31/).first().waitFor();
    await page.getByTestId("entry-receipt").getByText(/إيداع محفظة NC-DEP-31 · ريم العلي/).waitFor();
    await page.screenshot({ path: path.join(out, "invest-ledger-receipt.png") });
    await page.getByRole("button", { name: "حسناً", exact: true }).click();
    await page.getByTestId("entry-receipt").waitFor({ state: "detached" });
    // Lifting it shows every kind again, with the administration's correction as an entry that took the amount
    // out again.
    await page.getByTestId("ledger-clear").click();
    await ledgerFilter.waitFor({ state: "detached" });
    await page.getByTestId("ledger-row-10").waitFor();
    assert.equal(invCalls("captain_custody_log").at(-1).body.p_kind ?? null, null);
    assert.match(inorm(await page.getByTestId("ledger-row-10").innerText()), /دانا الخطيب/);
    assert.match(inorm(await page.getByTestId("ledger-row-10").innerText()), /−120,000/);
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    // The round's money lists the deposits (net of the correction) and still adds up to what he owes.
    await page.getByTestId("close-round").click();
    await page.getByTestId("round-closing").waitFor();
    assert.match(inorm(await page.getByTestId("round-money").innerText()), /إيداعات المحفظة المستلمة\s*\+400,000/);
    assert.match(await invText(page, "round-closing"), /870,000/);
    await page.getByTestId("round-money").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "invest-round.png") });
    await page.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    // Its notification has its own category and leads to the screen; «رجوع» then names where he came from.
    await page.getByTestId("notifications-button").click();
    const invNotices = page.getByTestId("notifications-screen");
    await invNotices.getByRole("tab", { name: "المال", exact: true }).click();
    await page.screenshot({ path: path.join(out, "invest-notification.png") });
    await invNotices.getByRole("button", { name: /^طلب إيداع محفظة NC-DEP-31/ }).click();
    await inv.getByRole("button", { name: "رجوع إلى الإشعارات", exact: true }).click();
    await invNotices.getByRole("button", { name: /^رجوع إلى / }).click();
    await page.getByTestId("custody-card").waitFor();
    await page.getByTestId("quick-invest-deposits").click();
    await inv.getByTestId("invest-empty").waitFor();
    await inv.getByRole("button", { name: "رجوع إلى حسابي", exact: true }).click();
    await page.getByTestId("custody-card").waitFor();
    // Nothing waits now: the «اليوم» card is gone, the other ways in stay (the finished deposits and receipts remain).
    await page.getByTestId("tab-home").click();
    await page.getByTestId("dashboard-screen").waitFor();
    assert.equal(await page.getByTestId("home-invest-deposits").count(), 0);
    // An older server again (or the section switched off for good): every way in disappears, nothing else changes.
    invest = null;
    Object.assign(ops34, opsBeforeInvest);
    await refresh();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("custody-card").getByLabel(/350,000/).first().waitFor();
    await page.getByTestId("quick-invest-deposits").waitFor({ state: "detached" });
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
    await refresh();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-in_delivery").click();
    const personalLine = ordersPage.getByTestId("order-" + personal.id);
    await page.getByTestId("fresh-orders").or(personalLine).first().waitFor();
    if (await page.getByTestId("fresh-orders").count()) await page.getByTestId("fresh-orders").click();
    await personalLine.waitFor();
    // Nothing to take: in its line, in front of the customer and on its page, with what becomes of his fee.
    assert.match(norm(await personalLine.getAttribute("aria-label")), /لا تحصّل(?! بعد)/);
    assert.doesNotMatch(norm(await personalLine.getAttribute("aria-label")), /67,000/, "the wallet total is not shown as cash");
    await atCustomer(personal.id);
    await hold.waitFor();
    assert.match(norm(await orderPage.innerText()), /أجرتك 7,000 تُخصم مما عليك عند التسليم، فتبقى معك/);
    assert.equal(await page.getByTestId("customer-cash").or(page.getByTestId("customer-sham")).count(), 0, "no cash to receive");
    await page.screenshot({ path: path.join(out, "wallet-delivery-confirm.png") });
    await orderPage.getByTestId("face-order").click();
    await page.getByTestId("order-cash-due").waitFor();
    assert.match(norm(await page.getByTestId("order-cash-due").innerText()), /لا تحصّل/);
    // A paid order keeps its price and its products, and stays with him.
    for (const key of ["order-price", "order-price-direct", "edit-items", "handoff"])
      assert.equal(await orderPage.getByTestId(key).count(), 0, key + " is not offered on a wallet order");
    await page.screenshot({ path: path.join(out, "wallet-order-details.png") });
    await closeOrder();
    assert.equal(calls.filter((c) => c.path.endsWith("/captain_deliver_order") && c.body?.p_order === personal.id).length, 0);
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
    await page.reload();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("all-statuses").click();
    await page.getByTestId("state-in_delivery").click();
    await page.getByTestId("filter-list").waitFor({ state: "detached" });
    const prepaidCard = page.getByTestId("order-" + prepaid.id), sentPayment = (name) => payments.calls.filter((c) => c.name === name);
    // Its number is a button of its own, so the row says its words in its name.
    const rowSays = async () => norm(await prepaidCard.getAttribute("aria-label"));
    const delivered = () => calls.filter((c) => c.path.endsWith("/captain_deliver_order") && c.body?.p_order === prepaid.id).length;
    await prepaidCard.waitFor();
    assert.match(await rowSays(), /لا تحصّل بعد/);
    assert.doesNotMatch(await rowSays(), /66,500/, "an unconfirmed prepaid order shows nothing to collect");
    await prepaidCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(out, "payment-card-awaiting.png") });
    // At the customer the delivery waits for the payment confirmation; nothing is delivered.
    await prepaidCard.click({ position: { x: 190, y: 24 } });
    await page.getByTestId("order-page").waitFor();
    await page.getByTestId("order-faces").getByText("عند الزبون", { exact: true }).click();
    await page.getByTestId("door-payment").click();
    await page.getByTestId("payment-confirm").waitFor();
    await page.getByTestId("captain-shamcash-code").getByText("SC-2201-5588").waitFor();
    assert.equal(delivered(), 0);
    await page.screenshot({ path: path.join(out, "payment-confirm-before-delivery.png") });
    // Change the method from the window: Sham Cash on delivery, with a reason.
    await page.getByTestId("payment-open-method").click();
    await page.getByTestId("payment-methods").waitFor();
    assert.equal(await page.getByTestId("payment-method-save").count(), 0, "the present method has nothing to save");
    await page.getByTestId("method-shamcash_cod").click();
    await page.getByTestId("payment-method-note").fill("الزبونة تفضّل الدفع عند الوصول");
    await page.screenshot({ path: path.join(out, "payment-change-method.png") });
    await page.getByTestId("payment-method-save").click();
    await page.getByTestId("payment-methods").waitFor({ state: "detached" });
    const change = sentPayment("captain_change_payment_method")[0];
    assert.deepEqual([change.body.p_order, change.body.p_method, change.body.p_note], [prepaid.id, "shamcash_cod", "الزبونة تفضّل الدفع عند الوصول"]);
    assert.match(change.body.p_request, /^[0-9a-f-]{36}$/);
    // The page of the order stayed under the windows, and asks now for the transfer to his own account.
    await page.getByTestId("customer-sham").waitFor();
    assert.match(norm(await page.getByTestId("sham-seen").innerText()), /66,500/);
    // Back to prepaid from the order's side of the page, then the confirmation from the same line.
    await page.getByTestId("order-faces").getByText("الطلب", { exact: true }).click();
    await page.getByTestId("order-payment").click();
    await page.getByTestId("payment-confirm").or(page.getByTestId("payment-methods")).first().waitFor();
    if (await page.getByTestId("payment-open-method").count()) await page.getByTestId("payment-open-method").click();
    await page.getByTestId("method-shamcash_prepaid").click();
    await page.getByTestId("payment-method-save").click();
    await page.getByTestId("payment-methods").waitFor({ state: "detached" });
    assert.equal(sentPayment("captain_change_payment_method")[1].body.p_method, "shamcash_prepaid");
    await page.getByTestId("order-payment").click();
    await page.getByTestId("payment-confirm").click();
    await page.getByTestId("payment-confirm").waitFor({ state: "detached" });
    assert.equal(sentPayment("captain_confirm_payment").length, 1);
    assert.match(norm(await page.getByTestId("order-cash-due").innerText()), /لا شيء|لا تحصّل/, "a paid prepaid order collects nothing");
    // At the customer there is nothing to take, and the method cannot change any more.
    await page.getByTestId("order-faces").getByText("عند الزبون", { exact: true }).click();
    await page.getByTestId("door-payment").waitFor({ state: "detached" });
    assert.equal(await page.getByTestId("customer-payment").count(), 0, "a paid order keeps its way to pay");
    assert.equal(await page.getByTestId("customer-cash").or(page.getByTestId("customer-sham")).count(), 0);
    await page.screenshot({ path: path.join(out, "payment-delivery-zero.png") });
    assert.equal(delivered(), 0);
    await page.getByTestId("order-page").getByRole("button", { name: "رجوع إلى القائمة", exact: true }).first().click();
    await page.getByTestId("order-page").waitFor({ state: "detached" });
    assert.match(await rowSays(), /لا تحصّل(?! بعد)/);
    assert.doesNotMatch(await rowSays(), /66,500/, "a paid prepaid order shows nothing to collect");
    await page.screenshot({ path: path.join(out, "payment-card-paid.png") });
    // «حسابي»: the period by payment method (cash in hand, Sham Cash received, door fees within the wages).
    ops34 = ops34Saved;
    await refresh();
    await page.getByTestId("tab-account").click();
    await page.getByTestId("payment-breakdown").click();
    await page.getByTestId("payment-breakdown-window").waitFor();
    assert.match(norm(await page.getByTestId("payment-method-cash").innerText()), /130,000/);
    const prepaidLine = norm(await page.getByTestId("payment-method-shamcash_prepaid").innerText());
    assert.match(prepaidLine, /66,500/);
    assert.match(prepaidLine, /للإدارة 60,000، وأجورك 6,500/);
    assert.match(prepaidLine, /من أجورك 1,500 للتوصيل إلى المنزل/);
    assert.equal(await page.getByTestId("payment-method-shamcash_cod").count(), 0, "a method without orders is not listed");
    await page.screenshot({ path: path.join(out, "payment-finance-breakdown.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).last().click();
    await page.getByTestId("payment-breakdown-window").waitFor({ state: "detached" });
    ops34 = null;
    networkDown = true;
    await refresh();
    // The strip over the page says it, and how old what he sees is.
    await page.getByTestId("net-strip").getByText("بلا اتصال", { exact: true }).waitFor();
    await page.getByTestId("net-strip").getByText(/^نسخة /).waitFor();
    assert.ok(
      !(await page.evaluate(() => JSON.stringify(localStorage))).includes(
        "أحمد محمد",
      ),
    );
    // Offline the stock is the saved list, read-only: search by code and the scanner still find a product.
    await page.getByTestId("tab-stock").click();
    await page.getByTestId("stock-find").click();
    await page.getByLabel("بحث في الجرد",{exact:true}).fill("٦٢٩١٠٤");
    await page.getByRole("button",{name:"زيت منخفض، متاح 2",exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:/مجموعة العناية اليومية، متاح/}).count(),0,"a typed code narrows the saved list");
    await page.screenshot({ path: path.join(out, "stock-offline.png") });
    await page.getByRole("button",{name:"أغلق البحث",exact:true}).click();
    await page.getByTestId("stock-scan").click();
    await page.getByTestId("barcode-scanner").getByLabel("رقم الباركود",{exact:true}).fill("6291041500213");
    await page.getByTestId("barcode-scanner").getByRole("button",{name:"بحث",exact:true}).click();
    await page.getByTestId("barcode-scanner").waitFor({state:"detached"});
    await page.getByTestId("sheet-panel").getByText("اتصل بالإنترنت لعرض حركة هذا المنتج.",{exact:true}).waitFor();
    await page.getByTestId("sheet-panel").getByRole("button",{name:"إغلاق",exact:true}).first().click();
    await page.getByTestId("sheet-panel").waitFor({state:"hidden"});
    networkDown = false;
    // Stock holds: a held new order says that his stock falls short of it; the first confirmation finds a transfer on its way and
    // links to receiving it; the supply request is recorded with urgent rows first; the next confirmation clears it.
    orders = [...orders, heldOrder];
    stockHolds = [{ order_id: heldOrder.id, order_no: 1277, status: "assigned", customer_name: "ريم سعيد", since: now(), get eta() { return tomorrow(); }, lines: [heldLine] }];
    await page.getByTestId("tab-home").click();
    await refresh();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-assigned").click();
    const heldRow = page.getByTestId("order-" + heldOrder.id), short = heldRow.getByText("ينقصه مخزون من مستودعك", { exact: true });
    await short.waitFor();
    await page.waitForTimeout(900);
    await heldRow.screenshot({ path: path.join(out, "hold-row.png") });
    await heldRow.click();
    await page.getByTestId("order-stock").click();
    const holdSheet = page.getByTestId("sheet-panel");
    await holdSheet.getByTestId("hold-panel").waitFor();
    await holdSheet.getByTestId("hold-line-p2").getByText(/نفد من مستودعك، يلزم 2/).first().waitFor();
    await holdSheet.getByTestId("hold-incoming").getByText("في الطريق إليك: المناقلة 42", { exact: true }).waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(out, "hold-panel.png") });
    await holdSheet.getByTestId("hold-confirm").click();
    await holdSheet.getByTestId("hold-checking").waitFor();
    await page.screenshot({ path: path.join(out, "hold-checking.png") });
    await holdSheet.getByTestId("hold-still-short").waitFor();
    await holdSheet.getByTestId("hold-incoming").getByText(/فيها 5 قطع من منتج نفد/).waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(out, "hold-still-short.png") });
    await holdSheet.getByTestId("hold-receive").click();
    // The transfer opens over the stock's «الوارد»; its way back leaves it there.
    await page.getByTestId("transfer-page").getByText("المناقلة 42", { exact: true }).waitFor();
    await page.getByTestId("transfer-page").getByRole("button", { name: /^رجوع/ }).click();
    await page.getByTestId("transfer-page").waitFor({ state: "detached" });
    await page.getByTestId("stock-transfers-screen").waitFor();
    // From the stock's own actions as well: what is short, the urgent first, and nothing chosen before he chooses.
    await page.getByTestId("stock-work").click();
    await page.getByTestId("stock-supply").click();
    const supply = page.getByTestId("supply-screen");
    await supply.getByRole("button", { name: /^(إضافة|زيادة) منتج نفد$/ }).waitFor();
    await supply.getByText(/ينقص 2 لتغطية الطلبات/).first().waitFor();
    await page.getByTestId("supply-review").getByText("اختر ما تطلبه", { exact: true }).waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "supply-report.png") });
    // The suggested quantities are one button; what is already on its way to him is not among them.
    await supply.getByLabel("إضافة منتج نفد", { exact: true }).click();
    await supply.getByLabel("كمية منتج نفد", { exact: true }).fill("6");
    await supply.getByLabel("إضافة زيت منخفض", { exact: true }).click();
    await supply.getByLabel("زيادة زيت منخفض", { exact: true }).click();
    await page.getByTestId("supply-review").getByText("راجع الطلب: صنفان، 8 قطع", { exact: true }).waitFor();
    await page.getByTestId("supply-review").click();
    await page.getByLabel("ملاحظة لمسؤول التوريد", { exact: true }).fill("الطلبات بانتظار منتج نفد");
    await page.getByTestId("supply-send").click();
    await page.getByTestId("supply-sent").getByText(/#31/).first().waitFor();
    const recorded = calls.filter((c) => c.path.endsWith("/captain_supply_request"));
    assert.equal(recorded.length, 1);
    assert.deepEqual(recorded[0].body.p_items.sort((a, b) => a.product_id.localeCompare(b.product_id)), [{ product_id: "p2", qty: 6 }, { product_id: "p3", qty: 2 }]);
    assert.equal(recorded[0].body.p_note, "الطلبات بانتظار منتج نفد");
    assert.match(recorded[0].body.p_request, /^[0-9a-f-]{36}$/i);
    await page.getByTestId("supply-sent").getByText(/منها 1 عاجلة لطلبات تنتظر/).first().waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "supply-sent.png") });
    await page.getByTestId("supply-done").click();
    await page.getByTestId("stock-list").waitFor();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("filter-assigned").click();
    await heldRow.click();
    await page.getByTestId("order-stock").click();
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
    await page.getByText("اكتمل مخزون الطلب 1277", { exact: true }).waitFor();
    await page.getByTestId("order-stock").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "رجوع إلى القائمة", exact: true }).click();
    await heldRow.waitFor();
    await short.waitFor({ state: "detached" });
    orders = orders.filter((o) => o.id !== heldOrder.id);
    // A finished day leads to its closing by itself, and the round says the same when he goes back to it.
    const workingOrders = orders;
    orders = orders.map((o) => (o.order_source === "captain_sale" ? o : { ...o, status: "delivered", delivered_at: now(), status_at: now() }));
    await page.getByTestId("tab-home").click();
    await refresh();
    await page.getByTestId("close-lead").waitFor();
    await page.getByTestId("close-act").getByText("راجع كشف الجولة وأغلقها", { exact: true }).waitFor();
    await eventually(async () => (await page.getByTestId("close-left").count()) === 0, "no order is left in a finished round");
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "today-done.png") });
    await page.getByTestId("phase-round").click();
    await page.getByTestId("today-empty").getByText("سلّمت كل طلباتك", { exact: true }).waitFor();
    await page.getByTestId("today-go").click();
    await page.getByTestId("close-lead").waitFor();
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
    await page.getByTestId("hub-preferences").click();
    // The pages of the phone in the settings: a browser has no notices of its own, so the page says so first and shows no chain to mend;
    // the page of the update leads with the version. Each names its way back.
    await page.getByTestId("settings-diagnostics").click();
    await page.getByTestId("diag-check").click();
    await page.getByRole("button", { name: "افحص من جديد", exact: true }).waitFor();
    await page.getByTestId("diag-answer").getByText("الإشعارات تصل إلى هاتف أندرويد", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "settings-diagnostics.png") });
    await page.getByTestId("diag-permissions").click();
    await page.getByTestId("permissions-screen").getByText("الكاميرا", { exact: true }).waitFor();
    await page.getByRole("button", { name: "رجوع إلى وصول الإشعارات", exact: true }).click();
    await page.getByTestId("permissions-screen").waitFor({ state: "detached" });
    await page.getByRole("button", { name: "رجوع إلى الإعدادات", exact: true }).click();
    await page.getByTestId("settings-updates").click();
    await page.getByTestId("update-state").getByText(/^الإصدار \d/).waitFor();
    await page.screenshot({ path: path.join(out, "settings-updates.png") });
    await page.getByRole("button", { name: "رجوع إلى الإعدادات", exact: true }).click();
    // Leaving the account says what goes from this phone, and is held, not touched.
    const holdOut = async () => {
      await page.getByTestId("sign-out-sheet").waitFor();
      await page.waitForTimeout(500);
      const at = await page.getByTestId("sign-out-hold").boundingBox();
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down();
      // Held on the browser's own clock; it is done on letting go.
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 3200)));
      await page.mouse.up();
      await page.getByTestId("login-phone").waitFor({ timeout: 10000 });
    };
    await page.getByTestId("sign-out").click();
    await holdOut();
    await page.getByTestId("login-phone").waitFor({ timeout: 10000 });
    await page.reload();
    await page.getByTestId("login-phone").waitFor({ timeout: 10000 });
    assert.equal(await page.getByTestId("order-" + id).count(), 0);
    await page.getByTestId("login-phone").fill("0981234567");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
    await page.getByTestId("tab-account").click();
    // The settings say whose account it is now, and nothing of the first captain's.
    await openPrefs();
    await page.getByTestId("preferences-screen").getByText(/كابتن ثانٍ/).first().waitFor();
    assert.equal(await page.getByText("المحافظة غير محددة", { exact: true }).count(), 0, "an unset province is not shown as a warning");
    await leavePrefs();
    // With nothing waiting, the whole flower stands in a calm round instead of an empty page.
    await page.getByTestId("tab-home").click();
    await page.getByTestId("today-empty").getByText("لا طلبات معك الآن", { exact: true }).waitFor();
    await page.getByTestId("today-calm").waitFor();
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(out, "today-calm.png") });
    assert.equal(await page.getByTestId("order-" + id).count(), 0);
    await page.getByTestId("tab-home").click();
    allowed = false;
    await refresh();
    await page.getByText("انتهى اشتراك الشركة", { exact: true }).waitFor();
    assert.equal(await page.getByTestId("tab-orders").count(), 0);
    // The stop itself leads out of the account.
    await page.getByTestId("stop-leave").click();
    await holdOut();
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
