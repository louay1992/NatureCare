// The product page's measures, shared by the page and its loading template so the template takes the same places.

/** The total sits above a full-width add when the row would squeeze the button's label onto two lines. */
export const stackedProductAction = (width: number, scale: number) => width < 360 || scale > 1.2;

/** The deck keeps about a third of a short window, so the name and the price card reach the first screen; with the
 *  taller stacked bar (narrow or large text) it gives up a little more, so the profit field still shows. */
export function productDeckHeight(width: number, windowHeight: number, stacked: boolean) {
  return stacked
    ? Math.max(150, Math.min(Math.round(width * 0.5), Math.round(windowHeight * 0.28)))
    : Math.min(340, Math.max(180, Math.min(Math.round(width * 0.62), Math.round(windowHeight * 0.34))));
}
