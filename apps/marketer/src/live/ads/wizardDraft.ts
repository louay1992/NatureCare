// The ad wizard's form, and the rules for the copy of it kept on her phone. Pure: no React Native import, so the node
// tests load it as it is (tests/ads-wizard-draft.test.ts); the storage itself is in localDrafts.ts.
//
// Why a copy on the phone at all: the server used to be the wizard's only store. A save that failed (no network, a
// server error) left her edits in React state only, and leaving the wizard, the wallet lock closing «إعلاناتي» while
// she answered a call or visited the Facebook app (Shell.tsx), or an app kill then lost them, and for a draft that was
// never saved, the whole draft. The copy is what survives those, until a save succeeds and makes it unnecessary.
import type { AdCampaign, AdDraft, AdObjective, AdPage, AdPost, BudgetType, CreativeType, ObjectiveDetails } from "./model";

export type Form = {
  page_id: string; title: string; product_id: string | null; creative_type: CreativeType; creative_url: string; body: string;
  headline: string; objective: AdObjective; destination: string; phone: string; region: string; duration_days: string;
  budget: string; mode: AdDraft["mode"]; placements: string[]; start_at: string; audience: string; budget_type: BudgetType;
  provider_budget: string; details: ObjectiveDetails & { quick_replies?: string[] }; post: AdPost | null;
};

export function seed(campaign: AdCampaign | undefined, pages: AdPage[], objectives: AdObjective[]): Form {
  const c = campaign;
  const details = (c?.objective_details ?? {}) as Form["details"];
  const whatsapp = details.message_destination === "whatsapp";
  return {
    page_id: c?.page_id ?? (pages.length === 1 ? pages[0].id : ""), title: c?.title ?? "", product_id: c?.product_id ?? null,
    creative_type: c?.creative_type ?? "post", creative_url: c?.creative_url ?? "", body: c?.body ?? "", headline: c?.headline ?? "",
    objective: c?.objective ?? objectives[0] ?? "messages",
    destination: c && c.objective === "traffic" ? c.destination : "", phone: whatsapp ? c?.destination ?? "" : "",
    region: c?.region ?? "", duration_days: c?.duration_days ? String(c.duration_days) : "7",
    budget: c?.budget ? String(c.budget) : "", mode: c?.mode ?? "quick", placements: c?.placements ?? [],
    start_at: c?.start_at ?? "", audience: c?.audience ?? "", budget_type: c?.budget_type ?? "daily",
    provider_budget: c?.provider_budget ? String(Number(c.provider_budget)) : "",
    details, post: c?.post ?? null,
  };
}

// The copy on the phone ------------------------------------------------------------------------------------------
/** A draft that has no id yet (never saved) is kept under this one key: there is only ever one wizard open. */
export const NEW_DRAFT = "new";
export const localKey = (id: string | null) => id ?? NEW_DRAFT;
/** One copy: the whole form (mode included), the step she was on, and when it was taken (phone clock). */
export type LocalEntry = { v: 1; form: Form; step: number; at: number };
export type LocalStore = { v: 1; drafts: Record<string, LocalEntry> };
const KEEP_DAYS = 30;
const KEEP_COPIES = 5;
const MAX_AGE = KEEP_DAYS * 86_400_000;
export const emptyStore = (): LocalStore => ({ v: 1, drafts: {} });

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isEntry = (value: unknown): value is LocalEntry => isRecord(value) && value.v === 1 && isRecord(value.form)
  && typeof value.at === "number" && Number.isFinite(value.at) && typeof value.step === "number";
const fresh = (entry: LocalEntry, now: number) => now - entry.at < MAX_AGE;

/** Whatever was read from storage, as a store: anything unreadable is dropped rather than merged. */
export function asStore(value: unknown): LocalStore {
  if (!isRecord(value) || value.v !== 1 || !isRecord(value.drafts)) return emptyStore();
  const drafts: Record<string, LocalEntry> = {};
  for (const [key, entry] of Object.entries(value.drafts)) if (isEntry(entry)) drafts[key] = entry;
  return { v: 1, drafts };
}

/** Adds or replaces a copy; expired copies go, and only the most recent few stay, so the store never grows. */
export function putEntry(store: LocalStore, key: string, entry: LocalEntry, now: number): LocalStore {
  const kept = Object.entries({ ...asStore(store).drafts, [key]: entry }).filter(([, item]) => fresh(item, now))
    .sort(([, a], [, b]) => b.at - a.at).slice(0, KEEP_COPIES);
  return { v: 1, drafts: Object.fromEntries(kept) };
}
export function dropEntries(store: LocalStore, keys: string[]): LocalStore {
  const drafts = { ...asStore(store).drafts };
  for (const key of keys) delete drafts[key];
  return { v: 1, drafts };
}
/** The first successful save of a new draft gives it an id: its copy (edits made during that save) follows it. */
export function promoteEntry(store: LocalStore, from: string, to: string): LocalStore {
  const drafts = { ...asStore(store).drafts };
  if (!drafts[from]) return { v: 1, drafts };
  drafts[to] = drafts[from];
  delete drafts[from];
  return { v: 1, drafts };
}

/** The server takes edits in these statuses only (ads_member_change, 20261204140000_ads_instant_funding.sql): a copy
 * of a campaign that has since been sent, priced or closed has nothing left to restore into. */
const editable = new Set<AdCampaign["status"]>(["draft", "changes_needed"]);
export function readableEntry(store: LocalStore | null | undefined, key: string, campaign: Pick<AdCampaign, "status"> | undefined, now: number) {
  const entry = asStore(store).drafts[key];
  if (!entry || !fresh(entry, now)) return null;
  if (campaign && !editable.has(campaign.status)) return null;
  return entry;
}

// Restoring a copy, field by field --------------------------------------------------------------------------------
const objectives = new Set<string>(["messages", "traffic", "reach", "engagement", "leads", "sales"]);
const creativeTypes = new Set<string>(["post", "image", "video"]);
const modes = new Set<string>(["quick", "advanced"]);
const budgetTypes = new Set<string>(["daily", "lifetime"]);
const destinations = new Set<string>(["messenger", "whatsapp", "instagram_direct"]);
const mediaTypes = new Set<string>(["image", "video", "text", "carousel"]);
const textKeys = ["page_id", "title", "creative_url", "body", "headline", "destination", "phone", "region", "duration_days", "budget",
  "start_at", "audience", "provider_budget"] as const satisfies readonly (keyof Form)[];
const detailText = new Set<string>(["welcome_message", "utm", "form_id", "privacy_url", "pixel_event"]);
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/** The details in the copy's own key order (it is the order the screen had), keeping only known keys of the right type. */
function details(value: unknown): Form["details"] | undefined {
  if (!isRecord(value)) return undefined;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (detailText.has(key) && typeof item === "string") out[key] = item;
    else if (key === "message_destination" && typeof item === "string" && destinations.has(item)) out[key] = item;
    else if (key === "quick_replies" && Array.isArray(item)) {
      const replies = item.filter((reply): reply is string => typeof reply === "string");
      if (replies.length) out[key] = replies;
    }
  }
  return out as Form["details"];
}
function post(value: unknown): AdPost | null | undefined {
  if (value === null) return null;
  if (!isRecord(value) || typeof value.meta_post_id !== "string" || typeof value.permalink !== "string" || typeof value.caption !== "string"
    || typeof value.posted_at !== "string" || typeof value.media_type !== "string" || !mediaTypes.has(value.media_type)) return undefined;
  return value as unknown as AdPost;
}

/** The copy laid over the seed: a key is taken only when it has the seed's type (and an allowed value for the choices
 * the screen looks up, such as the objective's title), so an old or damaged copy can never break the wizard. */
export function restoredForm(seeded: Form, stored: unknown): Form {
  if (!isRecord(stored)) return seeded;
  const form: Form = { ...seeded };
  for (const key of textKeys) if (typeof stored[key] === "string") form[key] = stored[key];
  if (stored.product_id === null || typeof stored.product_id === "string") form.product_id = stored.product_id;
  if (typeof stored.objective === "string" && objectives.has(stored.objective)) form.objective = stored.objective as AdObjective;
  if (typeof stored.creative_type === "string" && creativeTypes.has(stored.creative_type)) form.creative_type = stored.creative_type as CreativeType;
  if (typeof stored.mode === "string" && modes.has(stored.mode)) form.mode = stored.mode as Form["mode"];
  if (typeof stored.budget_type === "string" && budgetTypes.has(stored.budget_type)) form.budget_type = stored.budget_type as BudgetType;
  if (isStrings(stored.placements)) form.placements = stored.placements;
  const restoredDetails = details(stored.details);
  if (restoredDetails) form.details = restoredDetails;
  const restoredPost = post(stored.post);
  if (restoredPost !== undefined) form.post = restoredPost;
  return form;
}

/** The same draft, whatever the key order: the server returns its details in its own order (jsonb sorts keys), so a
 * copy whose save did land must still read as nothing to restore. */
export function sameForm(a: Form, b: Form) {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : isRecord(value) ? Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, canonical(value[key])]))
      : value;
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

// Saving and leaving ---------------------------------------------------------------------------------------------
/** After a successful save: the copy goes only when the form is still what was sent; edits made while the save was in
 * flight stay on the phone until the next save carries them. */
export const afterSave = (savedJson: string, currentJson: string): "drop" | "keep" => savedJson === currentJson ? "drop" : "keep";

/** Leaving the wizard: «close» when there is nothing unsaved (or the last save went through), «review» for a draft that
 * cannot be saved yet (no identity: the exit sheet), «failed» when the save failed and she has to choose. */
export function leaveOutcome({ dirty, savable, savedId }: { dirty: boolean; savable: boolean; savedId: string | null }) {
  if (!dirty) return "close" as const;
  if (!savable) return "review" as const;
  return savedId ? "close" as const : "failed" as const;
}

/** The wait before the next quiet save after `failures` failed ones in a row: 3 s, doubling, capped at 30 s. */
export const autosaveRetryMs = (failures: number) => Math.min(3000 * 2 ** Math.max(failures - 1, 0), 30_000);
