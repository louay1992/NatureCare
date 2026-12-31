import { escapeHTML as E,longDateTime } from "./console-model.js";
import { dropZone } from "./console-ui.js";
import {sheetHead} from './console-views.js';
import { badge, icon } from "./console-views.js";
import { arabicFailure } from "./console-errors.js";
import { working } from "./console-feedback.js";

// In-app logos and launcher icons per app, changed without an app release (supabase/migrations/
// 20261130000600_app_branding.sql and 20261130000700_app_launcher_icons.sql). An entry with a start or end time is
// an occasion and wins over the permanent entry while its window is open; the in-app logo and the launcher icon are
// chosen separately. The in-app logo is any uploaded image. Android shows a launcher icon only from the APK, so the
// icon is one of those the app ships (apps/marketer/src/live/occasion-icons.ts, apps/captain/src/domain/occasion-icons.ts);
// a new icon needs a release.
const table = "app_brand_logos";
const preview = (app, id) => `/console-assets/${app}-icon-${id}.png`;
export const brandApps = [
  { id: "marketer", name: "تطبيق المسوّقة", user: "المسوّقة", icons: [
    { id: "ramadan", name: "رمضان" }, { id: "eid", name: "العيد" }, { id: "mothers", name: "عيد الأم" }, { id: "newyear", name: "رأس السنة" },
  ] },
  { id: "captain", name: "تطبيق الكابتن", user: "الكابتن", since: "3.7.0", icons: [
    { id: "ramadan", name: "رمضان" }, { id: "eid", name: "العيد" }, { id: "mothers", name: "عيد الأم" }, { id: "newyear", name: "رأس السنة" },
  ] },
];
const types = ["image/png", "image/webp", "image/jpeg"];
const maxBytes = 2 * 1024 * 1024;

function https(value) {
  if (!value || value.length > 2048 || !value.startsWith("https://") || /[\s\\]/.test(value)) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /^[a-z0-9.-]+$/i.test(url.hostname) && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}
const time = (iso) => (iso ? Date.parse(iso) : null);
const occasion = (logo) => !!(logo.starts_at || logo.ends_at);

// The same choice the server makes in app_brand_logo(), made separately for the image and for the icon: an open
// occasion first (latest start), then the permanent entry.
export function logoState(logo, now = Date.now()) {
  if (!logo.published) return "draft";
  if (logo.starts_at && time(logo.starts_at) > now) return "scheduled";
  if (logo.ends_at && time(logo.ends_at) <= now) return "ended";
  return "open";
}
export function liveLogo(logos, app, now = Date.now(), kind = "image") {
  const has = kind === "icon" ? (logo) => !!logo.launcher_icon : (logo) => !!logo.image_url;
  return logos.filter((logo) => logo.app === app && has(logo) && logoState(logo, now) === "open").sort((a, b) =>
    Number(occasion(b)) - Number(occasion(a)) || (time(b.starts_at) ?? -Infinity) - (time(a.starts_at) ?? -Infinity) ||
    String(b.created_at || "").localeCompare(String(a.created_at || "")) || a.id.localeCompare(b.id))[0] || null;
}

// datetime-local holds the administrator's local time; the server stores UTC.
const localInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromInput = (value) => (value ? new Date(value).toISOString() : null);
const when = longDateTime;

function stateBadge(logo, live) {
  if (live.image?.id === logo.id || live.icon?.id === logo.id) return badge("ظاهر الآن", "green");
  const state = logoState(logo);
  if (state === "open") return badge("فعّال، يتقدّم عليه شعار آخر", "blue");
  return badge({ draft: "مسودة", scheduled: "مجدول", ended: "انتهى" }[state], state === "scheduled" ? "blue" : "gray");
}
function windowText(logo, icons) {
  const span = !occasion(logo) ? "دائم" :
    [logo.starts_at ? "من " + when(logo.starts_at) : "", logo.ends_at ? "حتى " + when(logo.ends_at) : ""].filter(Boolean).join(" ");
  const parts = [logo.image_url ? "شعار داخل التطبيق" : "", logo.launcher_icon ? "أيقونة الهاتف: " + (icons.find((i) => i.id === logo.launcher_icon)?.name || logo.launcher_icon) : ""];
  return [span, ...parts.filter(Boolean)].join(" · ");
}

function iconField(app, chosen) {
  if (!app.icons.length) return `<p class="wide">أيقونة ${E(app.name)} على شاشة الهاتف ثابتة حاليًا. تصير قابلة للتبديل بعد إصدار يضم أيقونات المناسبات.</p>`;
  const shown = app.icons.find((i) => i.id === chosen);
  return `<label class="field"><span>أيقونة الهاتف</span><select name="launcher_icon"><option value="">بدون تغيير</option>
      ${app.icons.map((i) => `<option value="${E(i.id)}"${i.id === chosen ? " selected" : ""}>${E(i.name)}</option>`).join("")}</select></label>
    <div class="field"><span>المعاينة</span><img data-app-icon-preview src="${E(shown ? preview(app.id, shown.id) : preview(app.id, "default"))}" alt="" width="72" height="72" style="border-radius:18px"></div>
    <p class="wide">الأيقونات المتاحة مضمّنة في التطبيق${app.since ? " منذ الإصدار " + E(app.since) : ""}. تتبدّل على هاتف ${E(app.user)} عند الخروج من التطبيق بعد وصول التغيير، وقد يعيد بعض الهواتف ترتيب الأيقونة على الشاشة. أيقونة بتصميم جديد تحتاج إصدارًا.</p>
    ${app.id === "marketer" ? `<p class="wide muted">${icon("info")} أيقونة المناسبة لتطبيق أندرويد فقط. أيقونة نسخة الويب (<bdi dir="ltr">web.nature-care.net</bdi>) على الشاشة الرئيسية للآيفون وأندرويد ثابتة، أما الشعار داخل التطبيق فيظهر في النسختين.</p>` : ""}`;
}

function editor(logo, app) {
  return `<form id="app-logo-editor" class="form-grid">
    <label class="field"><span>اسم الشعار</span><input name="name" required maxlength="72" value="${E(logo.name)}" placeholder="مثال: شعار عيد الفطر"></label>
    <div class="field"><span>صورة الشعار داخل التطبيق (اختياري)</span>${dropZone({ name: "image_file", label: "صورة الشعار داخل التطبيق (اختياري)", accept: types.join(","), title: "سحب صورة الشعار", compact: true, icon: "image" })}</div>
    <label class="field wide"><span>أو رابط صورة</span><input name="image_url" type="url" maxlength="2048" dir="ltr" value="${E(logo.image_url)}" placeholder="https://"></label>
    <p class="wide">صورة مربعة PNG أو WebP، 512×512 على الأقل وبحجم أقصاه 2 ميغابايت، والخلفية جزء من الشعار. تظهر في رأس التطبيق وشاشة الدخول خلال دقائق، بلا تحديث للتطبيق.</p>
    ${iconField(app, logo.launcher_icon || "")}
    <label class="field"><span>يبدأ في (اختياري)</span><input name="starts_at" type="datetime-local" value="${E(localInput(logo.starts_at))}"></label>
    <label class="field"><span>ينتهي في (اختياري)</span><input name="ends_at" type="datetime-local" value="${E(localInput(logo.ends_at))}"></label>
    <p class="wide">ترك التاريخين فارغين يعني شعارًا دائمًا. المناسبة تتقدّم على الدائم خلال مدتها، ثم يعود الدائم (أو الشعار والأيقونة الأساسيان) تلقائيًا.</p>
    <label class="check-field wide"><input type="checkbox" name="published"${logo.published ? " checked" : ""}><span>نشر الشعار</span></label>
    <div class="form-error wide" role="alert" data-app-logo-error></div>
    <p class="wide" role="status" data-app-logo-saved style="color:var(--brand);font-size:12px"></p>
    <div class="button-row wide"><button type="submit" class="button primary">حفظ الشعار</button></div>
  </form>`;
}

export function manageAppLogos({ sheet, backend, show, setDirty, setBusy }) {
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  let logos = [], app = brandApps[0].id, selected = { id: crypto.randomUUID(), app }, saving = false;
  const heading = sheetHead("شعارات التطبيقات", "تغيير الشعار داخل التطبيقات وأيقونة الهاتف، وجدولة المناسبات والأعياد، بلا إصدار جديد.");
  const current = () => sheet.open && !signal.aborted;
  const fresh = () => ({ id: crypto.randomUUID(), app });

  function render() {
    const live = { image: liveLogo(logos, app), icon: liveLogo(logos, app, Date.now(), "icon") };
    const current = brandApps.find((item) => item.id === app), appName = current.name;
    const iconName = (id) => current.icons.find((i) => i.id === id)?.name || id;
    const thumb = (logo) => logo.image_url || (logo.launcher_icon ? preview(app, logo.launcher_icon) : "");
    const rows = logos.filter((logo) => logo.app === app).map((logo) => `<div class="list-row">
      <img decoding="async" src="${E(thumb(logo))}" alt="" width="40" height="40" loading="lazy" style="border-radius:10px;object-fit:cover">
      <div class="grow"><h3>${E(logo.name)}</h3><p>${E(windowText(logo, current.icons))}</p></div>
      ${stateBadge(logo, live)}
      <button class="button secondary" type="button" data-app-logo-edit="${E(logo.id)}">تعديل</button>
    </div>`).join("");
    sheet.innerHTML = heading + `<div class="sheet-body">
      <div class="segmented" role="tablist" aria-label="التطبيق">${brandApps.map((item) => `<button type="button" role="tab" class="button ${item.id === app ? "primary" : "secondary"}" aria-selected="${item.id === app}" data-app-logo-app="${E(item.id)}">${E(item.name)}</button>`).join("")}</div>
      <section class="detail-block"><h3>الظاهر الآن في ${E(appName)}</h3>
        <p>داخل التطبيق: ${live.image ? `<img loading="lazy" decoding="async" src="${E(live.image.image_url)}" alt="" width="56" height="56" style="border-radius:14px;object-fit:cover;vertical-align:middle"> ${E(live.image.name)}` : "الشعار المدمج في التطبيق."}</p>
        ${current.icons.length ? `<p>أيقونة الهاتف: <img loading="lazy" decoding="async" src="${E(preview(app, live.icon?.launcher_icon || "default"))}" alt="" width="56" height="56" style="border-radius:14px;vertical-align:middle"> ${E(live.icon ? iconName(live.icon.launcher_icon) : "الأيقونة الأساسية")}</p>` : ""}</section>
      <section class="detail-block"><div class="panel-head"><h3>شعارات ${E(appName)}</h3>
      <button class="button secondary" type="button" data-app-logo-new>${icon("plus")} شعار جديد</button></div>
      <div class="list">${rows || "<p>لا توجد شعارات بعد. يظهر الشعار المدمج في التطبيق.</p>"}</div></section>
      <section class="detail-block"><h3>${selected.name ? "تعديل الشعار" : "شعار جديد"}</h3>${editor(selected, current)}</section>
    </div>`;
  }

  show(heading + '<div class="sheet-body"><p role="status">جارٍ تحميل الشعارات…</p></div>');
  sheet.addEventListener("close", () => lifecycle.abort(), { once: true, signal });
  void backend.read(table, undefined, "app,created_at").then((rows) => {
    if (current()) { logos = rows; render(); }
  }).catch(() => {
    if (current()) sheet.innerHTML = heading + '<div class="sheet-body"><p role="alert">تعذّر جلب الشعارات. يمكن إعادة فتح القسم بعد تحديث اللوحة.</p></div>';
  });
  sheet.addEventListener("click", (event) => {
    const button = event.target.closest("[data-app-logo-new], [data-app-logo-edit], [data-app-logo-app]");
    if (!button || saving) return;
    if (button.dataset.appLogoApp) app = button.dataset.appLogoApp;
    selected = logos.find((logo) => logo.id === button.dataset.appLogoEdit) || fresh();
    setDirty(false);
    render();
    if (!button.dataset.appLogoApp) sheet.querySelector("#app-logo-editor [name=name]")?.focus();
  }, { signal });
  sheet.addEventListener("input", (event) => {
    if (event.target.closest("#app-logo-editor")) setDirty(true);
  }, { signal });
  sheet.addEventListener("change", (event) => {
    if (!event.target.matches("#app-logo-editor [name=launcher_icon]")) return;
    sheet.querySelector("[data-app-icon-preview]").src = preview(app, event.target.value || "default");
    setDirty(true);
  }, { signal });
  sheet.addEventListener("submit", async (event) => {
    if (event.target.id !== "app-logo-editor") return;
    event.preventDefault();
    if (saving) return;
    const form = event.target, fields = new FormData(form);
    const save = form.querySelector("button[type=submit]");
    const error = form.querySelector("[data-app-logo-error]");
    error.textContent = "";
    saving = true;
    setBusy(true);
    const free = working(save);
    try {
      const name = String(fields.get("name") || "").trim();
      const starts = fromInput(String(fields.get("starts_at") || "")), ends = fromInput(String(fields.get("ends_at") || ""));
      const file = fields.get("image_file");
      let image = https(String(fields.get("image_url") || "").trim());
      if (!name) throw Error("يلزم إدخال اسم للشعار.");
      if (starts && ends && Date.parse(ends) <= Date.parse(starts)) throw Error("يجب أن يكون الانتهاء بعد البدء.");
      const launcherIcon = String(fields.get("launcher_icon") || "") || null;
      const appIcons = brandApps.find((item) => item.id === (selected.app || app)).icons;
      if (launcherIcon && !appIcons.some((i) => i.id === launcherIcon)) throw Error("يلزم اختيار أيقونة من القائمة.");
      if (!image && !file?.size && !launcherIcon) throw Error("يلزم اختيار صورة للشعار داخل التطبيق أو أيقونة للهاتف، أو الاثنين.");
      if (file?.size) {
        if (!types.includes(file.type)) throw Error("يلزم اختيار صورة PNG أو WebP أو JPG.");
        if (file.size > maxBytes) throw Error("حجم الصورة أكبر من 2 ميغابايت. يلزم تصغيرها ثم إعادة المحاولة.");
        image = await backend.uploadMedia(file, { asIs: true });
        form.elements.image_url.value = image;
        form.elements.image_file.value = "";
      }
      const row = { id: selected.id, app: selected.app || app, name, image_url: image || null, launcher_icon: launcherIcon, starts_at: starts, ends_at: ends, published: fields.has("published") };
      const { error: writeError } = await backend.client.from(table).upsert(row, { onConflict: "id" });
      if (writeError) throw arabicFailure(writeError, "تعذّر حفظ الشعار. يلزم التحقق من الرابط والتواريخ ثم إعادة المحاولة.");
      if (!current()) return;
      const saved = { created_at: selected.created_at || new Date().toISOString(), ...row };
      logos = [...logos.filter((logo) => logo.id !== row.id), saved];
      selected = saved;
      setDirty(false);
      render();
      sheet.querySelector("[data-app-logo-saved]").textContent = "حُفظ الشعار. يظهر في التطبيق خلال دقائق" + (launcherIcon ? "، وتتبدّل أيقونة الهاتف عند خروج " + brandApps.find((item) => item.id === row.app).user + " من التطبيق." : ".");
    } catch (problem) {
      if (current()) error.textContent = problem.message;
    } finally {
      saving = false;
      if (current()) setBusy(false);
      free();
    }
  }, { signal });
}
