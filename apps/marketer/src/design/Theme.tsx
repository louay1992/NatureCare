import { createContext, useContext } from "react";
import { schemes, type Palette, type ThemeName } from "./palettes";

const Theme = createContext<ThemeName>("nature");
export const ThemeProvider = Theme.Provider;
export const useThemeName = () => useContext(Theme);
export const usePalette = (): Palette => schemes[useThemeName()].palette;

export function themedStyles<Styles>(make: (palette: Palette) => Styles) {
  const cache = new WeakMap<Palette, Styles>();
  return function useStyles() {
    const palette = usePalette();
    let styles = cache.get(palette);
    if (!styles) {
      styles = make(palette);
      cache.set(palette, styles);
    }
    return styles;
  };
}
