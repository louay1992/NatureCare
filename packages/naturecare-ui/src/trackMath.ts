// The geometry of the kit's two tracks and its tooltip, as pure rules the apps' node tests read: the slide to confirm
// (SlideToConfirm), the amount slider (RangeSlider) and the point the tooltip grows from (Tooltip).

/** The slide's track at the default text size (dp): a 48dp thumb with a 4dp inset all round. */
export const SLIDE_HEIGHT = 56;
/** Room above and below the label's two lines inside the track (dp). */
const SLIDE_BREATH = 10;
/** The kit's cap on the phone's own text size (T's maxFontSizeMultiplier). */
const SYSTEM_CAP = 1.25;

/** The slide's track height: tall enough for the label's two lines at the app's text scale (`textScale`, the kit
 *  theme's) and the phone's text size (`fontScale`, capped like the kit's text), never below SLIDE_HEIGHT. The label is
 *  the kit's T at 15: fontSize round(15·k), lineHeight round(fontSize·1.5), and the phone scales both. At the default
 *  sizes it stays 56, so the slide only grows where a long label would otherwise lose its top and bottom. */
export function slideTrackHeight(textScale = 1, fontScale = 1): number {
  const k = Number.isFinite(textScale) && textScale > 0 ? textScale : 1;
  const system = Math.min(SYSTEM_CAP, Number.isFinite(fontScale) && fontScale > 1 ? fontScale : 1);
  const line = Math.round(Math.round(15 * k) * 1.5) * system;
  return Math.max(SLIDE_HEIGHT, Math.ceil(2 * line + SLIDE_BREATH));
}

/** Whether a touch at `x` (from the slider's left edge, dp) lands on the thumb. The thumb sits `ratio` of the way along
 *  from the right (right to left: the right end is the minimum), `thumb` wide, in a slider `width` wide. A grab on the
 *  thumb keeps it where it is and follows the finger from there; a touch elsewhere on the track jumps to that point. */
export function rangeThumbHit(x: number, width: number, ratio: number, thumb: number): boolean {
  if (!(width > thumb) || !Number.isFinite(x)) return false;
  const travel = width - thumb;
  const left = width - thumb - Math.min(1, Math.max(0, ratio)) * travel;
  return x >= left && x <= left + thumb;
}

/** Where the tooltip grows from: its arrow's tip, 6dp into the 12dp arrow whose left edge is `arrowLeft` (dp from the
 *  bubble's left), at the bubble's top edge when it sits `below` the target and its bottom edge when above. Whole
 *  pixels, never below 0: React Native parses "12px" but not an exponent such as "1e-7px". Before layout it is the
 *  bubble's middle. */
export function tooltipOrigin(arrowLeft: number, below: boolean): string {
  const x = Number.isFinite(arrowLeft) ? `${Math.max(0, Math.round(arrowLeft + 6))}px` : "50%";
  return `${x} ${below ? "0%" : "100%"}`;
}
