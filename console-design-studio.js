import { escapeHTML as E } from "./console-model.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { backgrounds, fonts, layouts, scene, paint, formats, phrases } from "./packages/naturecare-ui/src/studio/design-art.js";

const options = (items, selected) =>
  items.map(([id, label]) => `<option value="${E(String(id))}" ${id === selected ? "selected" : ""}>${E(label)}</option>`).join("");
const named = (items) => items.map((name, i) => [i, name]);
const fresh = () => ({
  title: "",
  product: "",
  category: "",
  layout: 0,
  theme: 0,
  font: 0,
  gallery: true,
  phrases: [],
  badge: "",
  start: null,
  end: null,
});
const byName = (items) => (items ?? []).filter((i) => i.active !== false).map((i) => [i.id, i.name]);
const button = (act, txt, kind = "secondary") => `<button type="button" class="button ${kind}" data-design="${act}">${E(txt)}</button>`;

// A persistent subtree preserves the editor, search and file inputs when
// unrelated Plus counters finish loading. Only saved revisions can go live.
export function designStudio({ backend, data, api, verifyOwner }) {
  const host = document.createElement("section");
  host.className = "ds";
  let model,
    selected = null,
    version = 0,
    members = [],
    asset = {},
    dirty = false,
    busy = false,
    drawing = 0,
    search = 0,
    request = 0;
  const find = (selector) => host.querySelector(selector);
  const field = (k) => find("form").elements.namedItem(k);
  const message = (text, error = false) => {
    const area = find("[role=status]");
    if (!area) return;
    area.textContent = text;
    area.classList.toggle("ds-error", error);
  };
  function frame() {
    const v = selected?.versions.find((x) => x.revision === version);
    const s = v?.spec ?? fresh();
    const offers = (model.offers ?? []).map((o) => [o.id, o.title]);
    if (s.offer && !offers.some(([id]) => id === s.offer)) offers.push([s.offer, "عرض غير متاح"]);
    members = [...(v?.members ?? [])];
    asset = { photo: s.photo || "", background: s.background || "" };
    dirty = false;
    search++;
    host.innerHTML = `<div class="ds-bar"><div><h2>مصنع التصاميم</h2><p>الإصدارات المنشورة تظهر للمجموعة التجريبية المحددة فقط.</p></div>
   ${button("reload", "تحديث")}${model.edit ? button("new", "قالب جديد", "primary") : ""}</div>
   <div role="status" aria-live="polite"></div>
   <div class="ds-grid"><aside>
    <h3>مكتبة القوالب</h3>
    ${
      model.campaigns
        .map(
          (row, i) => `<button type="button" data-design="open" data-index="${i}" aria-pressed="${row.id === selected?.id}">
    <b>${E(row.versions[0].spec.title)}</b><small>${row.live ? "معتمد · الإصدار " + row.live : "غير منشور"}${row.versions[0].revision !== row.live ? "  ·  مسودة " + row.versions[0].revision : ""}</small></button>`,
        )
        .join("") || "<p>ابدأ بأول قالب للتجربة.</p>"
    }
   </aside>
   <form>
    <h3>${v ? "إصدار " + v.revision : "إعداد قالب جديد"}</h3>
    ${
      v
        ? `<label>سجل الإصدارات<select name="version">${options(
            selected.versions.map((row) => [
              row.revision,
              "إصدار " +
                row.revision +
                " · " +
                damascusInput(row.created).replace("T", " ") +
                (row.revision === selected.live ? " · معتمد" : ""),
            ]),
            v.revision,
          )}</select></label>`
        : ""
    }
    <fieldset ${model.edit ? "" : "disabled"}>
      <label>اسم القالب<input required name="title" minlength="2" maxlength="50" value="${E(s.title)}" placeholder="مثال · عناية المساء"></label>
      <div class="ds-pair"><label>المنتج<select name="product">${options([["", "كل المنتجات"], ...byName(data().products)], s.product)}</select></label>
       <label>التصنيف<select name="category">${options([["", "كل التصنيفات"], ...byName(data().categories)], s.category)}</select></label></div>
      <label>العرض المرتبط<select name="offer">${options([["", "حسب الكتالوج"], ...offers], s.offer)}</select></label>
      <div class="ds-pair">${["photo", "background"]
        .map(
          (k, i) => `<label>${i ? "خلفية مرخّصة" : "صورة العبوة"}<input name="${k}" type="file" accept="image/png,image/webp,image/jpeg">
      <span data-clear="${k}" ${asset[k] ? "" : "hidden"}>${button("clear-" + k, "إزالة الصورة", "text")}</span></label>`,
        )
        .join("")}</div>
      <small>صورة العبوة تخصّ منتجاً واحداً. ارفع صورة PNG شفافة أو استخدم صورة المعرض.</small>
      <div class="ds-pair"><label>التوزيع<select name="layout">${options(named(layouts), s.layout)}</select></label>
      <label>الخلفية<select name="theme">${options(named(backgrounds), s.theme)}</select></label></div>
      <label>نمط الكتابة<select name="font">${options(named(fonts), s.font)}</select></label>
      <label class="ds-check"><input type="checkbox" name="gallery" ${s.gallery ? "checked" : ""}> السماح بتبديل التوزيع والخلفيات المدمجة وأنماط الكتابة</label>
      <label>شارة اختيارية<input name="badge" maxlength="24" value="${E(s.badge)}" placeholder="اختيار الأسبوع"></label>
      <label>العناوين المعتمدة<textarea rows="3" name="phrases" placeholder="عبارة في كل سطر، أو اتركه فارغاً لمكتبة العبارات المئة">${E(s.phrases.join("\n"))}</textarea></label>
      <small>اترك الأسعار والكميات لمحرك التسعير. راجع العبارات قبل الاعتماد.</small>
      <div class="ds-pair">${["start", "end"].map((k, i) => `<label>${i ? "نهاية" : "بداية"} الحملة بتوقيت دمشق<input type="datetime-local" name="${k}" value="${damascusInput(s[k])}"></label>`).join("")}</div>
      <label>المجموعة التجريبية<input name="query" type="search" placeholder="ابحث باسم المسوّقة أو الفريق"></label>
      <div data-results></div><div class="ds-tags" data-members></div>
      <label class="ds-check"><input type="checkbox" name="rights" required> راجعت المحتوى وحقوق استخدام الصور</label>
      ${model.edit ? `<button class="button primary" type="submit">حفظ إصدار للمراجعة</button>` : ""}
    </fieldset>
   </form>
   <section class="ds-proof"><h3>معاينة قبل النشر</h3>
    <select aria-label="مقاس المعاينة" data-size>${options(named(formats.map((f) => f.name + " · 1080 × " + f.height)), 0)}</select>
    <canvas aria-label="معاينة ببيانات توضيحية"></canvas>
    <p>السعر التوضيحي شامل التوصيل. يتحقّق التطبيق من الإجمالي عند التصدير.</p>
    <div data-approval>${
      v
        ? `<strong>${members.length} مسوّقة · الإصدار ${version}</strong>
      ${model.approve ? (selected.live === version ? button("disable", "إيقاف النشر") : button("publish", version === selected.versions[0].revision ? "اعتماد للمجموعة" : "العودة إلى هذا الإصدار", "primary")) : "الاعتماد لمالك النظام فقط"}`
        : "احفظ القالب أولاً لمراجعة إصداره."
    }</div>
    <div data-confirm></div>
   </section>
  </div>`;
    drawMembers();
    preview();
  }
  function drawMembers() {
    find("[data-members]").innerHTML = members
      .map((m, i) => `<button type="button" data-design="remove" data-index="${i}" aria-label="إزالة ${E(m.name)}">${E(m.name)} ×</button>`)
      .join("");
  }
  const value = (k) => field(k).value.trim();
  function spec() {
    return {
      title: value("title"),
      product: value("product"),
      category: value("category"),
      offer: value("offer"),
      badge: value("badge"),
      layout: +value("layout"),
      theme: +value("theme"),
      font: +value("font"),
      gallery: field("gallery").checked,
      phrases: value("phrases")
        .split(/\r?\n/)
        .map((x) => x.trim())
        .filter(Boolean),
      ...asset,
    };
  }
  function changed() {
    dirty = true;
    find("[data-confirm]").replaceChildren();
    find("[data-approval]").textContent = "التعديلات غير منشورة. احفظ إصداراً لمراجعتها.";
    preview();
  }
  async function preview() {
    const token = ++drawing,
      s = spec(),
      w = find("canvas"),
      h = formats[+find("[data-size]").value].height;
    const product = data().products?.find((x) => x.id === s.product);
    const img =
      s.photo ||
      product?.media?.find((x) => x.kind === "image")?.url ||
      data().media?.find((m) => m.product_id === s.product && m.kind === "image")?.url;
    const ad = {
      ...s,
      images: img ? [img] : [],
      headline: s.phrases[0] || phrases[0],
      detail: product?.name || "اسم المنتج",
      price: "85,000 ل.س",
      previous: "95,000 ل.س",
      saving: "وفّري 10,000 ل.س",
      cta: "اطلبي الآن",
      note: "شامل التوصيل",
      secondary: "",
    };
    w.dataset.ready = "0";
    const stage = document.createElement("canvas");
    try {
      await paint(stage, scene(ad, h), h, "/packages/naturecare-ui/src/studio/studio-scenes.webp", {
        Arabic: "NCArabic",
        ArabicBold: "NCArabic",
        Wordmark: "serif",
      });
      if (drawing !== token) return;
      w.width = 1080;
      w.height = h;
      w.getContext("2d").drawImage(stage, 0, 0);
      w.dataset.ready = "1";
    } catch {
      if (drawing === token) {
        w.width = 1080;
        w.dataset.ready = "0";
        message("تعذّرت معاينة الصور. راجع الملفات المرفوعة.", true);
      }
    }
  }
  async function load(id) {
    const turn = ++request;
    host.setAttribute("aria-busy", "true");
    host.innerHTML = '<div role="status">جارٍ تحميل مكتبة التصاميم…</div>';
    try {
      const response = await backend.rpc("admin_design_studio", {});
      if (turn !== request) return;
      model = response;
      selected = model.campaigns.find((x) => x.id === id) ?? model.campaigns[0] ?? null;
      version = selected?.versions[0]?.revision ?? 0;
      frame();
    } catch {
      if (turn !== request) return;
      host.innerHTML =
        '<div role="status">تعذّر فتح المصنع. تحقّق من الاتصال وصلاحيات المعرض وتحديث الخادم.</div>' + button("reload", "إعادة المحاولة");
    } finally {
      if (turn === request) host.removeAttribute("aria-busy");
    }
  }
  async function run(work) {
    if (busy) return;
    busy = true;
    host.inert = true;
    try {
      await work();
    } catch (e) {
      message(e.message || "تعذّر إتمام الإجراء.", true);
    } finally {
      busy = false;
      host.inert = false;
    }
  }
  async function commit(action) {
    const save = action === "save";
    if (!save && (!model.approve || dirty || !selected)) return;
    if ((save || action === "publish") && find("canvas").dataset.ready !== "1") throw Error("انتظر اكتمال المعاينة قبل المتابعة.");
    if (save && !members.length) throw Error("اختر مسوّقة واحدة على الأقل للمجموعة التجريبية.");
    if (!save && !(await verifyOwner((text) => message(text, true)))) return;
    const args = { p_action: action, p_id: selected?.id ?? null, p_serial: selected?.serial ?? 0, p_revision: version || null };
    if (save) {
      args.p_members = members.map((m) => m.id);
      args.p_data = { ...spec(), start: damascusTime(value("start")), end: damascusTime(value("end")) };
    }
    const id = await backend.rpc("admin_design_change", args);
    await load(id);
    if (find("form"))
      message(
        save ? "تم حفظ إصدار جديد بانتظار الاعتماد." : action === "publish" ? "اعتُمد الإصدار للمجموعة التجريبية." : "توقّف نشر القالب.",
      );
  }
  host.onsubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    void run(() => commit("save"));
  };
  let hits = [];
  host.oninput = async (e) => {
    e.stopPropagation();
    if (e.target.name === "query") {
      const turn = ++search,
        q = value("query"),
        target = find("[data-results]");
      target.replaceChildren();
      hits = [];
      if (q.length < 2) return;
      try {
        const result = await api.members({ query: q, limit: 20 });
        if (turn !== search) return;
        hits = result.rows.filter((x) => x.status === "approved" && !members.some((m) => m.id === x.id));
        target.innerHTML =
          hits
            .map(
              (m, i) =>
                `<button type="button" class="button secondary" data-design="add" data-index="${i}">＋ ${E(m.name)} · ${E(m.team || "")}</button>`,
            )
            .join("") || "لا توجد نتائج متاحة";
      } catch {
        if (turn === search) target.textContent = "تعذّر البحث. أعد المحاولة.";
      }
    } else if (["title", "phrases", "badge", "start", "end"].includes(e.target.name)) changed();
  };
  host.onchange = (e) => {
    e.stopPropagation();
    const k = e.target.name;
    if (e.target.hasAttribute("data-size")) return preview();
    if (k === "version") {
      if (dirty && !confirm("تجاهل التعديلات غير المحفوظة؟")) {
        field(k).value = String(version);
        return;
      }
      version = +value(k);
      return frame();
    }
    if (k === "query" || k === "rights") return;
    if (k === "photo" || k === "background") {
      const file = field(k).files[0];
      if (!file) return;
      return run(async () => {
        if (k === "photo" && !value("product")) throw Error("اختر المنتج قبل رفع صورة العبوة.");
        if (!/^image\/(png|webp|jpeg)$/.test(file.type) || file.size > 6 * 1024 * 1024)
          throw Error("اختر صورة PNG أو JPEG أو WebP حتى 6 ميغابايت.");
        const bitmap = await createImageBitmap(file);
        const huge = bitmap.width * bitmap.height > 16000000;
        bitmap.close();
        if (huge) throw Error("اختر صورة لا تتجاوز 16 مليون بكسل.");
        asset[k] = await backend.uploadMedia(file);
        find('[data-clear="' + k + '"]').hidden = false;
        changed();
      });
    }
    if (k === "product" || k === "category") {
      if (value(k)) field(k === "category" ? "product" : "category").value = "";
      asset.photo = "";
      field("photo").value = "";
      find('[data-clear="photo"]').hidden = true;
    }
    changed();
  };
  host.onclick = (e) => {
    const b = e.target.closest("[data-design]");
    if (!b) return;
    e.stopPropagation();
    const act = b.dataset.design,
      i = +b.dataset.index;
    if (["new", "open", "reload"].includes(act)) {
      if (dirty && !confirm("تجاهل التعديلات غير المحفوظة؟")) return;
      if (act === "reload") return load(selected?.id);
      selected = model.campaigns[i] ?? null;
      version = selected?.versions[0]?.revision ?? 0;
      return frame();
    }
    if (act === "remove") {
      members.splice(i, 1);
      drawMembers();
      changed();
    }
    if (act === "add" && hits[i]) {
      members.push(hits[i]);
      field("query").value = "";
      find("[data-results]").replaceChildren();
      search++;
      drawMembers();
      changed();
    }
    if (act.startsWith("clear-")) {
      const k = act.slice(6);
      asset[k] = "";
      field(k).value = "";
      b.parentElement.hidden = true;
      changed();
    }
    if (act === "publish" || act === "disable")
      find("[data-confirm]").innerHTML =
        button("confirm-" + act, act === "publish" ? "تأكيد اعتماد الإصدار " + version : "تأكيد إيقاف النشر", "primary") +
        button("cancel", "إلغاء", "text");
    if (act === "cancel") find("[data-confirm]").replaceChildren();
    if (act.startsWith("confirm-")) void run(() => commit(act.slice(8)));
  };
  return {
    refresh({ background = false } = {}) {
      if (busy || host.hasAttribute("aria-busy") || !host.isConnected) return;
      if (dirty && (background || !confirm("تجاهل التعديلات غير المحفوظة؟"))) return;
      return load(selected?.id);
    },
    mount(target) {
      target.append(host);
      if (!host.childElementCount) void load();
    },
  };
}
