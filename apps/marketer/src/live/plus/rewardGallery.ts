// The rewards' side of the two ways of showing the store of «مكافآتي» (owner's brief, 6 December 2026): the moving
// gallery of cards (the default) and the list of rows. Pure, so they are tested without React Native
// (tests/reward-gallery.test.ts). Both views read the same filtered rewards (club.ts › clubRewards) in the same order,
// with the same honest standing; only the presentation differs. The gallery's own rules (position, settle, pose) are
// the shared kit's (packages/naturecare-ui/src/gallery.ts).
import { pointsCount } from "../../design/format.ts";
import type { Reward } from "../programme.ts";
import { offerBadge, stockLine } from "../storefront/club.ts";

export type Standing = { text: string; tone: "warning" | "success" | "soft" };

/** Where she stands with this reward, in one honest line, against her REDEEMABLE balance (`available`; the level points
 * belong to the level and never count here). */
export function rewardStanding(r: Pick<Reward, "quantity" | "points">, available: number): Standing {
  if (r.quantity <= 0) return { text: "بانتظار عودة التوفر", tone: "warning" };
  if (r.points <= available) return { text: "برصيدك الآن", tone: "success" };
  return { text: `ينقصكِ ${pointsCount(r.points - available)}`, tone: "soft" };
}

/** The standing a store card or row shows: sold out first, then the real stock of a limited offer, then her balance. */
export function offerStanding(r: Pick<Reward, "quantity" | "points" | "badge">, available: number): Standing {
  if (r.quantity <= 0) return { text: "نفدت الكمية", tone: "warning" };
  if (offerBadge(r) === "limited") return { text: stockLine(r.quantity), tone: "warning" };
  return rewardStanding(r, available);
}

/** «جائزة واحدة»، «جائزتان»، «3 جوائز»، «11 جائزة»، «104 جوائز» (Latin digits, as everywhere in the app). */
export function rewardsCount(n: number) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v === 1) return "جائزة واحدة";
  if (v === 2) return "جائزتان";
  const tail = v % 100;
  return `${v} ${tail >= 3 && tail <= 10 ? "جوائز" : "جائزة"}`;
}
