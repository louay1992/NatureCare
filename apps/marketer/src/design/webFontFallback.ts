// The Arabic brand face has no Latin letters. On Android the system supplies a sans fallback (Roboto); on the web the
// browser falls back to its default serif, so a Latin word such as «NatureCare» inside Arabic text looked like a
// different brand. This adds a Latin-range face to the same family names, from fonts already on the device, so Latin
// letters inside Arabic text read in a clean sans everywhere. Web only; native is untouched.
import { Platform } from "react-native";

const LATIN = "U+0000-024F, U+1E00-1EFF, U+2000-206F, U+20A0-20CF, U+2100-214F";
const regular = ['"Segoe UI"', "Roboto", '"Noto Sans"', '"Helvetica Neue"', "Arial", '"DejaVu Sans"', '"Liberation Sans"'];
const bold = ['"Segoe UI Bold"', '"Roboto Bold"', "Roboto-Bold", '"Noto Sans Bold"', '"Helvetica Neue Bold"', '"Arial Bold"', '"DejaVu Sans Bold"', '"Liberation Sans Bold"'];
const face = (family: string, names: string[]) =>
  `@font-face{font-family:"${family}";src:${names.map((n) => `local(${n})`).join(",")};unicode-range:${LATIN};font-display:swap;}`;

export function installWebFontFallback() {
  if (Platform.OS !== "web" || typeof document === "undefined" || document.getElementById("nc-latin-fallback")) return;
  const style = document.createElement("style");
  style.id = "nc-latin-fallback";
  style.textContent = face("Arabic", regular) + face("ArabicBold", bold);
  document.head.appendChild(style);
}
