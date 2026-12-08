// Layout made for the marketer web (web.nature-care.net): a 320 px phone, a zoomed page, a short browser window. Each
// value here applies to the web build only; the Android and iOS apps keep the values they had before it. Free of React
// Native so it can be tested alone (tests/web-layout.test.ts); callers pass Platform.OS.
import { keepTimes, keepUnit } from "./format.ts";

const isWeb = (os: string) => os === "web";

/** The product page's action bar stacks (price above, button below). The web stacks at 360 px too (a 360 px phone in a
 *  browser has less room: its toolbar and scrollbar); the phones from below 360 px. */
export function productStackedAction(width: number, fontScale: number, os: string): boolean {
  return (isWeb(os) ? width <= 360 : width < 360) || fontScale > 1.25;
}

/** The top bar on narrow web windows: below 360 px the gear leaves (the tab bar's «حسابي» is the settings entry) and the
 *  mark is smaller; below 300 px (a zoomed page) the wordmark leaves; below 380 px the cart shows its icon only; a screen
 *  title may take two lines. The phones keep the full header and a one-line title. */
export function shellHeader(width: number, os: string) {
  const web = isWeb(os);
  return { narrow: web && width < 360, tiny: web && width < 300, compactCart: web && width < 380, titleLines: web ? 2 : 1 };
}

/** The flower's first-time introduction: on the web it shows for 6 s and only with room beside the flower (360 px and
 *  normal text), so it never covers a heading on a narrow browser; the phones keep 9 s at every width. */
export function portalIntro(width: number, textScale: number, os: string) {
  return isWeb(os) ? { shownMs: 6000, room: width >= 360 && textScale <= 1.15 } : { shownMs: 9000, room: true };
}

/** A label and value row. On the web a short figure («80,000 ل.س») stays on one line and never shrinks, the label fills
 *  the rest and wraps between words, its «× الكمية» kept together. The phones keep the label and value as given. */
export function rowLayout(label: string, value: string, os: string) {
  if (!isWeb(os)) return { label, value, valueLines: undefined, valueShrink: 1, labelFill: false };
  const figure = keepUnit(value);
  const short = figure.length <= 18;
  return { label: keepTimes(label), value: figure, valueLines: short ? 1 : undefined, valueShrink: short ? 0 : 1, labelFill: true };
}

/** The wallet's pull hint drops under the screen's header on the web, so Back and «طلبات القبض» stay in reach. */
export const walletHintBelow = (os: string): number | undefined => (isWeb(os) ? 64 : undefined);
