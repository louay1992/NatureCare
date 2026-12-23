import type { Order } from "./types.ts";

export const DRAFT_DURATION = 15 * 60_000;
export type Notes = Map<string, {text:string; expires:number}>;
const drafts: Notes = new Map();

export function planDraftKey(o: Order) {
  return JSON.stringify([o.captain_id,o.id,o.order_no,o.content_revision,o.tracking_revision,o.captain_note_at,o.status,o.status_at]);
}
export function clearPlanDrafts() { drafts.clear(); }
export function freshDraft(expires: number, now: number) {
  return Number.isSafeInteger(expires) && expires > now && expires - now <= DRAFT_DURATION;
}
export function readPlanDraft(key: string, now = Date.now(), notes = drafts) {
  for (const [k,v] of notes) if (!freshDraft(v.expires, now)) notes.delete(k);
  return notes.get(key)?.text;
}
export function keepPlanDraft(key: string, value: string, now = Date.now(), notes = drafts) {
  notes.delete(key);
  if (!value.trim()) return;
  if (notes.size >= 16) notes.delete(notes.keys().next().value!);
  notes.set(key,{text:value.slice(0,200),expires:now+DRAFT_DURATION});
}
