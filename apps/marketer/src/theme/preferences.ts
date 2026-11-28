export type Preferences = {
  mode: "light" | "dark" | "system";
  accent: "emerald" | "forest" | "jade";
  textSize: "normal" | "large" | "larger";
  shape: "soft" | "round" | "crisp";
  motion: "system" | "reduced";
};
export const defaults: Preferences = {
  mode: "light",
  accent: "emerald",
  textSize: "normal",
  shape: "soft",
  motion: "system",
};
const choices = {
  mode: ["light", "dark", "system"],
  accent: ["emerald", "forest", "jade"],
  textSize: ["normal", "large", "larger"],
  shape: ["soft", "round", "crisp"],
  motion: ["system", "reduced"],
} as const;
export function normalizePreferences(raw: unknown): Preferences {
  const result = { ...defaults };
  if (raw && typeof raw === "object")
    for (const key of Object.keys(choices) as (keyof Preferences)[]) {
      const value = (raw as Record<string, unknown>)[key];
      if (
        typeof value === "string" &&
        (choices[key] as readonly string[]).includes(value)
      )
        Object.assign(result, { [key]: value });
    }
  return result;
}
export function preferenceDiff(a: Preferences, b: Preferences) {
  return (Object.keys(defaults) as (keyof Preferences)[]).filter(
    (k) => a[k] !== b[k],
  );
}
export const textScale = (p: Preferences) =>
  ({ normal: 1, large: 1.1, larger: 1.2 })[p.textSize];
export const shapeRadius = (p: Preferences) =>
  ({ soft: 22, round: 30, crisp: 12 })[p.shape];
export function palette(p: Preferences, systemDark = false) {
  const dark = p.mode === "dark" || (p.mode === "system" && systemDark);
  const accents = {
    emerald: ["#145945", "#8bd9af"],
    forest: ["#2b563d", "#b5d29b"],
    jade: ["#176465", "#8cd9d0"],
  }[p.accent];
  return {
    green: dark ? accents[1] : accents[0],
    primary: accents[0],
    onPrimary: "#ffffff",
    dark: dark ? "#a8ddbf" : "#153c31",
    mint: dark ? "#203c31" : "#eaf3ed",
    gold: dark ? "#debf7b" : "#8b6c32",
    bg: dark ? "#101c17" : "#f7f9f6",
    text: dark ? "#edf4ed" : "#203a31",
    muted: dark ? "#a6b7a9" : "#607267",
    line: dark ? "#304238" : "#e5ebe5",
    pink: dark ? "#3d252e" : "#f8ecee",
    red: dark ? "#ffa9ad" : "#ae3543",
    white: dark ? "#1a2a21" : "#ffffff",
    canvas: dark ? "#08120e" : "#e9efea",
    glass: dark ? "#17291ff2" : "#ffffffed",
    hero: "#123e30",
    heroText: "#f6f9ed",
    darkMode: dark,
  };
}
export type Palette = ReturnType<typeof palette>;
