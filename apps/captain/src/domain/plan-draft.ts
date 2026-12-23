import type { Order } from "./types.ts";

// No disk, network or analytics. Notes expire and are never submitted by restoring.
const drafts = new Map<string,{text:string; expires:number}>();
export function planDraftKey(o: Order) {
  return JSON.stringify([o.captain_id,o.id,o.order_no,o.content_revision,o.tracking_revision,o.captain_note_at,o.status]);
}
export function clearPlanDrafts() { drafts.clear(); }
export function readPlanDraft(key: string, now = Date.now()) {
  for (const [k,v] of drafts) if (now >= v.expires) drafts.delete(k);
  return drafts.get(key)?.text;
}
export function keepPlanDraft(key: string, value: string, now = Date.now()) {
  drafts.delete(key);
  if (!value.trim()) return;
  if (drafts.size >= 16) drafts.delete(drafts.keys().next().value!);
  drafts.set(key,{text:value.slice(0,200),expires:now+15*60_000});
}
