// What a card says in the galleries of «استثماري المختار» and «الفرص الجماعية» (owner's brief, 6 December 2026: the
// rewards store's two views applied to both screens). The decision line under the card's figures, in the server's own
// values and words. Pure, no React (tests/invest-gallery.test.ts).
import { piecesCount, sharesCount } from "./labels.ts";
import { pieceBounds } from "./rules.ts";
import type { Campaign, InvestProduct } from "./types.ts";

export type CardStanding = { text: string; tone: "success" | "warning" | "gold" | "soft" };

/** How many pieces she can fund now (the stock bounded by her own cap), or why not: the server's reason when it gives one. */
export function productStanding(product: InvestProduct): CardStanding {
  const bounds = pieceBounds(product);
  if (bounds.possible) return { text: `يمكنكِ تمويل ${piecesCount(bounds.max)}`, tone: "success" };
  return { text: product.reason || "غير متاح للمشاركة الآن", tone: "warning" };
}

/** Her shares first (they are hers whatever the campaign's state), then what is left to subscribe while it is open. */
export function campaignStanding(campaign: Campaign): CardStanding {
  if (campaign.my_shares > 0) return { text: `لكِ ${sharesCount(campaign.my_shares)}`, tone: "gold" };
  if (campaign.status !== "open") return { text: "الاكتتاب مغلق", tone: "soft" };
  if (campaign.remaining_shares <= 0) return { text: "اكتملت الحصص", tone: "soft" };
  return { text: `متبقٍّ ${sharesCount(campaign.remaining_shares)}`, tone: "success" };
}
