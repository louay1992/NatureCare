import { escapeHTML as E } from "./console-model.js";
import {dropZone} from './console-ui.js';
import { sheetHead } from "./console-forms.js";
import { badge, icon } from "./console-views.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { arabicFailure } from "./console-errors.js";
import { working } from "./console-feedback.js";

const table = "marketer_home_cards";
const kinds = [
  ["none", "بطاقة عرض فقط"], ["product", "منتج"], ["category", "صنف"],
  ["section", "قسم داخل التطبيق"], ["web", "موقع ويب"],
];
const sections = [
  { id: "products", name: "المنتجات" }, { id: "orders", name: "طلباتي" },
  { id: "account", name: "حسابي" }, { id: "cart", name: "السلة" },
];
const option = (id, name, chosen) => `<option value="${E(id)}"${id === chosen ? " selected" : ""}>${E(name)}</option>`;
function https(value) {
  if (!value || value.length > 2048 || !value.startsWith("https://") || /[\s\\]/.test(value)) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /^[a-z0-9.-]+$/i.test(url.hostname) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

function targetField(type, value, data) {
  if (type === "none") return "";
  if (type === "web") return `<label class="field"><span>رابط الموقع</span><input required name="target_value" type="url" dir="ltr" maxlength="2048" placeholder="https://" value="${E(value)}"></label>`;
  const options = type === "product" ? data.products.filter((item) => item.active && item.app_published) :
    type === "category" ? data.categories.filter((item) => item.active) : sections;
  return `<label class="field"><span>الوجهة</span><select name="target_value" required><option value="">اختيار الوجهة</option>
    ${options.map((item) => option(item.id, item.name, value)).join("")}</select></label>`;
}

// The marketer's home card (the stage) has one fixed size: its picture fills a frame of about 1.9:1 (358×188 on a
// common phone), darkened from the bottom right where the Arabic title and the button sit. The preview draws that frame
// at its real proportions, with the title and description as they will read, and warns when the picture's own shape
// would be cropped hard.
export const STAGE_RATIO = 358 / 188;
export function ratioAdvice(width, height) {
  if (!(width > 0 && height > 0)) return "";
  const ratio = width / height;
  if (width < 900) return "الصورة صغيرة وقد تظهر باهتة على الشاشات الحديثة. الأفضل عرض 1200 بكسل على الأقل.";
  if (ratio < STAGE_RATIO * 0.75) return "الصورة طويلة: سيُقصّ جزء كبير من أعلاها وأسفلها. الأفضل مقاس 1200×630.";
  if (ratio > STAGE_RATIO * 1.3) return "الصورة عريضة جدًا: سيُقصّ جانباها. الأفضل مقاس 1200×630.";
  return "";
}
function stagePreview(card) {
  return `<figure class="field wide stage-preview" data-stage-preview>
    <span>معاينة البطاقة في رئيسية المسوّقة</span>
    <div class="stage-frame"${card.image_url ? ` style="--stage-image:url('${E(card.image_url)}')"` : ""}>
      <div class="stage-shade"></div>
      <div class="stage-copy"><small>من NatureCare</small><b data-stage-title>${E(card.name || "عنوان البطاقة")}</b>
        <p data-stage-description>${E(card.description || "")}</p><i>يلزم الفتحالإعلان</i></div>
      <div class="stage-footer" aria-hidden="true"><em></em><em class="on"></em><em></em><em></em></div>
    </div>
    <figcaption><small>المقاس المثالي 1200×630 (نحو 1.9:1). يُعرض النص فوق يمين الصورة، فيلزم أن يكون موضوعها في الجهة اليسرى العليا ودون نص داخل الصورة.</small>
      <small class="stage-warning" role="status" data-stage-warning></small></figcaption>
  </figure>`;
}

function editor(card, data, scheduled) {
  return `<form id="home-card-editor" class="form-grid">
    <label class="field"><span>عنوان البطاقة</span><input name="name" required maxlength="72" value="${E(card.name)}"></label>
    <label class="field"><span>ترتيب العرض</span><input name="position" type="number" min="0" max="999" required value="${E(card.position ?? 0)}"></label>
    <label class="field wide"><span>وصف قصير</span><textarea name="description" rows="2" maxlength="140">${E(card.description)}</textarea></label>
    <div class="field"><span>صورة الإعلان</span>${dropZone({name:'image_file',label:'صورة الإعلان',accept:'image/jpeg,image/png,image/webp,image/avif',title:'سحب صورة الإعلان',hint:'JPG أو PNG أو WebP أو AVIF، بمقاس 1200×630',compact:true,icon:'image'})}</div>
    <label class="field"><span>أو رابط صورة</span><input name="image_url" type="url" maxlength="2048" dir="ltr" value="${E(card.image_url)}" placeholder="https://"></label>
    ${stagePreview(card)}
    <label class="field"><span>نوع الوجهة</span><select name="target_type">${kinds.map(([id, name]) => option(id, name, card.target_type || "none")).join("")}</select></label>
    <div data-home-card-target>${targetField(card.target_type || "none", card.target_value || "", data)}</div>
    ${scheduled ? `<label class="field"><span>بداية العرض بتوقيت دمشق</span><input name="starts_at" type="datetime-local" value="${E(damascusInput(card.starts_at))}"></label>
    <label class="field"><span>نهاية العرض بتوقيت دمشق</span><input name="ends_at" type="datetime-local" value="${E(damascusInput(card.ends_at))}"></label>
    <label class="field"><span>الجمهور بالفريق</span><select name="team_id"><option value="">كل الفرق</option>${(data.teams ?? []).map((team) => option(team.id,team.name,card.team_id)).join("")}</select></label>
    <label class="field"><span>الجمهور بالمحافظة</span><select name="province_id"><option value="">كل المحافظات</option>${(data.provinces ?? []).map((place) => option(place.id,place.name,card.province_id)).join("")}</select></label>` : ""}
    <label class="check-field wide"><input type="checkbox" name="published"${card.published ? " checked" : ""}><span>نشر البطاقة في رئيسية المسوّقة</span></label>
    <div class="form-error wide" role="alert" data-home-card-error></div>
    <div class="button-row wide"><button type="submit" class="button primary">حفظ البطاقة</button></div>
  </form>`;
}

export function manageMarketerHomeCards({ sheet, backend, data, show, setDirty, setBusy }) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  let cards = [], selected = { id: crypto.randomUUID() }, saving = false, scheduled = false;
  const heading = sheetHead("إعلانات التطبيقات", "البطاقات المنشورة تظهر في رئيسية تطبيق المسوّقة حسب ترتيب العرض.");
  const current = () => sheet.open && !signal.aborted;

  function render() {
    const rows = cards.map((card) => `<div class="list-row">
      <div class="grow"><strong>${E(card.name)}</strong><small>ترتيب العرض ${card.position}</small></div>
      ${badge(card.published ? "منشورة" : "مسودة", card.published ? "green" : "gray")}
      <button class="button secondary" type="button" data-home-card-edit="${E(card.id)}">تعديل</button>
    </div>`).join("");
    sheet.innerHTML = heading + `<div class="sheet-body">
      <section class="detail-block"><div class="panel-head"><h3>بطاقات رئيسية المسوّقة</h3>
      <button class="button secondary" type="button" data-home-card-new>${icon("plus")} بطاقة جديدة</button></div>
      <div class="list">${rows || "<p>لا توجد بطاقات بعد.</p>"}</div></section>
      <section class="detail-block"><h3>${selected.name ? "تعديل البطاقة" : "بطاقة جديدة"}</h3>${editor(selected, data, scheduled)}</section>
    </div>`;
  }

  show(heading + '<div class="sheet-body"><p role="status">جارٍ تحميل البطاقات…</p></div>');
  sheet.addEventListener("close", () => lifecycle.abort(), { once: true, signal });
  void Promise.all([backend.read(table, undefined, "position,id"), backend.read("marketer_programme_settings", "id").then(() => true, () => false)]).then(([rows, canSchedule]) => {
    if (current()) { cards = rows; scheduled = canSchedule; render(); }
  }).catch(() => {
    if (current()) sheet.innerHTML = heading + '<div class="sheet-body"><p role="alert">تعذّر جلب البطاقات. يمكن إعادة فتح القسم بعد تحديث اللوحة.</p></div>';
  });
  sheet.addEventListener("click", (event) => {
    const button = event.target.closest("[data-home-card-new], [data-home-card-edit]");
    if (!button || saving) return;
    selected = cards.find((card) => card.id === button.dataset.homeCardEdit) || { id: crypto.randomUUID() };
    setDirty(false);
    render();
    sheet.querySelector("#home-card-editor [name=name]")?.focus();
  }, { signal });
  let previewUrl = "";
  const preview = (source) => {
    const frame = sheet.querySelector("[data-stage-preview] .stage-frame"), warning = sheet.querySelector("[data-stage-warning]");
    if (!frame) return;
    if (!source) { frame.style.removeProperty("--stage-image"); warning.textContent = ""; return; }
    frame.style.setProperty("--stage-image", `url("${source.replace(/["\\]/g, "")}")`);
    const probe = new Image();
    probe.onload = () => { if (current()) warning.textContent = ratioAdvice(probe.naturalWidth, probe.naturalHeight); };
    probe.onerror = () => { if (current()) warning.textContent = "تعذّر تحميل الصورة من هذا الرابط."; };
    probe.src = source;
  };
  sheet.addEventListener("close", () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, { once: true, signal });
  sheet.addEventListener("input", (event) => {
    if (!event.target.closest("#home-card-editor")) return;
    setDirty(true);
    const name = event.target.name;
    if (name === "name") sheet.querySelector("[data-stage-title]").textContent = event.target.value.trim() || "عنوان البطاقة";
    if (name === "description") sheet.querySelector("[data-stage-description]").textContent = event.target.value.trim();
    if (name === "image_url") preview(https(event.target.value.trim()));
  }, { signal });
  sheet.addEventListener("change", (event) => {
    if (!event.target.matches("#home-card-editor [name=image_file]")) return;
    const file = event.target.files?.[0];
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ""; }
    if (file && file.type.startsWith("image/")) { previewUrl = URL.createObjectURL(file); preview(previewUrl); }
  }, { signal });
  sheet.addEventListener("change", (event) => {
    if (event.target.matches("#home-card-editor [name=target_type]")) {
      event.target.form.querySelector("[data-home-card-target]").innerHTML = targetField(event.target.value, "", data);
      setDirty(true);
    }
  }, { signal });
  sheet.addEventListener("submit", async (event) => {
    if (event.target.id !== "home-card-editor") return;
    event.preventDefault();
    if (saving) return;
    const form = event.target, fields = new FormData(form);
    const save = form.querySelector("button[type=submit]");
    const error = form.querySelector("[data-home-card-error]");
    error.textContent = "";
    saving = true;
    setBusy(true);
    const free = working(save);
    try {
      const name = String(fields.get("name") || "").trim();
      const type = String(fields.get("target_type") || "none");
      const target = String(fields.get("target_value") || "").trim();
      const destination = type === "web" ? https(target) : target;
      const file = fields.get("image_file");
      let image = https(String(fields.get("image_url") || "").trim());
      if (!name || type !== "none" && !destination) throw Error("يلزم إدخال عنوان صالح واختيار وجهة البطاقة.");
      if (!image && !file?.size) throw Error("يلزم اختيار صورة إعلان أو رابط صورة يبدأ بـ HTTPS.");
      if (file?.size) {
        if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) throw Error("يلزم اختيار صورة JPG أو PNG أو WebP أو AVIF.");
        image = await backend.uploadMedia(file);
        form.elements.image_url.value = image;
        form.elements.image_file.value = "";
      }
      const row = {
        id: selected.id, name, description: String(fields.get("description") || "").trim(),
        image_url: image, target_type: type, target_value: destination, position: Number(fields.get("position")),
        published: fields.has("published"),
        ...(scheduled ? {
          starts_at: damascusTime(String(fields.get("starts_at") || "")),
          ends_at: damascusTime(String(fields.get("ends_at") || "")),
          team_id: fields.get("team_id") || null,
          province_id: fields.get("province_id") || null,
        } : {}),
      };
      const { error: writeError } = await backend.client.from(table).upsert(row, { onConflict: "id" });
      if (writeError) throw arabicFailure(writeError, "تعذّر حفظ البطاقة. يلزم التحقق من الرابط والوجهة ثم إعادة المحاولة.");
      if (!current()) return;
      cards = [...cards.filter((card) => card.id !== row.id), row].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      selected = row;
      setDirty(false);
      render();
      sheet.querySelector("[data-home-card-error]").textContent = "حُفظت البطاقة.";
    } catch (problem) {
      if (current()) error.textContent = problem.message;
    } finally {
      saving = false;
      if (current()) setBusy(false);
      free();
    }
  }, { signal });
}
