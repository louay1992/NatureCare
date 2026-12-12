import { readPrize, prizeProblem } from "./console-prize-config.js";
import { latinDigits } from "./console-catalogue.js";
import { number as N } from "./console-model.js";
import { damascusInput, damascusTime } from "./console-sales-programme.js";
import { MONTHLY_METRICS, monthlyDetails, monthlyForm, monthlyList, monthlyTicket, rewardPreview } from "./console-monthly-activity-views.js";

const DAY = 864e5;
const LIMITS = {
  title: 120, stepTitle: 100, description: 500, stepDescription: 500, minSteps: 1, maxSteps: 8,
  capacity: 100000, points: 1000000, rewardDays: 1825, target: 10000, value: 9999999999.99, offers: 20,
};
const DATES = ["starts_at", "ends_at", "claim_until"];
const FIELDS = ["title", "description", ...DATES, "capacity", "reward_label", "reward_points", "reward_days"];
const STEP_FIELDS = ["metric", "target", "product_id", "province_id"];
const emptyStep = () => ({ title: "", description: "", metric: "orders", target: "", offer_ids: [] });
const textOf = (value) => String(value ?? "").trim();
const errorMessage = (error, fallback) => /[\p{Script=Arabic}]/u.test(error?.message ?? "") ? error.message : fallback;

function draftOf(row) {
  if (!row) return { title: "", description: "", reward_label: "", state: "draft", reward_days: 30, capacity: "", reward_points: "", steps: [emptyStep()], open: 0 };
  return { ...row, ...Object.fromEntries(DATES.map((name) => [name, damascusInput(row[name])])), steps: row.steps.map((step) => ({ ...step })), open: 0 };
}

function sync(form, draft) {
  const fields = new FormData(form);
  const prize=readPrize(form); Object.assign(draft,{reward_kind:prize.kind,reward_value:prize.value,reward_terms:prize.terms});
  for (const name of FIELDS) draft[name] = String(fields.get(name) ?? "");
  for (const [i, step] of draft.steps.entries()) {
    step.title = fields.get(`step_title-${i}`) ?? "";
    step.description = fields.get(`step_description-${i}`) ?? "";
    for (const key of STEP_FIELDS) if (fields.has(`${key}-${i}`)) step[key] = fields.get(`${key}-${i}`);
    if (form.querySelector(`[data-monthly-offers="${i}"]`)) step.offer_ids = fields.getAll(`offer_ids-${i}`);
  }
}

function amount(raw, max, decimal = false) {
  const s = latinDigits(raw).trim();
  const pattern = decimal ? /^(?:\d+|\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/ : /^(?:\d+|\d{1,3}(?:,\d{3})+)$/;
  const value = Number(s.replaceAll(",", ""));
  return pattern.test(s) && value > 0 && value <= max ? value : null;
}

function prepare(draft, options) {
  const fail = (field, message, index) => ({ field, message, index });
  const config = {
    id: draft.id ?? null, revision: draft.revision ?? null, title: textOf(draft.title),
    reward_kind:draft.reward_kind??"points",reward_value:draft.reward_value,reward_terms:draft.reward_terms??{},
    description: textOf(draft.description), reward_label: textOf(draft.reward_label),
    capacity: amount(draft.capacity, LIMITS.capacity), reward_points: amount(draft.reward_points, LIMITS.points),
    reward_days: amount(draft.reward_days, LIMITS.rewardDays), steps: [],
  };
  const invalidPrize=prizeProblem({kind:config.reward_kind,value:config.reward_value,terms:config.reward_terms});
  if(invalidPrize)return fail(...invalidPrize);
  if (!config.title) return fail("title", "اكتبي عنوان النشاط.");
  for (const field of DATES) {
    try { config[field] = damascusTime(draft[field]); } catch { return fail(field, "اختاري تاريخاً ووقتاً صالحين بتوقيت دمشق."); }
    if (!config[field]) return fail(field, "اختاري تاريخاً ووقتاً.");
  }
  const start = Date.parse(config.starts_at), end = Date.parse(config.ends_at), claim = Date.parse(config.claim_until);
  if (end <= start || end - start > 62 * DAY) return fail("ends_at", "اختاري نهاية بعد البداية ضمن ٦٢ يوماً.");
  if (end <= Date.now()) return fail("ends_at", "اختاري موعد نهاية في المستقبل.");
  if (claim < end || claim - end > 90 * DAY) return fail("claim_until", "اختاري موعداً من نهاية النشاط وحتى ٩٠ يوماً بعدها.");
  if (!config.capacity) return fail("capacity", `أدخلي عدداً صحيحاً من ١ إلى ${N(LIMITS.capacity)}.`);
  if (!config.reward_label) return fail("reward_label", "اكتبي اسم جائزة الإكمال.");
  if (config.reward_kind!=="points") { config.reward_points=1;config.reward_days=30; }
  if (!config.reward_points) return fail("reward_points", `أدخلي عدداً صحيحاً من ١ إلى ${N(LIMITS.points)} نقطة.`);
  if (!config.reward_days) return fail("reward_days", `أدخلي صلاحية من يوم إلى ${N(LIMITS.rewardDays)} يوماً.`);

  for (const [i, row] of draft.steps.entries()) {
    const { metric } = row, type = MONTHLY_METRICS[metric], isValue = metric === "value";
    const max = isValue ? LIMITS.value : LIMITS.target;
    const step = { title: textOf(row.title), description: textOf(row.description), metric, target: amount(row.target, max, isValue) };
    if (!step.title) return fail(`step_title-${i}`, "اكتبي عنوان المهمة.", i);
    if (!type) return fail(`metric-${i}`, "اختاري طريقة احتساب المهمة.", i);
    if (!step.target) return fail(`target-${i}`, isValue ? `أدخلي مبلغاً موجباً حتى ${N(max)} ل.س، بمنزلتين عشريتين كحد أقصى.` : `أدخلي عدداً صحيحاً من ١ إلى ${N(max)}.`, i);
    if (type.product) {
      if (!options.products.some(([id]) => id === row.product_id)) return fail(`product_id-${i}`, "اختاري منتجاً من الكتالوج.", i);
      step.product_id = row.product_id;
    }
    if (type.province) {
      if (!options.provinces.some(([id]) => id === row.province_id)) return fail(`province_id-${i}`, "اختاري محافظة من القائمة.", i);
      step.province_id = row.province_id;
    }
    if (type.offers) {
      const selected = [...new Set(row.offer_ids)].sort();
      if (selected.length < 2 || selected.length > LIMITS.offers)
        return fail("", `اختاري من عرضين إلى ${N(LIMITS.offers)} عرضاً في المهمة ${N(i + 1)}.`, i);
      if (options.offerState !== "ready")
        return fail("", options.offerState === "error" ? "أعيدي تحميل العروض قبل معاينة المهمة." : "انتظري اكتمال تحميل العروض قبل معاينة المهمة.", i);
      if (selected.some((id) => !options.offers.some((o) => o.id === id)))
        return fail("", `راجعي العروض المتاحة للمهمة ${N(i + 1)}.`, i);
      step.offer_ids = selected;
    }
    config.steps.push(step);
  }
  return { config };
}

export function createMonthlyActivity({
  api, data, editable, verifyOwner, active, paintList, paintDrawer, openDrawer, currentForm,
  ask, toast, busy, dirty, fieldError, formError, focusList, settle, settled,
}) {
  const list = { state: "idle", rows: [], filter: "all", error: "" };
  const offerData = { state: "idle", offers: [] };
  let draft = null, selected = null, review = null, mode = null, pendingSave = null, listRequest = null;
  const byName = (a, b) => a[1].localeCompare(b[1], "ar");
  const options = () => ({
    products: (data().products ?? []).filter((p) => p.active !== false && p.app_published !== false).map((p) => [p.id, p.name]).sort(byName),
    provinces: (data().provinces ?? []).filter((p) => p.active !== false).map((p) => [p.id, p.name]).sort(byName),
    offers: offerData.offers,
    offerState: offerData.state,
  });

  function load({ fresh = false } = {}) {
    if (listRequest) return fresh ? listRequest.then(() => load()) : listRequest;
    list.state = "loading"; paintList();
    listRequest = api.monthlyActivities().then((rows) => {
      list.rows = rows; list.state = "ready";
    }).catch(() => {
      list.state = "error"; list.error = "تعذّر تحميل الأنشطة الشهرية.";
    }).finally(() => { listRequest = null; paintList(); });
    return listRequest;
  }

  async function loadOffers() {
    if (offerData.state === "loading" || offerData.state === "ready") return;
    offerData.state = "loading";
    if (mode === "edit" && active()) paintDrawer({ keepFocus: true });
    try {
      const offers = await api.monthlyActivityOffers();
      offerData.offers = offers.filter((o) => o.channels?.includes("customer")).sort((a, b) => a.title.localeCompare(b.title, "ar"));
      offerData.state = "ready";
    } catch { offerData.state = "error"; }
    if (mode === "edit" && active()) {
      sync(currentForm(), draft);
      paintDrawer({ keepFocus: true });
    }
  }

  function showEdit(row, opener) {
    draft = draftOf(row);
    review = null; mode = "edit"; pendingSave = null;
    if (offerData.state === "ready") offerData.state = "idle";
    if (active()) {
      paintDrawer({ resetScroll: true });
      currentForm()?.elements.namedItem("title")?.focus({ preventScroll: true });
    } else openDrawer("monthly-activity", opener);
    if (draft.steps.some((step) => step.metric === "offers")) void loadOffers();
  }

  async function changeState(row, publish, button) {
    if (publish ? row.state !== "draft" : row.state !== "active") return;
    const answer = await ask({
      title: `${publish ? "نشر" : "إيقاف"} «${row.title}»؟`,
      text: publish ? "يظهر النشاط في Plus عند حلول موعده. بعد النشر يصبح ترتيب المهمات والجائزة ثابتاً."
        : "يتوقف الالتحاق الجديد وتنفيذ المهمات. تبقى الجائزة متاحة لمن أتمّت النشاط ضمن مهلة الاستلام.",
      confirm: publish ? "تأكيد النشر" : "تأكيد الإيقاف", cancel: "رجوع", tone: publish ? "green" : "danger",
    });
    if (!answer || !editable()) return;
    busy(true, button);
    try {
      if (!(await verifyOwner((message) => toast(message, "error")))) return;
      if (!editable() || !button.isConnected) return;
      await api.setMonthlyActivityState(row.id, publish ? "active" : "closed");
      await load({ fresh: true }); settle(row.id);
      if (active() && selected?.id === row.id) {
        selected = (list.state === "ready" ? list.rows.find((r) => r.id === row.id) : null) ?? { ...row, state: publish ? "active" : "closed" };
        paintDrawer();
        document.getElementById("club-drawer-title")?.focus({ preventScroll: true });
      } else focusList(row.id);
      toast(publish ? "نُشر النشاط الشهري." : "أُوقف النشاط الشهري.");
    } catch (error) {
      toast(errorMessage(error, "تعذّر تحديث حالة النشاط. أعيدي المحاولة."), "error");
    } finally { busy(false, button); }
  }

  async function submit(form, button) {
    if (!editable()) return;
    if (mode === "edit") {
      sync(form, draft);
      const result = prepare(draft, options());
      if (!result.config) {
        if (result.index !== undefined && draft.open !== result.index) {
          draft.open = result.index;
          paintDrawer();
          form = currentForm();
        }
        if (result.field) fieldError(form, result.field, result.message);
        else showOfferError(form, result.index, result.message);
        return;
      }
      review = { ...result.config, state: "draft" }; mode = "review"; dirty();
      paintDrawer({ resetScroll: true });
      document.getElementById("club-drawer-title")?.focus({ preventScroll: true });
      return;
    }
    if (mode !== "review") return;
    const { state, ...config } = review;
    const key = JSON.stringify(config);
    if (pendingSave?.key !== key) pendingSave = { key, operation: crypto.randomUUID() };
    busy(true, button);
    try {
      const id = await api.saveMonthlyActivity({ ...config, operation: pendingSave.operation });
      const snapshot = { ...review, id, revision: (review.revision ?? 0) + 1 };
      await load({ fresh: true });
      settle(id);
      selected = (list.state === "ready" ? list.rows.find((r) => r.id === id) : null) ?? snapshot;
      draft = null; review = null; pendingSave = null; mode = "detail"; dirty(false);
      paintDrawer({ resetScroll: true });
      document.getElementById("club-drawer-title")?.focus({ preventScroll: true });
      toast("حُفظ النشاط كمسودة.");
    } catch (error) {
      formError(form, errorMessage(error, "تعذّر حفظ المسودة. أعيدي المحاولة."));
      form.querySelector("[data-form-error]")?.focus();
    } finally { busy(false, button); }
  }

  function showOfferError(form, index, message) {
    const box = form.querySelector(`[data-monthly-offers="${index}"] [data-monthly-offer-error]`);
    box.textContent = message;
    box.hidden = false;
    box.focus();
  }

  function change(form, target) {
    if (target.name.startsWith("metric-")) {
      sync(form, draft);
      const index = Number(target.name.split("-").at(-1));
      draft.steps[index].target = "";
      paintDrawer({ keepFocus: true });
      if (target.value === "offers") void loadOffers();
    }
  }

  function input(form, target) {
    const index = target.dataset.monthlyOfferSearch;
    if (index !== undefined) {
      const field = target.closest("[data-monthly-offers]");
      const q = target.value.trim().toLocaleLowerCase("ar");
      const items = [...field.querySelectorAll(".monthly-picker-list li")];
      for (const item of items) item.hidden = !item.textContent.toLocaleLowerCase("ar").includes(q);
      field.querySelector("[data-monthly-offer-empty]").hidden = items.some((item) => !item.hidden);
      return;
    }
    if (["reward_kind", "reward_value", "reward_points", "capacity"].includes(target.name)) {
      const preview = {
        reward_kind: form.elements.reward_kind.value,
        reward_value: amount(form.elements.reward_value.value, LIMITS.value, true),
        reward_points: amount(form.elements.reward_points.value, LIMITS.points),
        capacity: amount(form.elements.capacity.value, LIMITS.capacity),
      };
      form.querySelector("[data-monthly-points-preview]").textContent = rewardPreview(preview);
    }
    if (target.name.startsWith("offer_ids-")) {
      const field = target.closest("[data-monthly-offers]");
      const count = field.querySelectorAll('input[type="checkbox"]:checked').length;
      field.querySelector("[data-monthly-offer-count]").textContent = `${N(count)} محدّد`;
      if (count >= 2 && count <= LIMITS.offers) field.querySelector("[data-monthly-offer-error]").hidden = true;
    }
  }

  async function action(name, id, button) {
    if (name === "preview" || name === "cover") {
      const campaign = mode === "review" ? review : mode === "detail" ? selected : null;
      const container = button.closest(".monthly-simulation");
      const index = Number(id);
      if (!container || !campaign || !Number.isInteger(index) || index < 0 || index > campaign.steps.length) return;
      const ticket = container.querySelector("#monthly-ticket");
      for (const station of container.querySelectorAll(".monthly-station")) {
        station.setAttribute("aria-pressed", String(Number(station.dataset.id) === index));
      }
      const advance = ticket.contains(button);
      ticket.innerHTML = monthlyTicket(campaign, options(), index, name === "cover");
      if (advance) ticket.querySelector("button").focus();
      return;
    }
    const fromList = list.state === "ready" ? list.rows.find((r) => r.id === id) : null;
    const row = fromList ?? (selected?.id === id ? selected : null);
    if (name === "reload") return load();
    if (name === "filter") { list.filter = id; paintList(); return; }
    if (name === "detail" && row) { selected = row; mode = "detail"; openDrawer("monthly-activity", button); return; }
    if (!editable()) return;
    if (name === "new") return showEdit(null, button);
    if (name === "edit" && row?.state === "draft") return showEdit(row, button);
    if ((name === "publish" || name === "close") && row) return changeState(row, name === "publish", button);
    if (name === "back" && draft) {
      mode = "edit"; paintDrawer({ resetScroll: true });
      currentForm()?.elements.namedItem("title")?.focus({ preventScroll: true });
      return;
    }
    if (mode !== "edit") return;

    sync(currentForm(), draft);
    if (name === "offers-retry") return loadOffers();
    const index = Number(id), last = draft.steps.length - 1;
    let focus = index;
    if (name === "step") {
      draft.open = draft.open === index ? -1 : index;
      paintDrawer({ keepFocus: true });
      return;
    }
    if (name === "add" && draft.steps.length < LIMITS.maxSteps) {
      draft.steps.push(emptyStep());
      focus = last + 1;
    } else if (name === "remove" && last >= LIMITS.minSteps) {
      draft.steps.splice(index, 1);
      focus = Math.min(index, last - 1);
    } else if ((name === "up" && index > 0) || (name === "down" && index < last)) {
      const next = index + (name === "up" ? -1 : 1);
      [draft.steps[next], draft.steps[index]] = [draft.steps[index], draft.steps[next]];
      focus = next;
    } else return;
    draft.open = focus; dirty(); paintDrawer();
    const focusSelector = name === "add" ? `[name="step_title-${focus}"]` : `[data-club-act="monthly-step"][data-id="${focus}"]`;
    currentForm()?.querySelector(focusSelector)?.focus();
  }

  return {
    load, action, input, change, submit,
    list: () => monthlyList({ ...list, editable: editable(), settled: settled() }),
    view: () => mode === "edit" ? monthlyForm(draft, options(), LIMITS)
      : monthlyDetails(mode === "review" ? review : selected, options(), editable(), Date.now(), mode === "review"),
    reset() { selected = null; draft = null; review = null; mode = null; pendingSave = null; },
  };
}
