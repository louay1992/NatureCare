import { defaultTabs, parseTabs, serializeTabs } from "./navigation.ts";
export const themeIds = ["cedar", "coast", "night"] as const;
export const basketViews = ["list", "tiles", "progress"] as const;
export const deliveryHolds = ["2", "3", "5", "tap"] as const;
const options = {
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
} as const;
type ChoiceKey = keyof typeof options;
export type Preferences = {
  [K in ChoiceKey]: (typeof options)[K][number];
} & {
  haptics: boolean;
  hideBalance: boolean;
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
};

export const defaults: Preferences = {
  theme: "cedar",
  basketView: "list",
  deliveryHold: "3",
  basketCount: "kinds",
  cards: "compact",
  sort: "newest",
  motion: "full",
  font: "normal",
  haptics: true,
  home: "home",
  hideBalance: false,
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
  for (const key of ["haptics", "hideBalance", "autoDownload", "privateProfit", "navPlus", "cardAddress", "cardNote", "cardContacts", "cardItems"] as const) {
    const value = values[key];
    if (typeof value === "boolean") result[key] = value;
  }
  result.navTabs = serializeTabs(parseTabs(values.navTabs, result.privateProfit));
  return result;
}
