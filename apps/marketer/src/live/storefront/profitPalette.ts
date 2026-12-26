import { useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";

// The approved pricing sheet has its own contrast pairs, shared by the card and the exit dialog.
const day = {
  ink: "#152f2d",
  inkSoft: "#57706e",
  brand: "#245375",
  success: "#107859",
  ivory: "#fcf8f3",
  surface: "#fffefa",
  line: "#e3e5e0",
  track: "#e5efef",
  successSoft: "#e8f4ef",
  inkFaint: "#57706e",
  danger: "#aa3937",
  nav: "#204d66",
};
const night = {
  ink: "#f4f8ef",
  inkSoft: "#aec5bf",
  brand: "#a7d6fa",
  success: "#8ce3be",
  ivory: "#0e1e21",
  surface: "#172b30",
  line: "#2b4444",
  track: "#233b42",
  successSoft: "#1c3e36",
  inkFaint: "#aec5bf",
  danger: "#ffb1a7",
  nav: "#2d5a74",
};
export function useProfitPalette() {
  return isDark(useThemeName()) ? night : day;
}
