// «حقيبة NatureCare الحيّة»: what the bag shows, decided from the real cart. The cart is never changed here; the bag
// reads its count and its number of lines after each change, and a few hints the app gives at the moment they happen
// (an undo pressed, an add refused, a thumbnail flying, the bag opened). Pure, so rapid sequences are tested with node.
//
// Event → state → motion → settle (BagIcon plays the motion):
//   enter, cart empty     → enterEmpty: rises a little, the handle opens, settles light (no fill).
//   enter, cart has items → enterFull: drops with weight, the handle lags, the badge appears.
//   a new line            → add: receives (body dips then rebounds, handle swings); with a flight it waits for the landing.
//   more of a line        → increase: the badge pulses, the body answers with a small dip.
//   fewer of a line       → decrease: the body lifts a little (lighter), the badge ticks.
//   a line removed        → remove: lifts as if lighter, the count updates.
//   the last line removed → emptied: back to the empty, light posture; the badge shrinks away.
//   undo                  → undo: a short receive with the real count.
//   an add refused        → reject: a small objection (tilt), no success; the reason is shown by the screen.
//   opened                → open: the handle tips forward and the body follows.
// Every event returns a new `seq`: the icon cancels what was playing and starts from where the parts are, so rapid taps
// never stack effects, and the badge always shows `count`, the truth.

export type BagShape = "bag" | "basket" | "box";
export type BagMotion = "none" | "enterEmpty" | "enterFull" | "add" | "increase" | "decrease" | "remove" | "emptied" | "undo" | "reject" | "open";
export type BagState = {
  count: number;
  /** The count before the latest change (shown until a flying product lands). */
  before: number;
  lines: number;
  motion: BagMotion;
  seq: number;
  /** The add waits for a flying thumbnail to land. */
  flight: boolean;
  /** An undo was pressed: the next growth until this time is the undo. */
  undoUntil: number;
  /** A thumbnail started flying: the next new line until this time receives it. */
  flightUntil: number;
};
export type BagEvent =
  | { type: "observe"; count: number; lines: number; at: number }
  | { type: "enter"; at: number }
  | { type: "undo"; at: number }
  | { type: "flight"; at: number }
  | { type: "reject"; at: number }
  | { type: "open"; at: number };

/** A hint is good for this long: the cart change it announces arrives with the next render. */
export const BAG_HINT_MS = 1500;

export function initialBag(count: number, lines: number): BagState {
  return { count, before: count, lines, motion: "none", seq: 0, flight: false, undoUntil: 0, flightUntil: 0 };
}

function play(state: BagState, motion: BagMotion, patch: Partial<BagState> = {}): BagState {
  return { ...state, ...patch, motion, seq: state.seq + 1 };
}

export function bagReducer(state: BagState, event: BagEvent): BagState {
  switch (event.type) {
    case "enter":
      return play(state, state.count > 0 ? "enterFull" : "enterEmpty", { flight: false });
    case "undo":
      return { ...state, undoUntil: event.at + BAG_HINT_MS };
    case "flight":
      return { ...state, flightUntil: event.at + BAG_HINT_MS };
    case "reject":
      return play(state, "reject", { flight: false });
    case "open":
      return play(state, "open", { flight: false });
    case "observe": {
      const count = Math.max(0, Math.floor(event.count));
      const lines = Math.max(0, Math.floor(event.lines));
      // A render, a refresh or the same cart read again: nothing moves.
      if (count === state.count && lines === state.lines) return state;
      const base = { count, lines, flight: false, before: state.count };
      if (count === 0) return play(state, state.count > 0 ? "emptied" : "none", { ...base, undoUntil: 0 });
      if (count > state.count && event.at <= state.undoUntil) return play(state, "undo", { ...base, undoUntil: 0 });
      if (lines > state.lines) {
        const flight = event.at <= state.flightUntil;
        return play(state, "add", { ...base, flight, flightUntil: 0 });
      }
      if (lines < state.lines) return play(state, "remove", base);
      if (count > state.count) return play(state, "increase", base);
      return play(state, "decrease", base);
    }
  }
}

/** The posture the bag rests in: light when empty, carrying weight with items. */
export const bagRestsFull = (state: Pick<BagState, "count">) => state.count > 0;
