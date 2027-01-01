// The Plus activity centre stays mounted across background repaints. All writes
// use the club API and the signed-in owner's session, never a service credential.
import { arabicError } from "./console-errors.js";
import { contactLine } from "./console-contact.js";
import { escapeHTML as E, longDateTime as fmt, number as N } from "./console-model.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { createDrawEditor } from "./console-plus-draw-editor.js";
import { plusIcon, prizeArt } from "./console-plus-draw-art.js";

const timeKeys = ["start", "end", "close", "draw", "show", "doubleStart", "doubleEnd"];
const labels = ["بدء المبيعات", "نهاية المبيعات", "إقفال الإيداع", "السحب", "إعلان النتائج"];
const phases = {
  draft: "مسوّدة",
  scheduled: "مجدولة",
  open: "استقبال المبيعات",
  grace: "مهلة الإيداع",
  locked: "الصندوق مغلق",
  held: "بانتظار إعلان النتائج",
  paused: "متوقّفة مؤقتًا",
  away: "صدرت النتائج",
};
const stage = {
  pending: "بانتظار الاستلام",
  credited: "أُضيفت الجائزة",
  voucher: "أُصدرت القسيمة",
  requested: "طُلب التسليم",
  shipped: "قيد التوصيل",
  delivered: "تمّ التسليم",
};
const activityNames = {
  draw: "القرعة",
  wheel: "قرص الجوائز",
  month: "النشاط الشهري",
  level: "مستواي",
  points: "رصيد النقاط",
};
const art = (p) =>
  /^https:\/\//i.test(p.image || "")
    ? `<img loading="lazy" decoding="async" style="aspect-ratio:1" alt="" referrerpolicy="no-referrer" src="${E(p.image)}">`
    : prizeArt(
        p.type === "gift" && !/هاتف|جوال|موبايل|phone|Galaxy|سامسونغ|آيفون|أيفون/i.test(p.name) ? "parcel" : p.type,
        p.productId,
      );
const action = (op, title, style = "da-sec") =>
  `<button type="button" class="${style}" data-draw-op="${op}">${E(title)}</button>`;
const cost = (c) => c.prizes.reduce((a, p) => a + p.count * p.cost, 0);
const formatMoney = (n) => N(n) + " ل.س";

export function drawExample({ min, rule }) {
  // Fixed comparison only. Never sent to the server or added to actual totals.
  const orders = [650, 525, 850, 1200, 570, 380];
  const sales = orders.reduce((a, b) => a + b, 0);
  return { sales, tickets: rule === "order" ? orders.filter((v) => v >= min).length : Math.floor(sales / min) };
}

export function prepareDraw(c, products) {
  const product = (id) => products.find((p) => p.id === id);
  const cfg = {
    ...c,
    name: c.name.trim(),
    doubleProduct: c.double ? c.doubleProduct : null,
    doubleName: c.double ? product(c.doubleProduct)?.name : null,
    prizes: c.prizes.map((p) => ({
      ...p,
      name: p.type === "product" ? product(p.productId)?.name : p.name.trim(),
      productId: p.type === "product" ? p.productId : null,
    })),
  };
  for (const key of timeKeys) cfg[key] = key.startsWith("double") && !cfg.double ? null : damascusTime(c[key]);
  return cfg;
}

function blank(products) {
  const productId = products[0]?.id || null;
  return {
    name: "",
    rule: "order",
    min: "",
    repeat: "none",
    start: "",
    end: "",
    close: "",
    draw: "",
    show: "",
    double: false,
    doubleProduct: productId,
    doubleStart: "",
    doubleEnd: "",
    reminder: true,
    prizes: [{ name: "", type: "gift", amount: 0, productId, count: 1, cost: 0, image: "", grand: false }],
  };
}

function copyRound(cfg, products) {
  const draft = structuredClone(cfg);
  for (const key of timeKeys) {
    if (!cfg[key]) continue;
    const time = new Date(cfg[key]);
    if (cfg.repeat === "weekly") time.setUTCDate(time.getUTCDate() + 7);
    if (cfg.repeat === "monthly") time.setUTCMonth(time.getUTCMonth() + 1);
    draft[key] = damascusInput(time.toISOString());
  }
  draft.doubleProduct ??= products[0]?.id || null;
  for (const p of draft.prizes) p.productId ??= products[0]?.id || null;
  return draft;
}

function details(cfg) {
  return `<section class="da-box da-stages"><h2>${E(cfg.name)}</h2>
  <div>${cfg.rule === "sum" ? "كوبون لكل شريحة من المبيعات" : "كوبون لكل طلب مسلّم يبلغ الحد"} · ${formatMoney(cfg.min)}
  ${cfg.double ? `<p>مضاعفة ${E(cfg.doubleName)} · ${fmt(cfg.doubleStart)} — ${fmt(cfg.doubleEnd)}</p>` : ""}</div>
  <div class="da-dates">${labels.map((label, i) => `<div><small>${label}</small><b>${fmt(cfg[timeKeys[i]])}</b></div>`).join("")}</div>
  <small>جميع المواعيد بتوقيت دمشق</small>
  <div class="da-lines">${cfg.prizes.map((p) => `<div class="da-reviewitem"><span class="da-prizeart">${art(p)}</span><div class="da-grow"><b>${p.grand ? "الجائزة الكبرى · " : ""}${E(p.name)}</b><small>عدد الرابحات ${N(p.count)}</small></div><b>${formatMoney(p.cost * p.count)}</b></div>`).join("")}</div>
  <div class="da-note">التكلفة التقديرية مع الشحن · ${formatMoney(cost(cfg))}</div></section>`;
}

function winners(state) {
  if (state.phase !== "away") return "";
  return `<section class="da-box"><h2>الرابحات والاستلام</h2>${
    state.result
      .map((w, i) => {
        const address = w.address,
          p = state.cfg.prizes[w.index];
        return `<div class="da-winner da-between da-flow"><span class="da-prizeart">${art(p)}</span>
      <div class="da-grow"><b>${E(w.fullName)}</b> · <bdi dir="ltr">${E(w.code)}</bdi>
      <small>${E(p.name)} · ${E(stage[w.stage] || "متابعة")}</small>
      ${address ? `<small>${E(address.name)} ${contactLine(address.phone, address.name || "")} · ${E(address.address)}</small>` : ""}</div>
      ${p.type === "gift" && w.stage === "requested" ? action("ship-" + i, "تأكيد الشحن") : p.type === "gift" && w.stage === "shipped" ? action("deliver-" + i, "تأكيد التسليم") : ""}
      </div>`;
      })
      .join("") || "<p>لا توجد كوبونات مؤهّلة للسحب.</p>"
  }</section>`;
}

function journal(events = []) {
  const names = {
    create: "حفظ المسوّدة",
    publish: "نشر الدورة",
    pause: "إيقاف مؤقت",
    resume: "استئناف",
    ship: "تأكيد الشحن",
    deliver: "تأكيد التسليم",
    claim: "استلام جائزة",
    deposit: "إيداع كوبون",
    freeze: "تثبيت السحب",
    announce: "إعلان النتائج",
  };
  return events.length
    ? `<details class="da-box"><summary>سجل الحركات · أحدث ${N(events.length)}</summary>
    ${events.map((e) => `<div class="da-winner da-between da-flow"><b>${E(names[e.action] || e.action)}</b><bdi>${E(e.code)}</bdi><small>${fmt(e.at)}</small></div>`).join("")}</details>`
    : "";
}

function monitor(state) {
  if (!state.id)
    return `<section class="da-box"><h2>قرعة المبيعات</h2><p>لم تُحفظ دورة بعد.</p>${action("new", "إعداد القرعة", "da-btn")}</section>`;
  const cfg = state.cfg;
  const counts = [
    ["الكوبونات المؤهّلة", state.count],
    ["داخل الصندوق", state.total],
    ["بانتظار الإيداع", state.waiting],
    ["المستبعدة", state.excluded],
    ["المشاركات", state.people],
  ];
  const op =
    state.phase === "draft"
      ? action("publish", "نشر القرعة", "da-btn")
      : state.phase === "paused"
        ? action("resume", "استئناف القرعة", "da-btn")
        : ["open", "grace", "scheduled"].includes(state.phase)
          ? action("pause", "إيقاف مؤقت")
          : "";
  return `<div class="da-stages"><section class="da-box">
    <div class="da-between da-flow da-head">
      <label>الدورات المحفوظة<select id="drawRounds">${state.rounds.map((r, i) => `<option value="${i}" ${r.id === state.id ? "selected" : ""}>${E(r.name)} · ${E(phases[r.phase] || "")}</option>`).join("")}</select></label>
      <div class="da-flex da-flow">${op}${action("copy", "نسخ القالب")}</div></div>
    <div class="da-figure">${counts.map(([label, value]) => `<div class="da-metric"><b>${N(value || 0)}</b><small>${label}</small></div>`).join("")}</div>
    </section>
    ${winners(state)}
    ${details(cfg)}
    ${journal(state.events)}
    <div class="da-impact"><h2>الأثر التقديري بعد الجوائز</h2>
      <label>هامش مبيعات الدورة قبل التكلفة (ل.س)<input type="number" min="0" step="0.01" id="drawMargin"></label>
      <output id="drawImpact" aria-live="polite"></output><small>للمقارنة فقط. لا يُسجّل قيدًا ماليًا.</small>
    </div>
    </div>`;
}

export function createPlusDraw({ api, canManage, verifyOwner, ask, busy, toast, show, data, upload }) {
  const editor = createDrawEditor();
  const host = document.createElement("section");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML =
    '<div id="admin"><div class="da-wrap"><nav class="da-head da-flex da-flow"></nav><div class="da-page"></div></div></div>';
  const styles = document.createElement("link");
  styles.rel = "stylesheet";
  styles.href = new URL("./console-plus-draw.css", import.meta.url).href;
  shadow.prepend(styles);
  const main = shadow.querySelector(".da-page"),
    nav = shadow.querySelector("nav");
  const products = () =>
    (data().products ?? [])
      .filter((p) => p.active !== false && p.app_published !== false)
      .map((p) => ({ id: p.id, name: p.name, price: Number(p.price || 0) }));
  let state = null,
    current = "home",
    draft = null,
    request = null,
    loading = false,
    pending = false,
    epoch = 0,
    touched = false,
    wheel = null,
    month = null,
    liveDraw = null;
  function toggle(key, item) {
    if (!item?.id) return "";
    if (key === "draw" && !["open", "grace", "paused"].includes(item.phase)) return "";
    return `<button type="button" class="da-toggle" role="switch" aria-checked="${item.active}" aria-label="إظهار ${activityNames[key]}" data-draw-op="toggle-${key}"><span></span></button>`;
  }
  function home() {
    const items = [
      ["draw", liveDraw],
      ["wheel", wheel],
      ["month", month],
    ];
    const strip = [...items.filter(([, a]) => a?.active).map(([k]) => k), "level", "points"];
    return `<div class="da-stages"><div><h2 class="da-h1">إدارة أنشطة Plus</h2>
      <p>تظهر الأنشطة المفعّلة في فترة سريانها. يبقى المستوى ورصيد النقاط دائمًا.</p></div>
      <div class="da-road">${items
        .map(
          ([k, a]) => `<section class="da-box">
      <div><div class="da-between"><span class="da-card-icon">${plusIcon(k)}</span>
      ${toggle(k, a)}<span class="da-state ${a?.active ? "is-on" : "is-off"}">${a?.active ? "متاح الآن" : a?.error ? "تعذّر التحديث" : a?.label || "غير متاح"}</span></div>
      <h2>${activityNames[k]}</h2><small>${E(a?.title || "")}</small></div>
      <div class="da-flex da-flow">${k === "draw" ? action("new", "إعداد قرعة جديدة", "da-btn") + action("monitor", "متابعة") : action(k, k === "month" ? "إدارة النشاط الشهري" : "إدارة حملات الجوائز", "da-btn")}</div>
      </section>`,
        )
        .join("")}</div>
      <div class="da-grid"><section class="da-box"><h2>كما تظهر في التطبيق</h2><div class="da-strip da-top-gap">${strip.map((k) => `<span>${plusIcon(k)}${activityNames[k]}</span>`).join("")}</div></section>
      <section class="da-box"><h2>إشعارات البداية</h2><p>يصل إشعار واحد عند افتتاح الدورة، وإشعار خاص لكل رابحة عند إعلان نتائج القرعة.</p></section></div></div>`;
  }
  function change() {
    request = crypto.randomUUID();
  }
  // What was pressed is drawn again with the rest: the keyboard goes back to it.
  function paint() {
    const held = shadow.activeElement?.dataset.drawOp;
    redraw();
    if (held && !shadow.activeElement) shadow.querySelector('[data-draw-op="' + held + '"]')?.focus({ preventScroll: true });
  }
  function redraw() {
    if (!canManage()) {
      main.innerHTML = '<p role="alert">تحتاج إدارة أنشطة Plus إلى حساب المالك.</p>';
      nav.innerHTML = "";
      return;
    }
    nav.innerHTML =
      [
        ["home", "أنشطة Plus"],
        ["new", "إعداد القرعة"],
        ["monitor", "المتابعة"],
      ]
        .map(([key, title]) => action(key, title, current === key ? "da-btn" : "da-sec"))
        .join("") + action("refresh", "تحديث");
    nav.querySelector('[data-draw-op="' + current + '"]')?.setAttribute("aria-current", "page");
    if (loading && !state) {
      main.innerHTML = '<p role="status">جارٍ تحميل أنشطة Plus…</p>';
      return;
    }
    if (!state) {
      main.innerHTML =
        '<p role="alert">تعذّر تحميل أنشطة Plus. يمكن إعادة المحاولة.</p>' + action("refresh", "إعادة المحاولة");
      return;
    }
    if (current === "new") {
      if (!draft) {
        draft = blank(products());
        touched = false;
        change();
        editor.first();
      }
      main.innerHTML = "<div data-editor></div>";
      editor.render(main.firstElementChild, {
        cfg: draft,
        products: products(),
        art,
        metrics: drawExample,
        change() {
          touched = true;
          change();
        },
        upload,
        notify: (t) => toast(t, "error"),
        reset() {
          draft = null;
          touched = false;
          paint();
        },
        preview(c) {
          const cfg = prepareDraw(c, products());
          const dialog = document.createElement("dialog");
          dialog.className = "da-box";
          dialog.style.cssText = "max-width:min(440px,93vw);max-height:88dvh;";
          dialog.innerHTML = `<div class="da-preview"><small>معاينة شروط المسوّقة</small><h2>${E(cfg.name)}</h2>${cfg.rule === "order" ? "كل طلب مُسلّم بـ " + formatMoney(cfg.min) + " أو أكثر يمنحكِ كوبونًا" : "كوبون عن كل " + formatMoney(cfg.min) + " من مجموع المبيعات المُسلّمة"}<div class="da-centered"><div style="width:120px">${plusIcon("draw")}</div></div></div>${details(cfg)}<form method="dialog"><button class="da-btn">إغلاق</button></form>`;
          main.append(dialog);
          dialog.onclose = () => dialog.remove();
          dialog.showModal();
        },
        start(c, b) {
          void write("create", b, { cfg: prepareDraw(c, products()), request });
        },
      });
    } else main.innerHTML = current === "home" ? home() : monitor(state);
  }
  function live(rows, now, grace = false) {
    const key = grace ? "wheel" : "month";
    if (state.activities) {
      const id = state.activities[key];
      const row = rows.status === "fulfilled" ? rows.value.find((item) => item.id === id) : null;
      return id
        ? {
            id,
            active: state.activities[key + "Visible"] !== false,
            title: row?.title || (!grace && state.activities.monthTitle) || "",
            label: "مخفي",
          }
        : null;
    }
    if (rows.status === "rejected") return { error: true };
    const row = rows.value.find(
      (c) =>
        c.state === "active" &&
        Date.parse(c.starts_at) <= now &&
        now < Date.parse(c.ends_at) + (grace ? Number(c.bloom?.grace_days || 0) * 864e5 : 0),
    );
    return row ? { title: row.title, active: true } : null;
  }
  async function refresh(id = current === "monitor" ? state?.id : null) {
    if (!canManage() || pending) {
      if (!canManage()) paint();
      return;
    }
    const tag = ++epoch;
    loading = true;
    if (!state) paint();
    try {
      const [draw, w, m] = await Promise.allSettled([
        api.plusDraw("view", id ?? null),
        api.rewardWheels(),
        api.monthlyActivities(),
      ]);
      if (epoch !== tag || !canManage()) return;
      if (draw.status === "rejected") throw draw.reason;
      state = draw.value;
      const now = Date.parse(state.now) || Date.now();
      if (!id)
        liveDraw = {
          active: state.active,
          title: state.cfg?.name,
          label: phases[state.phase],
          id: state.id,
          phase: state.phase,
        };
      wheel = live(w, now, true);
      month = live(m, now);
    } catch (error) {
      if (epoch === tag) {
        state = null;
        toast(arabicError(error, "تعذّر تحميل القرعة. يمكن إعادة المحاولة."), "error");
      }
    } finally {
      if (epoch === tag) {
        loading = false;
        if (current !== "new" || !state || !main.querySelector("[data-editor]")) paint();
      }
    }
  }
  async function write(op, b, data = {}) {
    if (pending || loading || !canManage() || !host.isConnected) return;
    const id =
      op === "create" ? null : op === "visibility" ? (data.activity === "wheel" ? wheel : month).id : state.id;
    const names = {
      visibility: data.visible ? "إظهار الاختصار" : "إخفاء الاختصار",
      create: "حفظ المسوّدة",
      publish: "نشر القرعة",
      pause: "إيقاف مؤقت",
      resume: "استئناف القرعة",
      ship: "تأكيد الشحن",
      deliver: "تأكيد التسليم",
    };
    const text = {
      visibility: "يتغيّر ظهور الاختصار في مكافآتي فقط. تبقى الشروط والحقوق ومواعيد الاستلام محفوظة.",
      create: "تُحفظ المسوّدة فقط. يتطلب النشر تأكيدًا منفصلًا.",
      publish:
        "ستُثبّت الشروط والجوائز، ويظهر النشاط في موعده. التكلفة التقديرية مع الشحن " +
        (state.cfg ? formatMoney(cost(state.cfg)) : ""),
      pause: "يتوقف الإيداع ويُخفى المدخل. المواعيد الأصلية للكوبونات باقية.",
      resume: "تعود الدورة دون تكرار إشعار البداية.",
      ship: "يلزم التأكد من شحن الجائزة فعليًا إلى العنوان المسجل.",
      deliver: "يلزم التأكد من تسليم الجائزة إلى صاحبتها قبل التسجيل.",
    };
    pending = true;
    try {
      const confirmed = await ask({
        title: names[op] + "؟",
        text: text[op],
        confirm: names[op],
        tone: op === "pause" ? "danger" : "green",
      });
      if (!confirmed || !canManage() || !host.isConnected) return;
      busy(true, b, { create: "جارٍ الحفظ…", publish: "جارٍ النشر…" }[op]);
      main.inert = true;
      if (["publish", "resume", "create"].includes(op) && !(await verifyOwner((t) => toast(t, "error")))) return;
      if (!canManage() || !host.isConnected) return;
      const next = await api.plusDraw(op, id, data);
      if (op === "create") {
        draft = null;
        touched = false;
        request = null;
      }
      state = next;
      if (op === "visibility" || current === "home") {
        pending = false;
        await refresh(null);
      } else {
        current = "monitor";
        paint();
      }
      toast("تمّ " + names[op] + ".");
    } catch (error) {
      toast(arabicError(error, "تعذّر حفظ التعديل. تلزم مراجعة حالة الدورة.", { write: true }), "error");
    } finally {
      pending = false;
      main.inert = false;
      busy(false, b);
    }
  }
  // A copy takes the place of the round being written, so it asks first when something was typed there.
  async function copy() {
    pending = true;
    try {
      const yes =
        !touched ||
        (await ask({
          title: "استبدال المسوّدة؟",
          text: "القرعة قيد الكتابة لم تُحفظ. تحلّ نسخة هذه الدورة محلها.",
          confirm: "استبدال المسوّدة",
          cancel: "متابعة التعديل",
        }));
      if (!yes || !canManage() || !host.isConnected) return;
    } finally {
      pending = false;
    }
    draft = copyRound(state.cfg, products());
    touched = false;
    change();
    editor.first();
    current = "new";
    paint();
  }
  shadow.addEventListener("click", (e) => {
    const button = e.target.closest("[data-draw-op]");
    if (!button || pending || loading || !canManage()) return;
    const op = button.dataset.drawOp;
    if (op === "toggle-draw") return void write(liveDraw.active ? "pause" : "resume", button);
    if (op === "toggle-month" || op === "toggle-wheel") {
      const activity = op.slice(7),
        item = activity === "month" ? month : wheel;
      if (item?.id) return void write("visibility", button, { activity, visible: !item.active });
      return;
    }
    if (op === "refresh") return void refresh();
    if (["wheel", "month"].includes(op))
      return show(op === "wheel" ? "reward-wheels" : "monthly-activities", { focus: true });
    if (op === "home") {
      current = "home";
      return void refresh(null);
    }
    if (op === "new" || op === "monitor") {
      current = op;
      paint();
      return;
    }
    if (op === "copy") return void copy();
    if (["publish", "pause", "resume"].includes(op)) return void write(op, button);
    const match = /^(ship|deliver)-(\d+)$/.exec(op);
    if (match) {
      const winner = state.result[Number(match[2])];
      if (winner) void write(match[1], button, { uid: winner.uid });
    }
  });
  shadow.addEventListener("change", (e) => {
    if (e.target.id === "drawRounds") void refresh(state.rounds[Number(e.target.value)].id);
  });
  shadow.addEventListener("input", (e) => {
    if (e.target.id === "drawMargin")
      shadow.querySelector("#drawImpact").textContent = e.target.value
        ? formatMoney(Number(e.target.value) - cost(state.cfg))
        : "";
  });
  return {
    mount(target) {
      const first = !host.isConnected;
      host.toggleAttribute("data-reduced", document.documentElement.dataset.motion === "reduced");
      target.replaceChildren(host);
      if (first) void refresh();
    },
    refresh,
    // A round that is being written lives only here: closing the page would lose it.
    get draft() {
      return touched;
    },
  };
}
