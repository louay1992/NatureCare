// The browser's reading column (web.nature-care.net on a laptop, a tablet or a phone turned sideways). The app is
// designed for a phone's width, so past that width its header, banners and screens read in one centred column, the
// same 760 px column «إعلاناتي» and the product page already use (and the bottom bar's dock and the sheets sit inside),
// instead of a label at one edge of the window and its switch at the other. Phones and narrow windows keep their full
// width, and the native apps are untouched (a tablet keeps its layout). Free of React Native so it can be tested alone.
//
// The window itself is not clamped: overlays drawn in window coordinates (the cart's flight, Plus's flight, the
// flower's area, the sheets) keep working as they are. Screens that size things from the window's width read
// columnWidth instead where the difference shows.

export const WEB_COLUMN = 760;

/** The width a screen's content has: the window's, up to the column on the web. */
export function columnWidth(windowWidth: number, os: string): number {
  return os === "web" ? Math.min(windowWidth, WEB_COLUMN) : windowWidth;
}

/** Where the column sits across the window (window coordinates). */
export function columnSpan(windowWidth: number, os: string): { left: number; right: number } {
  const width = columnWidth(windowWidth, os);
  const left = Math.max(0, Math.round((windowWidth - width) / 2));
  return { left, right: left + width };
}
