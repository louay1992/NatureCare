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
  wallet_budget: string; details: ObjectiveDetails & { quick_replies?: string[] }; post: AdPost | null;
};

export function seed(campaign: AdCampaign | undefined, pages: AdPage[], objectives: AdObjective[], rate?: number | null): Form {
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
    wallet_budget: c?.wallet_budget ? String(c.wallet_budget) : c?.provider_budget && rate ? String(Math.ceil(c.provider_budget * rate * 100) / 100) : "",
    details, post: c?.post ?? null,
  };
}

// The copy on the phone ------------------------------------------------------------------------------------------
/** A draft that has no id yet (never saved) is kept under this one key: there is only ever one wizard open. */
export const NEW_DRAFT = "new";
export const localKey = (id: string | null) => id ?? NEW_DRAFT;
/** Where a campaign's copy goes when the server's version moved on without it (see copyPlan): kept apart, so the edits
 * she makes to the newer version are kept under the id as usual and neither copy overwrites the other. */
export const olderKey = (id: string) => id + "@older";
/** One copy: the whole form (mode included), the step she was on, when it was taken (phone clock), and the server
 * version its edits sit on top of (the campaign's updated_at; null for a draft never saved). A copy written before
 * versions were recorded has none, and copyPlan never trusts it over a server version. */
export type LocalEntry = { v: 1; form: Form; step: number; at: number; base?: string | null };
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
/** Moves a copy to another key, and to another server version when `base` is given. A save that lands while she
 * keeps typing leaves a copy of those edits: they now sit on top of the version that save made, under the draft's id
 * (the first save of a new draft gives it one; a later save keeps the key and only rebases it). Without the new
 * version, the next opening would take her own save for someone else's change (copyPlan). Also sets a copy aside,
 * version unchanged, under olderKey. */
export function promoteEntry(store: LocalStore, from: string, to: string, base?: string | null): LocalStore {
  const drafts = { ...asStore(store).drafts };
  const entry = drafts[from];
  if (!entry) return { v: 1, drafts };
  delete drafts[from];
  drafts[to] = base === undefined ? entry : { ...entry, base };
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
  "start_at", "audience", "wallet_budget"] as const satisfies readonly (keyof Form)[];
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
  // Never reinterpret a legacy provider amount as a wallet amount.
  if (!("wallet_budget" in stored) && stored.provider_budget) form.wallet_budget = "";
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

/** The same value, whatever the key order: the server returns its details in its own order (jsonb sorts keys). */
function sameValue(a: unknown, b: unknown) {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : isRecord(value) ? Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => [key, canonical(value[key])]))
      : value;
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
export const sameForm = (a: Form, b: Form) => sameValue(a, b);

/** Whether saving the copy would change nothing on the server: both sides as the wizard sends them (toPayload trims,
 * rebuilds the destination and the details, and turns an instant budget of 0 back into ""), so a copy whose save did
 * land (its reply was lost, or the app died before the copy was dropped) reads as nothing to restore. Comparing the
 * raw form with the seed of the server's draft could not see that. `copyTitle` is the name in the copy: left empty,
 * the server stored the name the wizard made up on the day it saved (autoTitle), which nothing can match later. */
export function sameDraft(copy: AdDraft, server: AdDraft, copyTitle: string) {
  return copyTitle.trim() ? sameValue(copy, server) : sameValue({ ...copy, title: "" }, { ...server, title: "" });
}

/** What opening a draft does with its copy: «drop» when saving it would change nothing; «older» when the server's
 * draft has changed since the copy was taken (edited on another device or the web build, or sent and returned as
 * changes_needed), which the copy knows nothing about: restoring it would put the older edits on screen and the quiet
 * save would write them over the newer version within a second, so it is set aside for her to choose; «restore»
 * otherwise. A new ad has no server version to conflict with. */
export function copyPlan(entry: LocalEntry, campaign: Pick<AdCampaign, "updated_at"> | undefined, unchanged: boolean) {
  if (unchanged) return "drop" as const;
  if (campaign && entry.base !== campaign.updated_at) return "older" as const;
  return "restore" as const;
}

// Saving and leaving ---------------------------------------------------------------------------------------------
/** The copies a successful save makes unnecessary: this draft's, and the new-ad copy only when this was the new ad's
 * own save. Another draft's save must leave the new ad she kept on the phone (and home's card for it) alone. */
export const savedCopies = (before: string | null, id: string) => before ? [id] : [NEW_DRAFT, id];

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
