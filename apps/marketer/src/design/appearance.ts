import { readThemeName, type ThemeName } from "./palettes.ts";
import { radius } from "./tokens.ts";

export const textSizes = { normal: "عادي", large: "كبير", larger: "أكبر" } as const;
export const cornerStyles = { rounded: "مستديرة", soft: "هادئة", crisp: "حادة" } as const;

export type AppearanceOptions = {
  theme: ThemeName;
  textSize: keyof typeof textSizes;
  corners: keyof typeof cornerStyles;
};

export const defaultAppearance: AppearanceOptions = { theme: "nature", textSize: "normal", corners: "soft" };
export const textScale = { normal: 1, large: 1.12, larger: 1.24 } as const;
export const cornerRadii = {
  rounded: { sm: 14, md: 20, lg: 28, xl: 36, pill: radius.pill },
  soft: radius,
  crisp: { sm: 4, md: 8, lg: 12, xl: 16, pill: radius.pill },
} as const;

export type CornerRadii = (typeof cornerRadii)[keyof typeof cornerRadii];

export function readAppearance(value?: unknown): AppearanceOptions {
  if (!value) return defaultAppearance;
  let stored: unknown;
  if (typeof value === "string") {
    try { stored = JSON.parse(value); } catch { stored = value; }
  } else stored = value;
  if (!stored || typeof stored !== "object") {
    // Versions through 1.2.4 saved the theme name as plain text.
    return { ...defaultAppearance, theme: readThemeName(stored) };
  }
  const { theme, textSize, corners } = stored as Record<string, unknown>;
  return {
    theme: readThemeName(theme),
    textSize: textSize === "large" || textSize === "larger" ? textSize : "normal",
    corners: corners === "rounded" || corners === "crisp" ? corners : "soft",
  };
}
