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
  function shell() {
    dialog.innerHTML = `<header><h2>التوصيل وتأكيد الطلبات</h2><button type="button" id="ex-close">إغلاق</button></header>
   <div class="ex-toolbar"><button id="ex-watch" aria-pressed="${tab === "monitor"}">متابعة الطلبات</button><button id="ex-edit" aria-pressed="${tab === "settings"}">إعدادات Express والرسائل</button>
    <label>المنطقة<select id="ex-area">${option("", tab === "monitor" ? "كل المناطق" : "اختر المنطقة", !area)}${areas.map((a) => option(a.id, a.name, a.id === area)).join("")}</select></label>
    <button id="ex-update">تحديث</button>${snapshot ? `<button id="ex-pause">${snapshot.paused ? "استئناف Express للمناطق المفعّلة" : "إيقاف استقبال Express في كل المناطق"}</button>` : ""}</div><p role="alert"></p><div id="ex-body"></div>`;
    const find = (s) => dialog.querySelector(s);
    find("#ex-close").onclick = () => dialog.close();
    find("#ex-watch").onclick = () => {
      tab = "monitor";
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
    if (tab === "monitor") monitor(body);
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
   <div class="ex-grid">${toggle("enabled", "السماح باستقبال Express", p.enabled)}${toggle("rural", "ريف · حتى ٧٢ ساعة", p.rural)}
    <label>مهلة الطريق بعد الانطلاق بالدقائق (اختياري)<input type="number" min="1" name="travel" placeholder="حتى الموعد الأصلي" value="${p.travel ?? ""}"></label>
    <label>بداية الخدمة<input type="time" required name="starts" value="${time(p.starts ?? 540)}"></label>
    <label>آخر تسليم<input type="time" required name="closes" value="${time(p.closes ?? 1260)}"></label>
    ${Object.entries(policyNumbers)
      .map(
        ([k, [label, def]]) =>
          `<label>${label}<input type="number" name="${k}" min="1" step="${k === "factor" ? ".01" : "1"}" required value="${Number(p[k] ?? def)}"></label>`,
      )
      .join("")}</div>
    <fieldset><legend>أيام استقبال الطلبات السريعة</legend><div class="ex-grid">${weekdays.map((name, i) => toggle("weekdays", name, !p.weekdays || p.weekdays.includes(i), String(i))).join("")}</div></fieldset>
    <p id="ex-window"></p>${group("backups", "الكباتن البدلاء المصرّح لهم")}${group("blocked", "منع كباتن من استقبال السريع هنا")}
    <h3>مركز التواصل الآلي</h3><p>${snapshot.transport ? "القناة مهيأة على الخادم" : "الإرسال مغلق حتى فحص قنوات راسل وتجهيز المرسل على الخادم"}</p>
    <fieldset ${snapshot.transport ? "" : "disabled"}><div class="ex-grid">
    ${toggle("messages", "تسجيل الطلب والانطلاق وتغيّر السعر والإلغاء", p.messages)}
    ${toggle("require_regular", "إلزام تأكيد المنتجات والإجمالي للعادي", p.require_regular)}${toggle("require_fast", "إلزام تأكيد المنتجات والإجمالي للسريع", p.require_fast)}
    ${["accepted", "reminder", "rating"].map((k) => toggle("events", events[k], p.events?.includes(k), k)).join("")}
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
      ["offered", "accepted", "moving"].includes(o.phase) &&
      Date.parse(
        o.phase === "offered"
          ? o.offered_until
          : o.phase === "accepted"
            ? o.start_by
            : o.due,
      ) -
        Date.now() <
        1800000;
    const filtered = list.filter(
      (o) =>
        !filter ||
        [o.phase, o.approval, o.message].includes(filter) ||
        (filter === "risk" && risk(o)),
    );
    const rate = (v, n) => (n ? Math.round((v / n) * 100) + "٪" : "—");
    const accepted = urgent.filter((o) => o.accepted);
    body.innerHTML = `<p>آخر ٢٥٠ طلباً مشمولاً · الأوقات بتوقيت دمشق</p>
   <div class="ex-toolbar"><label>حالة الطلب<select id="ex-filter">${Object.entries(
     {
       "": "الكل",
       risk: "مهدد بالتأخير",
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
      if (d.phone) {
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
        p_data: payload,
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
