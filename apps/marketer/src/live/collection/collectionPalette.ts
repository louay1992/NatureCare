import { usePalette, useThemeName } from "../../design/Theme";
import { color } from "../../design/tokens";
import type { Palette } from "../../design/palettes";

// The approved catalogue's light surfaces. Night and the alternate brand
// themes use their own contrasting text, fields, accents and surfaces.
const nature: Palette = {
  ...color, brand: "#0b5b43", brandSoft: "#ecf3ed", brandDeep: "#093d30",
  heroFrom: "#093d30", heroTo: "#0b5b43", ivory: "#fffefa", onBrand: "#ffffff",
  goldInk: "#865314", inkSoft: "#5f7069", ink: "#132e23", line: "#e4e9e3",
};

export function useCollectionPalette() {
  const palette = usePalette();
  return useThemeName() === "nature" ? nature : palette;
}
