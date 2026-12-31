// The captain's own bottom bar (owner request, 30 Nov 2026): four slots he fills and orders, with the «+» for a private
// sale in the middle when he wants it. «حسابي» always stays, because settings and sign-out live there.
export const tabCatalog = {
  home: { label: "اليوم", icon: "home", hint: "الطلب التالي وما يحتاج تصرفك" },
  orders: { label: "الطلبات", icon: "box", hint: "كل طلباتك وحالاتها" },
  stock: { label: "المخزون", icon: "boxes", hint: "الجرد والموجود والمتاح" },
  account: { label: "حسابي", icon: "wallet", hint: "الرصيد والكشوف والإعدادات" },
  withdrawals: { label: "القبض", icon: "handcash", hint: "طلبات القبض المسندة إليك" },
  "stock-transfers": { label: "المناقلات", icon: "inbound", hint: "الشحنات الواردة إلى مستودعك" },
  "stock-invoices": { label: "الفواتير", icon: "receipt", hint: "فواتير المنتجات وحالتها" },
  profits: { label: "أرباحي", icon: "chart", hint: "مبيعاتك وأرباحك الخاصة" },
} as const;
export type TabId = keyof typeof tabCatalog;
export const tabIds = Object.keys(tabCatalog) as TabId[];
export const defaultTabs: TabId[] = ["home", "stock", "orders", "account"];
export const SLOTS = 4;

export const tabPresets: { id: string; label: string; tabs: TabId[]; hint: string }[] = [
  { id: "delivery", label: "التوصيل", tabs: ["home", "stock", "orders", "account"], hint: "الافتراضي" },
  { id: "cash", label: "القبض", tabs: ["home", "orders", "withdrawals", "account"], hint: "لمن يسلّم طلبات القبض كثيراً" },
  { id: "warehouse", label: "المستودع", tabs: ["orders", "stock", "stock-transfers", "account"], hint: "للجرد والاستلام" },
  { id: "seller", label: "البائع", tabs: ["home", "orders", "profits", "account"], hint: "مع أرباحي الخاصة" },
];

/** Reads the saved order: known tabs once each, «حسابي» kept, «أرباحي» only when private profit is on, filled to four. */
export function parseTabs(raw: unknown, privateProfit: boolean): TabId[] {
  const allowed = (id: TabId) => id !== "profits" || privateProfit;
  const list = (typeof raw === "string" ? raw.split(",") : Array.isArray(raw) ? raw : [])
    .map((x) => String(x).trim())
    .filter((x): x is TabId => (tabIds as string[]).includes(x))
    .filter((x, i, all) => all.indexOf(x) === i && allowed(x))
    .slice(0, SLOTS);
  if (!list.length) return defaultTabs.slice();
  if (!list.includes("account")) {
    if (list.length >= SLOTS) list[SLOTS - 1] = "account";
    else list.push("account");
  }
  for (const id of defaultTabs) if (list.length < SLOTS && !list.includes(id)) list.push(id);
  return list;
}
export const serializeTabs = (tabs: TabId[]) => tabs.join(",");

/** The bar in RTL reading order: two slots, the «+», two slots; without the «+», the four slots. */
export function barTabs(tabs: TabId[], plus: boolean): [TabId | "sale", string, string][] {
  const row: [TabId | "sale", string, string][] = tabs.map((id) => [id, tabCatalog[id].label, tabCatalog[id].icon]);
  if (plus) row.splice(2, 0, ["sale", "بيع خاص", "plus"]);
  return row;
}

/** Which tab lights up for a screen: the screen itself when it is in the bar, else the tab that leads to it. */
export function activeTab(screen: string, tabs: TabId[]): TabId | "sale" {
  if (screen === "sale") return "sale";
  if ((tabs as string[]).includes(screen)) return screen as TabId;
  if (screen === "withdrawals" && tabs.includes("orders")) return "orders";
  if (["stock", "stock-invoices", "stock-transfers"].includes(screen) && tabs.includes("stock")) return "stock";
  if (["stock-invoices", "stock-transfers"].includes(screen)) {
    const other = tabs.find((t) => t === "stock-invoices" || t === "stock-transfers");
    if (other) return other;
  }
  return "account";
}

/** Moves a slot one place towards the start (-1) or the end (+1). */
export function moveTab(tabs: TabId[], index: number, by: -1 | 1): TabId[] {
  const to = index + by;
  if (to < 0 || to >= tabs.length) return tabs;
  const next = tabs.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** Puts a tab in a slot; if it is already in another slot, the two swap so nothing repeats. «حسابي» cannot leave. */
export function placeTab(tabs: TabId[], index: number, id: TabId): TabId[] {
  if (tabs[index] === "account" && id !== "account") return tabs;
  const next = tabs.slice();
  const from = next.indexOf(id);
  if (from >= 0) next[from] = next[index];
  next[index] = id;
  return next;
}

/**
 * Everything not on the bar stays one tap away in «المزيد» (3.4): putting «القبض» in the stock slot never hides the
 * stock. «أرباحي» only when private profit is on.
 */
export function hiddenDestinations(tabs: TabId[], privateProfit: boolean): TabId[] {
  return tabIds.filter((id) => id !== "account" && !tabs.includes(id) && (id !== "profits" || privateProfit));
}

/** Where the phone's back button leads from a screen with a fixed parent, matching its header's «رجوع إلى …».
 *  Screens whose way back depends on how they were opened (sale, supply, preferences, updates) are not here.
 *  `null` on «اليوم»: back leaves the app. */
export function backTarget(screen: string): string | null {
  if (screen === "home") return null;
  if (screen === "stock-invoices" || screen === "stock-transfers") return "stock";
  if (screen === "diagnostics" || screen === "ring") return "settings";
  // «الإعدادات» and the team destinations open from «متجرك».
  if (screen === "settings" || screen === "club-rewards" || screen === "incentives") return "hub";
  if (screen === "incentive-orders") return "incentives";
  // «إيداعات المحفظة» and «الشحن والتسوية» return to where they were opened from (the app remembers it, see
  // `openedFrom`); opened directly, to «حسابي».
  if (["hub", "telecom", "finance-log", "statement", "round", "profits", "ledger", "invest-deposits", "shipping-accounts", "payment-requests"].includes(screen)) return "account";
  return "home";
}

/** Where a money screen opened from the day, «حسابي», «متجرك» or the orders goes back to, its header and the phone's
 *  back button alike («إيداعات المحفظة», «الشحن والتسوية»); from the statement of his round, back to it; from anywhere
 *  else, «حسابي». */
export function openedFrom(screen: string): "home" | "account" | "hub" | "orders" | "round" {
  return screen === "home" || screen === "hub" || screen === "orders" || screen === "round" ? screen : "account";
}
