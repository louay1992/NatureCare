// The leader's «أهدافي» around her shop: which sections open, when amounts are masked, and what each measure counts.
// Pure, no React (review NC355-113/114/115).

export type LeaderDestination = "challenge" | "goals" | "shop";

/** Team challenges and personal goals are two separate switches of the administration: each opens its own tab, and the
 * shop is always there. With neither, there is no home: the shop shows alone, as it did before. */
export function leaderDestinations({ challenge, goals }: { challenge: boolean; goals: boolean }): LeaderDestination[] {
  if (!challenge && !goals) return [];
  return [...(challenge ? ["challenge" as const] : []), ...(goals ? ["goals" as const] : []), "shop"];
}

/** Money is masked when she hides amounts, or while the wallet lock is on: either one alone is enough. */
export const leaderMasked = (hidden: boolean, walletLock: boolean) => hidden || walletLock;

/** The measure's name. `leader`: her figure is her share of her team's orders; `seller`: she also sells in her name
 * (a supervisor), so her own sales are in it too. */
export function metricLabel(goal: { metric: "profit" | "orders" | string }, leader?: boolean, seller?: boolean): string {
  if (goal.metric === "orders") return "طلبات مسلَّمة";
  if (leader && seller) return "ربحكِ المؤكد من مبيعاتكِ وحصتكِ من فريقكِ";
  return leader ? "حصتكِ من أرباح فريقكِ المؤكدة" : "ربح مؤكد";
}

/** What the measure counts, under the choice in the editor. */
export function metricHelp(metric: "profit" | "orders" | string, leader?: boolean, seller?: boolean): string {
  if (metric === "orders") {
    if (leader && seller) return "يُحسب كل طلب سُلِّم داخل الفترة من مبيعاتكِ باسمكِ ومن طلبات فريقكِ، والطلب المرتجع لا يُحسب.";
    return leader ? "يُحسب كل طلب سُلِّم داخل الفترة من طلبات فريقكِ، والطلب المرتجع لا يُحسب." : "يُحسب كل طلب سُلِّم داخل الفترة، والطلب المرتجع لا يُحسب.";
  }
  if (leader && seller) return "يُحسب من ربح مبيعاتكِ باسمكِ ومن حصتكِ من أرباح فريقكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع.";
  return leader ? "يُحسب من حصتكِ من أرباح فريقكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع." : "يُحسب من أرباحكِ المؤكدة بعد التسليم، ويُخصم منه ما يُرجَع.";
}
