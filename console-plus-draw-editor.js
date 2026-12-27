import { counted, longDateTime, number } from "./console-format.js";
import { damascusTime } from "./console-sales-programme.js";

export function createDrawEditor() {
  "use strict";
  let stage = 0,
    edit = 0;
  const titles = ["الإعدادات", "الجوائز", "المراجعة"];
  const times = {
    start: "بداية احتساب المبيعات",
    end: "نهاية احتساب المبيعات",
    close: "إقفال إيداع الكوبونات",
    draw: "موعد السحب",
    show: "إعلان النتائج",
  };
  const repeats = { none: "مرة واحدة", weekly: "كل أسبوع", monthly: "كل شهر" };
  const types = {
    voucher: "قسيمة شراء",
    cash: "رصيد مالي",
    product: "منتج مجاني",
    points: "نقاط Plus",
    gift: "جائزة عينية",
  };
  const info = {
    voucher: "قسيمة شخصية لشراء المنتجات مع توصيل مجاني وفق شروط السلة، لمدة 365 يومًا.",
    cash: "يُضاف المبلغ إلى رصيد الرابحة المالي.",
    product: "منتج من الدليل مع توصيل مجاني.",
    points: "تُضاف النقاط إلى رصيد الرابحة في Plus بصلاحية 365 يومًا.",
    gift: "توصيل أو شحن مجاني إلى الرابحة.",
  };
  const path = {
    phone: "M7 2H17Q19 2 19 4V20Q19 22 17 22H7Q5 22 5 20V4Q5 2 7 2ZM10 18H14",
    order: "M3 8H21V20Q21 22 19 22H5Q3 22 3 20ZM8 10V6A4 4 0 0 1 16 6V10M9 15L11 17L15 13",
    sum: "M4 20V13M10 20V9M16 20V5M22 20V2",
    down: "M6 9L12 15L18 9",
    up: "M6 15L12 9L18 15",
    left: "M20 12H4M10 6L4 12L10 18",
    right: "M4 12H20M14 6L20 12L14 18",
    add: "M12 5V19M5 12H19",
    del: "M3 6H21M9 6V3H15V6M5 6L6 21H18L19 6M10 10V17M14 10V17",
    star: "M12 2L15.3 8.5L22 9.5L17 14.5L18.3 21.7L12 18.5L5.7 21.7L7 14.5L2 9.5L8.7 8.5Z",
    prize: "M3 9H21V13H3ZM5 13V21H19V13M12 9V21M12 9Q3 9 5 4Q8 0 12 9Q16 0 19 4Q21 9 12 9",
    edit: "M15 5L19 9M4 16L17 3Q18 2 19 3L21 5Q22 6 21 7L8 20L3 21Z",
    check: "M4 12L9 17L20 6",
    reset: "M4 6V11H9M4 11A8.3 8.3 0 1 1 6 18",
    image: "M3 3H21V21H3ZM3 17L8 12L13 17L16 14L21 19M17 8A2 2 0 1 1 13 8A2 2 0 1 1 17 8",
  };
  const ic = (k) =>
    '<svg class="da-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    path[k] +
    '"/></svg>';
  const esc = (v) =>
    String(v ?? "").replace(
      /[<>"'&]/g,
      (k) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[k],
    );
  const n = (v) => number(v || 0);
  const money = (v) => n(v) + " ل.س";
  // A year is typed digit by digit: until it is a time that Damascus has, nothing is set yet.
  const date = (v) => {
    try {
      return v ? longDateTime(damascusTime(v)) : "غير محدد";
    } catch {
      return "غير محدد";
    }
  };
  const btn = (cmd, body, cls = "", attr = "") =>
    '<button type="button" class="' + cls + '" data-da="' + cmd + '" ' + attr + ">" + body + "</button>";
  const sq = (cmd, label, key, off) =>
    btn(
      cmd,
      ic(key),
      "da-sq" + (key === "del" ? " da-caution" : ""),
      'title="' + esc(label) + '" aria-label="' + esc(label) + '" ' + (off ? " disabled" : ""),
    );
  const opts = (obj, value) =>
    Object.entries(obj)
      .map(
        ([v, t]) =>
          '<option value="' + esc(v) + '" ' + (v === value ? "selected" : "") + ">" + esc(t) + "</option>",
      )
      .join("");
  const input = (key, title, value, extra = "") =>
    "<label>" + title + '<input data-f="' + key + '" value="' + esc(value) + '" ' + extra + "></label>";
  const num = (key, title, value, unit = "ل.س", extra = "") =>
    "<label>" +
    title +
    '<span class="da-credit"><input data-f="' +
    key +
    '" inputmode="numeric" data-number value="' +
    esc(value) +
    '" ' +
    extra +
    "><span>" +
    unit +
    "</span></span></label>";
  const sel = (key, title, value, options) =>
    "<label>" + title + '<select data-f="' + key + '">' + opts(options, value) + "</select></label>";
  const toggle = (key, on, title, hint = "") =>
    '<label class="da-check"><span>' +
    title +
    (hint ? "<small>" + hint + "</small>" : "") +
    '</span><input type="checkbox" role="switch" aria-label="' +
    esc(title) +
    '" data-f="' +
    key +
    '" ' +
    (on ? "checked" : "") +
    "></label>";
  const cap = 9999999999;
  function render(host, api) {
    const c = api.cfg,
      products = api.products,
      prices = Object.fromEntries(products.map((p) => [p.id, p.name + " · " + money(p.price)]));
    let pending = "",
      processing = false;
    const find = (s) => host.querySelector(s),
      get = (id) => products.find((x) => x.id === id) || { id: "", name: "اختيار منتج", price: 0 };
    const title = (p) =>
      ({
        voucher: "قسيمة شراء بقيمة " + money(p.amount),
        cash: "رصيد مالي بقيمة " + money(p.amount),
        points: counted(p.amount, "نقطة") + " Plus",
        product: get(p.productId).name,
        gift: p.name?.trim() || "جائزة عينية",
      })[p.type];
    const pic = (p) => '<span class="da-prizeart" aria-hidden="true">' + api.art(p) + "</span>";
    const total = () => c.prizes.reduce((a, p) => a + Number(p.count || 0), 0);
    const cost = () => c.prizes.reduce((a, p) => a + Number(p.count) * Number(p.cost), 0);
    const badge = (p) => (p.grand ? '<span class="da-tag da-honey">' + ic("star") + "الجائزة الكبرى</span>" : "");
    const rule = () =>
      c.min
        ? c.rule === "order"
          ? "كوبون لكل طلب مسلّم بقيمة " + money(c.min) + " أو أكثر."
          : "كوبون لكل " + money(c.min) + " من مجموع المبيعات المسلّمة."
        : "يلزم تحديد قيمة الفرصة.";
    const extra = () =>
      c.rule === "order"
        ? "كوبونان للطلب المستوفي الذي يضم المنتج المختار."
        : "تُحسب قيمة المنتج المختار مرتين ضمن المجموع.";
    const art = (p) =>
      pic(p) +
      '<span class="da-grow">' +
      badge(p) +
      "<b>" +
      esc(title(p)) +
      "</b><small>عدد الرابحات " +
      n(p.count) +
      " · " +
      money(p.count * p.cost) +
      "</small></span>";
    const preview = () => btn("preview", ic("phone") + "معاينة المسوّقة", "da-sec");
    function compute(by = c.rule) {
      if (
        !(c.min > 0) ||
        !c.start ||
        !c.end ||
        c.start >= c.end ||
        (c.double && (!c.doubleStart || !c.doubleEnd || c.doubleEnd <= c.doubleStart))
      )
        return null;
      return api.metrics({ ...c, rule: by });
    }
    function summary() {
      const p = c.prizes[0],
        stat = compute();
      const sample = stat
        ? '<div class="da-math"><div><b>' +
          money(stat.sales) +
          "</b><small>صافي المبيعات</small></div>" +
          ic("left") +
          "<div><b>" +
          n(stat.tickets) +
          "</b><small>الكوبونات</small></div></div>"
        : "<p>يظهر المثال بعد إكمال القيمة والمواعيد.</p>";
      find("#daSummary").innerHTML = `
        <section class="da-summary">
          <svg class="da-mark" aria-hidden="true" viewBox="0 0 1000 1000"></svg>
          <span class="da-tag">${ic("prize")} ملخّص القرعة · ${repeats[c.repeat]}</span>
          <h2>${esc(c.name || "قرعة جديدة")}</h2>
          <p>${rule()}</p>
          <div class="da-metrics">
            <div><strong>${n(total())}</strong><small>عدد الرابحات</small></div>
            <div><strong>${n(cost())}</strong><small>التكلفة التقديرية (ل.س)</small></div>
          </div>
          ${p ? '<div class="da-row">' + pic(p) + '<div class="da-grow"><small>' + (p.grand ? "الجائزة الكبرى" : "الجائزة الأولى") + "</small><b>" + esc(title(p)) + "</b></div></div>" : ""}
          <div class="da-row"><div><small>إعلان النتائج · توقيت دمشق</small><strong>${date(c.show)}</strong></div></div>
        </section>
        <section class="da-box">
          <h3 class="da-side-title">مثال توضيحي لستة طلبات</h3>${sample}
          <small>أرقام للمقارنة فقط قبل مضاعفة المنتجات. لا تؤثر على الاستحقاق الحقيقي.</small>
        </section>`;
      for (const rule of ["order", "sum"]) {
        const node = find("#daEstimate_" + rule);
        if (node) {
          const sample = rule === c.rule ? stat : compute(rule);
          node.innerHTML = sample ? "كوبونات العيّنة &nbsp;<b>" + n(sample.tickets) + "</b>" : "";
        }
      }
      const example = find("#daExample");
      if (example)
        example.innerHTML =
          c.min > 0
            ? "طلب واحد بقيمة " +
              money(c.min * 2) +
              " يمنح " +
              (c.rule === "order" ? "كوبونًا واحدًا" : "كوبونين") +
              (c.double ? " قبل المضاعفة" : "") +
              "."
            : "يظهر عدد الكوبونات بعد إدخال قيمة الفرصة.";
      const line = find("#daTotal");
      if (line)
        line.innerHTML = "عدد الرابحات <b>" + n(total()) + "</b> · تكلفة الدورة <b>" + money(cost()) + "</b>";
      if (edit >= 0 && c.prizes[edit] && find('[data-id="' + edit + '"] .da-pname'))
        find('[data-id="' + edit + '"] .da-pname').innerHTML = art(c.prizes[edit]);
    }
    function settings() {
      const option = (k, t, desc) =>
        `<label class="da-opt"><span class="da-between">${ic(k)}<input type="radio" name="daRule" aria-label="${t}" data-f="rule" value="${k}" ${c.rule === k ? "checked" : ""}></span><strong>${t}</strong><small>${desc}</small><span class="da-stat" id="daEstimate_${k}"></span></label>`;
      const dt = (key, t, attr = "") => input(key, t, c[key], 'type="datetime-local" ' + attr);
      const bound = 'min="' + esc(c.start) + '" max="' + esc(c.end) + '"';
      return `<section class="da-box">
        <div class="da-grid">${input("name", "اسم القرعة في التطبيق", c.name, 'maxlength="120" placeholder="مثلًا، قرعة الأسبوع"')}${sel("repeat", "تكرار القالب", c.repeat, repeats)}</div>
        ${c.repeat !== "none" ? '<small class="da-hint">يُستخدم التكرار عند نسخ القالب. يتطلّب نشر كل دورة تأكيدًا مستقلًا.</small>' : ""}
        <h2 class="da-top-gap">طريقة احتساب الفرص</h2>
        <div class="da-grid da-top-gap">
          ${option("order", "لكل طلب مسلّم", "كوبون واحد عن كل طلب يبلغ الحد، مهما زادت قيمته.")}
          ${option("sum", "مجموع المبيعات", "كوبون عن كل شريحة مكتملة. يبقى الفائض لهذه الدورة.")}
          ${num("min", c.rule === "order" ? "الحد الأدنى للطلب" : "قيمة الشريحة", c.min)}
          <div class="da-note" id="daExample" aria-live="polite"></div>
        </div>
        <p class="da-top-gap">يُحتسب صافي منتجات الشركة بعد الحسومات والمرتجعات، ويُستبعد التوصيل وربح المسوّقة والشراء الشخصي والهدايا.</p>
      </section>
      <section class="da-box">
        <div class="da-between da-flow"><h2>المواعيد</h2><span class="da-tag">توقيت دمشق</span></div>
        <div class="da-grid da-top-gap">
          ${dt("start", times.start)}${dt("end", times.end)}
          <div class="da-wide">${dt("close", times.close)}<small class="da-hint">يمكن ترك مهلة بعد انتهاء المبيعات لإيداع الكوبونات المستحقّة.</small></div>
          ${dt("draw", times.draw)}${dt("show", times.show)}
        </div>
        <small class="da-hint">إذا نُشرت القرعة بعد البداية المحددة، يُحتسب التسليم من وقت النشر فقط. تُحجب النتيجة حتى موعد الإعلان.</small>
      </section>
      <section class="da-box da-lines">
        <h2>خيارات القرعة</h2>
        <div>${toggle("double", c.double, "مضاعفة فرص منتج محدد", extra())}
        ${c.double ? '<div class="da-grid da-top-gap"><div class="da-wide">' + sel("doubleProduct", "المنتج المشمول", c.doubleProduct, prices) + "</div>" + dt("doubleStart", "بداية المضاعفة", bound) + dt("doubleEnd", "نهاية المضاعفة", bound) + '</div><small class="da-hint">تُطبّق المضاعفة ضمن فترة احتساب المبيعات فقط.</small>' : ""}</div>
        ${toggle("reminder", c.reminder, "تذكير بالإيداع", "تنبيه المسوّقات اللواتي لديهن كوبونات جاهزة قبل الإقفال.")}
        <p class="da-note">يظهر الاسم الكامل لكل رابحة بجانب الكوبون والجائزة عند الكشف وفي النتائج. تتلقى كل رابحة إشعارًا خاصًا بالاستلام.</p>
      </section>`;
    }
    function prizeEdit(p, i) {
      const f = (key) => "prize." + i + "." + key;
      const field =
        p.type === "gift"
          ? input(f("name"), "اسم الجائزة العينية", p.name, 'maxlength="120" placeholder="مثلًا، هاتف ذكي"')
          : p.type === "product"
            ? sel(f("productId"), "اختيار المنتج", p.productId, prices)
            : num(
                f("amount"),
                p.type === "points" ? "عدد النقاط" : p.type === "cash" ? "قيمة الرصيد" : "قيمة القسيمة",
                p.amount,
                p.type === "points" ? "نقطة" : "ل.س",
              );
      return `<div class="da-pbody" id="daBody${i}">
        <div class="da-grid">
          ${sel(f("type"), "نوع الجائزة", p.type, types)}${field}
          <div class="da-note da-wide">${info[p.type]}</div>
          ${num(f("count"), "عدد الرابحات", p.count, "", p.grand ? 'readonly aria-readonly="true"' : "")}
          ${num(f("cost"), "التكلفة التقديرية لكل رابحة", p.cost)}
        </div>
        <small class="da-hint">المطلوب كامل التكلفة بما فيها الشحن إن وُجد، أو صفر عند غياب تقدير.</small>
        <div class="da-top-gap da-lines">
          ${toggle(f("grand"), p.grand, "الجائزة الكبرى", "اختيارية، لرابحة واحدة وتأتي أولًا. اختيارها ينقل اللقب من الجائزة السابقة.")}
          <div class="da-between da-flow da-upload">
            <div><b>صورة الجائزة</b><small>اختيارية · PNG أو JPEG أو WebP</small></div>
            <div class="da-flex da-flow">
              <label class="da-pick">${ic("image")}${p.image ? "تغيير الصورة" : "اختيار صورة"}<input type="file" accept="image/png,image/jpeg,image/webp" data-upload="${i}"></label>
              ${p.image ? btn("clear", "إزالة الصورة", "da-link da-caution") : ""}
            </div>
          </div>
        </div>
        <div class="da-between da-flow"><small>الترتيب ${n(i + 1)} من ${n(c.prizes.length)}</small>${btn("done", ic("check") + "تم", "da-btn")}</div>
      </div>`;
    }
    function prizeList() {
      const add = btn("add", ic("add") + "إضافة جائزة", "da-btn");
      return `<section>
        <div class="da-between da-flow"><div><h2>جوائز القرعة</h2><p>ترتيب الجوائز هو أولوية السحب.</p></div>${add}</div>
        <div class="da-note da-top-gap da-total" id="daTotal" aria-live="polite"></div>
        <div class="da-prizelist da-top-gap">
        ${c.prizes
          .map((p, i) => {
            const on = edit === i;
            const label = esc(title(p));
            return `<article data-id="${i}" class="da-prize ${on ? "is-open " : ""}${p.grand ? "is-grand" : ""}">
            <div class="da-phead">
              ${btn("toggle", '<span class="da-flex da-grow da-pname">' + art(p) + "</span>" + ic(on ? "up" : "down"), "da-title", 'aria-expanded="' + on + '"')}
              <div class="da-controls">
                ${sq("up", "تقديم " + label, "up", i === 0 || c.prizes[i - 1]?.grand)}
                ${sq("down", "تأخير " + label, "down", i === c.prizes.length - 1 || p.grand)}
                ${sq("delete", "حذف " + label, "del", c.prizes.length === 1)}
              </div>
            </div>
            ${pending === "delete" + i ? '<div class="da-note da-between da-flow"><b>حذف هذه الجائزة؟</b><span>' + btn("deleteYes", "حذف", "da-caution da-sec") + btn("cancel", "رجوع") + "</span></div>" : ""}
            ${on ? prizeEdit(p, i) : ""}
          </article>`;
          })
          .join("")}
        ${btn("add", ic("add") + "إضافة جائزة أخرى", "da-add")}
        </div>
        <small class="da-hint">تدعم الدورة حتى 50 جائزة و500 رابحة. لا تفوز المسوّقة بأكثر من جائزة في الدورة الواحدة.</small>
      </section>`;
    }
    function review() {
      const head = (t, k) =>
        '<div class="da-between"><h2>' +
        t +
        "</h2>" +
        btn("stage" + k, ic("edit") + "تعديل", "da-link", 'aria-label="تعديل ' + t + '"') +
        "</div>";
      const item = (t, v) => '<div class="da-clock"><span>' + t + "</span><b>" + v + "</b></div>";
      return `<section class="da-box">
        ${head("شروط القرعة", 0)}
        <p><b>${esc(c.name)}</b> · ${repeats[c.repeat]}</p>
        <div class="da-note da-top-gap">${rule()}${c.double ? " " + extra() : ""}</div>
        <div class="da-lines da-top-gap">
          ${Object.entries(times)
            .map(([k, t]) => item(t, date(c[k])))
            .join("")}
          ${c.double ? item("مضاعفة " + esc(get(c.doubleProduct).name), date(c.doubleStart) + " – " + date(c.doubleEnd)) : item("مضاعفة الفرص", "متوقفة")}
          ${item("تذكير بالإيداع", c.reminder ? "مفعّل" : "متوقف")}${item("إشعار بدء القرعة", "جميع المستخدمين")}${item("إشعار الفوز", "لكل رابحة على حدة")}
        </div>
        <small class="da-top-gap">كل المواعيد بتوقيت دمشق.</small>
      </section>
      <section class="da-box">
        ${head("الجوائز", 1)}
        <div class="da-lines">${c.prizes
          .map(
            (p) => `<div class="da-reviewitem">
          ${pic(p)}<div class="da-grow">${badge(p)}<b style="display:block">${esc(title(p))}</b><small>${info[p.type]}</small></div>
          <div class="da-amount">${money(p.cost * p.count)}<small>عدد الرابحات ${n(p.count)}</small></div>
        </div>`,
          )
          .join("")}</div>
        <div class="da-note da-total da-top-gap" id="daTotal"></div>
      </section>
      <section class="da-box">
        <h2>قواعد السحب</h2>
        <ul class="da-guard da-top-gap">
          <li>يدخل السحب كل كوبون صالح أودعته المسوّقة قبل الإقفال. لجميع الكوبونات المؤهلة الفرصة نفسها.</li>
          <li>تُسحب الجوائز بالترتيب أعلاه. بعد الفوز تُستبعد بقية كوبونات الرابحة من الدورة الحالية.</li>
          <li>تظهر الأسماء الكاملة وأرقام الكوبونات والجوائز عند الإعلان وفي النتائج. تتاح إعادة واحدة لمن فاتها العرض، وتبقى النتائج متاحة بعدها.</li>
        </ul>
        <div class="da-note da-top-gap">حفظ المسوّدة لا يبدأ القرعة. تظهر الدورة في موعدها وتصل إشعارات البدء بعد مراجعتها ونشرها من المتابعة.</div>
      </section>`;
    }
    function paint(animate = false) {
      const navigate =
        stage === 2
          ? btn("start", "حفظ المسوّدة " + ic("check"), "da-btn")
          : btn(
              "stage" + (stage + 1),
              (stage === 0 ? "تحديد الجوائز" : "مراجعة القرعة") + " " + ic("left"),
              "da-btn",
            );
      const foot =
        (stage ? btn("stage" + (stage - 1), ic("right") + "السابق", "da-sec") : "<span></span>") + navigate;
      host.innerHTML = `<div class="da-wrap">
        <div class="da-head da-between da-flow"><div><h2 class="da-h1">إعداد القرعة</h2><p>مراجعة الشروط والجوائز، ثم حفظ المسوّدة.</p></div>${preview()}</div>
        <nav class="da-stepbar" aria-label="مراحل إعداد القرعة">
          ${titles.map((t, i) => btn("stage" + i, '<span class="da-num">' + n(i + 1) + "</span>" + t, "", stage === i ? 'aria-current="step"' : "")).join("")}
        </nav>
        <div class="da-layout">
          <div class="da-area ${animate ? "da-fade" : ""}">
            ${[settings, prizeList, review][stage]()}
            <div class="da-foot">${foot}</div>
            <div class="da-center">${pending === "reset" ? '<div class="da-note da-between da-flow"><span>استعادة الإعدادات الافتراضية وإلغاء تعديلات المسوّدة؟</span><span>' + btn("resetYes", "استعادة", "da-caution da-sec") + btn("cancel", "رجوع") + "</span></div>" : btn("reset", ic("reset") + "استعادة الإعدادات الافتراضية", "da-link")}</div>
          </div>
          <aside class="da-left" id="daSummary" aria-label="ملخّص مباشر"></aside>
        </div>
      </div>`;
      summary();
    }
    function clearError() {
      find("#daError")?.remove();
      const f = find("[aria-invalid=true]");
      if (f) {
        f.removeAttribute("aria-invalid");
        f.removeAttribute("aria-describedby");
      }
    }
    function focusAt(selector, scroll = false) {
      const el = find(selector);
      el?.focus({ preventScroll: true });
      if (scroll) el?.scrollIntoView({ block: "center" });
    }
    function error(key, message) {
      const parts = key.split(".");
      const to = parts.length === 3 ? 1 : 0;
      if (stage !== to || (to && edit !== +parts[1])) {
        stage = to;
        if (to) edit = +parts[1];
        paint();
      }
      clearError();
      const el = find('[data-f="' + key + '"]');
      if (el) {
        el.setAttribute("aria-invalid", "true");
        el.setAttribute("aria-describedby", "daError");
        el.closest("label").insertAdjacentHTML(
          "afterend",
          '<div class="da-error da-wide" id="daError" role="alert">' + esc(message) + "</div>",
        );
        el.focus({ preventScroll: true });
        el.scrollIntoView({ block: "center" });
      } else api.notify(message);
      return false;
    }
    const integer = (value, min = 1) => Number.isSafeInteger(value) && value >= min && value <= cap;
    const valid = (v) => v && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) && Number.isFinite(Date.parse(v + "Z"));
    function checkSettings() {
      if (!c.name.trim()) return error("name", "يلزم إدخال اسم يظهر للمسوّقة.");
      if (!integer(c.min)) return error("min", "يلزم إدخال قيمة صحيحة من 1 إلى " + n(cap) + " ل.س.");
      for (const [k, t] of Object.entries(times))
        if (!valid(c[k])) return error(k, "يلزم إكمال حقل «" + t + "» بتاريخ ووقت صالحين.");
      if (c.start >= c.end) return error("end", "يجب أن تنتهي المبيعات بعد وقت البداية.");
      if (c.close < c.end) return error("close", "يلزم أن يكون إقفال الإيداع عند نهاية المبيعات أو بعدها.");
      if (c.draw < c.close) return error("draw", "يلزم أن يكون موعد السحب عند إقفال الإيداع أو بعده.");
      if (c.show < c.draw) return error("show", "يلزم أن يكون الإعلان عند السحب أو بعده.");
      if (Date.parse(c.show + "Z") - Date.parse(c.start + "Z") > 366 * 864e5)
        return error("show", "من بداية احتساب المبيعات حتى الإعلان 366 يومًا كحد أقصى.");
      if (c.double) {
        if (!products.some((p) => p.id === c.doubleProduct))
          return error("doubleProduct", "يلزم اختيار منتج متاح للمضاعفة.");
        if (!valid(c.doubleStart) || c.doubleStart < c.start || c.doubleStart >= c.end)
          return error("doubleStart", "يلزم اختيار بداية المضاعفة ضمن فترة المبيعات.");
        if (!valid(c.doubleEnd) || c.doubleEnd <= c.doubleStart || c.doubleEnd > c.end)
          return error("doubleEnd", "يجب أن تنتهي المضاعفة بعد بدايتها وقبل انتهاء المبيعات أو بالتزامن معه.");
      }
      return true;
    }
    function checkPrize(i) {
      const p = c.prizes[i],
        fail = (k, t) => error("prize." + i + "." + k, t);
      if (p.type === "gift" && !p.name.trim()) return fail("name", "يلزم إدخال اسم الجائزة العينية.");
      if (["cash", "points", "voucher"].includes(p.type) && !integer(p.amount))
        return fail("amount", "يلزم إدخال قيمة صحيحة من 1 إلى " + n(cap) + ".");
      if (p.type === "points" && p.amount > 1000000) return fail("amount", "الحد الأعلى مليون نقطة.");
      if (p.type === "product" && !products.some((row) => row.id === p.productId))
        return fail("productId", "يلزم اختيار منتج متاح.");
      if (!integer(p.count) || p.count > 500) return fail("count", "يلزم إدخال عدد الرابحات من 1 إلى 500.");
      if (!integer(p.cost, 0)) return fail("cost", "يلزم إدخال التكلفة رقمًا صحيحًا من صفر إلى " + n(cap) + " ل.س.");
      return true;
    }
    function checkAll() {
      if (!checkSettings()) return false;
      for (let i = 0; i < c.prizes.length; i++) if (!checkPrize(i)) return false;
      if (total() > 500)
        return error(
          "prize." + c.prizes.findIndex((p) => !p.grand && p.count > 1) + ".count",
          "يتجاوز المجموع 500 رابحة. يلزم خفض العدد في هذه الجائزة أو في جائزة أخرى.",
        );
      return true;
    }
    function adjust(p, key) {
      if (key === "type") {
        p.name = "";
        p.image = "";
        p.amount = { points: 1000, cash: 500, voucher: 1000 }[p.type] || 0;
        p.cost = { points: 0, cash: 500, voucher: 1000, product: get(p.productId).price, gift: 0 }[p.type];
      }
      if (key === "productId") {
        p.cost = get(p.productId).price;
        p.image = "";
      }
      if (key === "grand" && p.grand) {
        c.prizes.forEach((pr) => (pr.grand = pr === p));
        p.count = 1;
        c.prizes.splice(c.prizes.indexOf(p), 1);
        c.prizes.unshift(p);
        edit = 0;
      }
      if (p.type !== "gift") p.name = title(p);
    }
    function changed(el) {
      clearError();
      const path = el.dataset.f,
        parts = path.split("."),
        key = parts.at(-1),
        p = parts.length === 3 ? c.prizes[+parts[1]] : null,
        what = p || c;
      let v = el.type === "checkbox" ? el.checked : el.value;
      if (el.hasAttribute("data-number")) {
        const cleaned = v.replace(/[٠-٩۰-۹]/g, (d) => d.charCodeAt(0) & 15).replace(/[\s,٬]/g, "");
        if (!/^\d{0,11}$/.test(cleaned)) {
          el.value = what[key];
          api.notify("يلزم عدد صحيح حتى 11 رقمًا.");
          return;
        }
        if (el.value !== cleaned) el.value = cleaned;
        v = cleaned === "" ? "" : Number(cleaned);
      }
      if (v === what[key]) return;
      if (p && key === "amount" && p.type !== "points" && p.cost === p.amount) p.cost = v;
      if (!p && ["start", "end"].includes(key)) {
        const d = key === "start" ? "doubleStart" : "doubleEnd";
        if (c[d] === c[key] || !c.double) c[d] = v;
        const doubleField = find('[data-f="' + d + '"]');
        if (doubleField) doubleField.value = c[d];
        ["doubleStart", "doubleEnd"].forEach((f) => {
          const el = find('[data-f="' + f + '"]');
          if (el) el[key === "start" ? "min" : "max"] = v;
        });
      }
      what[key] = v;
      if (p) adjust(p, key);
      if (
        key === "double" &&
        v &&
        (!c.doubleStart || !c.doubleEnd || c.doubleStart < c.start || c.doubleEnd > c.end)
      ) {
        c.doubleStart = c.start;
        c.doubleEnd = c.end;
      }
      api.change(c);
      if (["repeat", "rule", "double", "type", "productId", "grand"].includes(key)) {
        const from = key === "grand" ? "prize." + edit + ".grand" : path;
        pending = "";
        paint();
        focusAt('[data-f="' + from + '"]' + (key === "rule" ? ":checked" : ""), key === "grand" && v);
      } else {
        if (p && key === "amount") find('[data-f="prize.' + edit + '.cost"]').value = p.cost;
        summary();
      }
    }
    async function upload(el) {
      const file = el.files?.[0],
        p = c.prizes[+el.dataset.upload],
        type = p.type;
      if (!file || processing) return;
      if (!/^(image\/(?:png|webp|jpeg))$/.test(file.type) || file.size > 12 * 1024 * 1024) {
        api.notify("يلزم اختيار صورة PNG أو JPEG أو WebP أصغر من 12 ميغابايت.");
        el.value = "";
        return;
      }
      processing = true;
      try {
        const bitmap = await createImageBitmap(file);
        const large = bitmap.width * bitmap.height > 16000000;
        bitmap.close();
        if (large) throw Error("أبعاد الصورة كبيرة");
        const url = await api.upload(file);
        if (!host.contains(el) || p.type !== type) return;
        p.image = url;
        api.change(c);
        paint();
        api.notify("أُضيفت صورة الجائزة.");
      } catch {
        api.notify("تعذّر تحميل صورة الجائزة. يمكن اختيار صورة أصغر من 16 مليون بكسل.");
        el.value = "";
      } finally {
        processing = false;
      }
    }
    host.oninput = (e) => {
      const el = e.target;
      if (el.dataset.f && el.tagName === "INPUT" && !["checkbox", "radio"].includes(el.type)) changed(el);
    };
    host.onchange = (e) => {
      const el = e.target;
      if (el.hasAttribute("data-upload")) return upload(el);
      if (el.dataset.f) changed(el);
    };
    host.onclick = (e) => {
      const b = e.target.closest("button[data-da]");
      if (!b || b.disabled) return;
      const cmd = b.dataset.da,
        i = Number(b.closest("[data-id]")?.dataset.id),
        p = c.prizes[i];
      if (processing) {
        api.notify("لحظة حتى تكتمل معالجة الصورة.");
        return;
      }
      pending = "";
      if (cmd === "preview" || cmd === "start") {
        if (!checkAll()) return;
        if (cmd === "preview") api.preview(c);
        else api.start(c, b);
        return;
      }
      if (cmd.startsWith("stage")) {
        const to = +cmd.at(-1);
        if ((to === 2 && !checkAll()) || (to === 1 && stage === 0 && !checkSettings())) return;
        stage = to;
        paint(true);
        focusAt("[aria-current=step]");
        host.scrollIntoView({ block: "start" });
        return;
      }
      if (cmd === "resetYes") {
        stage = 0;
        edit = 0;
        api.reset();
        host.scrollIntoView({ block: "start" });
        return;
      }
      let jump = "",
        scroll = false,
        save = false;
      if (cmd === "toggle") {
        edit = edit === i ? -1 : i;
        jump = '[data-id="' + i + '"] [data-da=toggle]';
      }
      if (cmd === "done") {
        if (!checkPrize(i)) return;
        edit = -1;
        jump = '[data-id="' + i + '"] [data-da=toggle]';
      }
      if (cmd === "reset") {
        pending = "reset";
        jump = "[data-da=cancel]";
        scroll = true;
      }
      if (cmd === "delete") {
        pending = "delete" + i;
        jump = "[data-da=cancel]";
      }
      if (cmd === "deleteYes" && c.prizes.length > 1) {
        c.prizes.splice(i, 1);
        if (edit === i) edit = -1;
        else if (edit > i) edit--;
        save = true;
        jump = '[data-id="' + Math.min(i, c.prizes.length - 1) + '"] [data-da=toggle]';
      }
      if (cmd === "up" || cmd === "down") {
        const j = i + (cmd === "down" ? 1 : -1);
        if (!p || !c.prizes[j] || p.grand || c.prizes[j].grand) return;
        [c.prizes[j], c.prizes[i]] = [c.prizes[i], c.prizes[j]];
        edit = edit === i ? j : edit === j ? i : edit;
        save = true;
        jump = '[data-id="' + j + '"] [data-da=toggle]';
        scroll = true;
      }
      if (cmd === "clear") {
        p.image = "";
        save = true;
      }
      if (cmd === "add") {
        if (total() >= 500 || c.prizes.length >= 50) {
          api.notify("الحد الأقصى 50 جائزة و500 رابحة. يلزم خفض العدد أولًا.");
          return;
        }
        edit = c.prizes.length;
        c.prizes.push({
          type: "voucher",
          name: "قسيمة شراء بقيمة " + money(500),
          productId: products[0]?.id || null,
          amount: 500,
          count: 1,
          cost: 500,
          image: "",
          grand: false,
        });
        save = true;
        jump = '[data-f="prize.' + edit + '.type"]';
        scroll = true;
      }
      if (save) api.change(c);
      paint();
      if (jump) focusAt(jump, scroll || cmd === "done");
    };
    if (edit >= c.prizes.length) edit = 0;
    paint(true);
  }
  return {
    render,
    first() {
      stage = 0;
      edit = 0;
    },
  };
}
