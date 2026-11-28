export interface Preferences {
  basketCount: "kinds" | "units";
  cards: "compact" | "detailed";
  sort: "newest" | "oldest" | "area";
  motion: "full" | "reduced";
  font: "normal" | "large";
  haptics: boolean;
  home: "orders" | "account";
  hideBalance: boolean;
  basketSide: "left" | "right";
}
export const defaults: Preferences = {
  basketCount: "kinds",
  cards: "compact",
  sort: "newest",
  motion: "full",
  font: "normal",
  haptics: true,
  home: "orders",
  hideBalance: false,
  basketSide: "left",
};
export function normalizePreferences(raw: unknown): Preferences {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  const p = { ...defaults };
  for (const key of [
    "basketCount",
    "cards",
    "sort",
    "motion",
    "font",
    "home",
    "basketSide",
  ] as const) {
    const allowed: Record<string, string[]> = {
      basketCount: ["kinds", "units"],
      cards: ["compact", "detailed"],
      sort: ["newest", "oldest", "area"],
      motion: ["full", "reduced"],
      font: ["normal", "large"],
      home: ["orders", "account"],
      basketSide: ["left", "right"],
    };
    if (allowed[key].includes(String(r[key])))
      (p as unknown as Record<string, unknown>)[key] = r[key];
  }
  for (const key of ["haptics", "hideBalance"] as const)
    if (typeof r[key] === "boolean") p[key] = r[key];
  return p;
}
