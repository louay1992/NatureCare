const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const token = "12341234-abcd-4321-9988-111111111111";
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-dev-shm-usage"],
  });
  try {
    for (const width of [320, 412]) {
      const page = await browser.newPage({
        viewport: { width, height: 750 },
        reducedMotion: width === 320 ? "reduce" : "no-preference",
      });
      page.setDefaultTimeout(5000);
      const errors = [],
        actions = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const watchToken = "22341234-abcd-4321-9988-111111111111";
      let recorded = 0,
        staffReads = 0;
      let state = {
        products: [
          {
            line: "a",
            name: "ماء الورد",
            qty: 2,
            image: "https://test.local/order/flower.svg",
            thumb: null,
          },
          { line: "b", name: "كريم اليدين", qty: 1, gift: true, image: null },
        ],
        amount: 5400,
        paid: width === 320,
        prepaid: width === 320,
        number: 38,
        phase: "offered",
        approval: "pending",
        revision: 2,
        due: "2026-12-16T13:00:00Z",
      };
      await page.route("**/*", async (route) => {
        const req = route.request(),
          url = new URL(req.url());
        if (url.pathname === "/rest/v1/rpc/express_watch") {
          assert.deepEqual(req.postDataJSON(), { p_ticket: watchToken });
          staffReads++;
          return route.fulfill({
            json: {
              ...state,
              readonly: true,
              until_at: new Date(Date.now() + 1800000).toISOString(),
            },
          });
        }
        if (url.pathname === "/rest/v1/rpc/express_track") {
          const body = req.postDataJSON();
          if (body.p_token !== token) errors.push("Invalid token");
          if (body.p_action === "opened") {
            recorded++;
            assert.equal(body.p_revision, 2);
            return route.fulfill({ json: {} });
          }
          actions.push(body.p_action);
          if (body.p_action === "readiness") {
            state.ready = body.p_review.choice;
          } else if (body.p_action === "location") {
            assert.equal(body.p_review.consent, true);
            assert.equal(body.p_review.landmark, "الباب");
            state.located = true;
          } else if (body.p_action === "receipt") {
            assert.equal(body.p_review.amount, 5300);
            state.receipt = body.p_review.choice;
          } else if (body.p_action === "upgrade") {
            assert.equal(body.p_review.quote.total, 5600);
            assert.ok(body.p_review.confirm);
            state.amount = 5600;
            state.phase = "offered";
            state.upgrade = null;
          } else if (body.p_action === "rate") {
            state.rated = true;
            assert.equal(body.p_rating.captain, "5");
          } else if (body.p_action !== "read") {
            assert.equal(body.p_revision, 2);
            state.approval = body.p_action;
            if (body.p_action === "confirmed") {
              assert.deepEqual(body.p_review, {
                shown: 5400,
                products_confirmed: true,
                amount_confirmed: true,
              });
            } else if (body.p_action === "dispute") {
              const review = body.p_review;
              assert.deepEqual(review, {
                shown: 5400,
                agreed: 5200,
                issues: [{ line: "a", reason: "wrong" }],
                note: "<b>اختلاف المنتج</b>",
              });
              state.dispute = {
                ...review,
                difference: 200,
                issues: [{ ...state.products[0], reason: "wrong" }],
              };
            }
          }
          return route.fulfill({ json: state });
        }
        if (url.hostname === "tile.openstreetmap.org") {
          assert.equal(url.href.includes(token), false);
          assert.ok(
            !req.headers().referer ||
              req.headers().referer === "https://test.local/",
          );
          return route.fulfill({
            path: "dist/order/flower.svg",
            contentType: "image/svg+xml",
          });
        }
        if (url.hostname !== "test.local" || url.href.includes(token)) {
          errors.push("Unexpected request");
          return route.abort();
        }
        if (url.pathname === "/admin")
          return route.fulfill({
            contentType: "text/html",
            body: '<html dir="rtl"><meta charset="utf-8"><link rel="stylesheet" href="/console-express.css"><body><dialog id="confirm"></dialog></body></html>',
          });
        if (url.pathname === "/order/config.js")
          return route.fulfill({
            contentType: "text/javascript",
            body: 'globalThis.DELIVERY_CONFIG={supabaseUrl:location.origin,supabaseAnonKey:"mock"}',
          });
        const file = url.pathname === "/" ? "/order/index.html" : url.pathname;
        if (
          !/^\/(order\/(index.html|flower.svg|(review|page).(js|css))|(console-[\w-]+|catalogue-cover|mobile-number|syrian-mobile|staff-fields|marketer-app-links)\.(js|css)|console-assets\/icons.svg)$/.test(
            file,
          )
        ) {
          errors.push(file);
          return route.abort();
        }
        return route.fulfill({ path: "dist" + file });
      });
      await page.goto("https://test.local/#watch/" + watchToken);
      await page.waitForSelector("#watch");
      assert.match(await page.textContent("#response"), /لم تُفتح الصفحة.*اختياري/);
      assert.equal(
        await page.locator("#approve,[data-choice],.review-check").count(),
        0,
      );
      assert.ok(await page.isHidden("#rating"));
      state.first_opened = new Date().toISOString();
      await page.click("#reload");
      await page.waitForFunction(() =>
        document.querySelector("#response").textContent.includes("فُتحت"),
      );
      state.approval = "confirmed";
      state.decision_at = new Date().toISOString();
      await page.click("#reload");
      await page.waitForFunction(() =>
        document.querySelector("#response").textContent.includes("أكّد"),
      );
      assert.ok(await page.isVisible("#responded"));
      assert.equal(await page.locator("#delivery button").count(), 0);
      assert.equal(recorded, 0);
      assert.deepEqual(actions, []);
      assert.equal(staffReads, 3);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      state.approval = "pending";
      delete state.decision_at;
      await page.goto("about:blank");
      await page.goto("https://test.local/#" + token);
      await page.waitForSelector("#approve");
      if (width === 320)
        assert.match(
          await page.textContent(".review-price"),
          /إجمالي الطلب.*٥٬٤٠٠.*لا تدفع/,
        );
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      );
      assert.equal(await page.locator(".review-line").count(), 2);
      assert.match(await page.textContent(".review-lines"), /هدية/);
      assert.match(await page.textContent(".review-placeholder"), /غير متاحة/);
      await page.click(".review-thumb");
      await page.waitForSelector(".review-photo[open]");
      await page.click(".review-photo button");
      assert.ok(await page.isDisabled("#approve"));
      await page.check("#products-confirmed");
      assert.ok(await page.isDisabled("#approve"));
      await page.check("#amount-confirmed");
      assert.ok(await page.isEnabled("#approve"));
      await page.click("[data-choice=products]");
      await page.click("#submit");
      assert.match(await page.textContent("#review-error"), /حدّد/);
      await page.click(".review-form .secondary");
      assert.ok(await page.isDisabled("#approve"));
      assert.deepEqual(actions, ["read"]);
      const choice = width === 320 ? "confirmed" : "dispute";
      if (choice === "confirmed") {
        await page.check("#amount-confirmed");
        assert.ok(await page.isDisabled("#approve"));
        await page.check("#products-confirmed");
        await page.click("#approve");
      } else {
        await page.click("[data-choice=dispute]");
        await page.click("#submit");
        assert.match(await page.textContent("#review-error"), /أدخل/);
        await page.fill("#agreed", "٥٤٠٠");
        await page.click("#submit");
        assert.match(await page.textContent("#review-error"), /يطابق/);
        await page.fill("#agreed", "۵٬۶٠٠");
        assert.match(await page.textContent("#difference"), /أقل/);
        await page.fill("#agreed", "٥٬٢٠٠");
        assert.match(await page.textContent("#difference"), /أعلى.*٢٠٠/);
        await page.check("#also-report");
        await page
          .locator(".review-issues select")
          .first()
          .selectOption("wrong");
        await page.fill("#review-note", "<b>اختلاف المنتج</b>");
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.click("#submit");
        await page.waitForSelector(".review-receipt");
        assert.match(await page.textContent(".review-receipt"), /ماء الورد/);
      }
      await page.waitForSelector("#approve", { state: "detached" });
      await page.waitForSelector("#decision");
      assert.deepEqual(actions, ["read", choice]);
      if (choice === "confirmed") {
        state.phase = "regular";
        state.paid = false;
        state.prepaid = false;
        state.due = null;
        state.hours = 48;
        state.upgrade = { before: 5400, total: 5600, minutes: 120 };
        await page.click("#reload");
        await page.getByText("جاهز الآن", { exact: true }).click();
        await page.getByText(/اختيارك · جاهز الآن/).waitFor();
        await page.evaluate(() =>
          Object.defineProperty(navigator, "geolocation", {
            value: {
              getCurrentPosition: (success) =>
                success({ coords: { latitude: 33.52, longitude: 36.23 } }),
            },
          }),
        );
        await page.getByText("تحديد موقع الاستلام اختياري").click();
        await page.getByText("استخدام موقعي الحالي").click();
        await page.getByText(/فتح خريطة OpenStreetMap/).click();
        await page.locator(".tilemap").press("ArrowLeft");
        await page.waitForSelector(".tilemap.chosen");
        await page.getByLabel("علامة مميزة").fill("الباب");
        await page.getByText("مشاركة النقطة مع الكابتن").click();
        await page.getByText(/تمت مشاركة الموقع/).waitFor();
        await page.getByText("مراجعة الترقية").click();
        await page.getByRole("button", { name: /أوافق على/ }).click();
        await page.waitForFunction(
          () => !document.body.innerText.includes("مراجعة الترقية"),
        );
        assert.equal(actions.at(-1), "upgrade");
        state.status = "in_delivery";
        state.phase = "moving";
        state.needs_code = true;
        state.pin = "0912";
        await page.click("#reload");
        await page.waitForSelector(".receipt-code");
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        state.pin = null;
        state.needs_code = false;
      }
      const complaint = state.dispute;
      state = {
        ...state,
        dispute: null,
        phase: "completed",
        approval: "confirmed",
      };
      await page.click("#reload");
      await page.getByText("دفعت مبلغاً مختلفاً").click();
      await page
        .getByLabel("إجمالي ما دفعته فعلياً بالليرة السورية")
        .fill("٥٣٠٠");
      await page.getByText("إبلاغ الإدارة").click();
      await page.getByText(/استلمنا بلاغك/).waitFor();
      for (const k of ["captain", "products", "seller"])
        await page.selectOption("[name=" + k + "]", "5");
      await page.click("#rating button");
      await page.waitForSelector("#rating", { state: "hidden" });
      assert.equal(actions.at(-1), "rate");
      assert.equal(recorded, 1);
      await page.goto("https://test.local/admin");
      await page.evaluate(async (claim) => {
        const m = await import("/console-express.js");
        const { createDialogs } = await import("/console-feedback.js");
        const { ask, confirmAction } = createDialogs();
        m.expressPanel(
          {
            rpc: async (_, x) => {
              window.saved = x;
              if (_ === "express_report")
                return {
                  from: "2026-12-10",
                  to: "2026-12-16",
                  today: "2026-12-16",
                  day: "2026-12-15",
                  rows: [
                    {
                      grp: 7,
                      n: 12,
                      eligible: 10,
                      same_day: 6,
                      prices: 1,
                      products: 2,
                      rescued: 2,
                    },
                  ],
                  rewards: [
                    {
                      name: "سامي",
                      captain: "test",
                      score: {
                        n: 10,
                        delivered: 6,
                        fees: 1500,
                        amount: 150,
                        rate: 10,
                      },
                    },
                  ],
                };
              return {
                orders: claim
                  ? [
                      {
                        id: "test",
                        order_no: 38,
                        area_id: "a",
                        total: 5400,
                        extra: 200,
                        revision: 2,
                        phase: "moving",
                        approval: "dispute",
                        dispute: claim,
                        departed: "2026-12-16T13:00:00Z",
                      },
                    ]
                  : [],
                policies: {},
                transport: true,
              };
            },
          },
          {
            areas: [
              {
                name: "المزة",
                id: "a",
                active: true,
                delivery_fee: 300,
                province_id: "p",
              },
              { name: "دوما", id: "b", active: true },
              { name: "غير فعالة", id: "z", active: false },
            ],
            provinces: [{ id: "p", name: "دمشق" }],
            captains: [
              { id: "c", name: "سامي", warehouse_id: "wh", active: true },
            ],
          },
          { ask, confirm: confirmAction },
        );
      }, complaint);
      await page.waitForSelector("#ex-search");
      assert.equal(await page.locator("[data-area]").count(), 2);
      await page.fill("#ex-search", "دمشق");
      assert.equal(await page.locator("[data-area]").count(), 1);
      assert.equal(await page.getAttribute("[data-area]", "data-area"), "a");
      await page.click("#ex-watch");
      if (complaint) {
        await page.click("details summary");
        const lines = await page.textContent(".ex-claim");
        assert.match(lines, /المتفق عليه بحسب الزبون/);
        assert.match(lines, /ماء الورد/);
        assert.match(lines, /<b>اختلاف المنتج<\/b>/);
        assert.equal(await page.locator(".ex-claim b").count(), 0);
        assert.ok(await page.isVisible("[data-confirm]"));
      }
      await page.click("#ex-follow");
      await page.waitForSelector("#ex-filter");
      await page.click("#ex-report");
      await page.waitForSelector("[data-award]");
      assert.match(await page.textContent(".ex-reward"), /سامي/);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await page.click("#ex-edit");
      await page.selectOption("#ex-area", "a");
      await page.waitForSelector("#ex-window");
      assert.match(await page.textContent("#ex-window"), /18:00/);
      assert.match(await page.textContent("#ex-price"), /300.*600.*300/);
      assert.equal(await page.locator(".ex-settings details[open]").count(), 0);
      await page.fill("[name=duration]", "25");
      await page.click("#ex-fix");
      assert.equal(
        await page.evaluate(() => document.activeElement.name),
        "depart",
      );
      await page.fill("[name=duration]", "120");
      assert.match(await page.textContent("#ex-window"), /19:00/);
      await page.fill("[name=factor]", "١٫١");
      assert.match(await page.textContent("#ex-price"), /300.*330.*30/);
      await page.check("[name=backups]");
      await page.check("[name=blocked]");
      assert.ok(await page.isDisabled("button[type=submit]"));
      await page.uncheck("[name=blocked]");
      await page.click("#ex-crew summary");
      page.on("dialog", (d) => {
        errors.push("a window of the browser: " + d.message());
        void d.dismiss();
      });
      const stay = async () => {
        assert.match(await page.textContent("#confirm"), /المزة/);
        await page.click("#confirm [data-action=confirm-no]");
        await page.waitForSelector("#confirm", { state: "hidden" });
      };
      await page.selectOption("#ex-area", "b");
      await stay();
      assert.equal(await page.inputValue("#ex-area"), "a");
      await page.keyboard.press("Escape");
      await stay();
      assert.ok(await page.isVisible(".ex-settings"));
      await page.click("#ex-communication summary");
      await page.check("input[name=messages]");
      for (const field of ["require_regular", "require_fast"])
        assert.equal(await page.locator("input[name=" + field + "]").count(),0);
      await page.click("#ex-crew summary");
      await page.fill("input[name=reply]", "45");
      assert.ok(await page.isDisabled("button[type=submit]"));
      assert.match(await page.textContent("#ex-error-reply"), /30/);
      await page.fill("input[name=reply]", "12");
      assert.ok(
        await page.evaluate(() => {
          const d = document.querySelector("dialog");
          return d.scrollWidth <= d.clientWidth + 1;
        }),
      );
      await page.click("button[type=submit]");
      const saved = await page.evaluate(() => window.saved.p_data);
      assert.equal(saved.reply, 12);
      assert.equal(saved.area, "a");
      assert.equal(saved.factor, 1.1);
      assert.equal(saved.duration, 120);
      assert.deepEqual(saved.backups, ["c"]);
      assert.deepEqual(saved.blocked, []);
      assert.ok(saved.messages && !saved.require_regular && !saved.require_fast);
      assert.deepEqual(errors, []);
      await page.close();
      console.log("Verified customer and admin at " + width + "px");
    }
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
