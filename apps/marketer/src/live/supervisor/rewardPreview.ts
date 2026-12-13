// The reward's preview belongs to one member and one amount (finding NC355-04): it is started the moment the amount
// changes and settled only by the answer for that same member and amount, so a late answer for an earlier amount never
// shows, and the slide waits while the quote for what she typed is pending or failed.
import type { RewardQuote } from "./data";

export type RewardPreview = { member: string; amount: number; quote?: RewardQuote; error?: string; pending: boolean };

export function previewStarted(member: string, amount: number): RewardPreview {
  return { member, amount, pending: true };
}

/** The answer for (member, amount); ignored when she has moved on to another amount or member. */
export function previewSettled(current: RewardPreview | undefined, member: string, amount: number,
  answer: { quote: RewardQuote } | { error: string }): RewardPreview | undefined {
  if (!current || current.member !== member || current.amount !== amount) return current;
  return "quote" in answer ? { member, amount, quote: answer.quote, pending: false } : { member, amount, error: answer.error, pending: false };
}

/** What the card shows and confirms for what she typed now. */
export function previewFor(current: RewardPreview | undefined, member: string, amount: number): { quote?: RewardQuote; error: string; pending: boolean } {
  if (!current || current.member !== member || current.amount !== amount) return { error: "", pending: true };
  return { quote: current.quote, error: current.error ?? "", pending: current.pending };
}
