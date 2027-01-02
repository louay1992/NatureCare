// A motion in the browser shares its thread with the page: while a page is being drawn no frame comes. Read from the clock alone, the motion
// would then stand far along its way at the first frame after it, and the eye sees a jump. Here the time in which nothing could be seen does
// not count, up to what the end of a motion can wait for (LANDING_GRACE in the kit). Pure.

/** One frame of a motion, and the longest wait between two that still counts as one. */
const FRAME = 16, LATE = 34;
/** All that one motion may be held back. */
export const HELD = 160;
/** How many milliseconds to take off, when the last frame was seen at `seen` and `given` were taken off before. */
export const unseen = (seen: number, now: number, given: number) => (now - seen <= LATE ? 0 : Math.max(0, Math.min(now - seen - FRAME, HELD - given)));
