import { arabicError } from "./console-errors.js";
import { working } from "./console-feedback.js";
import { escapeHTML as E,counted } from "./console-model.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import {
  backgrounds,
  fonts,
  layouts,
  scene,
  paint,
  formats,
  phrases,
  direction,
  sets,
} from "./packages/naturecare-ui/src/studio/design-art.js";

const options = (items, selected) =>
  items.map(([id, label]) => `<option value="${E(String(id))}" ${id === selected ? "selected" : ""}>${E(label)}</option>`).join("");
const named = (items) => items.map((name, i) => [i, name]);
const scopes = [
  ["pilot", "مجموعة تجريبية حتى 200 مسوّقة"],
  ["marketers", "كل المسوّقات المعتمدات"],
  ["supervisors", "كل المشرفات الفعّالات"],
  ["all", "كل المسوّقات والمشرفات"],
];
const audience = (s) => scopes.find(([key]) => key === (s.scope || "pilot"))?.[1] ?? "جمهور غير معروف";
const fresh = () => ({
  collection: "library",
  scope: "pilot",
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
export function designStudio({ backend, data, api, verifyOwner, ask = async () => null }) {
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
    const samples = model.samples ?? [];
    const categories = samples.length ? samples : data().categories;
    const offers = (model.offers ?? []).map((o) => [o.id, o.title]);
    if (s.offer && !offers.some(([id]) => id === s.offer)) offers.push([s.offer, "عرض غير متاح"]);
    members = [...(v?.members ?? [])];
    asset = { photo: s.photo || "", background: s.background || "" };
    dirty = false;
    search++;
    host.innerHTML = `<div class="ds-bar"><div><h2>مصنع التصاميم</h2><p>يلزم تحديد الجمهور لكل إصدار. يبقى الحفظ مسوّدة حتى يعتمدها المالك.</p></div>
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
        .join("") || "<p>يلزم البدء بأول قالب للتجربة.</p>"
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
      <label>مجموعة التصاميم<select name="collection">${options(
        [
          ["library", "مكتبة التصنيفات والعروض"],
          ["classic", "القوالب الكلاسيكية"],
        ],
        s.collection ?? "classic",
      )}</select></label>
      <small data-library>يتكيّف القالب مع التصنيف والعرض والباقة والهدية. تُستخدم العبوة المفرّغة المعتمدة تلقائيًا، وإلا تظهر الصورة الأصلية بإطار.</small>
      <label>اسم القالب<input required name="title" minlength="2" maxlength="50" value="${E(s.title)}" placeholder="مثال · عناية المساء"></label>
      <div class="ds-pair"><label>المنتج<select name="product">${options([["", "كل المنتجات"], ...byName(data().products)], s.product)}</select></label>
       <label>التصنيف<select name="category">${options([["", "كل التصنيفات"], ...byName(categories)], s.category)}</select></label></div>
      <label>العرض المرتبط<select name="offer">${options([["", "حسب المنتج"], ...offers], s.offer)}</select></label>
      <div class="ds-pair">${["photo", "background"]
        .map(
          (k, i) => `<label>${i ? "خلفية مرخّصة" : "صورة العبوة"}<input name="${k}" type="file" accept="image/png,image/webp,image/jpeg">
      <span data-clear="${k}" ${asset[k] ? "" : "hidden"}>${button("clear-" + k, "إزالة الصورة", "text")}</span></label>`,
        )
        .join("")}</div>
      <small>صورة العبوة تخصّ منتجًا واحدًا. يلزم رفع صورة PNG شفافة أو استخدام صورة المعرض.</small>
      <div class="ds-pair" data-classic><label>التوزيع<select name="layout">${options(named(layouts), s.layout)}</select></label>
      <label>الخلفية<select name="theme">${options(named(backgrounds), s.theme)}</select></label></div>
      <label data-classic>نمط الكتابة<select name="font">${options(named(fonts), s.font)}</select></label>
      <label class="ds-check"><input type="checkbox" name="gallery" ${s.gallery ? "checked" : ""}> السماح بتغيير المظهر ضمن المجموعة</label>
      <label>شارة اختيارية<input name="badge" maxlength="24" value="${E(s.badge)}" placeholder="اختيار الأسبوع"></label>
      <label>العناوين المعتمدة<textarea rows="3" name="phrases" placeholder="عبارة في كل سطر، أو تركه فارغًا لمكتبة العبارات المئة">${E(s.phrases.join("\n"))}</textarea></label>
      <small>يمكن ترك الأسعار والكميات لمحرك التسعير. يلزم مراجعة العبارات قبل الاعتماد.</small>
      <div class="ds-pair">${["start", "end"].map((k, i) => `<label>${i ? "نهاية" : "بداية"} الحملة بتوقيت دمشق<input type="datetime-local" name="${k}" value="${damascusInput(s[k])}"></label>`).join("")}</div>
      <label>من يشاهد الإصدار بعد اعتماده؟<select name="scope">${options(scopes, s.scope ?? "pilot")}</select></label>
      <div data-pilot><label>المجموعة التجريبية<input name="query" type="search" placeholder="البحث باسم المسوّقة أو الفريق"></label>
      <div data-results></div><div class="ds-tags" data-members></div></div>
      <label class="ds-check"><input type="checkbox" name="rights" required> راجعت المحتوى وحقوق استخدام الصور</label>
      ${model.edit ? `<button class="button primary" type="submit">حفظ إصدار للمراجعة</button>` : ""}
    </fieldset>
   </form>
   <section class="ds-proof"><h3>معاينة قبل النشر</h3>
    <div data-library class="ds-samples">
      <label>عيّنة التصنيف<select data-sample>${options(
        samples.map((c) => [c.id, c.name]),
        s.category || samples.find((x) => x.image)?.id || samples[0]?.id,
      )}</select></label>
      <label>نموذج الإعلان<select data-kind>${options(
        [
          ["product", "منتج"],
          ["offer", "عرض"],
          ["bundle", "باقة"],
          ["gift", "هدية"],
        ],
        "product",
      )}</select></label>
      <small data-count></small>
    </div>
    <select aria-label="مقاس المعاينة" data-size>${options(named(formats.map((f) => f.name + " · 1080 × " + f.height)), 0)}</select>
    <canvas aria-label="معاينة ببيانات توضيحية"></canvas>
    <p>الأمثلة والأسعار للمعاينة فقط. يتحدّد العرض الفعلي والإجمالي مع التوصيل عند التصدير.</p>
    <div data-approval>${
      v
        ? `<strong>${s.scope && s.scope !== "pilot" ? E(audience(s)) : counted(members.length,'مسوّقة')} · الإصدار ${version}</strong>
      ${model.approve ? (selected.live === version ? button("disable", "إيقاف النشر") : button("publish", version === selected.versions[0].revision ? (s.scope && s.scope !== "pilot" ? "مراجعة النشر العام" : "اعتماد للمجموعة") : "العودة إلى هذا الإصدار", "primary")) : "الاعتماد لمالك النظام فقط"}`
        : "يلزم حفظ القالب أولًا لمراجعة إصداره."
    }</div>
    <div data-confirm></div>
   </section>
  </div>`;
    drawMembers();
    preview();
  }
  function drawMembers() {
    find("[data-members]").innerHTML = members
      .map(
        (m, i) =>
          `<button type="button" data-design="remove" data-index="${i}" aria-label="إزالة ${E(m.name)}">${E(m.name)} ×</button>`,
      )
      .join("");
  }
  const value = (k) => field(k).value.trim();
  function spec() {
    return {
      scope: value("scope"),
      collection: value("collection"),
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
    find("[data-approval]").textContent = "التعديلات غير منشورة. يلزم حفظ إصدار لمراجعتها.";
    preview();
  }
  async function preview() {
    const token = ++drawing,
      s = spec(),
      w = find("canvas"),
      h = formats[+find("[data-size]").value].height;
    const library = s.collection === "library";
    find("[data-pilot]").hidden = s.scope !== "pilot";
    host.querySelectorAll("[data-classic]").forEach((el) => {
      el.hidden = library;
    });
    host.querySelectorAll("[data-library]").forEach((el) => {
      el.hidden = !library;
    });
    field("background").parentElement.hidden = library;
    if (library) s.background = "";
    const product = data().products?.find((x) => x.id === s.product);
    const samples = model.samples ?? [];
    const picker = find("[data-sample]");
    const bound = s.category || product?.category_id;
    if (bound) picker.value = bound;
    picker.disabled = !!bound || !samples.length;
    const sample = samples.find((x) => x.id === picker.value);
    const media = product?.media ?? data().media?.filter((m) => m.product_id === s.product) ?? [];
    const ready = media.find((x) => x.kind === "image" && x.gallery_cover?.state === "ready")?.gallery_cover?.url;
    const img =
      s.photo ||
      ready ||
      media.find((x) => x.kind === "image" && x.role === "card")?.url ||
      media.find((x) => x.kind === "image")?.url ||
      ((library || s.scope !== "pilot") && (!s.product || s.product === sample?.product) ? sample?.image : "");
    const cutout = !!(s.photo || ready || (img === sample?.image && sample?.cutout));
    const offer = model.offers?.find((x) => x.id === s.offer);
    const kindPicker = find("[data-kind]");
    kindPicker.disabled = !!offer;
    if (offer) kindPicker.value = offer.kind === "gift" ? "gift" : offer.kind === "combo" ? "bundle" : "offer";
    const kind = kindPicker.value;
    const look = library ? direction(sample?.name, kind) : undefined;
    const second = library && ["bundle", "gift"].includes(kind) && samples.find((x) => x.image && x.image !== img);
    find("[data-count]").textContent =
      sample && look
        ? sets[look.plate][0] + " · " + sample.ready + " من " + sample.total + " بغلاف مفرّغ"
        : "لا تتوفر عيّنة لهذا التصنيف.";
    w.dataset.product = img ? "1" : "0";
    const ad = {
      ...s,
      direction: look,
      images: img ? [img, ...(second ? [second.image] : [])] : [],
      framed: [!cutout, ...(second ? [!second.cutout] : [])],
      headline: s.phrases[0] || look?.titles[0] || phrases[0],
      detail: [product?.name || (!s.product && img === sample?.image && sample?.title) || "اسم المنتج", second?.title].filter(Boolean).join("  +  "),
      badge: s.badge || (library ? { offer: "عرض خاص", bundle: "باقة", gift: "هدية مع الطلب" }[kind] : "") || "",
      price: "85,000 ل.س",
      previous: library && kind === "product" ? "" : "95,000 ل.س",
      saving: library && kind === "product" ? "" : "وفّري 10,000 ل.س",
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
        message("تعذّرت معاينة الصور. يلزم مراجعة الملفات المرفوعة.", true);
      }
    }
  }
  async function load(id) {
    const turn = ++request;
    host.setAttribute("aria-busy", "true");
    host.innerHTML = '<div role="status">جارٍ تحميل مكتبة التصاميم…</div>';
    try {
      const response = await (backend.directoryRead ? backend.directoryRead("design") : backend.rpc("admin_design_studio", {}));
      if (turn !== request) return;
      model = response;
      selected = model.campaigns.find((x) => x.id === id) ?? model.campaigns[0] ?? null;
      version = selected?.versions[0]?.revision ?? 0;
      frame();
    } catch {
      if (turn !== request) return;
      host.innerHTML =
        '<div role="status">تعذّر فتح المصنع. يلزم التحقق من الاتصال وصلاحيات المعرض وتحديث الخادم.</div>' + button("reload", "إعادة المحاولة");
    } finally {
      if (turn === request) host.removeAttribute("aria-busy");
    }
  }
  // A template with unsaved changes is left only on a yes.
  const mayLeave = async () =>
    !dirty ||
    Boolean(
      await ask({
        title: "مغادرة التعديل؟",
        description: `لم تُحفظ تعديلاتك على قالب «${value("title") || "بلا اسم"}». يمكنك إكمالها أو المغادرة دون حفظ.`,
        label: "مغادرة دون حفظ",
        back: "متابعة التعديل",
        tone: "danger",
      }),
    );
  async function run(work, control, words) {
    if (busy) return;
    busy = true;
    const free = working(control, words);
    host.inert = true;
    try {
      await work();
    } catch (e) {
      message(arabicError(e, "تعذّر إتمام الإجراء."), true);
    } finally {
      free();
      busy = false;
      host.inert = false;
    }
  }
  async function commit(action) {
    const save = action === "save";
    if (!save && (!model.approve || dirty || !selected)) return;
    if ((save || action === "publish") && find("canvas").dataset.ready !== "1") throw Error("يلزم انتظار اكتمال المعاينة قبل المتابعة.");
    if (save && value("scope") === "pilot" && !members.length) throw Error("يلزم اختيار مسوّقة واحدة على الأقل للمجموعة التجريبية.");
    const broad = action === "publish" && value("scope") !== "pilot";
    if (broad && (!find("[data-reviewed]")?.checked || find("canvas").dataset.product !== "1"))
      throw Error("يلزم معاينة عيّنة منتج ومراجعة الجمهور قبل اعتماد النشر العام.");
    if (!save && !(await verifyOwner((text) => message(text, true)))) return;
    const args = { p_action: action, p_id: selected?.id ?? null, p_serial: selected?.serial ?? 0, p_revision: version || null };
    if (save) {
      args.p_members = value("scope") === "pilot" ? members.map((m) => m.id) : [];
      args.p_data = { ...spec(), start: damascusTime(value("start")), end: damascusTime(value("end")) };
    }
    if (save && args.p_data.collection === "library") args.p_data.background = "";
    if (broad) args.p_data = { reviewed: true, reviewed_scope: value("scope") };
    const id = await backend.rpc("admin_design_change", args);
    await load(id);
    if (find("form"))
      message(
        save ? "تم حفظ إصدار جديد بانتظار الاعتماد." : action === "publish" ? "اعتُمد الإصدار للجمهور المحدّد." : "توقّف نشر القالب.",
      );
  }
  host.onsubmit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    void run(() => commit("save"), e.submitter || host.querySelector("form [type=submit]"));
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
        if (turn === search) target.textContent = "تعذّر البحث. يمكن إعادة المحاولة.";
      }
    } else if (["title", "phrases", "badge", "start", "end"].includes(e.target.name)) changed();
  };
  host.onchange = async (e) => {
    e.stopPropagation();
    const k = e.target.name;
    if (e.target.hasAttribute("data-reviewed")) return;
    if (e.target.matches("[data-size],[data-kind],[data-sample]")) return preview();
    if (k === "scope") {
      search++;
      hits = [];
      field("query").value = "";
      find("[data-results]").replaceChildren();
    }
    if (k === "version") {
      const chosen = +value(k);
      field(k).value = String(version);
      if (!(await mayLeave())) return;
      version = chosen;
      return frame();
    }
    if (k === "query" || k === "rights") return;
    if (k === "photo" || k === "background") {
      const file = field(k).files[0];
      if (!file) return;
      return run(async () => {
        if (k === "photo" && !value("product")) throw Error("يلزم اختيار المنتج قبل رفع صورة العبوة.");
        if (!/^image\/(png|webp|jpeg)$/.test(file.type) || file.size > 6 * 1024 * 1024)
          throw Error("يلزم اختيار صورة PNG أو JPEG أو WebP حتى 6 ميغابايت.");
        const bitmap = await createImageBitmap(file);
        const huge = bitmap.width * bitmap.height > 16000000;
        bitmap.close();
        if (huge) throw Error("يلزم اختيار صورة لا تتجاوز 16 مليون بكسل.");
        asset[k] = await backend.uploadMedia(file, { side: 1920 });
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
  host.onclick = async (e) => {
    const b = e.target.closest("[data-design]");
    if (!b) return;
    e.stopPropagation();
    const act = b.dataset.design,
      i = +b.dataset.index;
    if (["new", "open", "reload"].includes(act)) {
      if (!(await mayLeave())) return;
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
        (act === "publish" && value("scope") !== "pilot"
          ? '<label class="ds-check"><input type="checkbox" data-reviewed> راجعت التصميم وسيظهر بعد الاعتماد لدى ' +
            E(audience(spec())) +
            "</label>"
          : "") +
        button("confirm-" + act, act === "publish" ? "تأكيد اعتماد الإصدار " + version : "تأكيد إيقاف النشر", "primary") +
        button("cancel", "رجوع", "text");
    if (act === "cancel") find("[data-confirm]").replaceChildren();
    if (act.startsWith("confirm-")) void run(() => commit(act.slice(8)), b, "جارٍ التنفيذ…");
  };
  return {
    get dirty() { return dirty; },
    async refresh({ background = false } = {}) {
      if (busy || host.hasAttribute("aria-busy") || !host.isConnected) return;
      if ((background && dirty) || !(await mayLeave())) return;
      return load(selected?.id);
    },
    mount(target) {
      target.append(host);
      if (!host.childElementCount) void load();
    },
  };
}
