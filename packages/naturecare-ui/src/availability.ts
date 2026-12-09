// Product availability by governorate (server 20261209120000, docs/product-availability-api.md): the catalogue's label
// as both apps show it. The server sends no quantities, only a decision; this file turns it into one short badge with
// the owner's words, its meaning (done, attention, problem, information), whether «نبّهيني عند التوفّر» belongs beside
// it, and, for a governorate several warehouses serve, the areas behind «متاح في محافظة دمشق في المناطق…».
// Pure: no React, so the apps' unit tests read it directly.

export type AvailabilityArea = { id: string; name: string };
export type AvailabilityProvince = { id: string; name: string; coverage?: "full" | "partial"; areas?: AvailabilityArea[] | null };
export type AvailabilityLabel = {
  mode?: "auto" | "manual";
  state: "available" | "out" | "soon" | "unavailable" | "provinces";
  provinces?: AvailabilityProvince[] | null;
  on_request?: boolean;
  blocked?: boolean;
  visibility?: "show" | "hide";
  label?: string | null;
  soon?: boolean;
  eta_date?: string | null;
  eta_source?: string | null;
};
export type AvailabilityMeaning = "done" | "attention" | "problem" | "info";
export type AvailabilityBadgeView = {
  text: string;
  meaning: AvailabilityMeaning;
  /** The badge's glyph: a filled dot (available), an hourglass (on request / soon), a crossed box (blocked or out). */
  glyph: "available" | "request" | "soon" | "out";
  /** «نبّهيني عند التوفّر» belongs beside it (the product cannot be ordered now). */
  notify: boolean;
  /** No new order (the console's «نفد المخزون» / «غير متاح للطلب حاليًا»). */
  blocked: boolean;
  /** «سيتوفر قريبًا» (+ the date when the console gave it with its source), under the main words. */
  soon?: string;
  /** The areas behind the words, for the list it opens. */
  areas?: { title: string; groups: { province: string; names: string[] }[] };
  /** What the screen reader hears. */
  spoken: string;
};

const months = ["كانون الثاني", "شباط", "آذار", "نيسان", "أيار", "حزيران", "تموز", "آب", "أيلول", "تشرين الأول", "تشرين الثاني", "كانون الأول"];

/** «20 كانون الأول» from an ISO date (YYYY-MM-DD or a timestamp); empty when it cannot be read. */
export function etaDateWords(value: string | null | undefined) {
  const match = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (!match) return "";
  const month = Number(match[2]), day = Number(match[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? `${day} ${months[month - 1]}` : "";
}

/** The soon line: «سيتوفر قريبًا», with «متوقع في 20 كانون الأول» only when the date came with its source. */
export function soonLine(label: Pick<AvailabilityLabel, "eta_date" | "eta_source">) {
  const date = label.eta_source ? etaDateWords(label.eta_date) : "";
  return date ? `سيتوفر قريبًا · متوقع في ${date}` : "سيتوفر قريبًا";
}

const provinceWord = (name: string) => (name.startsWith("محافظة") ? name : `محافظة ${name}`);

/** Joins Arabic names: «أ»، «أ وب»، «أ، ب وج». */
export function joinNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join("، ")} و${names[names.length - 1]}`;
}

/** Reads a label the server sent (anything malformed is no label: nothing is shown). */
export function readAvailabilityLabel(value: unknown): AvailabilityLabel | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const state = raw.state;
  if (state !== "available" && state !== "out" && state !== "soon" && state !== "unavailable" && state !== "provinces") return null;
  const provinces = Array.isArray(raw.provinces) ? raw.provinces.flatMap((entry): AvailabilityProvince[] => {
    if (!entry || typeof entry !== "object") return [];
    const p = entry as Record<string, unknown>;
    if (typeof p.id !== "string" || typeof p.name !== "string") return [];
    const areas = Array.isArray(p.areas) ? p.areas.filter((a): a is AvailabilityArea => !!a && typeof a === "object"
      && typeof (a as AvailabilityArea).id === "string" && typeof (a as AvailabilityArea).name === "string") : null;
    return [{ id: p.id, name: p.name, ...(p.coverage === "full" || p.coverage === "partial" ? { coverage: p.coverage } : {}), ...(areas?.length ? { areas } : {}) }];
  }) : null;
  return {
    state,
    ...(raw.mode === "auto" || raw.mode === "manual" ? { mode: raw.mode } : {}),
    ...(provinces ? { provinces } : {}),
    ...(raw.on_request === true ? { on_request: true } : {}),
    ...(raw.blocked === true ? { blocked: true } : {}),
    ...(raw.visibility === "hide" || raw.visibility === "show" ? { visibility: raw.visibility } : {}),
    ...(typeof raw.label === "string" && raw.label.trim() ? { label: raw.label.trim() } : {}),
    ...(raw.soon === true ? { soon: true } : {}),
    ...(typeof raw.eta_date === "string" ? { eta_date: raw.eta_date } : {}),
    ...(typeof raw.eta_source === "string" && raw.eta_source.trim() ? { eta_source: raw.eta_source.trim() } : {}),
  };
}

/** Hidden in the catalogue (the console chose «يُخفى» for a product that cannot be ordered). */
export const hiddenByLabel = (label: AvailabilityLabel | null | undefined) => label?.visibility === "hide";

/**
 * The badge for a label. `multi` lists the governorates several warehouses serve (only they read by area);
 * `province`, the governorate she chose (her cart or the category filter), narrows a «provinces» label to it.
 */
export function availabilityBadge(label: AvailabilityLabel | null | undefined, { multi = [], province }: { multi?: readonly string[]; province?: { id: string; name: string } | null } = {}): AvailabilityBadgeView | null {
  if (!label) return null;
  const soon = label.soon && label.state !== "soon" ? soonLine(label) : undefined;
  const custom = label.label ?? undefined;
  const finish = (view: Omit<AvailabilityBadgeView, "spoken" | "soon"> & { soon?: string }): AvailabilityBadgeView => {
    const text = custom && view.blocked ? custom : view.text;
    const more = view.areas ? `، ${view.areas.groups.map((g) => `${g.province}: ${joinNames(g.names)}`).join("؛ ")}` : "";
    return { ...view, text, soon: view.soon ?? soon, spoken: `التوفّر: ${text}${more}${(view.soon ?? soon) ? `، ${view.soon ?? soon}` : ""}` };
  };
  if (label.state === "available") return finish({ text: custom ?? "متاح للطلب", meaning: "done", glyph: "available", notify: false, blocked: false });
  if (label.state === "soon") return finish({ text: soonLine(label), meaning: "info", glyph: "soon", notify: true, blocked: false, soon: undefined });
  if (label.state === "out" || label.state === "unavailable") {
    const blocked = label.mode === "manual" || label.blocked === true;
    if (blocked) return finish({ text: label.state === "out" ? "نفد المخزون" : "غير متاح للطلب حاليًا", meaning: "problem", glyph: "out", notify: true, blocked: true });
    if (label.on_request) return finish({ text: custom ?? "يتوفر عند الطلب", meaning: "attention", glyph: "request", notify: false, blocked: false });
    return finish({ text: custom ?? "غير متوفر حاليًا", meaning: "problem", glyph: "out", notify: true, blocked: false });
  }
  // «provinces»: available in some governorates (and, in a governorate several warehouses serve, some of its areas).
  const all = label.provinces ?? [];
  const list = province ? all.filter((p) => p.id === province.id) : all;
  if (province && !list.length) {
    return finish({ text: `غير متوفر حاليًا في ${provinceWord(province.name)}`, meaning: "attention", glyph: "request", notify: true, blocked: false });
  }
  if (!list.length) return finish({ text: custom ?? "متاح في بعض المحافظات", meaning: "done", glyph: "available", notify: false, blocked: false });
  const byArea = list.filter((p) => p.areas?.length && (multi.length === 0 || multi.includes(p.id)));
  const groups = byArea.map((p) => ({ province: provinceWord(p.name), names: (p.areas ?? []).map((a) => a.name) }));
  if (list.length === 1) {
    const only = list[0];
    if (byArea.length) {
      return finish({ text: custom ?? `متاح في ${provinceWord(only.name)} في المناطق…`, meaning: "done", glyph: "available", notify: false, blocked: false,
        areas: { title: `المناطق المتاحة في ${provinceWord(only.name)}`, groups } });
    }
    return finish({ text: custom ?? `متاح في ${provinceWord(only.name)}`, meaning: "done", glyph: "available", notify: false, blocked: false });
  }
  const names = list.map((p) => p.name);
  const text = custom ?? (list.length <= 2 ? `متاح في ${joinNames(names)}` : `متاح في ${list.length} محافظات`);
  const everyGroup = list.map((p) => ({ province: provinceWord(p.name), names: p.areas?.length && (multi.length === 0 || multi.includes(p.id)) ? p.areas.map((a) => a.name) : ["كل المناطق"] }));
  return finish({ text, meaning: "done", glyph: "available", notify: false, blocked: false,
    areas: list.length > 2 || byArea.length ? { title: "أين يتوفر المنتج", groups: everyGroup } : undefined });
}

/** The category filter «المتوفر في محافظة…»: a product's line under the filter (all areas, or some of them). */
export function provinceScopeBadge(scope: { scope: "all" } | { scope: "areas"; areas: AvailabilityArea[] }, province: { id: string; name: string }): AvailabilityBadgeView {
  const where = provinceWord(province.name);
  if (scope.scope === "areas") {
    const names = scope.areas.map((a) => a.name);
    return { text: `متاح في ${where} في بعض المناطق`, meaning: "done", glyph: "available", notify: false, blocked: false,
      areas: { title: `المناطق المتاحة في ${where}`, groups: [{ province: where, names }] }, spoken: `التوفّر: متاح في ${where} في بعض المناطق: ${joinNames(names)}` };
  }
  return { text: `متاح في ${where}`, meaning: "done", glyph: "available", notify: false, blocked: false, spoken: `التوفّر: متاح في ${where}` };
}
