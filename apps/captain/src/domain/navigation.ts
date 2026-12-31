// The captain's own bottom bar (owner request, 30 Nov 2026): four slots he fills and orders. The flower of the day stands
// in its middle and asks which bag is in his hand; the private sale, when he wants it, is a step from there.
// «حسابي» always stays, because settings and sign-out live there.
export const tabCatalog = {
  home: { label: "الجولة", icon: "motorcycle", hint: "الطلب الذي معك الآن وما يحتاج تصرفك" },
  orders: { label: "الطلبات", icon: "bag", hint: "كل طلباتك وحالاتها" },
  stock: { label: "المخزون", icon: "boxes", hint: "الجرد والموجود والمتاح" },
  account: { label: "حسابي", icon: "wallet", hint: "الرصيد والكشوف والإعدادات" },
  withdrawals: { label: "القبض", icon: "handcash", hint: "طلبات القبض المسندة إليك" },
  "stock-transfers": { label: "المناقلات", icon: "swap", hint: "الشحنات الواردة إلى مستودعك" },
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

const stockFamily = ["stock", "stock-transfers", "stock-invoices"];
/** Whether a screen is one of the places the bar stands under: his four tabs, the parts of «المخزون» with it, and the
 *  round, where the app begins. Every other screen is a page that opens over them and has a way back. */
export function isPlace(screen: string, tabs: readonly TabId[]): boolean {
  return screen === "home" || (tabs as readonly string[]).includes(screen) || (stockFamily.includes(screen) && tabs.includes("stock"));
}
/** One page may show several screens: the parts of «المخزون» change inside it, unless one of them has a slot of its own. */
export function placeOf(screen: string, tabs: readonly TabId[]): string {
  return stockFamily.includes(screen) && tabs.includes("stock") && !(tabs as readonly string[]).includes(screen) ? "stock" : screen;
}
/** The places from the right, as they stand in the bar: a page moves towards the side where the next one stands. */
export const placeOrder = (tabs: readonly TabId[]): string[] => (tabs.includes("home") ? [...tabs] : ["home", ...tabs]);

/** Which tab lights up: the place he is in. None for the round when it has no slot, and under a page that lies over the places the one it was opened from is not known here. */
export function activeTab(screen: string, tabs: readonly TabId[]): TabId | undefined {
  const place = placeOf(screen, tabs);
  return tabs.find((id) => id === place);
}

/** On an open phone two pages lie side by side, and the one beside the list is never empty: what he most likely opens from this place stands
 *  there until he opens something himself. `null`: nothing in particular, the page says to choose. */
export const mateOf = (place: string): "order" | "ledger" | "item" | null => (place === "home" || place === "orders" ? "order" : place === "account" ? "ledger" : place === "stock" ? "item" : null);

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

/** Where Back leads from a screen with a fixed parent, the head's arrow and the phone's button alike.
 *  Screens whose way back depends on how they were opened (sale, supply, preferences) are not here.
 *  `null` on «الجولة»: back leaves the app. */
export function backTarget(screen: string): string | null {
  if (screen === "home") return null;
  if (screen === "stock-invoices" || screen === "stock-transfers") return "stock";
  if (["diagnostics", "permissions", "ring", "updates", "profile"].includes(screen)) return "preferences";
  // «الإعدادات» and the team destinations open from «كل الأقسام».
  if (screen === "settings" || screen === "club-rewards" || screen === "incentives") return "hub";
  if (screen === "incentive-orders") return "incentives";
  // «إيداعات المحفظة» and «الشحن والتسوية» return to where they were opened from (the app remembers it, see
  // `openedFrom`); opened directly, to «حسابي».
  if (["hub", "telecom", "finance-log", "statement", "round", "profits", "ledger", "invest-deposits", "shipping-accounts", "payment-requests"].includes(screen)) return "account";
  return "home";
}

/** Where a money screen opened from the day, «حسابي», «كل الأقسام» or the orders goes back to, its header and the phone's
 *  back button alike («إيداعات المحفظة», «الشحن والتسوية»); from the statement of his round, back to it; from anywhere
 *  else, «حسابي». */
export function openedFrom(screen: string): "home" | "account" | "hub" | "orders" | "round" | "notifications" {
  return screen === "home" || screen === "notifications" || screen === "hub" || screen === "orders" || screen === "round" ? screen : "account";
}

/** What a page that lies over the places is called, in its head. */
export const pageNames: Record<string, string> = {
  hub: "كل الأقسام", telecom: "خدمات الاتصالات", "finance-log": "حركات العهدة", statement: "كشف حساب", round: "إغلاق الجولة", ledger: "سجل الحساب",
  "peer-transfers": "عمليات بين الكباتن", supply: "طلب بضاعة", exchanges: "التبديل والإرجاع", "club-rewards": "جوائز Plus", "invest-deposits": "إيداعات المحفظة",
  "payment-requests": "تسجيل دفعة", incentives: "حوافز التوصيل", "incentive-orders": "الطلبات المؤثرة", "shipping-accounts": "حسابات الشحن", withdrawals: "طلبات القبض",
  profits: "أرباحي", "stock-invoices": "الفواتير", "stock-transfers": "المناقلات", stock: "المخزون", orders: "الطلبات", account: "حسابي", home: "الجولة",
  settings: "الإعدادات", preferences: "الإعدادات", diagnostics: "وصول الإشعارات", permissions: "أذونات الهاتف", notifications: "الإشعارات", profile: "بطاقتي", ring: "رنين الطلب السريع", updates: "تحديث التطبيق", sale: "بيع خاص", arrange: "رتّب طلباتك",
};
/** The way back, named after where it leads. */
export const backLabel = (to: string | null | undefined): string => (to ? `رجوع إلى ${pageNames[to] ?? "الجولة"}` : "رجوع");
