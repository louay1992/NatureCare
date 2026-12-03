// «الترس الذكي»: what the settings gear shows. Its saving and success come only from a real save of her preferences (the
// promise behind «اعتماد» in every changes sheet, see DraftSheet), never from the animation itself. Pure, tested with node.
//
// Event → state → motion → settle (GearIcon plays the motion):
//   enter        → enter: the frame turns one tooth, the hub lags behind and both mesh into place.
//   press        → press: a short squeeze and catch; the settings open at once, the motion never holds them.
//   adjust       → adjust: one tooth of turning (a preference changed in a sheet); the gear looks the same after it.
//   save start   → saving: a loading path runs around the hub while the save is really running (the only loop).
//   save ok      → saved: the hub becomes a drawn check for a moment, then the hub comes back.
//   save failed  → failed: a limited recoil and a warning tint on the hub; the sheet shows the reason and the retry.
// No turning at rest, and no success before the save resolves. A late answer of an older save is ignored.

export type GearMotion = "none" | "enter" | "press" | "adjust" | "saving" | "saved" | "failed";
export type GearState = { motion: GearMotion; seq: number; saving: number | null };
export type GearEvent =
  | { type: "enter" }
  | { type: "press" }
  | { type: "adjust" }
  | { type: "saveStart"; id: number }
  | { type: "saveEnd"; id: number; ok: boolean };

export const initialGear = (): GearState => ({ motion: "none", seq: 0, saving: null });

function play(state: GearState, motion: GearMotion, patch: Partial<GearState> = {}): GearState {
  return { ...state, ...patch, motion, seq: state.seq + 1 };
}

export function gearReducer(state: GearState, event: GearEvent): GearState {
  switch (event.type) {
    case "enter":
      // A save in flight keeps its loading path; the entrance waits for another visit.
      return state.saving != null ? state : play(state, "enter");
    case "press":
      return state.saving != null ? state : play(state, "press");
    case "adjust":
      return state.saving != null ? state : play(state, "adjust");
    case "saveStart":
      return play(state, "saving", { saving: event.id });
    case "saveEnd":
      if (state.saving !== event.id) return state;
      return play(state, event.ok ? "saved" : "failed", { saving: null });
  }
}

/** The app-wide state of preference saves, as the gears read it (signals.ts holds the live one). */
export type SaveSignal = { phase: "idle" | "saving" | "saved" | "failed"; id: number; at: number };
export const idleSave: SaveSignal = { phase: "idle", id: 0, at: 0 };
