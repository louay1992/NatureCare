/* All auth/database endpoints are local fixtures: never access a real account. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const http = require("node:http");
(async () => {
  const dist = path.resolve(__dirname, "../dist/web"),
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
  const committedReceipts=new Set();
  let loseReceiptResponse=true;
  let owner = "u1",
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
  const now = () => new Date().toISOString(),
    id = "00000000-0000-0000-0000-000000000001";
  const base = {
    id,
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
  const catalog = [
    { id: "p1", name: "مجموعة العناية اليومية", category: "العناية", admin_price: 25000, profit_cap: 20, available: 12, max_order_qty: null,
      marketer: { price: 27500, max_profit: 5500, saved_profit: 2500 } },
    { id: "p3", name: "زيت الأرغان", category: "الزيوت", admin_price: 30000, profit_cap: null, available: 4, max_order_qty: null,
      marketer: { price: 33000, max_profit: 6600, saved_profit: null } },
  ];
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
    let result;
    if (p.endsWith("/token")) {
      if (body.email) owner = body.email.startsWith("098") ? "u2" : "u1";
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
    } else if (p.endsWith("/logout")) result = {};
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
        active: true,
        warehouse_id: "w1",
      };
    else if (p.endsWith("/working_orders")) {
      const loaded = owner === "u1" ? orders : [];
      if (orderReadBarrier) await orderReadBarrier;
      result = loaded;
    } else if (p.endsWith("/stock"))
      result = [
        {
          product_id: "p1",
          qty: 12,
          products: { name: "مجموعة العناية اليومية" },
        },
        { product_id: "p2", qty: 0, products: { name: "منتج نفد" } },
      ];
    else if (p.endsWith("/stock_transfer_page")) {
      const i=transfer.items[0];
      result={rows:[{...transfer,remaining:i.remaining,differences:i.damaged+i.missing+i.excess}],total:1};
    } else if (p.endsWith("/stock_transfer_details")) result=transfer;
    else if (p.endsWith("/stock_transfer_action")) {
      assert.equal(body.p_action,"receive");
      if(!committedReceipts.has(body.p_request)){
        assert.equal(body.p_revision,transfer.revision);
        committedReceipts.add(body.p_request);
        const submitted=body.p_payload.items[0],i=transfer.items[0];
        for(const key of ["received","damaged","missing","excess"])i[key]+=submitted[key];
        i.remaining-=submitted.received+submitted.damaged+submitted.missing;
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
    else if (p.endsWith("/deliver_order")) {
      if (deliveryResponseBarrier) await deliveryResponseBarrier;
      orders = orders.map((o) =>
        o.id === body.p_order ? { ...o, status: "delivered" } : o,
      );
      result = {};
    } else if (p.endsWith("/set_order_status")) {
      if (rejectStatus) {
        return route.fulfill({
          status: 400,
          json: { code: "P0001", message: "رفض تجريبي لتغيير الحالة" },
        });
      }
      orders = orders.map((o) =>
        o.id === body.p_order ? { ...o, status: body.p_status } : o,
      );
      result = {};
    } else if (p.endsWith("/mark_notifications_read")) {
      readNotifications = [owner + "@captain.local"];
      result = {};
    } else if (
      p.endsWith("/request_price_change") ||
      p.endsWith("/update_order_prices")
    )
      result = {};
    else if (p.endsWith("/captain_workbench")) result = owner === "u1" ? workbench : { incoming: [], outgoing: [], edits: [] };
    else if (p.endsWith("/captain_stock")) result = owner === "u1" ? { schema: 1, rows: [{ product_id: "p1", name: "مجموعة العناية اليومية", on_hand: 12, reserved: 3, image: null }, { product_id: "p2", name: "منتج نفد", on_hand: 0, reserved: 0, image: null }] } : { schema: 1, rows: [] };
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
      withdrawals = { custody: receipt.custody_after, fees_total: w.fee, open: [], done: [{ ...receipt, id: w.id, area: w.area }] };
      result = receipt;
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
    await page.getByTestId("login-phone").fill("٠٩٩١٢٣٤٥٦٧");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
    const home = page.getByTestId("dashboard-screen");
    await home.waitFor();
    await home.getByText("جهّز منتجات الطلبات", { exact: true }).waitFor();
    // 3.3.0: the stock alert tells out of stock from low, shows what is free, and opens the stock tab on it.
    const alert=home.getByTestId("today-stock-alert");
    await alert.getByText("منتجات نفدت من مستودعك",{exact:true}).waitFor();
    await alert.getByText("1 نفد",{exact:true}).waitFor();
    await alert.getByText("منتج نفد",{exact:true}).waitFor();
    assert.equal(await home.getByText("شغلك مرتب",{exact:true}).count(),0,"the calm card must not sit above what needs action");
    // The private-sale label is whole, never «بيع خا…».
    const saleLabel=await page.getByTestId("tab-sale").evaluate((el)=>{const t=[...el.querySelectorAll("div,span")].find((n)=>n.textContent==="بيع خاص"&&!n.children.length);return t?{w:t.scrollWidth,c:t.clientWidth}:null;});
    assert.ok(saleLabel&&saleLabel.w<=saleLabel.c+1,"the private-sale label is cut: "+JSON.stringify(saleLabel));
    await alert.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(out, "home-stock-alert.png") });
    await alert.click();
    await page.getByText("المتاح للبيع معي",{exact:true}).waitFor();
    await page.getByRole("radio",{name:"نفد 1",exact:true}).waitFor();
    assert.equal(await page.getByText("الموجود 12 · المحجوز 3",{exact:true}).count(),0,"the alert opens the stock on what ran out");
    await page.getByTestId("tab-home").click();
    await home.waitFor();
    await page.getByTestId("tab-stock").click();
    // 3.2.0: on hand, reserved for orders in delivery, and free to sell.
    await page.getByText("المتاح للبيع معي",{exact:true}).waitFor();
    const levels=page.getByTestId("stock-levels");
    for (const [label,value] of [["الموجود","12"],["المحجوز","3"],["المتاح","9"]]) {
      await levels.getByText(label,{exact:true}).waitFor();
      await levels.getByText(value,{exact:true}).waitFor();
    }
    await page.getByText("الموجود 12 · المحجوز 3",{exact:true}).waitFor();
    await page.screenshot({ path: path.join(out, "stock.png") });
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
    const receive=transferSheet.getByRole("button",{name:"تأكيد الاستلام",exact:true});
    await transferSheet.getByRole("button",{name:"تسجيل الاستلام",exact:true}).click();
    await transferSheet.getByLabel("سليم مجموعة العناية اليومية",{exact:true}).fill("٦٥");
    await receive.click();
    await transferSheet.getByRole("alert").waitFor();
    await receive.click();
    await transferSheet.getByText(/سليم 65 · في الطريق 35/).waitFor();
    const receipts=calls.filter(c=>c.path.endsWith("/stock_transfer_action"));
    assert.equal(receipts.length,2);
    assert.equal(receipts[0].body.p_request,receipts[1].body.p_request);
    await transferSheet.getByRole("button",{name:"تسجيل الاستلام",exact:true}).click();
    await transferSheet.getByLabel("سليم مجموعة العناية اليومية",{exact:true}).fill("٣١");
    await transferSheet.getByLabel("تالف مجموعة العناية اليومية",{exact:true}).fill("٢");
    await transferSheet.getByLabel("ناقص مجموعة العناية اليومية",{exact:true}).fill("٢");
    await receive.click();
    await transferSheet.getByText("أدخل سبب فرق الاستلام.",{exact:true}).waitFor();
    await transferSheet.getByLabel("سبب الفرق أو ملاحظة الاستلام",{exact:true}).fill("قطعتان تالفتان وقطعتان ناقصتان");
    await receive.click();
    await transferSheet.getByText(/سليم 96 · في الطريق 0/).waitFor();
    assert.equal(committedReceipts.size,2);
    await transferSheet.getByRole("button",{name:"إغلاق",exact:true}).click();
    await transferSheet.waitFor({state:"hidden"});
    await page.getByRole("tab",{name:"اليوم",exact:true}).click();
    await home.waitFor();
    await page.screenshot({ path: path.join(out, "dashboard-cedar.png") });
    await home
      .getByRole("button", { name: "جديد، 1 طلب", exact: true })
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
    assert.equal(
      await compactCard.getByText(base.customer_phone, { exact: true }).count(),
      0,
    );
    await compactCard
      .getByText(base.customer_address, { exact: true })
      .waitFor();
    await compactCard.getByText(base.note, { exact: true }).waitFor();
    await compactCard.getByText(/للتحصيل.*2 قطعة/).waitFor();
    await compactCard.getByText("65,000 ل.س", { exact: true }).waitFor();
    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await layout("collapsed card " + width);
      // 3.3.0: narrow screens keep the call button on the card; WhatsApp and the map move to «⋯».
      const shown = ["اتصال", "واتساب", "الخريطة"].slice(0, width < 350 ? 1 : width < 380 ? 2 : 3);
      if (width < 350) assert.equal(await control("واتساب").count(), 0);
      if (width < 380) assert.equal(await control("الخريطة").count(), 0);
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
      .getByRole("button", { name: "التفاصيل", exact: true })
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
    await page.getByRole("button", { name: "حالة ملغى", exact: true }).click();
    await marketerCard.waitFor();
    assert.equal(
      await marketerCard
        .getByRole("button", { name: "استرجاع الطلب", exact: true })
        .count(),
      1,
      "owner decision 3.1.0: a cancelled marketer order can be restored by its captain",
    );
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
      await layout("orders " + viewport.width);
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
    // Live preview: choosing a theme changes only the preview until «اعتماد»; «تجاهل» drops it.
    await page.getByTestId("theme-night").click();
    await page.getByTestId("theme-preview").waitFor();
    assert.equal(await page.getByTestId("captain-theme-cedar").count(), 1);
    const bg = (id) => page.getByTestId(id).evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(await bg("theme-preview"), await bg("captain-theme-cedar"), "the preview shows the night theme before it is applied");
    await page.getByTestId("theme-discard").click();
    await page.waitForFunction(() => {
      const c = (id) => getComputedStyle(document.querySelector('[data-testid="' + id + '"]')).backgroundColor;
      return c("theme-preview") === c("captain-theme-cedar");
    });
    assert.equal(await page.getByTestId("captain-theme-cedar").count(), 1);
    await page.screenshot({ path: path.join(out, "theme-preview.png") });
    // Bottom bar shape: previewed, then applied; the circular indicator rides the active tab.
    await page.getByTestId("nav-orb").click();
    await page.getByTestId("nav-preview-orb").waitFor();
    assert.equal(await page.getByTestId("nav-orb-indicator").count(), 0, "the bar changes only after applying");
    await page.getByTestId("theme-apply").click();
    await page.getByTestId("nav-orb-indicator").waitFor();
    await page.screenshot({ path: path.join(out, "nav-orb.png") });
    await page.getByTestId("nav-compact").click();
    await page.getByTestId("theme-apply").click();
    await page.getByTestId("nav-orb-indicator").waitFor({ state: "detached" });
    await page.screenshot({ path: path.join(out, "nav-compact.png") });
    await page.getByTestId("nav-classic").click();
    await page.getByTestId("theme-apply").click();
    await page.getByTestId("theme-default").waitFor();
    // 3.3.0 the captain's own bar: the «القبض» set puts withdrawals in the bar with its count; then back to default.
    await page.getByTestId("nav-preset-cash").click();
    await page.getByTestId("nav-editor-preview").getByText("القبض", { exact: true }).waitFor();
    assert.equal(await page.getByTestId("tab-withdrawals").count(), 0, "the bar changes only after applying");
    await page.getByTestId("nav-apply").click();
    await page.getByTestId("tab-withdrawals").waitFor();
    assert.equal(await page.getByTestId("tab-stock").count(), 0);
    await page.getByTestId("tab-withdrawals").getByText("1", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "nav-custom.png") });
    await page.getByTestId("nav-default").click();
    await page.getByTestId("nav-apply").click();
    await page.getByTestId("tab-stock").waitFor();
    // Card density: dense fits four cards a screen and compact three on a 844-high phone.
    // Height of a card with a one-line name: a longer name's extra lines are its own, not the density's.
    const cardHeight = async () => {
      const card = page.locator('[data-testid^="order-0000"]').first();
      const name = card.getByRole("button", { name: /^تفاصيل الطلب / }).locator("div").first();
      const lines = await name.evaluate((e) => { const st = getComputedStyle(e); return Math.max(1, Math.round(e.getBoundingClientRect().height / parseFloat(st.lineHeight))); });
      const lineHeight = await name.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight));
      return (await card.boundingBox()).height - (lines - 1) * lineHeight;
    };
    const sizeBefore = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    const largeText = await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).evaluate((e) => getComputedStyle(e).borderWidth === "2px");
    if (largeText) {
      await page.getByRole("radio", { name: "حجم النص عادي", exact: true }).click();
      await page.getByTestId("theme-apply").click();
    }
    const openBefore = await page.getByRole("radio", { name: "مفتوحة", exact: true }).evaluate((e) => getComputedStyle(e).borderWidth === "2px");
    await page.getByRole("radio", { name: "مطوية", exact: true }).click();
    for (const [density, most] of [["مكثّفة (4 طلبات)", 160], ["متوسطة (3 طلبات)", 215]]) {
      await page.getByRole("radio", { name: density, exact: true }).click();
      await page.getByTestId("tab-orders").click();
      // A card with a one-line name; the long-name stress card is covered by the layout checks at every width.
      await page.getByRole("button", { name: "حالة قيد التوصيل", exact: true }).click();
      const h = await cardHeight();
      assert.ok(h <= most, density + " card is " + Math.round(h) + " high");
      await page.screenshot({ path: path.join(out, "cards-" + (most === 160 ? "dense" : "compact") + ".png") });
      await page.getByTestId("tab-account").click();
      await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).click();
    }
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).click();
    if (openBefore) await page.getByRole("radio", { name: "مفتوحة", exact: true }).click();
    if (largeText) {
      await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
      await page.getByTestId("theme-apply").click();
    }
    await page.setViewportSize(sizeBefore);
    for (const theme of ["coast", "night", "cedar"]) {
      await page.getByTestId("theme-" + theme).click();
      await page.getByTestId("theme-apply").click();
      await page.getByTestId("captain-theme-" + theme).waitFor();
      await page.getByTestId("tab-home").click();
      await home.waitFor();
      await layout("dashboard with " + theme);
      await page.screenshot({
        path: path.join(out, "dashboard-" + theme + ".png"),
      });
      await page.getByTestId("tab-account").click();
      await page
        .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
        .click();
    }
    await page.getByRole("radio", { name: "حجم النص كبير", exact: true }).click();
    await page.getByTestId("theme-apply").click();
    await page.getByRole("radio", { name: "مفتوحة", exact: true }).click();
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
      .getByRole("button", { name: "التفاصيل", exact: true })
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
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
      .click();
    await page.getByRole("radio", { name: "حجم النص عادي", exact: true }).click();
    await page.getByTestId("theme-apply").click();
    await page
      .getByRole("radio", { name: "مطوية", exact: true })
      .click();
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
    await card.getByRole("button", { name: "التفاصيل", exact: true }).click();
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
    await card.getByRole("button", { name: "التفاصيل", exact: true }).click();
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
      await card.waitFor({ state: "detached", timeout: 2500 });
      await page.getByText("الطلب الآن قيد التوصيل", { exact: true }).waitFor();
      assert.equal(
        calls.filter((c) => c.path.endsWith("/set_order_status")).at(-1).body
          .p_status,
        "in_delivery",
      );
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
    await page.getByTestId("basket-button").click();
    await page.getByRole("checkbox").click();
    await page.getByText("جاهز للتوصيل", { exact: true }).waitFor();
    assert.equal(
      await page.getByText(/تم تجهيز جميع منتجات طلباتك/).count(),
      0,
    );
    await page.screenshot({ path: path.join(out, "basket-ready.png") });
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
      .click();
    for (const [label, mode] of [
      ["بطاقات", "tiles"],
      ["حسب الجاهزية", "progress"],
    ]) {
      await page.getByRole("radio", { name: label, exact: true }).click();
      await page.getByTestId("tab-orders").click();
      await page.getByTestId("basket-button").click();
      const view = page.getByTestId("basket-view-" + mode);
      await view.getByText("جاهز للتوصيل", { exact: true }).waitFor();
      assert.equal(
        await view.getByRole("checkbox").getAttribute("aria-checked"),
        "true",
      );
      await page.getByRole("button", { name: "إغلاق", exact: true }).click();
      await page.getByTestId("tab-account").click();
      await page
        .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
        .click();
    }
    await page.getByTestId("tab-orders").click();
    await page
      .getByTestId("order-" + id)
      .getByRole("button", { name: "تم التسليم", exact: true })
      .click();
    const hold = page.getByTestId("confirm-delivery-hold");
    await hold.waitFor();
    const getDeliveries = () =>
      calls.filter((c) => c.path.endsWith("/deliver_order"));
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
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("delivery-receipt").waitFor({ state: "detached" });
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "مجموع الطلبات المسلّمة", exact: true })
      .click();
    await page.getByText("#1234 — أحمد محمد").waitFor();
    await page.screenshot({ path: path.join(out, "full-ledger.png") });
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
      .click();
    await page.getByRole("radio", { name: "القطع المتبقية", exact: true }).click();
    await page.getByTestId("tab-orders").click();
    await page.getByTestId("basket-button").waitFor();
    assert.match(
      await page.getByTestId("basket-button").getAttribute("aria-label"),
      /جاهزة$/,
    );
    // ---- Captain 3.x: hand-off, withdrawal delivery, product edit, private sale ----
    await page.getByTestId("tab-home").click();
    await page.getByTestId("incoming-handoffs").waitFor();
    await page.screenshot({ path: path.join(out, "handoff-incoming.png") });
    await page.getByTestId("handoff-accept-h1").click();
    await page.getByTestId("incoming-handoffs").waitFor({ state: "detached" });
    assert.ok(calls.some((c) => c.path.endsWith("/captain_handoff_decide") && c.body.p_accept === true));
    await page.getByRole("button", { name: "طلبات القبض معك (1)", exact: true }).click();
    await page.getByTestId("withdrawal-7").waitFor();
    await page.getByText("95,000 ل.س", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "withdrawal.png") });
    await page.getByTestId("withdrawal-deliver-7").click();
    await page.getByTestId("withdrawal-hold-7").click({ delay: 3200 });
    await page.getByTestId("withdrawal-receipt").waitFor();
    // With a revision the delivery confirms the recipient the captain saw (#51); without one it keeps the original call.
    const legacyPickup = process.env.CAPTAIN_LEGACY_PICKUP === "1";
    const deliveredCash = calls.filter((c) => c.path.endsWith(legacyPickup ? "/captain_deliver_withdrawal" : "/captain_confirm_pickup"));
    assert.deepEqual([deliveredCash.length, deliveredCash[0].body.p_expected_net, deliveredCash[0].body.p_revision], [1, 95000, legacyPickup ? undefined : 3]);
    await page.screenshot({ path: path.join(out, "withdrawal-receipt.png") });
    await page.getByTestId("tab-orders").click();
    await page.getByRole("button", { name: "حالة جديد", exact: true }).click();
    await page.getByTestId("order-" + handoffOrder.id).getByRole("button", { name: "توسيع الطلب", exact: true }).click();
    await page.getByTestId("order-" + handoffOrder.id).getByRole("button", { name: "التفاصيل", exact: true }).click();
    await page.getByTestId("edit-items").click();
    await page.getByTestId("edit-add").click();
    await page.getByTestId("add-p3").click();
    await page.getByText("بانتظار تسعير المسوّقة", { exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "edit-items.png") });
    await page.getByTestId("edit-save").click();
    await page.getByText("حُفظ التعديل؛ منتجات بانتظار تسعير المسوّقة", { exact: true }).waitFor();
    const edit = calls.find((c) => c.path.endsWith("/captain_edit_order"));
    assert.deepEqual(edit.body.p_items.map((i) => i.product_id).sort(), ["p1", "p3"]);
    await page.getByTestId("order-" + handoffOrder.id).getByRole("button", { name: "التفاصيل", exact: true }).click();
    await page.getByTestId("edit-pending").waitFor();
    await page.screenshot({ path: path.join(out, "order-details.png") });
    await page.getByTestId("handoff").click();
    await page.getByTestId("candidate-c2").click();
    await page.getByTestId("handoff-send").click();
    await page.getByText("أُرسل الطلب إلى نور بانتظار قبوله", { exact: true }).waitFor();
    assert.ok(calls.some((c) => c.path.endsWith("/captain_handoff_offer") && c.body.p_to === "c2"));
    // Private sale: + opens the gallery, products fly to the cart, the order lands in "my private orders".
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "تفضيلات الكابتن", exact: true }).click();
    await page.screenshot({ path: path.join(out, "preferences.png") });
    await page.getByTestId("pref-private-profit").click();
    await page.getByTestId("tab-sale").click();
    await page.getByTestId("sale-product-p1").waitFor();
    await page.screenshot({ path: path.join(out, "sale-gallery.png") });
    await page.getByTestId("sale-product-p1").click();
    await page.getByTestId("sale-product-p1").click();
    await page.getByTestId("sale-cart").click();
    await page.getByTestId("cart-profit-p1").fill("6000");
    await page.getByText("ربحك يتجاوز سقف مجموعة العناية اليومية", { exact: true }).waitFor();
    await page.getByTestId("cart-profit-p1").fill("2500");
    await page.getByTestId("cart-total").getByText("55,000 ل.س").waitFor();
    await page.screenshot({ path: path.join(out, "sale-cart.png") });
    await page.getByTestId("cart-submit").click();
    await page.getByTestId("private-section").waitFor();
    await page.getByTestId("private-order-1300").waitFor();
    const sale = calls.find((c) => c.path.endsWith("/captain_sale_submit"));
    assert.deepEqual(sale.body.p_items, [{ product_id: "p1", qty: 2, profit: 2500 }]);
    await page.screenshot({ path: path.join(out, "private-section.png") });
    await page.getByTestId("private-deliver-1300").click();
    await page.getByTestId("confirm-delivery-hold").click({ delay: 3200 });
    await page.getByTestId("private-section").waitFor({ state: "detached", timeout: 5000 });
    await page.getByTestId("delivery-receipt").waitFor();
    await page.getByRole("button", { name: "إغلاق", exact: true }).click();
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "أرباحي الخاصة", exact: true }).click();
    await page.getByTestId("private-profit").getByText("5,000 ل.س").waitFor();
    await page.screenshot({ path: path.join(out, "private-profits.png") });
    // ---- Captain 3.1.0 motions ----
    // «⋯» opens the order's context menu; its actions do what the card's own buttons do.
    await page.getByTestId("tab-orders").click();
    const menuCard = page.locator('[data-testid^="order-0000"]').first();
    await menuCard.waitFor();
    await menuCard.getByRole("button", { name: /^إجراءات الطلب / }).click();
    const menu = page.getByTestId("context-menu");
    await menu.waitFor();
    for (const item of ["اتصال", "نسخ الرقم", "تفاصيل الطلب"]) await menu.getByRole("menuitem", { name: item, exact: true }).waitFor();
    await page.screenshot({ path: path.join(out, "context-menu.png") });
    await menu.getByRole("menuitem", { name: "تفاصيل الطلب", exact: true }).click();
    await page.getByTestId("order-products").waitFor();
    await page.getByTestId("sheet-panel").getByRole("button", { name: "إغلاق", exact: true }).first().click();
    await page.getByTestId("sheet-panel").waitFor({ state: "hidden" });
    // Pull to refresh: a short pull does nothing, a full pull refreshes once and the list settles back.
    const reads = () => calls.filter((c) => c.path.endsWith("/captain_workbench")).length;
    const box = await page.getByRole("heading", { name: "الطلبات", exact: true }).boundingBox();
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
    await quiet();
    let before = reads();
    await drag(80);
    await page.waitForTimeout(600);
    assert.equal(reads(), before, "a short pull does not refresh");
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
    await page.getByTestId("tab-account").click();
    await page
      .getByRole("button", { name: "تفضيلات الكابتن", exact: true })
      .click();
    await page.getByTestId("theme-night").click();
    await page.getByTestId("theme-apply").click();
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
    await page
      .getByRole("heading", { name: "المظهر", exact: true })
      .waitFor();
    await page.reload();
    await home.waitFor();
    await page.getByTestId("captain-theme-night").waitFor();
    await page.getByTestId("tab-orders").click();
    await page
      .getByRole("button", { name: "حالة قيد التوصيل", exact: true })
      .click();
    await page.getByTestId("basket-button").waitFor();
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
    networkDown = false;
    await page.getByTestId("tab-account").click();
    await page.getByRole("button", { name: "الإعدادات", exact: true }).click();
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
    await page.getByText("كابتن ثانٍ", { exact: true }).waitFor();
    assert.equal(await page.getByTestId("order-" + id).count(), 0);
    allowed = false;
    await page
      .getByRole("button", { name: "تحديث البيانات", exact: true })
      .click();
    await page.getByText("انتهى اشتراك الشركة", { exact: true }).waitFor();
    assert.equal(await page.getByTestId("tab-orders").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Captain integration: 3.3.0 own bottom bar and card densities, stock levels and bottom bar shapes, context menu, pull to refresh (short vs full) and live theme preview with discard/apply, hand-off accept/offer, withdrawal delivery with receipt, product edit awaiting marketer pricing, private sale gallery-cart-section-delivery and profits, session renewal/resume, dashboard navigation, three themes and basket layouts, hold-to-deliver, immediate RPC-confirmed statuses despite stalled reloads, anchored notifications/read, prices, order history, full ledger, stock invoices and partial transfer receipts, offline view, restart, account isolation and subscription expiry",
    );
  } catch (e) {
    console.error("ERRORS", errors);
    console.error((await page.locator("body").innerText()).slice(-5000));
    await page.screenshot({ path: path.join(out, "failure.png") });
    throw e;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
