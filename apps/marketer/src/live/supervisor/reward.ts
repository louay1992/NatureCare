// The supervisor's cash reward, as pure rules the card and its tests share (owner's brief, section 7.1).
import type { RewardQuote } from "./data";

export const REWARD_NOTE_MAX = 150;

/** What stops the slide, in her words; empty when the reward can be sent. */
export function rewardProblem(amount: number, note: string, quote?: Pick<RewardQuote, "enough">): string {
  if (!(amount > 0)) return "اكتبي مبلغ المكافأة.";
  // Exact for any amount typed with two decimals: the nearest double to `cents / 100` is the one the text parses to.
  if (Math.round(amount * 100) / 100 !== amount) return "المبلغ بخانتين عشريتين على الأكثر.";
  if (note.trim().length > REWARD_NOTE_MAX) return `الرسالة ${REWARD_NOTE_MAX} حرفاً على الأكثر.`;
  if (quote && !quote.enough) return "المكافأة أكبر من رصيدكِ المتاح.";
  return "";
}
