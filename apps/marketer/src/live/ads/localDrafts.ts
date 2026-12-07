// The ad wizard's copies on the phone (see wizardDraft.ts for why they exist and the rules they follow). One encrypted
// vault record per account, as the order draft in ../sales.ts: the form holds WhatsApp numbers and links, which never
// sit in AsyncStorage as plain text, and another account signed in on the same phone never sees them.
//
// Every change is a read-modify-write of that one record, so all of them, reads included, run one after another on a
// module-level chain (sales.ts does the same with `saves`). The chain outlives the wizard: a copy written as the wallet
// lock unmounts «إعلاناتي» still lands, and «إعلاناتي» reading it a moment later reads it after the write.
//
// Storage failing never blocks the wizard: every call settles (false or null), and a record that cannot be decrypted
// (the web build's key lives in sessionStorage and goes with the tab) is replaced by the next write.
import { diagnostics } from "../../diagnostics";
import { vault } from "../vault";
import {
  asStore, dropEntries, emptyStore, localKey, NEW_DRAFT, olderKey, promoteEntry, putEntry, readableEntry,
  type LocalEntry, type LocalStore,
} from "./wizardDraft";
import type { AdCampaign } from "./model";

const recordKey = (owner: string) => "ads-wizard." + owner;
let chain: Promise<unknown> = Promise.resolve();
function queue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.catch(() => undefined);
  return run;
}
// A broken storage fails on every write (one per pause in her typing): each kind is reported once per run.
const reported = new Set<string>();
function report(operation: string, problem: unknown) {
  if (reported.has(operation)) return;
  reported.add(operation);
  diagnostics.capture(problem, { category: "local_storage", operation });
}

async function load(owner: string): Promise<LocalStore> {
  try { return asStore(await vault.get(recordKey(owner))); } catch (problem) { report("ads_wizard_copy_unreadable", problem); return emptyStore(); }
}
async function store(owner: string, next: LocalStore) {
  if (Object.keys(next.drafts).length) await vault.set(recordKey(owner), next);
  else await vault.remove(recordKey(owner));
}
type Copies = { copy: LocalEntry | null; older: LocalEntry | null };
/** The copies to offer for this draft: its own, and (a saved campaign only) one set aside because the server's version
 * moved on without it (wizardDraft.copyPlan). A copy that can no longer be restored (sent, closed, expired) is removed. */
export function readLocal(owner: string, id: string | null, campaign: AdCampaign | undefined): Promise<Copies> {
  return queue(async () => {
    const current = await load(owner);
    const keys = id ? [localKey(id), olderKey(id)] : [NEW_DRAFT];
    const entries = keys.map((key) => readableEntry(current, key, campaign, Date.now()));
    const gone = keys.filter((key, index) => current.drafts[key] && !entries[index]);
    if (gone.length) await store(owner, dropEntries(current, gone));
    return { copy: entries[0], older: entries[1] ?? null };
  }).catch((problem): Copies => { report("ads_wizard_copy_read", problem); return { copy: null, older: null }; });
}
/** When the newest copy of this campaign's unsaved edits was taken (its own or the one set aside), or null. For its
 * details screen: «أرسلي للمراجعة» there sends the server's version, which does not have them. */
export function copyAt(owner: string, id: string, campaign: Pick<AdCampaign, "status">): Promise<number | null> {
  return queue(async () => {
    const current = await load(owner);
    const times = [id, olderKey(id)].map((key) => readableEntry(current, key, campaign, Date.now())?.at)
      .filter((at): at is number => at !== undefined);
    return times.length ? Math.max(...times) : null;
  }).catch((problem) => { report("ads_wizard_copy_read", problem); return null; });
}
/** Keeps (or replaces) the copy of this draft. True once it is stored. */
export function keepLocal(owner: string, id: string | null, entry: LocalEntry): Promise<boolean> {
  return queue(async () => {
    await store(owner, putEntry(await load(owner), localKey(id), entry, Date.now()));
    return true;
  }).catch((problem) => { report("ads_wizard_copy_keep", problem); return false; });
}
export function dropLocal(owner: string, keys: string[]): Promise<void> {
  return queue(async () => {
    const current = await load(owner);
    if (keys.some((key) => current.drafts[key])) await store(owner, dropEntries(current, keys));
  }).catch((problem) => report("ads_wizard_copy_drop", problem));
}
/** Moves a copy (wizardDraft.promoteEntry): to its draft's id and the version a save made, or aside under olderKey. */
export function moveLocal(owner: string, from: string, to: string, base?: string | null): Promise<void> {
  return queue(async () => {
    const current = await load(owner);
    if (current.drafts[from]) await store(owner, promoteEntry(current, from, to, base));
  }).catch((problem) => report("ads_wizard_copy_move", problem));
}
/** The never-saved draft waiting on the phone, for the resume card on «إعلاناتي»'s home. */
export function newLocal(owner: string): Promise<{ at: number; title: string } | null> {
  return queue(async () => {
    const entry = readableEntry(await load(owner), NEW_DRAFT, undefined, Date.now());
    return entry ? { at: entry.at, title: entry.form.title.trim() } : null;
  }).catch((problem) => { report("ads_wizard_copy_read", problem); return null; });
}
