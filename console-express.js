import { arabicError } from "./console-errors.js";
import { createLeaveGuard, working } from "./console-feedback.js";
import { renderSettings } from "./console-express-settings.js";
import { escapeHTML as E, money as M, longDateTime, dayKey, counted, percent } from "./console-model.js";
import { matches as answers } from "./console-search.js";

const phases = {
  regular: "عادي",
  offered: "بانتظار الكابتن",
  accepted: "قيد التجهيز",
  moving: "قيد التوصيل",
  late: "فات الموعد",
  review: "تعذّر الاستعجال",
  completed: "مسلّم",
  cancelled: "ملغى",
  returned: "مرتجع",
};
const approval = {
  pending: "تأكيد اختياري",
  resolved: "تم حل الاعتراض",
  unknown: "لم يطلب",
  recipient: "تصحيح رقم المستلم",
  dispute: "اعتراض",
  confirmed: "تأكيد المنتجات والمبلغ",
};
function disputeLines(d) {
  const reasons = {
    wrong: "طلب منتجًا مختلفًا",
    unrequested: "لم يطلبه",
    quantity: "الكمية مختلفة",
  };
  return [
    "اعتراض الزبون · التنفيذ والتحصيل موقوفان للمراجعة",
    ...(d.agreed == null
      ? []
      : [
          "المعروض " + M(d.shown) + " · المتفق عليه بحسب الزبون " + M(d.agreed),
          "المعروض " +
            (d.difference > 0 ? "أعلى" : "أقل") +
            " بمقدار " +
            M(Math.abs(d.difference)),
        ]),
    ...d.issues.map((i) => i.name + " × " + i.qty + " · " + reasons[i.reason]),
    ...(d.note ? ["ملاحظة الزبون «" + d.note + "»"] : []),
  ];
}
const messages = {
  queued: "في الانتظار",
  accepted: "قبله المزوّد",
  sending: "جارٍ الإرسال",
  failed: "فشل",
  uncertain: "يحتاج مطابقة",
  skipped: "تجاوزه تحديث",
  delivered: "وصل",
};
const events = {
  registered: "تسجيل الطلب",
  seller_whatsapp_draft: "تجهيز رابط واتساب من صاحبة الطلب · لا يثبت الإرسال",
  whatsapp_draft: "تجهيز رابط واتساب من الكابتن · لا يثبت الإرسال",
  declined: "اعتذار",
  offered: "عرض على كابتن",
  accepted: "قبول الكابتن",
  arrival: "إثبات وصول",
  departed: "الانطلاق",
  price: "تحديث السعر",
  rating: "التسليم",
  rated: "التقييم",
  cancelled: "إلغاء",
  reminder: "تذكير",
  ack: "متابعة الكابتن",
  nearby: "الكابتن قريب",
  door: "رمز الاستلام",
  upgrade: "ترقية الزبون",
  verified: "تحقق الاستلام",
  located: "مشاركة الموقع",
  unlocated: "إيقاف مشاركة الموقع",
  opened: "فتح الرابط",
  override: "تذكير استثنائي",
  help_admin: "تصعيد للإدارة",
  help_supervisor: "تصعيد للمشرفة",
  resolve: "معالجة بلاغ",
  rotate: "تجديد طلب الرمز",
  receipt_correct: "تأكيد الاستلام",
  receipt_missing: "بلاغ عدم استلام",
  receipt_different: "اختلاف الفاتورة",
  ready_now: "جاهز الآن",
  ready_hour: "بعد ساعة",
  ready_schedule: "موعد مقترح",
  ready_call: "طلب اتصال",
  ready_waiting: "بانتظار الكابتن",
  ready_later: "يحتاج وقتًا إضافيًا",
  ...approval,
};
const date = longDateTime, localDay = dayKey;
const toggle = (name, label, on, value = "on") =>
  `<label class="ex-option"><input type="checkbox" name="${name}" value="${E(value)}" ${on ? "checked" : ""}>${E(label)}</label>`;
const option = (id, label, selected) =>
  `<option value="${E(id)}" ${selected ? "selected" : ""}>${E(label)}</option>`;
/** `confirm` and `ask` are the console's own window (console-feedback.js): they answer later, so every call is awaited
    before anything is sent.
    `task`: the window opens on the orders to follow, filtered by it.
    `live` are the console's live sections (console-live-view.js): while the orders are in view they change by themselves. */
export function expressPanel(backend, data, { confirm, ask, live = null, leaveGuard = createLeaveGuard(confirm), task = "" }) {
  const dialog = document.createElement("dialog");
  dialog.className = "ex-dialog";
  dialog.setAttribute("aria-label", "التوصيل السريع وتأكيد الطلبات");
  document.body.append(dialog);
  let dirty = false,
    writing = false;
  const unguard = leaveGuard.add("express", { scope: "express", dirty: () => dirty, discard() { dirty = false; }, about: () => names.has(area) && `منطقة «${names.get(area)}»` });
  const canLeave = () => leaveGuard.ask("express");
  const leave = leaveGuard.window(dialog, { scope: "express", busy: () => writing });
  dialog.addEventListener("close", () => { unguard(); dialog.remove(); live?.express(null); }, { once: true });
  const areas = data.areas.filter(
    (a) => a.active !== false && a.fulfillment_mode !== "shipping",
  );
  const names = new Map(areas.map((a) => [a.id, a.name]));
  let snapshot,
    area = "",
    tab = "settings",
    busy = false,
    filter = "",
    captain = "",
    day = "",
    startTask = task;
  let params = {},
    reportVersion = 0;
  /** `asked`: the action comes from an open question, which writes the failure inside and keeps what was typed. */
  async function report(body, action = "read", extra = {}, asked = false) {
    const version = ++reportVersion;
    body.setAttribute("aria-busy", "true");
    const error = dialog.querySelector("[role=alert]");
    error.textContent = "";
    try {
      const data = await backend.rpc("express_report", {
        p_action: action,
        p_data: { ...params, area: area || null, ...extra },
      });
      if (version !== reportVersion || !body.isConnected) return;
      params = { from: data.from, to: data.to, day: data.day };
      const reasons = {
        postponed: "تأجيل الزبون",
        stock: "نقص مخزون",
        receipt: "بلاغ استلام",
        unconfirmed: "انتظار التأكيد",
        dispute: "اعتراض",
        no_answer: "لم يرد",
        closed: "مغلق",
        cancelled: "ملغى",
        returned: "مرتجع",
        open: "قيد التنفيذ",
        expired: "انتهت المهلة",
        fallback: "تحوّل للعادي",
        late: "تسليم بيوم آخر",
      };
      const plan = data.plan || {
        enabled: false,
        tiers: [
          { min: 40, rate: 5 },
          { min: 60, rate: 10 },
          { min: 80, rate: 15 },
        ],
      };
      const cards = data.rows
        .map(
          (r) => `<details ${r.grp === 7 ? "open" : ""}>
       <summary>${E([names.get(r.area) || "الإجمالي", r.grp === 1 ? "كابتن · " + (r.name || "دون إسناد") : r.grp === 2 ? "بيع · " + (r.name || "بيع مباشر") : ""].filter(Boolean).join(" · "))} · ${counted(r.n, "طلب")} · يوم الطلب ${percent(r.same_day, r.eligible)}</summary>
       <div class="ex-grid ex-metrics"><b>فتح الصفحة ${percent((r.opened / r.n) * 100)}</b><b>التأكيد ${percent((r.confirmed / r.n) * 100)}</b>
       <b>متوسط التأكيد ${r.minutes ?? "—"} د</b><b>اعتراضات المبلغ ${r.prices} · المنتجات ${r.products}</b>
       <b>سُلّمت بعد حل الاعتراض ${r.rescued}</b><b>تسليم اليوم نفسه ${r.same_day} من ${r.eligible}</b>
       <b>طلب Express ${r.demand}</b><b>السريع ضمن الموعد ${percent((r.on_time / r.fast_count) * 100)}</b></div></details>`,
        )
        .join("");
      const rewards = (data.rewards || [])
        .map((r) => {
          const s = r.score;
          return `<article class="ex-reward"><strong>${E(r.name)} · ${M(s.amount)}</strong>
        <p>سُلّم ${s.delivered} من ${s.n} · ${percent((s.delivered / s.n) * 100)} · الأجور ${M(s.fees)} · شريحة ${s.rate}%</p>
        ${s.overlap_cycle ? "مستثنى لوجود دورة حوافز شهرية" : r.paid ? "مدفوع · " + E(r.reference) + " · " + date(r.paid) : s.amount > 0 && data.day < data.today ? `<button data-award="${r.captain}">${r.approved ? "توثيق صرف خارجي" : "مراجعة واعتماد"}</button>` : "لا صرف متاح"}</article>`;
        })
        .join("");
      body.innerHTML = `<h3>مؤشرات التوصيل حسب تاريخ تسجيل الطلب</h3>
      <form class="ex-toolbar" id="ex-period"><label>من<input type="date" name="from" required value="${data.from}"></label>
      <label>حتى<input type="date" name="to" required max="${data.today}" value="${data.to}"></label><button>تطبيق</button></form>
      <p>المقارنة ضمن المنطقة. نستثني التأجيل والاعتراض المعلّق وعدم الرد والإلغاء والمرتجع ونقص المخزون وبلاغات الاستلام المفتوحة من نسب التسليم. يشمل المقام الطلبات المفتوحة المؤهلة.</p>
      ${cards}
      <details><summary>أسباب التأخير والاستبعاد حسب المنطقة</summary>${(data.reasons || []).map((r) => `<p>${E(names.get(r.area) || "—")} · ${reasons[r.reason] || "أخرى"} · ${r.n}</p>`).join("") || "لا أسباب مسجّلة"}</details>
      <h3>حافز اليوم نفسه · جميع المناطق</h3>
      <p>من الشركة على الأجرة الأساسية للعادي المسلّم يوم تسجيله. يُستبعد كل طلب سبق أن كان سريعًا وأيام دورة الحوافز الشهرية. لا يتغيّر حساب الزبون ولا العهدة. يوثّق المسؤول الصرف الفعلي بعد الاعتماد.</p>
      <label>يوم الاستحقاق بتوقيت دمشق<input id="ex-reward-day" type="date" value="${data.day}" max="${data.today}"></label>
      <div class="ex-grid">${rewards || "لا طلبات لهذا اليوم"}</div>
      <details><summary>شرائح المكافأة · ${plan.enabled ? "مفعّلة" : "متوقفة"} ${plan.effective ? "من " + plan.effective : ""}</summary>
       <form id="ex-plan">${toggle("enabled", "تفعيل من بداية الغد", plan.enabled)}
       ${plan.tiers
         .map(
           (
             t,
             i,
           ) => `<div class="ex-grid"><label>نسبة التسليم من %<input type="number" step=".01" required min=".01" max="100" name="min${i}" value="${t.min}"></label>
       <label>حافز الأجرة %<input type="number" step=".01" required min="0" max="100" name="rate${i}" value="${t.rate}"></label></div>`,
         )
         .join("")}
       <button class="ex-primary">حفظ سياسة الغد</button></form></details>`;
      body.querySelector("#ex-period").onsubmit = (e) => {
        e.preventDefault();
        void report(body, "read", Object.fromEntries(new FormData(e.target)));
      };
      body.querySelector("#ex-reward-day").onchange = (e) =>
        void report(body, "read", { day: e.target.value });
      body.querySelector("#ex-plan").onsubmit = async (e) => {
        e.preventDefault();
        const form = new FormData(e.target);
        const tiers = plan.tiers.map((_, i) => ({
          min: Number(form.get("min" + i)),
          rate: Number(form.get("rate" + i)),
        }));
        const enabled = form.has("enabled");
        if (await confirm("اعتماد سياسة الحافز؟",
          enabled ? "تسري الشرائح على جميع المناطق بدءًا من الغد." : "يكون الحافز متوقفًا في جميع المناطق بدءًا من الغد، وتُحفظ الشرائح.",
          "اعتماد السياسة"))
          void report(body, "plan", { tiers, enabled });
      };
      body.querySelectorAll("[data-award]").forEach(
        (b) =>
          (b.onclick = async () => {
            const r = data.rewards.find(
              (row) => row.captain === b.dataset.award,
            );
            const what = M(r.score.amount) + " للكابتن " + r.name + " عن يوم " + data.day;
            const award = { reference: null, amount: r.score.amount, captain: r.captain };
            if (r.approved)
              void ask({
                title: "توثيق صرف الحافز؟",
                description: "يُسجَّل صرف " + what + ".",
                label: "توثيق الصرف",
                fields: [{
                  name: "reference",
                  label: "مرجع الصرف",
                  required: true,
                  maxlength: 100,
                  hint: "رقم الإيصال أو الحوالة. لا يتكرر المرجع بين صرفين.",
                  problem: "المطلوب مرجع الصرف أولًا.",
                  check: (v) => (v.length < 4 ? "المطلوب 4 أحرف أو أكثر." : ""),
                }],
                busy: "جارٍ التوثيق…",
                failure: "تعذّر توثيق الصرف. قد يكون المرجع مستعملًا في صرف آخر.",
                run: ({ reference }) => report(body, "paid", { ...award, reference }, true),
              });
            else if (await confirm("اعتماد الحافز؟", "يُعتمد " + what + ".", "اعتماد")) void report(body, "approve", award);
          }),
      );
      if (action !== "read") error.textContent = "تم الحفظ";
    } catch (e) {
      if (asked) throw e;
      error.textContent = arabicError(e, "تعذّر تحميل التقرير");
    } finally {
      if (version === reportVersion) body.removeAttribute("aria-busy");
    }
  }

  function shell() {
    dirty = false;
    const editing = tab === "settings";
    const provinceNames = new Map(
      (data.provinces || []).map((p) => [p.id, p.name]),
    );
    const areaLabel = (a) =>
      [a.name, provinceNames.get(a.province_id)].filter(Boolean).join(" · ");
    dialog.innerHTML = `<header><h2>التوصيل السريع <bdi>Express</bdi></h2><button type="button" id="ex-close">إغلاق</button></header>
    <div class="ex-toolbar ex-tabs">
      <button id="ex-edit" aria-pressed="${editing}">إعدادات المنطقة</button>
      <button id="ex-watch" aria-pressed="${tab === "monitor"}">متابعة الطلبات</button>
      <button id="ex-follow" aria-pressed="${tab === "queue"}">بحاجة متابعة</button>
      <button id="ex-report" aria-pressed="${tab === "report"}">المؤشرات والحوافز</button>
    </div>
    <div class="ex-location">
      <label>منطقة التوصيل<select id="ex-area">${option("", editing ? (area ? "عرض قائمة المناطق" : "اختيار المنطقة") : "كل المناطق", !area)}${areas.map((a) => option(a.id, areaLabel(a), a.id === area)).join("")}</select></label>
      <button id="ex-update">تحديث</button>
      ${snapshot && (!editing || !area) ? `<button id="ex-pause" class="${snapshot.paused ? "ex-paused" : ""}">${snapshot.paused ? "استئناف الاستقبال العام" : "إيقاف السريع في كل المناطق"}</button>` : ""}
    </div>
    <p role="alert"></p>${live?.above || ""}<div id="ex-body"></div>`;
    dialog.scrollTop = 0;
    live?.express(watching);
    const find = (s) => dialog.querySelector(s);
    const up = find(".live-new");
    if (up)
      up.onclick = () => {
        up.hidden = true;
        dialog.scrollTop = 0;
        find("#ex-body summary")?.focus({ preventScroll: true });
      };
    // Scrolled up by hand, what it speaks of is in view.
    dialog.onscroll = () => {
      const first = up && !up.hidden && find("#ex-body summary");
      if (first && first.getBoundingClientRect().top >= dialog.getBoundingClientRect().top) up.hidden = true;
    };
    find("#ex-close").onclick = () => void leave();
    const openTab = async (next) => {
      if (busy || tab === next || !(await canLeave())) return;
      if (!snapshot || next === "monitor" || next === "queue") {
        void request("read", {}, next);
      } else {
        tab = next;
        shell();
      }
    };
    find("#ex-watch").onclick = () => openTab("monitor");
    find("#ex-follow").onclick = () => openTab("queue");
    find("#ex-report").onclick = () => openTab("report");
    find("#ex-edit").onclick = () => openTab("settings");
    find("#ex-update").onclick = async () => {
      if (!busy && (await canLeave())) void request();
    };
    find("#ex-area").onchange = async (e) => {
      const selected = e.target.value;
      e.target.value = area;
      if (busy || !(await canLeave())) return;
      // The admin snapshot already includes every area's policy.
      if (editing && snapshot) {
        area = selected;
        captain = "";
        shell();
        const toggle = find('[name="enabled"]');
        (toggle || find("#ex-area")).focus({ preventScroll: true });
        if (toggle && dialog.clientHeight < 800)
          find(".ex-location").scrollIntoView({ block: "start" });
      } else void request("read", {}, tab, selected);
    };
    const body = find("#ex-body");
    if (!snapshot) {
      body.textContent = "جارٍ تحميل إعدادات التوصيل…";
      return;
    }
    const pause = find("#ex-pause");
    if (pause)
      pause.onclick = async () => {
        if (busy || !(await canLeave())) return;
        const resume = snapshot.paused;
        if (
          await (resume
            ? confirm("استئناف استقبال السريع؟", "تعود المناطق المفعّلة إلى استقبال الطلبات السريعة حسب أوقاتها.", "استئناف الاستقبال")
            : confirm("إيقاف السريع في كل المناطق؟", "لا يُستقبل طلب سريع جديد في أي منطقة. تستمر متابعة الطلبات الحالية.", "إيقاف السريع", "danger"))
        )
          void request(resume ? "resume" : "pause");
      };
    if (tab === "report") void report(body);
    else if (!editing) monitor(body);
    else if (!area) {
      const active = areas.filter(
        (a) => snapshot.policies[a.id]?.enabled,
      ).length;
      body.innerHTML = `<div class="ex-intro">
        <h3>${snapshot.paused ? "الاستقبال متوقّف في كل المناطق" : "المناطق المفعّلة · " + active + " من " + areas.length}</h3>
        <p>${areas.length ? "يلزم اختيار منطقة لضبط ساعات العمل وأجرة السريع. تبقى بقية المناطق كما هي." : "لا توجد مناطق توصيل فعّالة. يلزم إضافة منطقة من خريطة التوصيل أولًا."}</p>
        ${areas.length > 1 ? `<label>البحث باسم المنطقة أو المحافظة<input type="search" id="ex-search"></label>` : ""}
        <div class="ex-area-list"></div></div>`;
      const draw = () => {
        const q = find("#ex-search")?.value;
        const rows = areas.filter((a) => answers(q, areaLabel(a)));
        find(".ex-area-list").innerHTML =
          rows
            .slice(0, 12)
            .map((a) => {
              const policy = snapshot.policies[a.id];
              return `<button data-area="${E(a.id)}"><span>${E(areaLabel(a))}</span>
            <b class="${policy?.enabled ? "ex-on" : ""}">${policy?.enabled ? "مفعّل" : policy ? "متوقف" : "غير مضبوط"}</b></button>`;
            })
            .join("") +
          (rows.length > 12
            ? "<p>تظهر أول 12 منطقة. يمكن كتابة جزء من الاسم لتضييق البحث، أو الاختيار من القائمة الكاملة.</p>"
            : rows.length
              ? ""
              : "لا توجد منطقة مطابقة.");
      };
      if (find("#ex-search")) find("#ex-search").oninput = draw;
      find(".ex-area-list").onclick = (e) => {
        const selected = e.target.closest("[data-area]");
        if (!selected) return;
        const select = find("#ex-area");
        select.value = selected.dataset.area;
        select.dispatchEvent(new Event("change"));
      };
      draw();
    } else {
      renderSettings(body, {
        area: areas.find((a) => a.id === area),
        policy: snapshot.policies[area] || {},
        captains: data.captains,
        transport: snapshot.transport,
        paused: snapshot.paused,
        change: (value) => {
          dirty = value;
          find("[role=alert]").textContent = "";
        },
        save: (values) => request("save", values),
      });
    }
  }
  /* The orders in view, changed by themselves: only what changed is drawn again, so an order left open, a reason being
     chosen, a history being read and the place in the list stay as they are. One that leaves the list while it is open
     (`stay`) keeps its place and says so until it is closed or the list is refreshed; `left` holds, as last read, those
     the server no longer sends. */
  let drawn = "", drawnIds = [], stay = new Set();
  const left = new Map();
  const following = () => tab === "monitor" || tab === "queue";
  const watching = {
    open: () => dialog.open && following(),
    async refresh() {
      for (let i = 0; i < 40 && busy; i++) await new Promise((done) => setTimeout(done, 150));
      if (!watching.open() || busy) return;
      const before = snapshot, at = tab, where = area;
      const result = await backend.rpc("express_admin", {
        p_action: "read",
        p_data: { area: area || null, queue: tab === "queue" ? "active" : null },
      });
      // A read of the staff member's own that began meanwhile is the newer one.
      if (busy || snapshot !== before || at !== tab || where !== area || !dialog.open) return;
      snapshot = result;
      if (result.paused !== before.paused) return shell();
      const had = new Set(before.orders.map((o) => o.id)), body = dialog.querySelector("#ex-body"), edge = dialog.getBoundingClientRect().top;
      const rows = () => [...body.querySelectorAll("[data-ex-order]")];
      const now = new Set(result.orders.map((o) => o.id)), held = document.activeElement?.closest?.("[data-ex-order]")?.dataset.exOrder;
      stay = new Set(rows().filter((row) => row.open || row.dataset.exOrder === held).map((row) => row.dataset.exOrder));
      for (const o of before.orders) if (stay.has(o.id) && !now.has(o.id)) left.set(o.id, o);
      for (const id of left.keys()) if (now.has(id) || !stay.has(id)) left.delete(id);
      const seen = rows().filter((row) => row.getBoundingClientRect().bottom > edge);
      const kept = seen.find((row) => stay.has(row.dataset.exOrder)) || seen[0], top = kept?.getBoundingClientRect().top;
      monitor(body, true);
      if (kept?.isConnected && (dialog.scrollTop || stay.size)) dialog.scrollTop += kept.getBoundingClientRect().top - top;
      // The control in hand went with the actions that no longer apply.
      if (held && !body.contains(document.activeElement)) body.querySelector(`[data-ex-order="${CSS.escape(held)}"] summary`)?.focus({ preventScroll: true });
      const came = rows().filter((row) => result.orders.some((o) => o.id === row.dataset.exOrder && !had.has(o.id)));
      live.tint(came);
      if (came.length) live.say(live.label("orders", "new", came.length));
      if (came.some((row) => row.getBoundingClientRect().bottom < edge)) {
        const up = dialog.querySelector(".live-new");
        up.hidden = false;
        up.querySelector(".live-new-text").textContent = live.label("orders", "new", came.length);
      }
    },
    paint(state, online) {
      const header = dialog.querySelector("header"), html = following() ? live.stateMark(state, online) : "";
      if (header.querySelector(".live-state")?.outerHTML === html) return;
      header.querySelector(".live-state")?.remove();
      if (html) header.querySelector("h2").insertAdjacentHTML("afterend", html);
    },
  };
  function monitor(body, quiet = false) {
    if (!quiet) {
      stay.clear();
      left.clear();
    }
    const list = snapshot.orders.filter(
      (o) =>
        (!area || o.area_id === area) &&
        (!captain || o.captain === captain) &&
        (!day || localDay(o.created) === day),
    );
    const urgent = list.filter((o) => o.extra > 0),
      same = list.filter(
        (o) =>
          o.delivered_at && localDay(o.created) === localDay(o.delivered_at),
      ).length;
    const risk = (o) =>
      o.response?.risk ??
      (["offered", "accepted", "moving"].includes(o.phase) &&
        Date.parse(
          o.phase === "offered"
            ? o.offered_until
            : o.phase === "accepted"
              ? o.start_by
              : o.due,
        ) -
          Date.now() <
          1800000);
    const tasks = {
      waiting: "بحاجة لمتابعة",
      risk: "قرب انتهاء المهلة",
      issue: "اعتراض",
      receipt: "بلاغ استلام",
      call: "طلب اتصال",
      ready: "جاهز الآن",
      later: "تأجيل أو موعد",
      unopened: "تذكير",
      opened: "فتح بلا تأكيد",
    };
    // What waits for the administration, whichever of the four it is: the count of the home page (admin_waiting_work).
    const waits = ["risk", "issue", "receipt", "call"];
    const matches = (o, key) => {
      const r = o.response || {};
      if (key === "waiting") return waits.some((one) => matches(o, one));
      return {
        risk: risk(o),
        issue:
          ["dispute", "unknown"].includes(o.approval) || o.phase === "review",
        receipt: ["missing", "different"].includes(o.receipt) && !o.reviewed,
        call: r.readiness === "call" && !r.ready_seen,
        ready:
          ["now", "waiting"].includes(r.readiness) ||
          Date.parse(r.ready_at) <= Date.now(),
        later:
          ["hour", "schedule", "later"].includes(r.readiness) &&
          !(Date.parse(r.ready_at) <= Date.now()),
        unopened: o.approval === "pending" && !r.first_opened && !o.decision_at,
        opened: o.approval === "pending" && !!r.first_opened && !o.decision_at,
      }[key];
    };
    const filtered = list.filter(
      (o) =>
        !filter ||
        [o.phase, o.approval, o.message].includes(filter) ||
        matches(o, filter),
    );
    // The open ones that left stand where they stood: after the nearest order that was above them and is still here.
    const rows = [...filtered], out = new Set();
    for (const id of drawnIds.filter((id) => stay.has(id) && !filtered.some((o) => o.id === id))) {
      const o = left.get(id) || snapshot.orders.find((x) => x.id === id);
      if (!o) continue;
      let at = -1;
      for (let i = drawnIds.indexOf(id) - 1; i >= 0 && at < 0; i--) at = rows.findIndex((x) => x.id === drawnIds[i]);
      rows.splice(at + 1, 0, o);
      out.add(id);
    }
    drawnIds = rows.map((o) => o.id);
    const acts = (o) => !left.has(o.id);
    const rate = (v, n) => percent((v / n) * 100, { max: 0 });
    const accepted = urgent.filter((o) => o.accepted);
    const html = `<p>${tab === "queue" ? "الطلبات المفتوحة وبلاغات التسليم" : "آخر 250 طلبًا مشمولًا"} · الأوقات بتوقيت دمشق</p>
   <div class="ex-toolbar"><label>حالة الطلب<select id="ex-filter">${Object.entries(
     {
       "": "الكل",
       ...Object.fromEntries(
         Object.entries(tasks).map(([k, t]) => [
           k,
           t + " · " + list.filter((o) => matches(o, k)).length,
         ]),
       ),
       ...phases,
       ...approval,
       failed: "فشل الإرسال",
       uncertain: "رسالة تحتاج مراجعة",
     },
   )
     .map(([v, l]) => option(v, l, v === filter))
     .join("")}</select></label>
   <label>الكابتن<select id="ex-captain">${option("", "الكل", !captain)}${[...new Set(snapshot.orders.map((o) => o.captain).filter(Boolean))].map((n) => option(n, n, n === captain)).join("")}</select></label>
   <label>تاريخ التسجيل<input type="date" id="ex-day" value="${E(day)}"></label></div>
   <div class="ex-grid ex-metrics"><b>تسليم يوم الطلب · ${same} / ${list.length} · ${rate(same, list.length)}</b>
    <b>Express · ${urgent.length} · ضمن المهلة ${rate(urgent.filter((o) => o.applied && o.phase === "completed").length, urgent.length)}</b>
    <b>متوسط القبول · ${accepted.length ? Math.round(accepted.reduce((s, o) => s + Date.parse(o.accepted) - Date.parse(o.created), 0) / 60000 / accepted.length) + " دقيقة" : "—"}</b>
    <b>المستحق الإضافي · ${M(urgent.reduce((s, o) => s + (o.applied && o.phase === "completed" ? Number(o.extra) : 0), 0))}</b></div>
   ${
     rows
       .map(
         (
           o,
         ) => `<details class="ex-order${out.has(o.id) ? " live-gone" : ""}" data-ex-order="${E(o.id)}"><summary>${out.has(o.id) ? '<span class="ex-left">خرج من القائمة</span> ' : ""}#${o.order_no} · ${E(names.get(o.area_id) || "")} · ${E(o.captain || "")} · ${phases[o.phase]} · ${M(o.total)}${o.dispute ? " · اعتراض زبون" : ""} ${acts(o) && risk(o) ? " · راقب المهلة" : ""}</summary>
    <p>${approval[o.approval]} · ${date(o.decision_at)} · نسخة ${o.revision} · ${messages[o.message] || "لا رسالة"}</p>
    ${
      o.dispute
        ? '<div class="ex-claim">' +
          disputeLines(o.dispute)
            .map((line) => "<p>" + E(line) + "</p>")
            .join("") +
          "</div>"
        : ""
    }
    <p>التسجيل ${date(o.created)} · القبول ${date(o.accepted)} · الانطلاق ${date(o.departed)} · الوصول ${date(o.arrived)} · الموعد ${date(o.due)}</p>
    <p>الفرق ${M(o.extra)} · ${o.payer === "profit" ? "من الربح" : o.payer === "customer" ? "من الزبون" : "عادي"} · ${o.applied ? "محتسب" : "غير محتسب"}</p>
    ${o.escalated && o.approval === "pending" ? "<p>انتهت مهلة رد الزبون</p>" : ""}
    ${acts(o) && o.phase === "regular" && !o.messaging && o.required && o.approval === "pending" ? `<button data-phone="${o.id}">توثيق تأكيد هاتفي · ${M(o.total)}</button>` : ""}
    ${o.response?.readiness ? `<p>${events["ready_" + o.response.readiness]} · ${date(o.response.ready_at)}</p>` : ""}
    ${o.assistance ? `<p>${events["help_" + o.assistance]}</p>` : ""}
    ${o.cover ? `<p>تغطية من الربح ${M(o.cover)}</p>` : ""}
    ${o.receipt ? `<p>${events["receipt_" + o.receipt]} ${o.reported != null ? M(o.reported) : ""} ${o.reviewed ? "· تمت المراجعة" : ""}</p>` : ""}
    ${acts(o) && matches(o, "receipt") ? `<button data-resolve="${o.id}">توثيق نتيجة المراجعة</button>` : ""}
    ${acts(o) && o.response?.door && ["moving", "late", "regular"].includes(o.phase) ? `<button data-rotate="${o.id}">السماح بطلب رمز جديد</button>` : ""}
    <button data-log="${o.id}">السجل والمراسلات</button>
    ${acts(o) && o.phase === "review" && o.approval !== "unknown" ? `<button data-ordinary="${o.id}">عرض العادي لتأكيد جديد</button>` : ""}
    ${acts(o) && o.response?.can_settle ? `<div class="ex-settle"><label>سبب حل الاعتراض<select aria-describedby="ex-settle-${o.id}"><option value="">اختيار سبب الحل</option><option value="clarified">توضيح سوء فهم</option><option value="price">تصحيح السعر</option><option value="items">تصحيح المنتجات أو الكميات</option><option value="both">تصحيح المنتجات والسعر</option><option value="mistake">اعتراض بالخطأ</option><option value="other">حل آخر بالاتفاق مع الزبون</option></select></label>
        <p class="ex-settle-error" id="ex-settle-${o.id}"></p>
        <p class="ex-settle-note">هذا الإجراء لا يغيّر الفاتورة.</p>
        <button class="ex-primary" data-settle="${o.id}">تم حل الاعتراض</button></div>` : ""}
    ${acts(o) && o.approval === "dispute" && ["regular", "offered", "accepted", "moving", "late"].includes(o.phase) ? `<button data-confirm="${o.id}">إعادة طلب التأكيد</button>` : ""}
    <div role="status"></div></details>`,
       )
       .join("") || "<p>لا طلبات مطابقة</p>"
   }`;
    if (!quiet || !live.patch(body, drawn, html)) body.innerHTML = html;
    else {
      // The lists of choices may have changed under the ones made.
      body.querySelector("#ex-filter").value = filter;
      if (snapshot.orders.some((o) => o.captain === captain)) body.querySelector("#ex-captain").value = captain;
    }
    drawn = html;
    body.querySelector("#ex-filter").onchange = (e) => {
      filter = e.target.value;
      monitor(body);
    };
    body.querySelector("#ex-captain").onchange = (e) => {
      captain = e.target.value;
      monitor(body);
    };
    body.querySelector("#ex-day").onchange = (e) => {
      day = e.target.value;
      monitor(body);
    };
    body.onclick = async (e) => {
      const d = e.target.dataset;
      if (d.rotate) {
        const row = list.find((o) => o.id === d.rotate);
        if (row && await confirm("إبطال الرمز الحالي؟",
          "يتوقف رمز الطلب #" + row.order_no + " الحالي، ويستطيع الكابتن طلب رمز جديد.",
          "إبطال الرمز", "danger"))
          request("rotate", { order: d.rotate });
      } else if (d.resolve) {
        const row = list.find((o) => o.id === d.resolve);
        if (!row) return;
        const done = await ask({
          title: "توثيق نتيجة المراجعة؟",
          description: "بلاغ الاستلام على الطلب #" + row.order_no + "، إجماليه " + M(row.total) + (row.reported != null ? "، والمبلغ المبلّغ عنه " + M(row.reported) : "") + ". لا يُحسم أي مبلغ تلقائيًا.",
          label: "توثيق النتيجة",
          fields: [{
            name: "note",
            type: "textarea",
            label: "نتيجة المراجعة",
            required: true,
            maxlength: 240,
            problem: "المطلوب نتيجة المراجعة أولًا.",
            check: (v) => (v.length < 4 ? "المطلوب 4 أحرف أو أكثر." : ""),
          }],
          failure: "تعذّر توثيق النتيجة. يمكن إعادة المحاولة.",
          run: ({ note }) => request("resolve", { order: row.id, note }, tab, area, true),
        });
        if (done) dialog.querySelector("[role=alert]").scrollIntoView({ block: "nearest" });
      } else if (d.settle) {
        const row = list.find((o) => o.id === d.settle);
        const box = e.target.closest(".ex-settle"), select = box.querySelector("select"), error = box.querySelector(".ex-settle-error");
        const reason = select.value;
        // Said beside the reason, where the eye and the focus already are, not at the top of the dialog.
        if (!reason) {
          error.textContent = "يلزم اختيار سبب الحل أولًا";
          select.setAttribute("aria-invalid", "true");
          select.focus();
          select.addEventListener("change", () => { error.textContent = ""; select.removeAttribute("aria-invalid"); }, { once: true });
          return;
        }
        if (row?.response?.can_settle && await confirm("تأكيد حل الاعتراض",
          "هل تم التواصل مع الزبون والاتفاق على المنتجات والإجمالي " + M(row.total) + "؟ هذا الإجراء لا يغيّر الفاتورة، ويُسجَّل باسمك.",
          "تم حل الاعتراض"))
          request("settle", {order: row.id, revision: row.revision, reason, total: row.total});
      } else if (d.phone) {
        const row = list.find((o) => o.id === d.phone);
        if (
          row &&
          (await confirm(
            "توثيق تأكيد الزبون هاتفيًا؟",
            "تأكيد زبون الطلب #" + row.order_no + " المنتجات والكميات والإجمالي " + M(row.total) + " شاملًا التوصيل. يُسجَّل التأكيد باسمك.",
            "توثيق التأكيد",
          ))
        )
          request("phone", {
            order: row.id,
            revision: row.revision,
            amount: row.total,
            products_confirmed: true,
            amount_confirmed: true,
          });
      } else if (d.log) {
        const target = e.target.parentElement.querySelector("[role=status]");
        try {
          const r = await backend.rpc("express_admin", {
            p_action: "history",
            p_data: { order: d.log },
          });
          target.innerText = [
            ...(r.events || []).map(
              (x) =>
                date(x.at_time) +
                " · " +
                (events[x.event] || x.event) +
                " " +
                (x.event === "dispute" && x.detail?.issues
                  ? disputeLines(x.detail).join(" · ")
                  : x.event === "confirmed" && x.detail?.products
                    ? x.detail.products
                        .map((p) => p.name + " × " + p.qty)
                        .join("، ") +
                      " · " +
                      M(x.detail.amount)
                    : JSON.stringify(x.detail)),
            ),
            ...(r.messages || []).map(
              (m) =>
                date(m.created) +
                " · " +
                (events[m.event] || m.event) +
                " · " +
                messages[m.state],
            ),
            r.evidence?.note,
          ].join("\n");
        } catch {
          target.textContent = "تعذّر جلب السجل";
        }
      } else if (d.confirm || d.ordinary)
        request(d.confirm ? "reconfirm" : "ordinary", {
          order: d.confirm || d.ordinary,
        });
    };
  }
  let pressed = null;
  dialog.addEventListener("click", (e) => { pressed = e.target.closest("button"); }, true);
  async function request(
    action = "read",
    payload = {},
    nextTab = tab,
    nextArea = area,
    asked = false,
  ) {
    if (busy) {
      if (asked) throw Error("يمكن إعادة المحاولة بعد اكتمال العملية الجارية.");
      return;
    }
    busy = true;
    writing = action !== "read";
    // Its own window, when one asked, says that it works; otherwise the button pressed here does.
    const free = working(writing && !asked && action !== "save" && pressed?.isConnected ? pressed : null, "جارٍ التنفيذ…");
    dialog.setAttribute("aria-busy", "true");
    const body = dialog.querySelector("#ex-body");
    const error = dialog.querySelector("[role=alert]");
    const saving = action === "save";
    const submit = body.querySelector(".ex-save [type=submit]");
    const label = submit?.textContent;
    if (saving) submit.textContent = "جارٍ الحفظ…";
    body.inert = true;
    lockNavigation(true);
    function lockNavigation(locked) {
      for (const control of dialog.querySelectorAll(".ex-tabs,.ex-location"))
        control.inert = locked;
    }
    error.textContent = "";
    try {
      if (action === "settle") {
        await backend.rpc("express_staff", {p_order: payload.order, p_revision: payload.revision,
          p_action: action, p_data: {reason: payload.reason, contacted: true, total: payload.total}});
      }
      const result = await backend.rpc("express_admin", {
        p_action: action === "settle" ? "read" : action,
        p_data: {
          area: nextArea || null,
          ...payload,
          queue: nextTab === "queue" ? "active" : null,
        },
      });
      if (!dialog.open) return;
      snapshot = result;
      if (nextTab !== tab) filter = startTask;
      startTask = "";
      if (nextArea !== area) captain = "";
      area = nextArea;
      tab = nextTab;
      shell();
      if (action !== "read") {
        const confirmation = {
          settle: "تم حل الاعتراض",
          save: "حُفظت إعدادات " + names.get(area),
          pause: "توقّف استقبال السريع في كل المناطق.",
          resume: "استؤنف الاستقبال حسب إعدادات المناطق.",
        };
        const notice = dialog.querySelector("[role=alert]");
        notice.textContent = confirmation[action] || "تم الحفظ";
        // The settled row leaves the list with its button: the focus goes to the result, not to the page's start.
        if (action === "settle") {
          notice.tabIndex = -1;
          notice.focus();
          notice.scrollIntoView({ block: "nearest" });
        }
      }
    } catch (e) {
      if (asked) throw e;
      if (!snapshot) body.textContent = "يمكن الضغط على «تحديث» لإعادة المحاولة.";
      error.textContent =
        e.message ||
        (saving
          ? "تعذّر حفظ الإعدادات. بقيت تعديلاتك في النموذج."
          : "تعذّر تحميل البيانات. يمكن إعادة المحاولة.");
      error.scrollIntoView({ block: "nearest" });
    } finally {
      if (saving) submit.textContent = label;
      free();
      body.inert = false;
      lockNavigation(false);
      busy = false;
      writing = false;
      dialog.removeAttribute("aria-busy");
    }
  }
  shell();
  dialog.showModal();
  request("read", {}, task ? "queue" : tab);
}
