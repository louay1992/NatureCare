// «معارض الفريق»: each member's showcase as one line of what her customers see and what still waits on her, with the
// members who need a word from the supervisor first. The numbers are the server's (supervisor_team_showcases), the same
// ones the member reads in her own showcase; nothing here counts products.
import type { TeamShowcaseRow } from "./data";

export type ShowcaseStanding = "suspended" | "none" | "draft" | "paused" | "live";
export type ShowcaseMeaning = "done" | "attention" | "problem" | "info";

export type TeamShowcaseCard = {
  row: TeamShowcaseRow;
  standing: ShowcaseStanding;
  /** Products her customers do not see because they lack a valid profit (none, or above the ceiling). */
  unpublished: number;
  /** What her customers see now (0 before a first publish). */
  live: number;
  changes: number;
  /** The badge on her card. */
  badge: { label: string; meaning: ShowcaseMeaning };
  /** One line under her name, in the order the supervisor acts on it. */
  note: string;
  /** Whether her showcase opens: an approved member with a showcase. */
  opens: boolean;
  /** Higher first: the member who most needs the supervisor's word. */
  weight: number;
};

const products = (n: number) => (n === 1 ? "منتج واحد" : n === 2 ? "منتجان" : n <= 10 ? `${n} منتجات` : `${n} منتجاً`);
const changesText = (n: number) => (n === 1 ? "تغيير واحد لم يُنشر" : n === 2 ? "تغييران لم يُنشرا" : `${n} تغييرات لم تُنشر`);

export function showcaseCard(row: TeamShowcaseRow): TeamShowcaseCard {
  const counts = row.counts;
  const unpublished = counts ? counts.no_profit + counts.over_ceiling : 0;
  const changes = row.changes ?? 0;
  const store = row.store;
  const published = !!store && store.published_revision > 0;
  const live = published && counts ? counts.live : 0;
  const standing: ShowcaseStanding = row.status === "suspended" ? "suspended" : !store || !counts ? "none"
    : !published ? "draft" : store.status === "paused" ? "paused" : "live";
  const badge: TeamShowcaseCard["badge"] =
    standing === "suspended" ? { label: "عضويتها موقوفة", meaning: "problem" }
    : standing === "none" ? { label: "لم تفتح معرضها", meaning: "info" }
    : standing === "draft" ? { label: "مسودة لم تُنشر", meaning: "attention" }
    : standing === "paused" ? { label: "موقوف مؤقتاً", meaning: "attention" }
    : { label: "منشور", meaning: "done" };
  const parts: string[] = [];
  if (standing === "suspended") parts.push("لا يُعرض معرضها حتى تعود عضويتها");
  else if (standing === "none") parts.push("لم تبدأ معرض الزبائن بعد");
  else {
    if (unpublished > 0) parts.push(`${products(unpublished)} بحاجة لتسعير`);
    if (changes > 0) parts.push(changesText(changes));
    if (!parts.length) parts.push(published ? "كل ما في مسودتها منشور" : "جاهز للنشر");
  }
  // Problems first (products withheld, a draft nobody sees, a paused store), then unpublished changes, then the rest.
  const weight = standing === "suspended" ? 0
    : standing === "none" ? 1
    : (unpublished > 0 ? 400 + Math.min(unpublished, 99) : 0) + (standing === "draft" ? 300 : standing === "paused" ? 200 : 0)
      + (changes > 0 ? 100 : 0) + 2;
  return { row, standing, unpublished, live, changes, badge, note: parts.join(" · "), opens: row.status === "approved" && !!store && !!counts, weight };
}

/** Her members with the ones who need her first; equal needs keep the server's order (by name). */
export function showcaseCards(rows: TeamShowcaseRow[]): TeamShowcaseCard[] {
  return rows.map((row, at) => ({ card: showcaseCard(row), at }))
    .sort((a, b) => b.card.weight - a.card.weight || a.at - b.at)
    .map(({ card }) => card);
}

/** The line above the list: how many publish, how many wait, how many have not started. */
export function showcaseSummary(cards: TeamShowcaseCard[]) {
  const live = cards.filter((c) => c.standing === "live" || c.standing === "paused").length;
  const waiting = cards.filter((c) => c.opens && (c.unpublished > 0 || c.standing === "draft")).length;
  const none = cards.filter((c) => c.standing === "none").length;
  return { live, waiting, none, total: cards.length };
}
