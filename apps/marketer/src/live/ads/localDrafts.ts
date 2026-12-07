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
  asStore, dropEntries, emptyStore, localKey, NEW_DRAFT, promoteEntry, putEntry, readableEntry,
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
/** The copy to restore for this draft, if any. A copy that can no longer be restored (sent, closed, expired) is removed. */
export function readLocal(owner: string, id: string | null, campaign: AdCampaign | undefined): Promise<LocalEntry | null> {
  return queue(async () => {
    const current = await load(owner);
    const key = localKey(id);
    const entry = readableEntry(current, key, campaign, Date.now());
    if (!entry && current.drafts[key]) await store(owner, dropEntries(current, [key]));
    return entry;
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
/** A new draft's first successful save gave it an id: its copy follows it. */
export function promoteLocal(owner: string, id: string): Promise<void> {
  return queue(async () => {
    const current = await load(owner);
    if (current.drafts[NEW_DRAFT]) await store(owner, promoteEntry(current, NEW_DRAFT, id));
  }).catch((problem) => report("ads_wizard_copy_move", problem));
}
/** The never-saved draft waiting on the phone, for the resume card on «إعلاناتي»'s home. */
export function newLocal(owner: string): Promise<{ at: number; title: string } | null> {
  return queue(async () => {
    const entry = readableEntry(await load(owner), NEW_DRAFT, undefined, Date.now());
    return entry ? { at: entry.at, title: entry.form.title.trim() } : null;
  }).catch((problem) => { report("ads_wizard_copy_read", problem); return null; });
}
