import { createContext, useContext, type ReactNode } from "react";
import { schemes, type Palette, type ThemeName } from "./palettes";
import { cornerRadii, defaultAppearance, textScale, type AppearanceOptions, type CornerRadii } from "./appearance";

const Theme = createContext<AppearanceOptions>(defaultAppearance);
export function ThemeProvider({ value, children }: { value: AppearanceOptions | ThemeName; children: ReactNode }) {
  return <Theme.Provider value={typeof value === "string" ? { ...defaultAppearance, theme: value } : value}>{children}</Theme.Provider>;
}
export const useAppearance = () => useContext(Theme);
export const useJasmine = () => useAppearance().interfaceStyle !== "original";
export const useThemeName = () => useAppearance().theme;
export const usePalette = (): Palette => schemes[useThemeName()].palette;
export const useCorners = () => cornerRadii[useAppearance().corners];
export const useTextScale = () => textScale[useAppearance().textSize];

export function themedStyles<Styles>(make: (palette: Palette, corners: CornerRadii) => Styles) {
  const cache = new WeakMap<Palette, WeakMap<CornerRadii, Styles>>();
  return function useStyles() {
    const palette = usePalette();
    const corners = useCorners();
    let byCorners = cache.get(palette);
    if (!byCorners) {
      byCorners = new WeakMap();
      cache.set(palette, byCorners);
    }
    let styles = byCorners.get(corners);
    if (!styles) {
      styles = make(palette, corners);
      byCorners.set(corners, styles);
    }
    return styles;
  };
}
