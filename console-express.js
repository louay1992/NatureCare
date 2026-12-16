import { escapeHTML as E, money as M } from "./console-model.js";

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
  pending: "بانتظار التأكيد",
  unknown: "لم يطلب",
  dispute: "اعتراض",
  confirmed: "أكّد المنتجات والمبلغ",
};
function disputeLines(d) {
  const reasons = {
    wrong: "طلب منتجاً مختلفاً",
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
  ready_later: "يحتاج وقتاً إضافياً",
  ...approval,
};
const weekdays = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];
const policyNumbers = {
  alert_minutes: ["بداية التنبيه بالدقائق المتبقية", 30],
  urgent_minutes: ["التنبيه العاجل بالدقائق المتبقية", 10],
  reply: ["قبول الكابتن بالدقائق", 10],
  depart: ["الانطلاق من التسجيل بالدقائق", 30],
  duration: ["التسليم من التسجيل بالدقائق", 180],
  factor: ["مضاعف الأجرة", 2],
  capacity: ["السعة لكل كابتن", 1],
  customer_wait: ["رد الزبون بالدقائق", 20],
  cooldown: ["مهلة منع تكرار التواصل بالدقائق", 5],
  reminder: ["التذكير بالدقائق", 5],
};
const date = (value) =>
  value
    ? new Date(value).toLocaleString("ar-SY", {
        timeZone: "Asia/Damascus",
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const localDay = (value) =>
  new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Damascus" });
const time = (n) =>
  [Math.floor(n / 60), n % 60].map((i) => String(i).padStart(2, "0")).join(":");
const toggle = (name, label, on, value = "on") =>
  `<label class="ex-option"><input type="checkbox" name="${name}" value="${E(value)}" ${on ? "checked" : ""}>${E(label)}</label>`;
const option = (id, label, selected) =>
  `<option value="${E(id)}" ${selected ? "selected" : ""}>${E(label)}</option>`;
export function expressPanel(backend, data) {
  const dialog = document.createElement("dialog");
  dialog.className = "ex-dialog";
  dialog.setAttribute("aria-label", "التوصيل وتأكيد الطلبات");
  document.body.append(dialog);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  const areas = data.areas.filter(
    (a) => a.active !== false && a.fulfillment_mode !== "shipping",
  );
  const names = new Map(areas.map((a) => [a.id, a.name]));
  let snapshot,
    area = "",
    tab = "monitor",
    busy = false,
    filter = "",
    captain = "",
    day = "";
  let params = {},
    reportVersion = 0;
  async function report(body, action = "read", extra = {}) {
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
      const percent = (n, d) =>
        d ? Math.round((1000 * n) / d) / 10 + "٪" : "—";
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
       <summary>${E([names.get(r.area) || "الإجمالي", r.grp === 1 ? "كابتن · " + (r.name || "دون إسناد") : r.grp === 2 ? "بيع · " + (r.name || "بيع مباشر") : ""].filter(Boolean).join(" · "))} · ${r.n} طلب · يوم الطلب ${percent(r.same_day, r.eligible)}</summary>
       <div class="ex-grid ex-metrics"><b>فتح الصفحة ${percent(r.opened, r.n)}</b><b>التأكيد ${percent(r.confirmed, r.n)}</b>
       <b>متوسط التأكيد ${r.minutes ?? "—"} د</b><b>اعتراضات المبلغ ${r.prices} · المنتجات ${r.products}</b>
       <b>سُلّمت بعد حل الاعتراض ${r.rescued}</b><b>تسليم اليوم نفسه ${r.same_day} من ${r.eligible}</b>
       <b>طلب Express ${r.demand}</b><b>السريع ضمن الموعد ${percent(r.on_time, r.fast_count)}</b></div></details>`,
        )
        .join("");
      const rewards = (data.rewards || [])
        .map((r) => {
          const s = r.score;
          return `<article class="ex-reward"><strong>${E(r.name)} · ${M(s.amount)}</strong>
        <p>سُلّم ${s.delivered} من ${s.n} · ${percent(s.delivered, s.n)} · الأجور ${M(s.fees)} · شريحة ${s.rate}٪</p>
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
      <p>من الشركة على الأجرة الأساسية للعادي المسلّم يوم تسجيله. يُستبعد كل طلب سبق أن كان سريعاً وأيام دورة الحوافز الشهرية. لا يتغيّر حساب الزبون ولا العهدة. يوثّق المسؤول الصرف الفعلي بعد الاعتماد.</p>
      <label>يوم الاستحقاق بتوقيت دمشق<input id="ex-reward-day" type="date" value="${data.day}" max="${data.today}"></label>
      <div class="ex-grid">${rewards || "لا طلبات لهذا اليوم"}</div>
      <details><summary>شرائح المكافأة · ${plan.enabled ? "مفعّلة" : "متوقفة"} ${plan.effective ? "من " + plan.effective : ""}</summary>
       <form id="ex-plan">${toggle("enabled", "تفعيل من بداية الغد", plan.enabled)}
       ${plan.tiers
         .map(
           (
             t,
             i,
           ) => `<div class="ex-grid"><label>نسبة التسليم من ٪<input type="number" step=".01" required min=".01" max="100" name="min${i}" value="${t.min}"></label>
       <label>حافز الأجرة ٪<input type="number" step=".01" required min="0" max="100" name="rate${i}" value="${t.rate}"></label></div>`,
         )
         .join("")}
       <button class="ex-primary">حفظ سياسة الغد</button></form></details>`;
      body.querySelector("#ex-period").onsubmit = (e) => {
        e.preventDefault();
        void report(body, "read", Object.fromEntries(new FormData(e.target)));
      };
      body.querySelector("#ex-reward-day").onchange = (e) =>
        void report(body, "read", { day: e.target.value });
      body.querySelector("#ex-plan").onsubmit = (e) => {
        e.preventDefault();
        const form = new FormData(e.target);
        const tiers = plan.tiers.map((_, i) => ({
          min: Number(form.get("min" + i)),
          rate: Number(form.get("rate" + i)),
        }));
        if (confirm("اعتماد سياسة الحافز لجميع المناطق بدءاً من الغد؟"))
          void report(body, "plan", { tiers, enabled: form.has("enabled") });
      };
      body.querySelectorAll("[data-award]").forEach(
        (b) =>
          (b.onclick = () => {
            const r = data.rewards.find(
              (row) => row.captain === b.dataset.award,
            );
            const reference = r.approved
              ? prompt("أدخل مرجع الصرف الفعلي الفريد")?.trim()
              : null;
            if (r.approved && !reference) return;
            if (
              confirm(
                (r.approved ? "توثيق صرف " : "اعتماد ") +
                  M(r.score.amount) +
                  " للكابتن " +
                  r.name +
                  " عن يوم " +
                  data.day +
                  "؟",
              )
            )
              void report(body, r.approved ? "paid" : "approve", {
                reference,
                amount: r.score.amount,
                captain: r.captain,
              });
          }),
      );
      if (action !== "read") error.textContent = "تم الحفظ";
    } catch (e) {
      error.textContent = e.message || "تعذّر تحميل التقرير";
    } finally {
      if (version === reportVersion) body.removeAttribute("aria-busy");
    }
  }

  function shell() {
    dialog.innerHTML = `<header><h2>التوصيل وتأكيد الطلبات</h2><button type="button" id="ex-close">إغلاق</button></header>
   <div class="ex-toolbar"><button id="ex-watch" aria-pressed="${tab === "monitor"}">متابعة الطلبات</button><button id="ex-follow" aria-pressed="${tab === "queue"}">بحاجة متابعة</button><button id="ex-report" aria-pressed="${tab === "report"}">المؤشرات والحوافز</button><button id="ex-edit" aria-pressed="${tab === "settings"}">إعدادات Express والرسائل</button>
    <label>المنطقة<select id="ex-area">${option("", tab === "settings" ? "اختر المنطقة" : "كل المناطق", !area)}${areas.map((a) => option(a.id, a.name, a.id === area)).join("")}</select></label>
    <button id="ex-update">تحديث</button>${snapshot ? `<button id="ex-pause">${snapshot.paused ? "استئناف Express للمناطق المفعّلة" : "إيقاف استقبال Express في كل المناطق"}</button>` : ""}</div><p role="alert"></p><div id="ex-body"></div>`;
    const find = (s) => dialog.querySelector(s);
    find("#ex-close").onclick = () => dialog.close();
    find("#ex-watch").onclick = () => {
      tab = "monitor";
      filter = "";
      request();
    };
    find("#ex-follow").onclick = () => {
      tab = "queue";
      filter = "";
      request();
    };
    find("#ex-report").onclick = () => {
      tab = "report";
      shell();
    };
    find("#ex-edit").onclick = () => {
      tab = "settings";
      shell();
    };
    find("#ex-update").onclick = () => request();
    find("#ex-area").onchange = (e) => {
      area = e.target.value;
      captain = "";
      request();
    };
    if (!snapshot) return;
    find("#ex-pause").onclick = () => {
      if (
        window.confirm(
          snapshot.paused
            ? "استئناف الاستقبال حسب إعدادات المناطق؟"
            : "إيقاف الاستقبال في كل المناطق؟ تستمر متابعة الطلبات الحالية.",
        )
      )
        request(snapshot.paused ? "resume" : "pause");
    };
    const body = find("#ex-body");
    if (tab === "report") void report(body);
    else if (tab === "monitor" || tab === "queue") monitor(body);
    else settings(body);
  }
  function settings(body) {
    if (!area) {
      body.textContent =
        "اختر منطقة توصيل لتفعيلها. تبقى بقية المناطق على إعداداتها الحالية.";
      return;
    }
    const p = snapshot.policies[area] || {};
    const group = (key, label) =>
      `<details><summary>${label}</summary><div class="ex-grid">${data.captains
        .filter((c) => c.active !== false)
        .map((c) => toggle(key, c.name, p[key]?.includes(c.id), c.id))
        .join("")}</div></details>`;
    body.innerHTML = `<form><h3>التغطية والمهل · توقيت دمشق</h3>
   <div class="ex-grid">${toggle("enabled", "السماح باستقبال Express", p.enabled)}${toggle("upgrades", "عرض الترقية للزبون على حسابه", p.upgrades)}${toggle("rural", "ريف · حتى ٧٢ ساعة", p.rural)}
    <label>مهلة الطريق بعد الانطلاق بالدقائق (اختياري)<input type="number" min="1" name="travel" placeholder="حتى الموعد الأصلي" value="${p.travel ?? ""}"></label>
    <label>بداية الخدمة<input type="time" required name="starts" value="${time(p.starts ?? 540)}"></label>
    <label>آخر تسليم<input type="time" required name="closes" value="${time(p.closes ?? 1260)}"></label>
    ${Object.entries(policyNumbers)
      .map(
        ([k, [label, def]]) =>
          `<label>${label}<input type="number" name="${k}" min="${k === "cooldown" ? 0 : 1}" step="${k === "factor" ? ".01" : "1"}" required value="${Number(p[k] ?? def)}"></label>`,
      )
      .join("")}</div>
    <fieldset><legend>أيام استقبال الطلبات السريعة</legend><div class="ex-grid">${weekdays.map((name, i) => toggle("weekdays", name, !p.weekdays || p.weekdays.includes(i), String(i))).join("")}</div></fieldset>
    <p id="ex-window"></p>${group("backups", "الكباتن البدلاء المصرّح لهم")}${group("blocked", "منع كباتن من استقبال السريع هنا")}
    <h3>مركز التواصل الآلي</h3><p>${snapshot.transport ? "القناة مهيأة على الخادم" : "الإرسال مغلق حتى فحص قنوات راسل وتجهيز المرسل على الخادم"}</p>
    <fieldset ${snapshot.transport ? "" : "disabled"}><div class="ex-grid">
    ${toggle("messages", "تسجيل الطلب والانطلاق وتغيّر السعر والإلغاء", p.messages)}
    ${toggle("require_regular", "إلزام تأكيد المنتجات والإجمالي للعادي", p.require_regular)}${toggle("require_fast", "إلزام تأكيد المنتجات والإجمالي للسريع", p.require_fast)}
    ${toggle("pin_required", "رمز تسليم إلزامي عبر رسالة الشركة", p.pin_required)}${["accepted", "reminder", "rating", "nearby"].map((k) => toggle("events", events[k], p.events?.includes(k), k)).join("")}
    <label>إظهار التواصل<select name="contact">${Object.entries({
      none: "إخفاء",
      support: "خدمة العملاء",
      captain: "الكابتن أثناء التوصيل",
      both: "الاثنان",
    })
      .map(([v, l]) => option(v, l, p.contact === v))
      .join("")}</select></label>
    <label>رقم خدمة العملاء<input dir="ltr" type="tel" name="support" value="${E(p.support || "")}"></label></div></fieldset>
    <details><summary>معاينة رسالة الطلب</summary>سجّلنا طلبك رقم ١٢٥٨. المبلغ عند الاستلام ٥٬٤٠٠ ل.س شامل التوصيل. راجع المنتجات والكميات وأكّد الإجمالي من الرابط.</details>
    <button type="submit" class="ex-primary">حفظ إعدادات المنطقة</button></form>`;
    const form = body.querySelector("form");
    function values() {
      const fields = new FormData(form);
      const v = { area, updated: p.updated };
      v.weekdays = fields.getAll("weekdays").map(Number);
      v.travel = Number(fields.get("travel")) || null;
      for (const k of Object.keys(policyNumbers)) v[k] = Number(fields.get(k));
      for (const k of ["starts", "closes"]) {
        const [h, m] = String(fields.get(k)).split(":");
        v[k] = Number(h) * 60 + Number(m);
      }
      for (const k of ["events", "backups", "blocked"]) v[k] = fields.getAll(k);
      for (const k of [
        "enabled",
        "rural",
        "upgrades",
        "pin_required",
        "messages",
        "require_fast",
        "require_regular",
      ])
        v[k] = fields.has(k);
      return {
        ...v,
        contact: fields.get("contact") || "none",
        support: fields.get("support") || null,
      };
    }
    form.oninput = (event) => {
      if (event?.target?.name === "messages") {
        for (const key of ["require_regular", "require_fast"])
          form.elements.namedItem(key).checked = event.target.checked;
      }
      const v = values();
      const bad = !(
        (!v.pin_required || v.messages) &&
        v.weekdays.length &&
        v.urgent_minutes < v.alert_minutes &&
        v.factor > 1 &&
        v.factor <= 5 &&
        v.capacity <= 20 &&
        (!(v.require_regular || v.require_fast) || v.messages) &&
        (!v.require_fast || v.customer_wait < v.depart) &&
        v.reply < v.depart &&
        v.depart < v.duration &&
        v.starts + v.duration <= v.closes
      );
      body.querySelector("#ex-window").textContent = bad
        ? "تحقّق من الأيام وتسلسل المهل وسعة الكابتن والمضاعف وإعدادات التأكيد"
        : "آخر تسجيل اليوم " +
          time(v.closes - v.duration) +
          " · مهلة الطريق لا تمدّد الموعد الأصلي";
      form.querySelector("[type=submit]").disabled = bad;
    };
    form.oninput();
    form.onsubmit = (e) => {
      e.preventDefault();
      request("save", values());
    };
  }
  function monitor(body) {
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
      risk: "قرب انتهاء المهلة",
      issue: "اعتراض",
      receipt: "بلاغ استلام",
      call: "طلب اتصال",
      ready: "جاهز الآن",
      later: "تأجيل أو موعد",
      unopened: "تذكير",
      opened: "فتح بلا تأكيد",
    };
    const matches = (o, key) => {
      const r = o.response || {};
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
    const rate = (v, n) => (n ? Math.round((v / n) * 100) + "٪" : "—");
    const accepted = urgent.filter((o) => o.accepted);
    body.innerHTML = `<p>${tab === "queue" ? "الطلبات المفتوحة وبلاغات التسليم" : "آخر ٢٥٠ طلباً مشمولاً"} · الأوقات بتوقيت دمشق</p>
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
    <b>متوسط القبول · ${accepted.length ? Math.round(accepted.reduce((s, o) => s + Date.parse(o.accepted) - Date.parse(o.created), 0) / 60000 / accepted.length) + " د" : "—"}</b>
    <b>المستحق الإضافي · ${M(urgent.reduce((s, o) => s + (o.applied && o.phase === "completed" ? Number(o.extra) : 0), 0))}</b></div>
   ${
     filtered
       .map(
         (
           o,
         ) => `<details><summary>#${o.order_no} · ${E(names.get(o.area_id) || "")} · ${E(o.captain || "")} · ${phases[o.phase]} · ${M(o.total)}${o.dispute ? " · اعتراض زبون" : ""} ${risk(o) ? " · راقب المهلة" : ""}</summary>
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
    ${o.phase === "regular" && !o.messaging && o.required && o.approval === "pending" ? `<button data-phone="${o.id}">توثيق تأكيد هاتفي · ${M(o.total)}</button>` : ""}
    ${o.response?.readiness ? `<p>${events["ready_" + o.response.readiness]} · ${date(o.response.ready_at)}</p>` : ""}
    ${o.assistance ? `<p>${events["help_" + o.assistance]}</p>` : ""}
    ${o.cover ? `<p>تغطية من الربح ${M(o.cover)}</p>` : ""}
    ${o.receipt ? `<p>${events["receipt_" + o.receipt]} ${o.reported != null ? M(o.reported) : ""} ${o.reviewed ? "· تمت المراجعة" : ""}</p>` : ""}
    ${matches(o, "receipt") ? `<button data-resolve="${o.id}">توثيق نتيجة المراجعة</button>` : ""}
    ${o.response?.door && ["moving", "late", "regular"].includes(o.phase) ? `<button data-rotate="${o.id}">السماح بطلب رمز جديد</button>` : ""}
    <button data-log="${o.id}">السجل والمراسلات</button>
    ${o.phase === "review" && o.approval !== "unknown" ? `<button data-ordinary="${o.id}">عرض العادي لتأكيد جديد</button>` : ""}
    ${o.approval === "dispute" && ["regular", "offered", "accepted", "moving", "late"].includes(o.phase) ? `<button data-confirm="${o.id}">إعادة طلب التأكيد</button>` : ""}
    <div role="status"></div></details>`,
       )
       .join("") || "<p>لا طلبات مطابقة</p>"
   }`;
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
        if (confirm("إبطال الرمز الحالي وإتاحة طلب جديد للكابتن؟"))
          request("rotate", { order: d.rotate });
      } else if (d.resolve) {
        const note = prompt("نتيجة مراجعة البلاغ دون أي حسم تلقائي");
        if (note) request("resolve", { order: d.resolve, note });
      } else if (d.phone) {
        const row = list.find((o) => o.id === d.phone);
        if (
          row &&
          window.confirm(
            "هل راجعت المنتجات والكميات مع الزبون هاتفياً وأكّد مطابقتها ومبلغ " +
              M(row.total) +
              " شاملاً التوصيل؟ سيُسجّل اسم صاحب الإجراء.",
          )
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
  async function request(action = "read", payload = { area: area || null }) {
    if (busy) return;
    busy = true;
    dialog.setAttribute("aria-busy", "true");
    try {
      snapshot = await backend.rpc("express_admin", {
        p_action: action,
        p_data: {
          area: area || null,
          ...payload,
          queue: tab === "queue" ? "active" : null,
        },
      });
      shell();
      if (action !== "read")
        dialog.querySelector("[role=alert]").textContent = "تم الحفظ";
    } catch (e) {
      dialog.querySelector("[role=alert]").textContent =
        e.message || "تعذّر حفظ الإعدادات";
    } finally {
      busy = false;
      dialog.removeAttribute("aria-busy");
    }
  }
  shell();
  dialog.showModal();
  request();
}
