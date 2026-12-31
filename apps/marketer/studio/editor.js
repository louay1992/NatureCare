// Shared, local editor. Only callbacks in the signed-in sales app can persist a draft.
// No catalogue or credential passes through the customer preview channel here.
module.exports = function mount(root, input, actions, theme) {
  const { items, company, picks, pins } = input;
  const { icons, css } = theme;
  const assets = { oil: "https://shop.nature-care.net/v3/oil.webp", centella: "https://shop.nature-care.net/v3/centella.webp" };
  root.innerHTML =
    "<style>" +
    css +
    '</style><aside id="studio" dir="rtl" aria-label="تحرير المتجر"></aside><div id="toast" role="status" aria-live="polite"></div><div class="sr" id="announce" aria-live="polite"></div>';
  const $ = (s) => root.querySelector(s),
    $$ = (s) => Array.from(root.querySelectorAll(s)),
    studio = $("#studio");
  let config = input.config,
    statuses = input.status;
  let edit = null,
    tab = "offers",
    dirty = false,
    slide = 0,
    noticeTimer,
    undo = null,
    confirmAction = "",
    letter = "",
    nextNum = Date.now(),
    busy = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const index = new Map(items.map((p) => [p.id, p]));
  const by = (id) => (id ? index.get(id) || { id, name: "منتج غير متاح", missing: true } : null),
    cBy = (id) => config.cats.find((c) => c.id === id);
  const costs = Object.fromEntries(items.map((p) => [p.id, p.cost]));
  const fixedOffers = new Set(company.flatMap((o) => o.ids));
  const preview = (target = "home") => actions.preview(target);
  function members(key) {
    const b = section(key);
    if (!b || b.hide) return [];
    if (isSet(key)) return config[key].filter((x) => !x.hide).flatMap((x) => x.ids.map(by));
    if (key === "offers")
      return items.filter((p) => fixedOffers.has(p.id) || config.offers.some((o) => o.pid === p.id && !o.hide && !expired(o)));
    if (key === "pins" || key === "picks") return (key === "pins" ? pins : picks).filter((id) => index.has(id)).map(by);
    if (key === "recent") return [];
    if (key === "discovery") return items;
    if (key === "popular" || key === "fresh") return items.filter((p) => p[key]);
    if (b.category) return items.filter((p) => p.cat === b.category);
    return (b.products || []).filter((id) => index.has(id)).map(by);
  }
  function photo(p) {
    return (
      '<span class="photo" style="--tint:#edf5ed">' +
      (p?.image ? '<img decoding="async" loading="lazy" alt="" src="' + esc(p.image) + '">' : ic("image")) +
      "</span>"
    );
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const more = (key, n, count) => (n < count ? bn("more:" + key, "عرض المزيد", "sub wide") : "");
  let limit = 60;
  const ic = (k, n = 20) =>
    '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" width="' +
    n +
    '" height="' +
    n +
    '">' +
    (icons[k] || icons.leaf) +
    "</svg>";
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[x]);
  const num = (x) => Number(x).toLocaleString("ar-EG", { maximumFractionDigits: 2 }),
    money = (x) => "<bdi>" + num(x) + ' <span class="currency">ل.س</span></bdi>';
  const bn = (a, label, c = "", extra = "") =>
    '<button type="button" class="' + c + '" data-a="' + esc(a) + '" ' + extra + ">" + label + "</button>";
  const ib = (a, i, label, c = "", extra = "") =>
    bn(a, ic(i), "icon " + c, 'aria-label="' + esc(label) + '" title="' + esc(label) + '" ' + extra);
  const unique = () => String(++nextNum);
  const toast = (msg) => {
    clearTimeout(noticeTimer);
    $("#toast").textContent = msg;
    $("#toast").className = "on";
    noticeTimer = setTimeout(() => ($("#toast").className = ""), 2300);
  };
  function mini(p) {
    return '<span class="mini">' + photo(p) + "</span>";
  }
  const margin = (p) => p.price - costs[p.id],
    round = (x) => Math.round(x * 100) / 100;
  const plain = (x) =>
    String(x ?? "")
      .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
      .replace(/[۰-۹]/g, (d) => "۰۱۲۳۴۵۶۷۸۹".indexOf(d))
      .replace(/[٫,]/g, ".")
      .trim();
  const amount = (o) => Number(plain(o[o.kind]));
  const paid = (o) => (["bundle", "gift"].includes(o.kind) ? o.buy : 1);
  const rebate = (o, p) => (o.kind === "percent" ? round((p.price * amount(o)) / 100) : o.kind === "amount" ? amount(o) : 0);
  const driver = (o) => (o.kind === "gift" ? by(o.gift) : o.kind === "bundle" ? by(o.pid) : null);
  function figures(o) {
    const p = by(o.pid);
    if (!p || p.missing) return { p: null };
    const n = paid(o),
      cost = driver(o) ? costs[driver(o).id] : 0,
      cut = rebate(o, p),
      room = margin(p) * n;
    return { p, n, cost, cut, room, pay: round(n * p.price - cut), left: round(room - cost - cut) };
  }
  const expired = (o) => o.end && when(o.end) <= Date.now();
  function issue(o, checkDate = true) {
    const { p, room, left } = figures(o);
    if (!p) return "اختاري المنتج أولاً.";
    if (fixedOffers.has(o.pid)) return "عليه عرض شركة حالياً. اختاري منتجاً آخر.";
    if (config.offers.some((x) => x.id !== o.id && x.pid === p.id)) return "لهذا المنتج عرض ضمن «عروضي». عدّليه أو اختاري منتجاً آخر.";
    if (o.kind === "gift" && (!driver(o) || o.gift === o.pid)) return "اختاري هدية من منتج مختلف.";
    if (o.kind === "percent" && (!/^\d+$/.test(plain(o.percent)) || amount(o) < 1 || amount(o) > 90)) return "أدخلي نسبة صحيحة بين ١ و٩٠٪.";
    if (o.kind === "amount" && (!/^\d+(\.\d{1,2})?$/.test(plain(o.amount)) || !(amount(o) > 0)))
      return "أدخلي مبلغاً موجباً بمنزلتين عشريّتين على الأكثر.";
    if (o.kind === "gift" && !driver(o)?.available) return "الهدية غير متاحة حالياً.";
    if (p.skus.some((s) => s.price != null && rebate(o, s) > s.profit)) return "الخصم أكبر من ربحكِ على أحد الخيارات.";
    if (left < 0)
      return driver(o)
        ? "الربح لا يغطّي الهدية. زيدي عدد القطع المدفوعة أو اختاري هدية أقل تكلفة."
        : "الخصم أكبر من ربح القطعة. خفّضيه إلى " +
            (o.kind === "percent" ? num(Math.floor((100 * room) / p.price)) + "٪" : num(room) + " ل.س") +
            " أو أقل.";
    if (checkDate && expired(o)) return "انتهى الموعد. اختاري وقتاً لاحقاً أو امسحي الموعد.";
    if (checkDate && o.end && when(o.end) > Date.now() + 90 * 86400000) return "اختاري موعداً خلال الـ٩٠ يوماً القادمة.";
    return "";
  }
  function badge(o) {
    if (!o) return "";
    switch (o.kind) {
      case "bundle":
        return '<bdi dir="ltr">' + num(o.buy) + "‎ + ‎١</bdi> هدية";
      case "gift":
        return "هدية مع الشراء";
      case "multi":
        return "الثانية ٥٠٪";
      case "shipping":
        return "توصيل مجاني";
      default:
        return "خصم " + num(amount(o)) + (o.kind === "percent" ? "٪" : " ل.س");
    }
  }
  const units = (n) => (n === 1 ? "قطعة" : n === 2 ? "قطعتين" : num(n) + " قطع");
  const dateLabel = (o) =>
    o.end
      ? new Intl.DateTimeFormat("ar-EG", {
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZone: "Asia/Damascus",
        }).format(when(o.end))
      : "";
  const section = (id) => config.sections.find((c) => c.id === id) ?? { hide: true };
  const choices = (type) =>
    type === "product"
      ? items.filter((p) => p.available).map((p) => ({ id: p.id, name: p.name, brand: p.brand, p }))
      : type === "category"
        ? config.cats
            .filter((c) => items.some((p) => p.available && p.cat === c.id))
            .map((c) => ({ id: c.id, name: c.title, p: by(c.img) }))
        : config.sections
            .filter((s) => !["ads", "cats"].includes(s.id) && members(s.id).length)
            .map((s) => ({ id: s.id, name: s.title, p: members(s.id)[0] }));
  const choice = (a) => choices(a.type).find((c) => c.id === a.dest);
  const typeText = { product: "منتج", category: "تصنيف", set: "قسم" };
  const when = (s) => (s ? Date.parse(s + ":00+03:00") : 0);
  function status(a) {
    return a.hide
      ? "مخفي"
      : !choice(a)
        ? "وجهة غير متاحة"
        : a.end && when(a.end) <= Date.now()
          ? "منتهٍ"
          : a.start && when(a.start) > Date.now()
            ? "مجدول"
            : "ظاهر";
  }
  const visible = () => config.ads.filter((a) => status(a) === "ظاهر");
  const adRoute = (a) => ({ product: "product", category: "cat", set: "group" })[a.type] + ":" + a.dest;
  function artwork(a, live = false) {
    const light = a.image === "oil",
      custom = !!a.url && !a.plain;
    const text = a.plain
      ? ""
      : '<span class="copy ' +
        ((a.title || "").length > 13 || (a.button || "").length > 15 ? "long" : "") +
        '">' +
        (a.brand ? '<em dir="ltr">' + esc(a.brand) + "</em>" : "") +
        "<b>" +
        esc(a.title || "عنوان الإعلان") +
        "</b><span>" +
        esc(a.button || "اكتشف الآن") +
        ic("chevron-left", 14) +
        "</span></span>";
    const art =
      '<img decoding="async" class="art" style="object-position:' +
      Number(a.x) +
      "% " +
      Number(a.y) +
      '%" src="' +
      esc(a.url || assets[a.image]) +
      '" alt="">' +
      text;
    const cls = "ad" + (custom ? " custom" : "") + (light ? " light" : "");
    return live
      ? bn("openad:" + a.id, art, cls, 'aria-label="' + esc(a.title + " • " + choice(a)?.name) + '"')
      : '<div class="' + cls + '">' + art + "</div>";
  }
  const empty = (title, text, action = "home", label = "تصفّح المتجر") =>
    '<div class="empty">' + ic("leaf", 39) + "<h2>" + title + "</h2><p>" + text + "</p>" + bn(action, label, "sub") + "</div>";
  const norm = (x) =>
    String(x)
      .toLowerCase()
      .replace(/[أإآ]/g, "ا")
      .replace(/[\u064b-\u065f]/g, "")
      .trim();
  function modes() {
    const tabs = [
      ["offers", "tags", "عروضي"],
      ["collections", "layers", "المجموعات"],
      ["routines", "list-ordered", "روتيناتي"],
      ["ads", "images", "الإعلانات"],
      ["sections", "panels-top-left", "الأقسام"],
      ["cats", "layout-grid", "التصنيفات"],
    ];
    return (
      '<div class="seg tabs">' +
      tabs.map(([k, i, t]) => bn("tab:" + k, ic(i, 17) + t, tab === k ? "on" : "", 'aria-pressed="' + (k === tab) + '"')).join("") +
      "</div>"
    );
  }
  function orderRow(s, i) {
    const ad = tab === "ads",
      cat = tab === "cats",
      len = config[tab].length;
    const statusLabel = ad ? status(s) : s.hide ? "مخفي" : "ظاهر";
    const info = ad
      ? typeText[s.type] + " • " + (choice(s)?.name || "غير متاح")
      : cat
        ? num(items.filter((p) => p.cat === s.id).length) + " منتج"
        : s.id === "ads"
          ? "بانر متحرّك"
          : s.id === "cats"
            ? s.style === "round"
              ? "دوائر"
              : "بطاقات"
            : isSet(s.id)
              ? num(config[s.id].filter((x) => !x.hide).length) + " ظاهرة"
              : s.style === "grid"
                ? "شبكة"
                : "شريط أفقي";
    const ico =
      s.id === "ads"
        ? "images"
        : s.id === "cats"
          ? "layout-grid"
          : s.id === "offers"
            ? "badge-percent"
            : s.id === "fresh"
              ? "sparkles"
              : s.id === "picks"
                ? "heart"
                : "layers";
    const preview = ad
      ? '<div class="hero">' + artwork(s) + "</div>"
      : cat
        ? mini(by(s.img))
        : '<span class="typepic">' + ic(ico) + "</span>";
    return (
      '<div class="block ' +
      (s.hide ? "muted" : "") +
      '" data-index="' +
      i +
      '">' +
      (ad ? preview : "") +
      '<div class="rowbar">' +
      ib("grip:" + i, "grip-vertical", "سحب " + s.title, "grip", 'data-grip="' + i + '"') +
      (ad ? "" : preview) +
      '<div class="grow text"><b>' +
      esc(s.title) +
      "</b><small>" +
      esc(info) +
      "</small></div>" +
      bn("change:" + i, ic("pencil", 15) + "تعديل", "edit", 'aria-label="تعديل ' + esc(s.title) + '"') +
      "</div>" +
      '<div class="controls">' +
      ib("up:" + i, "arrow-up", "رفع " + s.title, "", i === 0 ? "disabled" : "") +
      ib("down:" + i, "arrow-down", "خفض " + s.title, "", i === len - 1 ? "disabled" : "") +
      bn(
        "hide:" + i,
        ic(s.hide ? "eye-off" : "eye", 18) + statusLabel,
        "toggle",
        'style="padding-inline:6px;font-size:.81rem" aria-label="' + esc((s.hide ? "إظهار " : "إخفاء ") + s.title) + '"',
      ) +
      (ad
        ? bn("test:" + i, "جرّبي الرابط " + ic("arrow-left", 16), "link", choice(s) ? "" : "disabled")
        : cat
          ? bn("test:" + i, "معاينة", "link")
          : bn("test:" + i, "معاينة", "link")) +
      "</div></div>"
    );
  }
  function desk() {
    if (creative()) return creativeDesk();
    const ad = tab === "ads",
      cat = tab === "cats";
    const title = ad ? "إعلانات الواجهة" : cat ? "تصنيفات الواجهة" : "أقسام الرئيسية";
    const help = ad
      ? 'المقاس المقترح <bdi dir="ltr">1600 × 750 px</bdi>. اضغطي على الإعلان في المتجر لتجربة وجهته.'
      : cat
        ? "رتّبي التصنيفات وغيّري أسماءها على الواجهة. الإخفاء من الرئيسية يبقي التصنيف في «كل الأقسام»."
        : "اسحبي أي قسم من المقبض أو استخدمي الأسهم. إخفاء القسم يبقي منتجاته متاحة بالبحث.";
    return (
      '<div class="edHead between"><div><h1>تحرير المتجر</h1><small>' +
      esc(input.name) +
      "</small></div>" +
      bn("preview", ic("eye", 17) + "معاينة", "sub") +
      "</div>" +
      modes() +
      '<div class="between sTitle"><h2>' +
      title +
      "</h2>" +
      (cat ? "" : bn("new", ic("plus", 17) + (ad ? "إعلان جديد" : "إضافة قسم"), "main")) +
      '</div><p class="help">' +
      help +
      "</p>" +
      '<div class="between" style="min-height:48px"><div class="feedback">' +
      ic("circle-check", 16) +
      "مسوّدة المتجر" +
      "</div>" +
      (undo ? bn("undo", ic("undo-2", 17) + "تراجع", "link") : "") +
      "</div>" +
      ((ad && section("ads").hide) || (cat && section("cats").hide)
        ? '<div class="smalltip">هالقسم مخفي حالياً. فعّلي ظهوره من «الأقسام».</div>'
        : "") +
      '<div class="list">' +
      (config[tab].map(orderRow).join("") || empty("لا إعلانات بعد", "أضيفي أول صورة وحددي وجهتها.", "new", "إضافة إعلان")) +
      "</div>" +
      '<footer><p class="hint">ما بتظهر التعديلات للزبائن قبل النشر.</p>' +
      bn("preview", "شوفي المتجر " + ic("arrow-left", 17), "main") +
      "</footer>"
    );
  }
  const field = (key, label, max, placeholder = "") =>
    '<label class="formline"><span>' +
    label +
    '</span><input class="field" id="f-' +
    key +
    '" data-field="' +
    key +
    '" value="' +
    esc(edit.data[key]) +
    '" maxlength="' +
    max +
    '" placeholder="' +
    esc(placeholder) +
    '"></label>';
  const picker = (title = "اختاري الوجهة") =>
    '<div class="formline"><span>' +
    title +
    '</span><label class="search" style="margin-bottom:3px">' +
    ic("search", 18) +
    '<input id="lookup" autocomplete="off" placeholder="بحث بالاسم" aria-label="بحث بالاسم" value="' +
    esc(letter) +
    '"></label><div class="picker" id="picker">' +
    pickRows() +
    '</div><div id="chosen">' +
    chosen() +
    "</div></div>";
  function selected() {
    const a = edit.data;
    return tab === "ads" ? choice(a) : a.category ? choices("category").find((c) => c.id === a.category) : null;
  }
  function chosen() {
    const p = selected(),
      a = edit.data;
    return (
      '<div class="chosen">' +
      ic("link", 16) +
      '<div class="grow">' +
      (p
        ? esc(p.name)
        : tab === "sections" && edit.pool === "products"
          ? "المختار • " + num((a.products || []).length)
          : "اختاري من القائمة") +
      "</div>" +
      (p && tab === "ads" ? bn("target", "جرّبي الرابط", "link") : "") +
      "</div>"
    );
  }
  function pickRows() {
    const a = edit.data,
      multi = edit.pool === "products",
      list = choices(tab === "ads" ? a.type : multi ? "product" : "category").filter((c) =>
        norm(c.name + " " + (c.brand || "")).includes(norm(letter)),
      );
    return (
      list
        .slice(0, limit)
        .map((c) => {
          const sel = multi ? (a.products || []).includes(c.id) : c.id === (tab === "ads" ? a.dest : a.category);
          return bn(
            "pick:" + c.id,
            mini(c.p) +
              '<span class="grow">' +
              esc(c.name) +
              (c.brand ? "<small>" + esc(c.brand) + "</small>" : "") +
              "</span>" +
              (sel ? ic("circle-check") : "<span></span>"),
            "pick" + (sel ? " active" : ""),
            'aria-pressed="' + sel + '"',
          );
        })
        .join("") + more("target", limit, list.length) || '<p class="box">ما في نتائج. جرّبي اسماً آخر.</p>'
    );
  }
  function options(opts, on, action) {
    return (
      '<div class="seg">' +
      Object.entries(opts)
        .map(([k, t]) => bn(action + ":" + k, t, on === k ? "on" : "", 'aria-pressed="' + (k === on) + '"'))
        .join("") +
      "</div>"
    );
  }
  function adForm(a) {
    const range = (key, title) =>
      '<label class="formline"><span>' +
      title +
      '</span><input type="range" min="0" max="100" step="1" value="' +
      a[key] +
      '" data-field="' +
      key +
      '"></label>';
    const date = (key, title) =>
      '<label class="formline"><span>' +
      title +
      '</span><input class="field" dir="ltr" type="datetime-local" value="' +
      esc(a[key]) +
      '" data-field="' +
      key +
      '"></label>';
    return (
      '<div class="hero" id="adPreview">' +
      artwork(a) +
      '</div><div class="stack"><div class="between"><div><b>صورة الإعلان</b><small><bdi dir="ltr">1600 × 750 px</bdi> مقترح</small></div><label class="upload btn sub">' +
      ic("upload", 18) +
      'اختيار صورة<input id="file" type="file" accept="image/png,image/jpeg,image/webp" aria-label="اختيار صورة الإعلان"></label></div>' +
      '<div class="pickers">' +
      ["centella", "oil"]
        .map((k) =>
          bn(
            "preset:" + k,
            '<img loading="lazy" decoding="async" alt="' + (k === "oil" ? "زيت السعد" : "السنتيلا") + '" src="' + assets[k] + '">' + (a.image === k ? ic("check", 24) : ""),
            "",
            'aria-pressed="' + (a.image === k) + '"',
          ),
        )
        .join("") +
      '</div><small>JPG أو PNG أو WebP. اتركي جهة اليمين للنص، وعايني القصّ قبل الحفظ.</small><p class="error" id="fileError" role="alert"></p></div>' +
      (a.url
        ? '<div class="box"><p>' +
          esc(a.size) +
          "</p><small>" +
          (a.low ? "دقّة الصورة أقل من المقاس المقترح. " : "") +
          "حرّكي الصورة داخل الإطار لاختيار الجزء الظاهر.</small>" +
          range("x", "يمين ويسار") +
          range("y", "أعلى وأسفل") +
          "</div>"
        : "") +
      field("title", a.plain ? "اسم الإعلان لقارئ الشاشة" : "عنوان الإعلان", 27, "مثلاً، عناية الصيف") +
      '<label class="check"><input type="checkbox" id="plain" ' +
      (a.plain ? "checked" : "") +
      ">التصميم جاهز وفيه كتابة، اعرضي الصورة وحدها</label>" +
      (!a.plain
        ? '<div class="sides">' + field("brand", "العلامة (اختياري)", 15) + field("button", "نص الزر", 18, "اكتشف الآن") + "</div>"
        : "") +
      '<div class="formline"><span>وين بينتقل الزبون عند الضغط؟</span>' +
      options(typeText, a.type, "type") +
      "</div>" +
      picker() +
      "<details " +
      (edit.dates ? "open" : "") +
      ' id="schedule"><summary class="btn">' +
      ic("calendar-clock", 18) +
      "موعد الظهور (اختياري) " +
      ic("chevron-down", 16) +
      '</summary><small>بتوقيت دمشق. اتركي الحقلين فارغين ليبقى الإعلان ظاهراً.</small><div class="stack" style="margin-top:9px">' +
      date("start", "يبدأ في") +
      date("end", "ينتهي في") +
      "</div></details>"
    );
  }
  function sectionForm(a) {
    if (isSet(a.id)) return field("title", "عنوان القسم", 32) + bn("tab:" + a.id, ic("layers") + "إدارة " + titles[a.id], "sub wide");
    if (tab === "cats")
      return (
        '<div class="row">' +
        mini(by(a.img)) +
        esc(cBy(a.id).title) +
        "</div>" +
        field("title", "اسم التصنيف في المتجر", 24) +
        '<p class="hint">يتبدّل الاسم المعروض هنا فقط، ولا يتغيّر تصنيف الكتالوج الأصلي.</p>'
      );
    if (a.id === "ads")
      return (
        '<div class="box">يظهر شريط الإعلانات في الموقع اللي اخترتيه ضمن الأقسام. الصور والروابط إلها محرّر خاص.</div>' +
        bn("openads", "تحرير الإعلانات " + ic("arrow-left"), "sub wide")
      );
    const cats = a.id === "cats",
      custom = a.custom;
    return (
      field("title", "عنوان القسم", 32, "مثلاً، عناية المساء") +
      '<div class="formline"><span>طريقة العرض</span>' +
      options(cats ? { tiles: "بطاقات", round: "دوائر" } : { grid: "شبكة", rail: "شريط أفقي" }, a.style, "style") +
      "</div>" +
      (custom
        ? '<div class="formline"><span>محتوى القسم</span>' +
          options({ category: "تصنيف كامل", products: "منتجات أحدّدها" }, edit.pool, "pool") +
          "</div>" +
          picker("محتوى القسم")
        : '<div class="box"><small>' +
          (cats
            ? "عدّلي أسماء التصنيفات وترتيبها من تبويب «التصنيفات»."
            : "يعرض القسم محتواه تلقائياً، وتظهر كل المنتجات عند الضغط على «عرض الكل».") +
          "</small></div>")
    );
  }
  function form() {
    if (creative()) return creativeForm();
    const a = edit.data,
      ad = tab === "ads",
      name = ad ? "الإعلان" : tab === "cats" ? "التصنيف" : "القسم",
      title = edit.index < 0 ? (ad ? "إعلان جديد" : "قسم جديد") : "تعديل " + name;
    return (
      '<div class="head">' +
      ib("close", "chevron-right", "العودة") +
      "<h1>" +
      title +
      "</h1>" +
      (edit.index >= 0 && (ad || a.custom) ? ib("remove", "trash", "حذف " + name) : "") +
      '</div><div class="fields">' +
      (ad ? adForm(a) : sectionForm(a)) +
      '<label class="check"><input id="visible" type="checkbox" ' +
      (!a.hide ? "checked" : "") +
      ">عرض " +
      name +
      ' على الرئيسية</label><p class="error" id="error" role="alert" tabindex="-1"></p><div class="formfoot">' +
      bn("save", ic("check", 19) + "حفظ في المسوّدة", "main") +
      bn("close", "إلغاء", "sub") +
      "</div></div>"
    );
  }
  function editor(y = 0) {
    studio.innerHTML =
      '<div class="editor">' +
      (confirmAction
        ? '<div class="confirm" role="alert"><b>' +
          (confirmAction === "remove"
            ? "حذف العنصر من المسوّدة؟"
            : confirmAction.startsWith("pause-")
              ? "إيقاف العرض فوراً للزبائن وفي المسوّدة؟"
              : "الخروج من دون حفظ التعديل؟") +
          '</b><div class="row">' +
          bn(
            "confirm",
            confirmAction.startsWith("pause-") ? "إيقاف العرض" : confirmAction === "remove" ? "حذف" : "تجاهل التعديل",
            "danger",
          ) +
          bn("stay", "رجوع", "sub") +
          "</div></div>"
        : "") +
      "<div " +
      (confirmAction ? "inert" : "") +
      ">" +
      (edit ? form() : desk()) +
      "</div></div>";
    studio.scrollTop = y;
  }
  function begin(index = -1) {
    if (creative()) return startCreative(index);
    letter = "";
    dirty = false;
    confirmAction = "";
    const prev = config[tab][index];
    const data = prev
      ? clone(prev)
      : tab === "ads"
        ? { id: unique(), title: "", brand: "", button: "اكتشف الآن", image: "centella", type: "product", dest: "", x: 50, y: 50 }
        : { id: unique(), title: "", custom: true, style: "grid", products: [] };
    edit = { data, index, returnY: studio.scrollTop, pool: data.category ? "category" : "products", dates: !!(data.start || data.end) };
    editor();
  }
  function checkpoint() {
    undo = { cfg: clone(config), tab, slide };
  }

  async function refresh(y = studio.scrollTop, pause, form) {
    if (busy) return;
    busy = true;
    const before = undo;
    editor(y);
    studio.inert = true;
    studio.setAttribute("aria-busy", "true");
    try {
      const fresh = await actions.save(config, pause);
      statuses = fresh.status;
      config = fresh.config;
      editor(y);
      toast("حُفظ التعديل في المسوّدة");
    } catch (error) {
      if (before) config = before.cfg;
      if (form) {
        edit = form;
        dirty = true;
      }
      undo = null;
      editor(y);
      toast(error.message || "تعذّر الحفظ. أعيدي المحاولة");
    } finally {
      busy = false;
      studio.inert = false;
      studio.removeAttribute("aria-busy");
    }
  }
  function move(from, to) {
    if (isSet(tab) && edit) return reorder(from, to);
    const arr = config[tab];
    if (from === to || from < 0 || to < 0 || to >= arr.length) return;
    const list = $$(".list .block"),
      old = list.map((el) => el.getBoundingClientRect().top);
    let mapping = arr.map((_, i) => i);
    checkpoint();
    arr.splice(to, 0, arr.splice(from, 1)[0]);
    mapping.splice(to, 0, mapping.splice(from, 1)[0]);
    slide = 0;
    refresh();
    const blocks = $$(".list .block");
    if (!reduced.matches)
      blocks.forEach((b, j) => {
        const dy = old[mapping[j]] - b.getBoundingClientRect().top;
        if (dy)
          b.animate([{ transform: "translateY(" + dy + "px)" }, { transform: "none" }], {
            duration: 285,
            easing: "cubic-bezier(.22,.82,.22,1)",
          });
      });
    blocks[to].querySelector(".grip")?.focus({ preventScroll: true });
    $("#announce").textContent = "تم نقل " + arr[to].title + " إلى الموضع " + num(to + 1);
  }
  function warn(msg) {
    $("#error").textContent = msg;
    $("#error").focus();
    $("#error").scrollIntoView({ block: "center" });
  }
  function save() {
    if (creative()) return saveCreative();
    const a = edit.data;
    a.title = a.title.trim();
    if (!a.title) return warn("اكتبي اسماً قبل حفظ المسوّدة.");
    if (tab === "ads") {
      if (edit.index < 0 && config.ads.length >= 12) return warn("الحد الأعلى ١٢ إعلاناً.");
      if (!choice(a)) return warn("اختاري وجهة صالحة للإعلان.");
      if (a.start && a.end && when(a.start) >= when(a.end)) return warn("موعد النهاية لازم يكون بعد موعد البداية.");
      if (a.end && when(a.end) <= Date.now() && !a.hide) return warn("انتهى هذا الموعد. اختاري نهاية لاحقة أو أخفي الإعلان.");
      if (!a.plain && !a.button.trim()) a.button = "اكتشف الآن";
    }
    if (tab === "sections" && edit.index < 0 && config.sections.length >= 32) return warn("الحد الأعلى ٣٢ قسماً.");
    if (a.custom && !a.category && !a.products?.length) return warn("حدّدي تصنيفاً أو منتجاً واحداً على الأقل.");
    checkpoint();
    const y = edit.index < 0 ? 0 : edit.returnY;
    if (edit.index < 0) config[tab].unshift(a);
    else config[tab][edit.index] = a;
    if (tab === "ads")
      slide = Math.max(
        0,
        visible().findIndex((x) => x.id === a.id),
      );
    const form = edit;
    dirty = false;
    edit = null;
    confirmAction = "";
    refresh(y, undefined, form);
  }
  function leave() {
    const pos = edit?.returnY || 0;
    dirty = false;
    edit = null;
    confirmAction = "";
    editor(pos);
  }
  function test(i) {
    const a = config[tab][i];
    if (tab === "ads") return preview(adRoute(a));
    if (tab === "cats") return preview("cat:" + a.id);
    preview(a.id === "ads" ? "home" : a.id === "cats" ? "cats" : "group:" + a.id);
  }
  function showConfirm(a) {
    confirmAction = a;
    editor();
    $(".confirm button").focus();
  }
  function accept() {
    const op = confirmAction;
    confirmAction = "";
    if (op.startsWith("pause-")) {
      const x = config.offers[Number(op.slice(6))];
      undo = null;
      return refresh(0, x.id);
    }
    if (op === "close") return leave();
    if (op.startsWith("switch-")) {
      tab = op.slice(7);
      dirty = false;
      edit = null;
      return editor();
    }
    config[tab].splice(edit.index, 1);
    edit = null;
    slide = 0;
    dirty = false;
    refresh(0);
  }
  async function upload(file) {
    if (!file) return;
    const before = edit;
    const fail = (t) => {
      if ($("#fileError")) $("#fileError").textContent = t;
    };
    if (!["image/jpeg", "image/webp", "image/png"].includes(file.type)) return fail("اختاري صورة JPG أو PNG أو WebP.");
    const btn = $('[data-a="save"]');
    btn.disabled = true;
    const u = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = u;
      await img.decode();
      if (before !== edit || !edit) return;
      const w = img.naturalWidth,
        h = img.naturalHeight,
        scale = Math.min(1, 2400 / Math.max(w, h)),
        canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      let quality = 0.92,
        jpeg = canvas.toDataURL("image/jpeg", quality);
      while (jpeg.length > 2750000 && quality > 0.45) {
        quality -= 0.1;
        jpeg = canvas.toDataURL("image/jpeg", quality);
      }
      const uploaded = await actions.upload(jpeg);
      if (before !== edit || !edit) return;
      Object.assign(edit.data, {
        image: "upload",
        ...uploaded,
        x: 50,
        y: 50,
        axis: w / h > 32 / 15 ? "x" : "y",
        size: "الأبعاد الأصلية " + w + " × " + h + " بكسل",
        low: w < 1600 || h < 750,
      });
      dirty = true;
      editor(0);
    } catch {
      fail("تعذّرت قراءة الصورة. جرّبي ملفاً آخر.");
    } finally {
      btn.disabled = false;
      URL.revokeObjectURL(u);
    }
  }
  let drag,
    ignoreUntil = 0;
  root.addEventListener("pointerdown", (e) => {
    const g = e.target.closest("[data-grip]");
    if (g && e.isPrimary) {
      const from = +g.dataset.grip,
        blocks = $$(".list .block"),
        rects = blocks.map((b) => b.getBoundingClientRect());
      g.setPointerCapture(e.pointerId);
      drag = { g, from, to: from, y: e.clientY, st: studio.scrollTop, blocks, rects };
      return;
    }
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const d = drag,
      dir = e.clientY - d.y;
    if (Math.abs(dir) < 5 && !d.moved) return;
    d.moved = true;
    const bounds = studio.getBoundingClientRect();
    if (e.clientY < bounds.top + 42) studio.scrollTop -= 10;
    else if (e.clientY > bounds.bottom - 42) studio.scrollTop += 10;
    const delta = dir + studio.scrollTop - d.st,
      mid = d.rects[d.from].top + d.rects[d.from].height / 2 + delta;
    const block = d.blocks[d.from];
    block.classList.add("dragging");
    block.style.transform = "translateY(" + delta + "px)";
    d.to = d.rects.reduce(
      (best, r, k) => (Math.abs(mid - r.top - r.height / 2) < Math.abs(mid - d.rects[best].top - d.rects[best].height / 2) ? k : best),
      0,
    );
    d.blocks.forEach((b, j) => {
      b.classList.toggle("over", j === d.to && j < d.from);
      b.classList.toggle("after", j === d.to && j > d.from);
    });
  });
  function drop(e) {
    if (drag) {
      const d = drag;
      drag = null;
      d.blocks.forEach((b) => {
        b.classList.remove("dragging", "over", "after");
        b.style.removeProperty("transform");
      });
      if (e.type === "pointerup" && d.moved) {
        ignoreUntil = Date.now() + 180;
        move(d.from, d.to);
      }
    }
  }
  root.addEventListener("pointerup", drop);
  root.addEventListener("pointercancel", drop);
  root.addEventListener("keydown", (e) => {
    if (e.target.hasAttribute("data-grip") && ["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      const n = +e.target.dataset.grip;
      move(n, n + (e.key === "ArrowDown" ? 1 : -1));
    }

    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      back();
    }
  });
  root.addEventListener("input", (e) => {
    const t = e.target,
      k = t.dataset.field;
    if (creative() && edit && creativeInput(t)) return;
    if (t.id === "lookup") {
      limit = 60;
      letter = t.value;
      $("#picker").innerHTML = pickRows();
      return;
    }
    if (!edit) return;
    if (k) {
      edit.data[k] = t.type === "range" ? +t.value : t.value;
      dirty = true;
      if ($("#adPreview")) $("#adPreview").innerHTML = artwork(edit.data);
    }
    if (t.id === "visible") {
      edit.data.hide = !t.checked;
      dirty = true;
    }
    if (t.id === "plain") {
      edit.data.plain = t.checked;
      dirty = true;
      editor(studio.scrollTop);
    }
  });
  root.addEventListener("change", (e) => {
    if (e.target.id === "file") upload(e.target.files[0]);
  });
  root.addEventListener(
    "toggle",
    (e) => {
      if (e.target.id === "schedule" && e.target.isConnected && edit) edit.dates = e.target.open;
    },
    true,
  );
  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || Date.now() < ignoreUntil) return;
    const a = b.dataset.a,
      [act, k] = a.split(":"),
      i = +k;
    if (confirmAction && studio.contains(b) && !["confirm", "stay"].includes(act)) return;
    if (["tab", "inspect", "new", "change", "preview"].includes(act)) $("#toast").className = "";
    if (busy) return;
    if (act === "more") {
      limit += 60;
      if (k === "item") updateRows();
      else $("#picker").innerHTML = pickRows();
      return;
    }
    if (creativeAction(act, k, i)) return;
    if (act === "preview") return preview();
    if (act === "tab" && tab === k && !edit) {
      studio.scrollTop = 0;
      return;
    }
    if (act === "tab" && edit && dirty) {
      return showConfirm("switch-" + k);
    }
    if (act === "tab" || act === "openads") {
      tab = k || "ads";
      edit = null;
      dirty = false;
      confirmAction = "";
      editor();
      return;
    }
    if (act === "new") return begin();
    if (act === "change") return begin(i);
    if (act === "test") return test(i);
    if (act === "close") return dirty ? showConfirm("close") : leave();
    if (act === "remove") return showConfirm(act);
    if (act === "confirm") return accept();
    if (act === "stay") {
      confirmAction = "";
      return editor();
    }
    if (act === "save") return save();
    if (act === "up" || act === "down") return move(i, i + (act === "down" ? 1 : -1));
    if (act === "hide") {
      checkpoint();
      const obj = config[tab][i];
      obj.hide = !obj.hide;
      slide = 0;
      refresh();
      return;
    }
    if (act === "undo" && undo) {
      const last = undo;
      checkpoint();
      config = last.cfg;
      slide = last.slide;
      tab = last.tab;
      refresh();
      return;
    }
    if (act === "grip") {
      if (e.detail !== 0) toast("اسحبي من المقبض أو استخدمي الأسهم");
      return;
    }
    if (!edit) return;
    const d = edit.data,
      y = studio.scrollTop;
    if (act === "target" && selected()) return preview(adRoute(d));
    if (act === "pick") {
      if (tab === "ads") d.dest = k;
      else if (edit.pool === "products") {
        if (!d.products.includes(k) && d.products.length >= 30) return toast("اختاري حتى ٣٠ منتجاً");
        d.products = d.products.includes(k) ? d.products.filter((v) => v !== k) : [...d.products, k];
      } else d.category = k;
      dirty = true;
      const offset = $("#picker").scrollTop;
      $("#picker").innerHTML = pickRows();
      $("#picker").scrollTop = offset;
      $("#chosen").innerHTML = chosen();
      $("#error").textContent = "";
      $$(".pick")
        .find((el) => el.dataset.a === a)
        ?.focus({ preventScroll: true });
      return;
    }
    if (act === "type" && k !== d.type) {
      d.type = k;
      d.dest = "";
      letter = "";
    } else if (act === "style") d.style = k;
    else if (act === "pool" && k !== edit.pool) {
      edit.pool = k;
      d.category = "";
      d.products = [];
      letter = "";
    } else if (act === "preset") {
      d.image = k;
      delete d.path;
      d.url = "";
      d.x = 50;
      d.y = 50;
    } else return;
    dirty = true;
    editor(y);
  });
  const isSet = (k) => k === "collections" || k === "routines",
    creative = () => tab === "offers" || isSet(tab);
  const caps = { collections: 8, routines: 3, offers: 12 },
    titles = { offers: "عروضي", collections: "مجموعاتي", routines: "روتيناتي" },
    singular = { offers: "العرض", collections: "المجموعة", routines: "الروتين" },
    creation = { offers: "عرض جديد", collections: "مجموعة جديدة", routines: "روتين جديد" };
  const countSet = (key, x) =>
    key === "routines"
      ? x.ids.length === 2
        ? "خطوتان"
        : num(x.ids.length) + " خطوات"
      : x.ids.length === 1
        ? "منتج واحد"
        : x.ids.length === 2
          ? "منتجان"
          : num(x.ids.length) + (x.ids.length < 11 ? " منتجات" : " منتجاً");
  function montage(x) {
    const ids = [...x.ids];
    if (x.cover) ids.unshift(...ids.splice(ids.indexOf(x.cover), 1));
    return (
      '<span class="montage">' +
      ids
        .slice(0, 3)
        .map((id) => photo(by(id)))
        .join("") +
      "</span>"
    );
  }
  function summaryOffer(o) {
    const p = by(o.pid),
      gift = driver(o);
    return (
      '<div class="offerArt" style="--tint:' +
      "#ecf3eb" +
      '">' +
      photo(p) +
      (o.kind === "gift" ? "<i>" + photo(gift) + "</i>" : "") +
      '</div><div class="grow"><span class="labelDeal">' +
      ic(gift ? "gift" : "tags", 16) +
      badge(o) +
      "</span><h3>" +
      esc(p.name) +
      "</h3><small>" +
      (gift
        ? "مع كل " + units(o.buy) + " • " + (o.kind === "gift" ? esc(gift.name) : "قطعة إضافية من نفس المنتج")
        : o.kind === "shipping"
          ? "التوصيل على الشركة"
          : o.kind === "multi"
            ? "نصف السعر لكل قطعة ثانية"
            : "على كل قطعة") +
      "</small></div>"
    );
  }
  function offerRow(o, j) {
    const { pay, left, n } = figures(o),
      done = expired(o);
    const state = esc(statuses[o.id]?.label || (done ? "منتهٍ" : o.hide ? "متوقف" : "في المسوّدة"));
    return (
      '<div class="creativeCard ' +
      (o.hide || done ? "off" : "") +
      '"><div class="between"><span class="standing">' +
      ic(o.hide ? "eye-off" : done ? "clock-3" : "circle-check", 14) +
      state +
      "</span><small>" +
      (o.end ? "حتى " + dateLabel(o) : "بلا تاريخ انتهاء") +
      '</small></div><div class="row lead">' +
      summaryOffer(o) +
      "</div>" +
      '<div class="figures"><div><small>يدفع الزبون' +
      (n > 1 ? " عن " + units(n) : "") +
      "</small><b>" +
      (Number.isFinite(pay) ? money(pay) : "—") +
      "</b></div><div><small>ربحكِ بعد العرض</small><b>" +
      (Number.isFinite(left) ? money(left) : "—") +
      "</b></div></div>" +
      (statuses[o.id]?.note ? "<small>" + esc(statuses[o.id].note) + "</small>" : "") +
      cardTools(o, j, done) +
      "</div>"
    );
  }
  function cardTools(x, i, done = false) {
    return (
      '<div class="cardTools">' +
      bn("change:" + i, ic("pencil", 16) + "تعديل", "sub") +
      (tab === "offers" ? bn("clone:" + i, ic("copy", 16) + "نسخ", "link") : "") +
      bn(
        "pause:" + i,
        ic(x.hide ? "eye" : "eye-off", 16) + (tab === "offers" ? (x.hide ? "تفعيل" : "إيقاف") : x.hide ? "إظهار" : "إخفاء"),
        "link",
        done ? "disabled" : "",
      ) +
      bn("inspect:" + i, ic("eye", 16) + "معاينة", "link", x.hide || done ? "disabled" : "") +
      "</div>"
    );
  }
  function setRow(x, i) {
    const r = tab === "routines";
    return (
      '<div class="creativeCard ' +
      (x.hide ? "off" : "") +
      '"><div class="between"><span class="standing">' +
      ic(x.hide ? "eye-off" : "circle-check", 14) +
      (x.hide ? "مخفي" : "في المسوّدة") +
      "</span><small>" +
      countSet(tab, x) +
      '</small></div><div class="row lead">' +
      montage(x) +
      '<div class="grow"><h3>' +
      esc(x.title) +
      "</h3><small>" +
      esc(r && x.note ? x.note : x.ids.map((id) => (r && x.labels[id]) || by(id).name).join(" • ")) +
      "</small></div></div>" +
      cardTools(x, i) +
      "</div>"
    );
  }
  function creativeDesk() {
    const os = tab === "offers",
      xs = config[tab],
      full = xs.length >= caps[tab];
    const help = os
      ? "جرّبي العرض في متجر الزبون. الربح ظاهر لكِ وحدك هنا."
      : tab === "collections"
        ? "اختاري منتجات المجموعة ورتّبيها وحدّدي صورة الغلاف."
        : "رتّبي من خطوتين إلى ستّ خطوات واختاري منتجاً لكل خطوة.";
    return (
      '<div class="edHead between"><div><h1>تحرير المتجر</h1><small>' +
      esc(input.name) +
      " • مسوّدة" +
      "</small></div>" +
      bn("preview", ic("eye", 17) + "المتجر", "sub") +
      "</div>" +
      modes() +
      '<div class="between sTitle"><h2>' +
      titles[tab] +
      ' <small class="counter">' +
      num(xs.length) +
      " من " +
      num(caps[tab]) +
      "</small></h2>" +
      bn("new", ic("plus", 18) + creation[tab], "main", full ? "disabled" : "") +
      '</div><p class="help">' +
      (full ? "وصلتِ للحد الأعلى. احذفي عنصراً لإضافة آخر." : help) +
      "</p>" +
      (section(tab).hide ? '<p class="smalltip">القسم مخفي من الرئيسية. ' + bn("tab:sections", "تعديل الأقسام", "link") + "</p>" : "") +
      (undo && undo.tab === tab
        ? '<div class="between feedback"><span>' +
          ic("check", 16) +
          " محفوظ في المسوّدة" +
          "</span>" +
          bn("undo", ic("undo-2", 17) + "تراجع", "link") +
          "</div>"
        : "") +
      '<div class="creativeList">' +
      (xs.map(os ? offerRow : setRow).join("") || empty("ابدئي من هنا", "تظهر بطاقاتكِ هنا بعد حفظها في المسوّدة.", "new", creation[tab])) +
      "</div>" +
      (os
        ? '<div class="company"><h2>عروض NatureCare</h2><small>عروض الشركة للمعاينة فقط.</small>' +
          company
            .map((o) =>
              bn(
                "showCompany:" + o.ids[0],
                mini(by(o.ids[0])) + '<span class="grow">' + esc(o.title) + " • " + num(o.ids.length) + "</span>" + ic("chevron-left", 17),
                "companyItem",
              ),
            )
            .join("") +
          "</div>"
        : "") +
      '<footer><p class="hint">راجعي المسوّدة وانشريها ليشوفها زبائنكِ.</p>' +
      bn("preview", "شوفي المتجر " + ic("arrow-left", 17), "main") +
      "</footer>"
    );
  }
  function startCreative(index = -1, copy = false) {
    const prev = config[tab][index];
    const data = prev
      ? clone(prev)
      : tab === "offers"
        ? { id: unique(), pid: "", kind: "percent", percent: "10", amount: "100", buy: 3, gift: "", end: "" }
        : { id: unique(), title: "", note: "", ids: [], cover: "", labels: {} };
    if (copy) {
      delete data.draft;
      data.id = unique();
      data.pid = "";
      data.hide = false;
      if (expired(data)) data.end = "";
      index = -1;
    }
    if (tab !== "offers") data.labels ??= {};
    if (tab === "offers") {
      data.percent ??= "10";
      data.amount ??= "100";
      data.buy ??= 3;
    }
    edit = { index, data, copy, returnY: studio.scrollTop, open: null };
    dirty = copy;
    confirmAction = "";
    editor();
  }
  function creativeForm() {
    if (edit.picker) return pickerView();
    const a = edit.data,
      name = singular[tab],
      title = edit.copy ? "نسخ العرض" : edit.index < 0 ? creation[tab] : "تعديل " + name;
    return (
      '<div class="head">' +
      ib("close", "chevron-right", "العودة") +
      "<h1>" +
      title +
      "</h1>" +
      (edit.index >= 0 ? ib("remove", "trash", "حذف " + name) : "") +
      '</div><div class="fields createFields">' +
      (tab === "offers" ? offerForm(a) : setForm(a)) +
      '<label class="check"><input id="visible" type="checkbox" ' +
      (!a.hide ? "checked" : "") +
      ">" +
      (tab === "offers" ? "تفعيل العرض عند النشر" : "إظهار " + name + " في المتجر") +
      '</label><p class="error" id="error" role="alert" tabindex="-1"></p><div class="formfoot">' +
      bn("save", ic("check", 19) + "حفظ " + name, "main") +
      bn("close", "إلغاء", "sub") +
      "</div></div>"
    );
  }
  function selection(key, p, label) {
    return bn(
      "choose:" + key,
      (p ? mini(p) : '<span class="typepic">' + ic(key === "gift" ? "gift" : "search") + "</span>") +
        '<span class="grow">' +
        (p
          ? esc(p.name) + "<small>" + (key === "gift" ? "تكلفة الهدية " + money(costs[p.id]) : "سعر الزبون " + money(p.price)) + "</small>"
          : label) +
        "</span>" +
        (p ? "تغيير" : "") +
        ic("chevron-left", 17),
      "selectOne wide",
    );
  }
  function offerMath(a) {
    const { p, room, left, pay, n, cost, cut } = figures(a);
    if (!p) return '<div class="box"><small>بعد اختيار المنتج بتشوفي سعر الزبون وربحكِ بعد العرض.</small></div>';
    const msg = issue(a),
      waiting = a.kind === "gift" && !driver(a),
      bad = !Number.isFinite(pay) || pay < 0 || cut < 0 || waiting;
    return (
      '<div class="calcCard"><div class="between"><b>' +
      ic("wallet", 18) +
      " حساب العرض</b><small>مثال • " +
      (n > 1 ? units(n) + " مدفوعة" : "قطعة مدفوعة") +
      '</small></div><div class="line">الربح قبل العرض<b>' +
      money(room) +
      '</b></div><div class="line">' +
      (n > 1 || driver(a) || waiting ? "تكلفة الهدية" : "قيمة الخصم") +
      "<b>" +
      (bad ? "—" : money(cost || cut)) +
      '</b></div><div class="figures"><div><small>يدفع الزبون</small><b>' +
      (bad ? "—" : Number.isFinite(pay) ? money(pay) : "—") +
      "</b></div><div><small>يبقى لكِ</small><b>" +
      (bad ? "—" : left < 0 ? "غير كافٍ" : Number.isFinite(left) ? money(left) : "—") +
      "</b></div></div>" +
      (msg ? '<p class="error">' + esc(msg) + "</p>" : "") +
      "</div>"
    );
  }
  function offerForm(a) {
    const p = by(a.pid),
      g = a.kind === "gift",
      v = a.kind === "percent",
      bundle = a.kind === "bundle";
    const typeButtons = [
      ["percent", "percent", "خصم بنسبة"],
      ["amount", "wallet", "خصم بمبلغ"],
      ["bundle", "package-open", "قطعة مجانية"],
      ["gift", "gift", "هدية أخرى"],
    ]
      .map(([key, i, t]) =>
        bn("kind:" + key, ic(i, 18) + t, "kindBtn " + (a.kind === key ? "sel" : ""), 'aria-pressed="' + (a.kind === key) + '"'),
      )
      .join("");
    return (
      (edit.copy ? '<p class="smalltip">انسخي نفس الشروط لمنتج آخر. يظلّ العرض الأصلي كما هو.</p>' : "") +
      '<div class="formline"><span>نوع العرض</span><div class="kinds">' +
      typeButtons +
      "</div></div>" +
      '<div class="formline"><span>المنتج</span>' +
      selection("pid", p, "اختاري منتجاً") +
      "</div>" +
      (bundle || g
        ? '<div class="formline"><span>عدد القطع المدفوعة لكل هدية</span>' +
          options(
            {
              1: bundle ? '<bdi dir="ltr">١‎ + ‎١</bdi>' : "١",
              2: bundle ? '<bdi dir="ltr">٢‎ + ‎١</bdi>' : "٢",
              3: bundle ? '<bdi dir="ltr">٣‎ + ‎١</bdi>' : "٣",
            },
            String(a.buy),
            "buy",
          ) +
          "</div>" +
          (g && p
            ? '<div class="formline"><span>الهدية من منتج آخر</span>' +
              selection("gift", by(a.gift), "اختاري الهدية") +
              "<small>الميزانية من ربحكِ " +
              money(margin(p) * a.buy) +
              "</small></div>"
            : "")
        : '<label class="formline"><span>' +
          (v ? "نسبة الخصم" : "مبلغ الخصم لكل قطعة") +
          '</span><div class="amountBox"><input class="field" data-number="' +
          a.kind +
          '" aria-label="قيمة الخصم" inputmode="decimal" maxlength="9" value="' +
          esc(a[a.kind]) +
          '"><b>' +
          (v ? "٪" : "ل.س") +
          "</b></div></label>") +
      '<div id="calculate" aria-live="polite">' +
      offerMath(a) +
      '</div><label class="formline"><span>ينتهي في (اختياري) • توقيت دمشق</span><input type="datetime-local" class="field" dir="ltr" data-field="end" value="' +
      esc(a.end) +
      '"></label>'
    );
  }
  function setForm(a) {
    const r = tab === "routines",
      len = a.ids.length,
      cap = r ? 6 : 30;
    return (
      "<div>" +
      field("title", r ? "اسم الروتين" : "اسم المجموعة", 40, r ? "مثلاً، عناية المساء" : "مثلاً، هدايا العيد") +
      '<p class="error" id="nameError" role="alert"></p></div>' +
      (r
        ? field("note", "وصف قصير (اختياري)", 140, "اكتبي ملاحظة للزبون")
        : a.cover
          ? '<div class="chosen">' +
            mini(by(a.cover)) +
            '<div class="grow">غلاف المجموعة<b style="display:block">' +
            esc(by(a.cover).name) +
            "</b></div>" +
            ib("noCover", "x", "إزالة الغلاف") +
            "</div>"
          : "") +
      '<div class="between"><b>' +
      (r ? "الخطوات" : "المنتجات") +
      ' <small class="counter">' +
      num(len) +
      " من " +
      num(cap) +
      "</small></b>" +
      bn("choose:many", ic("plus", 17) + (r ? "إضافة خطوات" : "إضافة منتجات"), "sub", len >= cap ? "disabled" : "") +
      "</div>" +
      (!len
        ? '<div class="startHint">' +
          ic(r ? "list-ordered" : "layers", 30) +
          "<b>" +
          (r ? "أضيفي منتجين على الأقل" : "اختاري منتجات المجموعة") +
          "</b><small>" +
          (r ? "كل منتج بيصير خطوة في الروتين." : "بتقدري تختاري صورة أي منتج كغلاف للمجموعة.") +
          "</small></div>"
        : "<small>اسحبي من المقبض للترتيب، أو افتحي " + (r ? "الخطوة لتسميتها وتغيير المنتج." : "المنتج لتختاريه غلافاً.") + "</small>") +
      '<div class="list">' +
      a.ids
        .map((id, j) => {
          const p = by(id),
            open = edit.open === id;
          return (
            '<div class="block itemRow ' +
            (open ? "expanded" : "") +
            '"><div class="rowbar">' +
            ib("grip:" + j, "grip-vertical", "سحب " + p.name, "grip", 'data-grip="' + j + '"') +
            bn(
              "expand:" + id,
              '<span class="numberPic">' +
                mini(p) +
                (r ? "<i>" + num(j + 1) + "</i>" : "") +
                '</span><span class="grow">' +
                (r
                  ? '<small id="step-' + id + '">' + esc(a.labels[id] || "الخطوة " + num(j + 1)) + "</small>"
                  : a.cover === id
                    ? "<small>غلاف المجموعة</small>"
                    : "") +
                esc(p.name) +
                "</span>" +
                ic("chevron-down", 17),
              "expandItem",
              'aria-expanded="' + open + '"',
            ) +
            ib("discard:" + id, "x", "إزالة " + p.name) +
            "</div>" +
            (open
              ? '<div class="rowPanel">' +
                (r
                  ? '<label class="formline"><span>اسم الخطوة (اختياري)</span><input class="field" placeholder="مثلاً، الترطيب" maxlength="24" data-label="' +
                    id +
                    '" value="' +
                    esc(a.labels[id]) +
                    '"></label>'
                  : "") +
                '<div class="row">' +
                ib("raise:" + j, "arrow-up", "رفع " + p.name, "pale", !j ? "disabled" : "") +
                ib("lower:" + j, "arrow-down", "خفض " + p.name, "pale", j === len - 1 ? "disabled" : "") +
                (r
                  ? bn("choose:swap", ic("rotate-ccw", 16) + "استبدال المنتج", "sub grow")
                  : bn(
                      a.cover === id ? "noCover" : "cover:" + id,
                      ic("image", 16) + (a.cover === id ? "إزالة الغلاف" : "اختيار كغلاف"),
                      "sub grow",
                    )) +
                "</div></div>"
              : "") +
            "</div>"
          );
        })
        .join("") +
      "</div>" +
      (edit.removed
        ? '<div class="between box"><small>أُزيل ' +
          esc(by(edit.removed.id).name) +
          "</small>" +
          bn("recover", ic("undo-2", 17) + "تراجع", "link") +
          "</div>"
        : "")
    );
  }
  function pickerView() {
    const f = edit.picker,
      many = f.key === "many",
      gift = f.key === "gift";
    const title = {
      gift: "اختاري الهدية",
      pid: "اختاري المنتج",
      many: tab === "routines" ? "إضافة خطوات" : "إضافة منتجات",
      swap: "استبدال المنتج",
    }[f.key];
    return (
      '<div class="head">' +
      ib("pickerClose", "chevron-right", "العودة للمحرّر") +
      "<h1>" +
      title +
      '</h1></div><div class="selector"><div class="searchBlock"><label class="search">' +
      ic("search", 18) +
      '<input type="search" id="productQuery" placeholder="اسم المنتج أو العلامة" aria-label="بحث المنتجات" value="' +
      esc(f.q) +
      '"></label><select aria-label="التصنيف" id="productCategory" class="field"><option value="">كل التصنيفات</option>' +
      config.cats
        .map((c) => '<option value="' + c.id + '" ' + (f.cat === c.id ? "selected" : "") + ">" + esc(c.title) + "</option>")
        .join("") +
      "</select></div>" +
      (gift ? '<p class="smalltip">المتاح للهدية ' + money(figures(edit.data).room) + " من ربح القطع المدفوعة.</p>" : "") +
      '<div id="productRows">' +
      pickerRows() +
      '</div></div><div class="formfoot">' +
      (many ? bn("applyMany", "إضافة المحدّد", "main", "disabled") : "") +
      bn("pickerClose", "إلغاء", "sub " + (many ? "" : "wide")) +
      "</div>"
    );
  }
  function pickerRows() {
    const a = edit.data,
      f = edit.picker,
      gift = f.key === "gift",
      offer = f.key === "pid",
      many = f.key === "many",
      room = gift ? figures(a).room : 0;
    const candidates = items.filter(
      (p) =>
        (!f.cat || p.cat === f.cat) &&
        norm([p.name, p.brand, cBy(p.cat)?.title].join(" ")).includes(norm(f.q)) &&
        (!gift || p.id !== a.pid),
    );
    const problem = (p) =>
      gift
        ? !p.available
          ? "نفدت"
          : costs[p.id] > room
            ? "أعلى من الميزانية"
            : ""
        : offer
          ? fixedOffers.has(p.id)
            ? "عرض شركة"
            : config.offers.some((x) => x.pid === p.id && x.id !== a.id)
              ? "ضمن عروضي"
              : ""
          : a.ids.includes(p.id)
            ? "مضاف مسبقاً"
            : "";
    candidates.sort((p, q) => Number(!!problem(p)) - Number(!!problem(q)) || (gift ? costs[q.id] - costs[p.id] : 0));
    return (
      candidates
        .slice(0, limit)
        .map((p) => {
          const j = f.ids.indexOf(p.id),
            on = many ? j >= 0 : a[f.key] === p.id,
            why = problem(p),
            full = many && !on && a.ids.length + f.ids.length >= (tab === "routines" ? 6 : 30);
          return bn(
            "take:" + p.id,
            mini(p) +
              '<span class="grow">' +
              esc(p.name) +
              "<small>" +
              (gift ? "التكلفة " : "") +
              money(gift ? costs[p.id] : p.price) +
              (why ? " • " + why : "") +
              "</small></span>" +
              (on ? '<span class="pickMark">' + (many ? num(j + 1) : ic("check", 16)) + "</span>" : ic(many ? "plus" : "chevron-left", 17)),
            "pick " + (on ? "active" : ""),
            'aria-pressed="' + on + '" ' + (why || full ? "disabled" : ""),
          );
        })
        .join("") + more("item", limit, candidates.length) || '<p class="box">ما لقينا منتجات مطابقة. جرّبي اسماً أو تصنيفاً آخر.</p>'
    );
  }
  function closePicker() {
    const y = edit.picker.y;
    edit.picker = null;
    editor(y);
  }
  function updateRows() {
    const y = studio.scrollTop;
    $("#productRows").innerHTML = pickerRows();
    const btn = $('[data-a="applyMany"]');
    if (btn) {
      const n = edit.picker.ids.length;
      btn.disabled = !n;
      btn.textContent = "إضافة المحدّد (" + num(n) + ")";
    }
    studio.scrollTop = y;
  }
  function creativeInput(t) {
    const a = edit.data;
    if (t.id === "productQuery" || t.id === "productCategory") {
      limit = 60;
      edit.picker[t.id === "productQuery" ? "q" : "cat"] = t.value;
      updateRows();
      return true;
    }
    if (t.dataset.number) {
      a[t.dataset.number] = t.value;
      dirty = true;
      $("#calculate").innerHTML = offerMath(a);
      $("#error").textContent = "";
      return true;
    }
    if (t.dataset.label) {
      const key = t.dataset.label;
      a.labels[key] = t.value;
      dirty = true;
      $("#step-" + key).textContent = t.value || "الخطوة " + num(a.ids.indexOf(key) + 1);
      return true;
    }
    if (t.id === "f-title" && $("#nameError")) $("#nameError").textContent = "";
    if (t.dataset.field === "end") {
      a.end = t.value;
      $("#calculate").innerHTML = offerMath(a);
      $("#error").textContent = "";
    }
    return false;
  }
  function reorder(from, to) {
    const d = edit.data,
      ids = d.ids;
    if (from === to || from < 0 || to < 0 || to >= ids.length) return;
    const list = $$(".itemRow"),
      tops = list.map((n) => n.getBoundingClientRect().top),
      old = [...ids];
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    dirty = true;
    editor(studio.scrollTop);
    if (!reduced.matches)
      $$(".itemRow").forEach((el, j) => {
        const shift = tops[old.indexOf(ids[j])] - el.getBoundingClientRect().top;
        if (shift) el.animate([{ transform: "translateY(" + shift + "px)" }, { transform: "none" }], { duration: 280, easing: "ease-out" });
      });
    $("#announce").textContent = "انتقل المنتج إلى الموضع " + num(to + 1);
  }
  function saveCreative() {
    const d = edit.data;
    if (tab === "offers") {
      const err = issue(d);
      if (err) return warn(err);
    } else {
      d.title = d.title.trim();
      if (d.title.length < 2) {
        $("#nameError").textContent = "اكتبي اسماً من حرفين على الأقل.";
        $("#f-title").focus();
        return;
      }
      if (!d.ids.length && tab === "collections") return warn("أضيفي منتجاً واحداً على الأقل.");
      if (tab === "routines" && d.ids.length < 2) return warn("أضيفي خطوتين على الأقل.");
    }
    checkpoint();
    if (tab === "offers") delete d.draft;
    if (edit.index < 0) config[tab].unshift(d);
    else config[tab][edit.index] = d;
    const form = edit;
    edit = null;
    dirty = false;
    confirmAction = "";
    refresh(0, undefined, form);
  }
  function creativeAction(act, k, i) {
    if (!creative()) return false;
    if (act === "showCompany") {
      preview("product:" + k);
      return true;
    }
    if (act === "inspect") {
      const x = config[tab][i];
      preview(tab === "offers" ? "product:" + x.pid : tab + ":" + x.id);
      return true;
    }
    if (act === "clone") {
      if (config.offers.length >= 12) toast("وصلتِ لحدّ ١٢ عرضاً.");
      else startCreative(i, true);
      return true;
    }
    if (act === "pause") {
      const x = config[tab][i];
      if (tab === "offers" && statuses[x.id]?.key === "live") {
        confirmAction = "pause-" + i;
        editor();
        return true;
      }
      checkpoint();
      x.hide = !x.hide;
      refresh();
      return true;
    }
    if (!edit) return false;
    const a = edit.data,
      y = studio.scrollTop;
    switch (act) {
      case "choose":
        edit.picker = { key: k, y, cat: "", q: "", ids: [] };
        editor();
        return true;
      case "pickerClose":
        closePicker();
        return true;
      case "take": {
        const f = edit.picker;
        if (f.key === "many") {
          if (f.ids.includes(k)) f.ids.splice(f.ids.indexOf(k), 1);
          else f.ids.push(k);
          updateRows();
          return true;
        }
        if (f.key === "swap") {
          const old = edit.open;
          a.ids[a.ids.indexOf(old)] = k;
          a.labels[k] = a.labels[old] || "";
          delete a.labels[old];
          edit.open = k;
          edit.removed = null;
        } else {
          a[f.key] = k;
          if (f.key === "pid" && a.gift === k) a.gift = "";
        }
        dirty = true;
        closePicker();
        return true;
      }
      case "applyMany": {
        const ids = edit.picker.ids;
        if (!ids.length) return true;
        a.ids.push(...ids);
        edit.open = ids[0];
        edit.removed = null;
        dirty = true;
        closePicker();
        return true;
      }
      case "kind":
        a.kind = k;
        break;
      case "buy":
        a.buy = i;
        break;
      case "expand":
        edit.open = edit.open === k ? null : k;
        editor(y);
        return true;
      case "raise":
      case "lower":
        reorder(i, i + (act === "raise" ? -1 : 1));
        return true;
      case "discard":
        edit.removed = { j: a.ids.indexOf(k), id: k, cover: a.cover === k, label: a.labels[k] };
        a.ids.splice(a.ids.indexOf(k), 1);
        if (a.cover === k) a.cover = "";
        delete a.labels[k];
        if (edit.open === k) edit.open = null;
        break;
      case "recover": {
        const gone = edit.removed;
        a.ids.splice(gone.j, 0, gone.id);
        if (gone.cover) a.cover = gone.id;
        if (gone.label) a.labels[gone.id] = gone.label;
        edit.removed = null;
        break;
      }
      case "cover":
        a.cover = k;
        break;
      case "noCover":
        a.cover = "";
        break;
      default:
        return false;
    }
    dirty = true;
    editor(y);
    return true;
  }

  function back() {
    if (busy) return;
    if (confirmAction) {
      confirmAction = "";
      editor();
    } else if (edit?.picker) closePicker();
    else if (edit) {
      dirty ? showConfirm("close") : leave();
    } else preview();
  }
  editor();
  return {
    back,
    dispose: () => {
      clearTimeout(noticeTimer);
      root.replaceChildren();
    },
  };
};
