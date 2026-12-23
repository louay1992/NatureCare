import { defaultTabs, parseTabs, serializeTabs } from "./navigation.ts";
import { normalizeReminded } from "./shipping-match.ts";
import { parseIdList, parseLenses, parseManual, serializeLenses, serializeManual } from "./lens.ts";
export const themeIds = ["cedar", "coast", "night", "sun"] as const;
export const basketViews = ["list", "tiles", "progress"] as const;
export const deliveryHolds = ["2", "3", "5", "tap", "swipe"] as const;
const options = {
  hand: ["right","left"],
  quickAction: ["log","whatsapp","page"],
  saleLayout: ["grid", "list"],
  saleStart: ["catalog", "fav", "recent"],
  saleMargin: ["manual", "5", "10"],
  theme: themeIds,
  basketView: basketViews,
  deliveryHold: deliveryHolds,
  basketCount: ["kinds", "units"],
  cards: ["compact", "detailed"],
  sort: ["newest", "oldest", "area"],
  motion: ["full", "reduced"],
  font: ["normal", "large"],
  home: ["home", "orders", "account"],
  basketSide: ["left", "right"],
  navStyle: ["classic", "orb", "compact"],
  // Order cards: comfortable (about 2 per screen), compact (3) or dense (4).
  cardDensity: ["comfortable", "compact", "dense"],
  // 3.7: how the captain moves orders, area groups and state chips into his own order.
  reorder: ["drag", "arrows"],
  // The orders area of a captain who is also a shipping officer: delivery orders or shipping orders (remembered).
  ordersMode: ["delivery", "shipping"],
} as const;
type ChoiceKey = keyof typeof options;
export type Preferences = {
  [K in ChoiceKey]: (typeof options)[K][number];
} & {
  telecomSounds: boolean;
  swipeOrder: boolean;
  swipeFast: boolean;
  saleAvailable: boolean;
  saleAgain: boolean;
  saleQuick: boolean;
  haptics: boolean;
  hideBalance: boolean;
  /** Amounts in system notifications are masked (••••), so they never show on the lock screen. */
  hideNotificationAmounts: boolean;
  autoDownload: boolean;
  privateProfit: boolean;
  /** The captain's own bottom bar: four tab ids in order, comma separated (see domain/navigation). */
  navTabs: string;
  /** The «+» for a private sale in the middle of the bar. */
  navPlus: boolean;
  /** What an order card shows. */
  cardAddress: boolean;
  cardNote: boolean;
  cardContacts: boolean;
  cardItems: boolean;
  /** 3.4: «قيد التوصيل» grouped by area, and the area groups the captain folded. */
  groupArea: boolean;
  collapsedAreas: string;
  /** 3.7: one lens per order state (grouped by area, sort): see domain/lens. */
  lenses: string;
  /** 3.7: the captain's manual order of orders per state, of area groups, and of the state chips. */
  manualOrders: string;
  areaOrder: string;
  statusOrder: string;
  /** 3.7: offer the private note and planned time when a delivery starts. */
  askPlan: boolean;
  /** 3.7: where the basket bubble sits (0 top … 1 bottom, on basketSide), and whether its «drag me» hint was seen. */
  basketY: number;
  basketHintSeen: boolean;
  /** The officer's editable pickup-reminder WhatsApp message ({name} {company} {waybill} {days}); empty = the default text. */
  pickupReminderTemplate: string;
  /** Android: while the barcode scanner is open, holding a volume key works like holding the scan button. */
  scanVolumeKey: boolean;
  /** Cards already reminded today, "YYYY-MM-DD:id,id" (see domain/shipping-match). */
  pickupReminded: string;
};

export const defaults: Preferences = {
  hand:"right",
  quickAction:"log",
  theme: "cedar",
  basketView: "list",
  deliveryHold: "3",
  basketCount: "kinds",
  cards: "compact",
  sort: "newest",
  motion: "full",
  font: "normal",
  telecomSounds: true,
  saleLayout: "list",
  saleStart: "fav",
  saleMargin: "manual",
  swipeOrder: true,
  swipeFast: true,
  saleAvailable: false,
  saleAgain: false,
  saleQuick: true,
  haptics: true,
  home: "home",
  hideBalance: false,
  hideNotificationAmounts: true,
  basketSide: "left",
  // The current bar stays the default on upgrade (design reference v1.7, section 3).
  navStyle: "classic",
  autoDownload: true,
  privateProfit: false,
  navTabs: serializeTabs(defaultTabs),
  navPlus: true,
  cardDensity: "compact",
  cardAddress: true,
  cardNote: true,
  cardContacts: true,
  cardItems: false,
  groupArea: false,
  collapsedAreas: "",
  reorder: "drag",
  lenses: serializeLenses(parseLenses("")),
  manualOrders: "",
  areaOrder: "",
  statusOrder: "",
  askPlan: true,
  basketY: 1,
  basketHintSeen: false,
  ordersMode: "delivery",
  pickupReminderTemplate: "",
  pickupReminded: "",
  scanVolumeKey: true,
};

export function normalizePreferences(raw: unknown): Preferences {
  const values = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const result = { ...defaults };
  for (const key of Object.keys(options) as ChoiceKey[]) {
    const value = values[key];
    if (
      typeof value === "string" &&
      (options[key] as readonly string[]).includes(value)
    ) {
      Object.assign(result, { [key]: value });
    }
  }
  for (const key of ["swipeOrder", "swipeFast", "saleAvailable", "saleAgain", "saleQuick", "telecomSounds", "haptics", "hideBalance", "hideNotificationAmounts", "autoDownload", "privateProfit", "navPlus", "cardAddress", "cardNote", "cardContacts", "cardItems", "groupArea", "askPlan", "basketHintSeen", "scanVolumeKey"] as const) {
    const value = values[key];
    if (typeof value === "boolean") result[key] = value;
  }
  result.navTabs = serializeTabs(parseTabs(values.navTabs, result.privateProfit));
  if (typeof values.collapsedAreas === "string") result.collapsedAreas = values.collapsedAreas.split(",").filter((x) => /^[\w-]{1,40}$/.test(x)).slice(0, 200).join(",");
  if (typeof values.basketY === "number" && Number.isFinite(values.basketY)) result.basketY = Math.max(0, Math.min(1, values.basketY));
  if (typeof values.pickupReminderTemplate === "string") result.pickupReminderTemplate = values.pickupReminderTemplate.trim().slice(0, 600);
  result.pickupReminded = normalizeReminded(values.pickupReminded);
  result.lenses = serializeLenses(parseLenses(values.lenses));
  result.manualOrders = serializeManual(parseManual(values.manualOrders));
  result.areaOrder = parseIdList(values.areaOrder).join(",");
  result.statusOrder = parseIdList(values.statusOrder, 20).join(",");
  return result;
}
