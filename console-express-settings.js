import { escapeHTML as E, money as M } from "./console-model.js";

const days = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];
const notices = {
  accepted: "قبول الكابتن",
  reminder: "تذكير بالتأكيد",
  nearby: "اقتراب الكابتن",
  rating: "طلب التقييم",
};
const contacts = {
  none: "إخفاء",
  support: "خدمة العملاء",
  captain: "الكابتن أثناء التوصيل",
  both: "خدمة العملاء والكابتن",
};
const numbers = {
  duration: ["مهلة التسليم من تسجيل الطلب", 180, 1, 1440],
  factor: ["مضاعف أجرة التوصيل", 2, 1.01, 5],
  reply: ["قبول العرض", 10],
  depart: ["الانطلاق من تسجيل الطلب", 30],
  capacity: ["حدّ الطلبات لكل كابتن", 1, 1, 20],
  travel: ["الطريق بعد الانطلاق (اختياري)", null],
  alert_minutes: ["التنبيه الأول قبل الموعد", 30],
  urgent_minutes: ["التنبيه العاجل قبل الموعد", 10],
  customer_wait: ["انتظار رد الزبون", 20],
  cooldown: ["الفاصل بين محاولات التواصل", 5, 0, 1440],
  reminder: ["إرسال التذكير بعد", 5],
};
const digits = (value) =>
  String(value ?? "")
    .trim()
    .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15));
const clock = (n) =>
  [Math.floor(n / 60), n % 60].map((i) => String(i).padStart(2, "0")).join(":");
const timeValue = (value) => {
  if (!value) return NaN;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
};

// Mirror the policy contract. Validate the raw input before converting optional
// blanks to null. In particular, a blank cooldown must not turn into zero.
export function readPolicy(fields, policy, area, unavailable = false) {
  const values = { area, updated: policy.updated };
  const errors = {};
  for (const [key, [, , min = 1, max = 2147483647]] of Object.entries(
    numbers,
  )) {
    if (unavailable && key === "reminder") continue;
    const raw = digits(fields.get(key)).replace(/[٫,]/g, ".");
    if (key === "travel" && !raw) {
      values.travel = null;
      continue;
    }
    const value = Number(raw);
    const decimal = key === "factor";
    if (
      !(decimal ? /^\d+(\.\d{1,2})?$/ : /^\d+$/).test(raw) ||
      value < min ||
      value > max
    ) {
      errors[key] = decimal
        ? "اكتب مضاعفاً بين 1.01 و5، مثل 1.5 أو 2."
        : max === 20
          ? "اختر من 1 إلى 20 طلباً."
          : max === 1440
            ? "أدخل عدداً صحيحاً بين " + min + " و1440."
            : "أدخل عدد دقائق صحيحاً أكبر من صفر.";
    }
    values[key] = value;
  }
  for (const key of [
    "enabled",
    "upgrades",
    "rural",
    "messages",
    "require_regular",
    "require_fast",
    "pin_required",
  ])
    values[key] = fields.has(key);
  for (const key of ["backups", "blocked", "events"])
    values[key] = fields.getAll(key);
  // Keep any event types handled by other versions of the console.
  values.events.push(
    ...(policy.events || []).filter((k) => !Object.hasOwn(notices, k)),
  );
  values.contact = fields.get("contact") || "none";
  values.support = digits(fields.get("support")).replace(/[\s-]/g, "") || null;
  values.weekdays = fields.getAll("weekdays").map(Number);
  values.starts = timeValue(fields.get("starts"));
  values.closes = timeValue(fields.get("closes"));
  // HTML time inputs represent the policy's end-of-day 24:00 as 00:00.
  if (values.closes === 0) values.closes = 1440;
  const v = values;
  if (!Number.isFinite(v.starts))
    errors.starts = "حدّد وقت بدء استقبال الطلبات.";
  if (!Number.isFinite(v.closes)) errors.closes = "حدّد موعد آخر تسليم.";
  else if (v.closes <= v.starts)
    errors.closes = "اختر موعداً بعد بداية الاستقبال في اليوم نفسه.";
  else if (!errors.duration && v.starts + v.duration > v.closes)
    errors.duration =
      "المتاح " +
      (v.closes - v.starts) +
      " دقيقة فقط. قلّل المهلة أو أخّر آخر تسليم.";
  if (!v.weekdays.length) errors.weekdays = "اختر يوم عمل واحداً على الأقل.";
  if (!errors.depart && !errors.duration && v.depart >= v.duration)
    errors.depart =
      "يجب أن ينطلق الكابتن قبل انتهاء مهلة التسليم (" +
      v.duration +
      " دقيقة).";
  if (!errors.reply && !errors.depart && v.reply >= v.depart)
    errors.reply =
      "حدّد مهلة قبول أقل من مهلة الانطلاق (" + v.depart + " دقيقة).";
  if (
    !errors.urgent_minutes &&
    !errors.alert_minutes &&
    v.urgent_minutes >= v.alert_minutes
  )
    errors.urgent_minutes =
      "أدخل وقتاً أقل من التنبيه الأول (" + v.alert_minutes + " دقيقة).";
  if (
    v.require_fast &&
    !errors.customer_wait &&
    !errors.depart &&
    v.customer_wait >= v.depart
  )
    errors.customer_wait =
      "انتظار تأكيد السريع يجب أن ينتهي قبل الانطلاق (" + v.depart + " دقيقة).";
  if (!v.messages && (v.require_fast || v.require_regular || v.pin_required))
    errors.messages = "أوقف إلزام التأكيد ورمز التسليم أو فعّل الرسائل الآلية.";
  if (v.support && (!/^\+?\d{9,16}$/.test(v.support) || v.support.length > 16))
    errors.support = "تحقّق من رقم الخدمة. مثال 0933000000 أو ‎+963933000000.";
  if (v.backups.some((id) => v.blocked.includes(id)))
    errors.backups = "الكابتن نفسه محدد كبديل وممنوع. أزل أحد الاختيارين.";
  // The server populates the current record. Omitting disabled fields keeps
  // the stored settings, including contact details and notification choices.
  if (unavailable) {
    for (const key of [
      "messages",
      "pin_required",
      "require_regular",
      "require_fast",
      "events",
      "contact",
      "support",
    ])
      delete values[key];
  }
  return { values, errors };
}

export function feePreview(base, factor) {
  if (!(Number(base) > 0)) return null;
  // The server rounds the additional fee up once, using decimal arithmetic.
  const extra = Math.ceil(
    (Math.round(Number(base) * 100) * (Math.round(factor * 100) - 100)) / 10000,
  );
  return { extra, fast: Number(base) + extra };
}

export function renderSettings(
  body,
  { area, policy: p, captains, transport, paused, change, save },
) {
  const error = (key) => `<span class="ex-error" id="ex-error-${key}"></span>`;
  const number = (key) => {
    const [label, initial] = numbers[key];
    const unit = key === "capacity" ? "طلب" : key === "factor" ? "×" : "دقيقة";
    return `<label>${label}<span class="ex-unit"><input dir="ltr" name="${key}" inputmode="${key === "factor" ? "decimal" : "numeric"}" aria-describedby="ex-error-${key}" value="${E(p[key] ?? initial)}" ${key === "travel" ? 'placeholder="بلا حد إضافي"' : "required"}><span>${unit}</span></span>${error(key)}</label>`;
  };
  const time = (key, label, initial) =>
    `<label>${label}<input type="time" name="${key}" required dir="ltr" aria-describedby="ex-error-${key}" value="${clock((p[key] ?? initial) % 1440)}">${error(key)}</label>`;
  const check = (key, label, checked = p[key], value = "on") =>
    `<label class="ex-option"><input type="checkbox" name="${key}" value="${E(value)}" ${checked ? "checked" : ""}>${E(label)}</label>`;
  const section = (id, title, content) =>
    `<details id="ex-${id}"><summary><span>${title}</span><small></small></summary><div class="ex-extra">${content}</div></details>`;
  const primary = captains.find((c) => c.id === area.captain_id);
  const choices = (key, title) => {
    const ids = p[key] || [];
    const eligible = captains.filter(
      (c) =>
        c.active !== false &&
        (key === "blocked" ||
          (c.warehouse_id && (c.id !== area.captain_id || ids.includes(c.id)))),
    );
    const missing = ids.filter((id) => !eligible.some((c) => c.id === id));
    return `<fieldset><legend>${title}</legend><div class="ex-grid ex-people">
      ${eligible.map((c) => check(key, c.name, ids.includes(c.id), c.id)).join("")}
      ${missing.map((id) => check(key, (captains.find((c) => c.id === id)?.name || "كابتن سابق") + " · غير متاح", true, id)).join("")}
      ${eligible.length + missing.length ? "" : "لا يوجد كابتن مؤهّل حالياً."}</div>${error(key)}</fieldset>`;
  };
  body.innerHTML = `<form class="ex-settings" novalidate>
    <div class="ex-switch-row">
      <label class="ex-switch"><input type="checkbox" role="switch" name="enabled" ${p.enabled ? "checked" : ""}>التوصيل السريع في ${E(area.name)}</label>
      <strong id="ex-state"></strong>
    </div>
    <p class="ex-hint" id="ex-availability"></p>
    <div class="ex-grid ex-basics">
      ${time("starts", "بدء استقبال الطلبات", 540)}${time("closes", "آخر تسليم في اليوم", 1260)}
      ${number("duration")}${number("factor")}
    </div>
    <div class="ex-preview" aria-live="polite" aria-atomic="true">
      <div id="ex-window"></div>
      <div id="ex-price"><span>العادي<b></b></span><span>السريع<b></b></span><span>الفرق<b></b></span></div>
      <span id="ex-no-price"></span>
    </div>
    ${section("days", "أيام العمل", `<fieldset><legend>أيام استقبال الطلبات السريعة</legend><div class="ex-days">${days.map((label, i) => check("weekdays", label, !p.weekdays || p.weekdays.includes(i), String(i))).join("")}</div>${error("weekdays")}</fieldset>`)}
    ${section(
      "crew",
      "الكباتن ومهل التوصيل",
      `
      <div class="ex-grid">${number("reply")}${number("depart")}${number("capacity")}</div>
      <p class="ex-hint" id="ex-example"></p>
      <div class="ex-grid">${number("travel")}<p class="ex-hint">مهلة الطريق تبدأ عند الانطلاق. نأخذ الموعد الأقرب بينها وبين موعد التسليم الأصلي.</p></div>
      <h3>تنبيهات الكابتن</h3><div class="ex-grid">${number("alert_minutes")}${number("urgent_minutes")}</div>
      <h3>كابتن المنطقة · ${E(primary?.name || "لم يُحدّد")}</h3>
      ${choices("backups", "البدلاء المرتبطون بمستودع")}${choices("blocked", "منع استقبال السريع في هذه المنطقة")}
    `,
    )}
    ${section(
      "orders",
      "خيارات الزبون والتوصيل العادي",
      `
      ${check("upgrades", "السماح للزبون بترقية طلبه إلى السريع ودفع الفرق")}
      ${check("rural", "منطقة ريفية · التوصيل العادي خلال 72 ساعة بدل 48")}
    `,
    )}
    ${section(
      "communication",
      "تأكيد الزبون والرسائل",
      `
      <div class="ex-grid">${number("customer_wait")}${number("cooldown")}</div>
      <p class="ex-hint">تظهر الطلبات التي تأخّر ردّ الزبون عليها في المتابعة.</p>
      ${transport ? "" : '<p class="ex-warning">الإرسال الآلي غير متاح حالياً. يلزم تجهيز قناة راسل على الخادم.</p>'}
      <fieldset ${transport || p.messages ? "" : "disabled"}>
        ${check("messages", "إرسال رسائل تلقائية عند التسجيل والانطلاق وتغيّر السعر والإلغاء")}${error("messages")}
        <div id="ex-message-options">
          <h3>متى يلزم تأكيد المنتجات والإجمالي؟</h3>
          <div class="ex-grid">${check("require_regular", "قبل انطلاق العادي")}${check("require_fast", "قبل انطلاق السريع")}</div>
          ${check("pin_required", "طلب رمز تسليم إلزامي برسالة الشركة")}
          <h3>رسائل إضافية</h3>
          <div class="ex-grid">${Object.entries(notices)
            .map(([k, l]) => check("events", l, p.events?.includes(k), k))
            .join("")}</div>
          <div id="ex-reminder">${number("reminder")}</div>
          <p class="ex-hint">مثال للرسالة · سجّلنا طلبك رقم ١٢٥٨. المبلغ عند الاستلام ٥٬٤٠٠ ل.س شامل التوصيل. راجع المنتجات والكميات وأكّد الإجمالي من الرابط.</p>
        </div>
        <div class="ex-grid"><label>التواصل في صفحة الزبون<select name="contact">${Object.entries(
          contacts,
        )
          .map(
            ([v, l]) =>
              `<option value="${v}" ${p.contact === v ? "selected" : ""}>${l}</option>`,
          )
          .join("")}</select></label>
        <label id="ex-support">رقم خدمة العملاء<input dir="ltr" type="tel" name="support" aria-describedby="ex-error-support" value="${E(p.support || "")}">${error("support")}</label></div>
      </fieldset>
    `,
    )}
    ${p.updated ? "" : '<p class="ex-hint">عند الحفظ لأول مرة، ستراجع المسوّقة أو المشرفة إجمالي الطلب العادي أيضاً قبل الإرسال.</p>'}
    <div class="ex-save">
      <span id="ex-feedback" role="status"></span>
      <button type="button" id="ex-fix" hidden>انتقل إلى الخطأ</button>
      <button type="submit" class="ex-primary">حفظ إعدادات ${E(area.name)}</button>
    </div>
  </form>`;
  const form = body.querySelector("form");
  const find = (selector) => form.querySelector(selector);
  const field = (key) => form.elements.namedItem(key);
  const text = (selector, value) => {
    const node = find(selector);
    if (node.textContent !== value) node.textContent = value;
  };
  const source = (fields) => new URLSearchParams(fields).toString();
  const original = source(new FormData(form));
  const feedback = find("#ex-feedback");
  const submit = find('[type="submit"]');
  const fix = find("#ex-fix");
  const unavailable = !transport && !p.messages;
  const errorsByField = new Map(
    [...form.querySelectorAll(".ex-error")].map((node) => [
      node.id.slice("ex-error-".length),
      node,
    ]),
  );
  function refresh() {
    const fields = new FormData(form);
    const { values: v, errors } = readPolicy(fields, p, area.id, unavailable);
    if (!transport && v.messages)
      errors.messages = "أوقف الرسائل صراحةً أو أعد تجهيز القناة قبل الحفظ.";
    if (
      v.backups.some(
        (id) =>
          !captains.some(
            (c) => c.id === id && c.active !== false && c.warehouse_id,
          ),
      )
    )
      errors.backups =
        "أزل البديل غير المتاح أو اربطه بمستودع من إدارة الكباتن.";
    if (
      v.messages &&
      v.events.includes("reminder") &&
      v.reminder >= v.customer_wait &&
      !errors.customer_wait
    )
      errors.reminder =
        "اجعل التذكير قبل انتهاء انتظار الرد (" + v.customer_wait + " دقيقة).";
    const dirty = source(fields) !== original;
    change(dirty);
    const hasHours = !errors.starts && !errors.closes && !errors.duration;
    text("#ex-state", v.enabled ? "مفعّل" : "متوقف");
    text(
      "#ex-availability",
      paused
        ? "الاستقبال متوقّف للجميع. لاستئنافه ارجع إلى قائمة المناطق."
        : v.enabled
          ? "يظهر الخيار خلال الدوام عند جاهزية كابتن لديه سعة ومخزون."
          : "يمكنك ضبط الأوقات والأجرة وحفظها دون تشغيل السريع.",
    );
    text(
      "#ex-window",
      hasHours
        ? "آخر طلب سريع " +
            clock(v.closes - v.duration) +
            " بتوقيت دمشق" +
            (v.closes === 1440 ? " · التسليم حتى منتصف الليل" : "")
        : "راجع أوقات الخدمة ومهلة التسليم",
    );
    const quote = errors.factor
      ? null
      : feePreview(area.delivery_fee, v.factor);
    find("#ex-price").hidden = !quote;
    find("#ex-no-price").hidden = !!quote;
    if (quote) {
      const amounts = [area.delivery_fee, quote.fast, quote.extra];
      find("#ex-price")
        .querySelectorAll("b")
        .forEach((node, i) => (node.textContent = M(amounts[i])));
    } else
      text(
        "#ex-no-price",
        errors.factor
          ? "راجع مضاعف الأجرة"
          : "تُحسب الزيادة على أجرة التوصيل المدفوعة فقط.",
      );
    const example =
      hasHours && !errors.reply && !errors.depart && !errors.travel;
    text(
      "#ex-example",
      example
        ? "مثال لطلب عُرض عند " +
            clock(v.starts) +
            " · القبول حتى " +
            clock(v.starts + v.reply) +
            " · الانطلاق حتى " +
            clock(v.starts + v.depart) +
            " · إذا انطلق عندها فالتسليم حتى " +
            clock(
              v.starts +
                Math.min(v.duration, v.depart + (v.travel ?? v.duration)),
            )
        : "",
    );
    find("#ex-message-options").hidden = !v.messages && !errors.reminder;
    find("#ex-reminder").hidden =
      !v.events?.includes("reminder") && !errors.reminder;
    find("#ex-support").hidden =
      !errors.support && !["support", "both"].includes(v.contact);
    text(
      "#ex-days small",
      v.weekdays.length === 7 ? "كل الأيام" : v.weekdays.length + " من 7",
    );
    text(
      "#ex-crew small",
      errors.reply || errors.depart
        ? ""
        : "قبول " + v.reply + " د · انطلاق " + v.depart + " د",
    );
    text(
      "#ex-orders small",
      (v.rural ? "72" : "48") + " ساعة" + (v.upgrades ? " · ترقية متاحة" : ""),
    );
    text(
      "#ex-communication small",
      !transport
        ? "الإرسال غير متاح"
        : v.messages
          ? "الإرسال مفعّل"
          : "الإرسال متوقف",
    );
    for (const [key, node] of errorsByField) {
      node.textContent = errors[key] || "";
      const input = find('[name="' + key + '"]');
      if (input) {
        if (errors[key]) {
          input.setAttribute("aria-invalid", "true");
          input.setAttribute("aria-describedby", node.id);
        } else input.removeAttribute("aria-invalid");
      }
    }
    const first = find(".ex-error:not(:empty)");
    for (const details of form.querySelectorAll("details")) {
      const invalid = details.querySelector(".ex-error:not(:empty)");
      details.classList.toggle("ex-invalid", !!invalid);
      if (invalid) details.querySelector("small").textContent = "يحتاج تصحيحاً";
    }
    fix.hidden = !first;
    fix.onclick = () => {
      const section = first.closest("details");
      if (section) section.open = true;
      const key = first.id.slice("ex-error-".length);
      const target = find('[name="' + key + '"]') || first.closest("fieldset");
      target?.focus();
      target?.scrollIntoView({ block: "center" });
    };
    feedback.textContent = first
      ? first.textContent
      : dirty
        ? "تغييرات غير محفوظة"
        : p.updated
          ? "الإعدادات المحفوظة"
          : "إعدادات مقترحة · لم تُحفظ بعد";
    submit.disabled = !!first || (!!p.updated && !dirty);
    return v;
  }
  form.oninput = ({ target }) => {
    if (target.name === "messages") {
      for (const key of ["require_regular", "require_fast"])
        field(key).checked = target.checked;
      if (!target.checked) field("pin_required").checked = false;
    }
    refresh();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const values = refresh();
    if (!submit.disabled) save(values);
    else if (!fix.hidden) fix.click();
  };
  refresh();
}
