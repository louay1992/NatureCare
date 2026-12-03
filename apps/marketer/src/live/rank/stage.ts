// Who plays the living rank badge's motion, and when. A pure reducer, one per screen (RankStage.tsx holds it).
//
// - A real page visit (the page becomes visible: navigation, not a re-render) allows one entrance scene, when the owner's
//   rule says it is due (memory.ts scenePlays: the first appearance of the placement in the session); otherwise the
//   badge shows settled at once for the whole visit.
// - A badge joins with `ready` once it is on screen with a trusted rank (never a default). The stage then picks one
//   place: the highest priority among the ready badges (the larger, clearer one when the badge appears twice on one
//   screen). The other stays quiet for the whole visit, and a cancelled entrance is not replayed elsewhere.
// - Re-render, refresh, keyboard, closing a sheet and coming back from the background never replay an entrance.
// - A confirmed upgrade (from the rank memory) plays in the visible place instead, even after the entrance, once that
//   place has been seen with the new rank (an older sighting may be stale). If it is interrupted (the badge leaves,
//   the app goes to the background) it stays pending and plays again; once it finishes it is cleared for good (the
//   memory acknowledges it).
import type { RankSymbol } from "./rank.ts";
import type { RankUpgrade } from "./memory.ts";

export type StageMode = "entrance" | "upgrade";
export type StagePlayer = { slot: string; mode: StageMode; token: number; symbol: RankSymbol; tier: number; upgrade: RankUpgrade | null };
type Slot = { priority: number; order: number; symbol: RankSymbol; tier: number };
export type StageState = {
  visit: number;
  active: boolean;
  /** The app is in the background: nothing plays until it is back. */
  paused: boolean;
  entranceDone: boolean;
  slots: Record<string, Slot>;
  player: StagePlayer | null;
  upgrade: RankUpgrade | null;
  token: number;
  order: number;
};
export type StageEvent =
  /** `entrance` false: this visit's entrance is not due (a later appearance in the session). Default: due. */
  | { type: "visit"; entrance?: boolean }
  | { type: "leave" }
  | { type: "ready"; slot: string; priority: number; symbol: RankSymbol; tier: number }
  | { type: "gone"; slot: string }
  | ({ type: "upgrade" } & RankUpgrade)
  | { type: "noUpgrade" }
  | { type: "resolve" }
  | { type: "finished"; slot: string; token: number }
  | { type: "background" }
  | { type: "foreground" }
  // Named so the rule is explicit: none of these is a visit.
  | { type: "render" | "refresh" | "keyboard" | "sheetClose" };

export const initialStage = (): StageState =>
  ({ visit: 0, active: false, paused: false, entranceDone: false, slots: {}, player: null, upgrade: null, token: 0, order: 0 });

function best(slots: Record<string, Slot>, tier?: number): [string, Slot] | null {
  let pick: [string, Slot] | null = null;
  for (const entry of Object.entries(slots)) {
    if (tier !== undefined && entry[1].tier !== tier) continue;
    if (!pick || entry[1].priority > pick[1].priority || (entry[1].priority === pick[1].priority && entry[1].order < pick[1].order)) pick = entry;
  }
  return pick;
}

export function stageReducer(state: StageState, event: StageEvent): StageState {
  switch (event.type) {
    case "visit":
      return { ...state, active: true, visit: state.visit + 1, entranceDone: event.entrance === false, player: null };
    case "leave":
      return { ...state, active: false, player: null };
    case "background":
      return { ...state, paused: true, player: null };
    case "foreground":
      return state.paused ? { ...state, paused: false } : state;
    case "ready": {
      const slot = state.slots[event.slot];
      if (slot && slot.priority === event.priority && slot.symbol === event.symbol && slot.tier === event.tier) return state;
      const order = slot?.order ?? state.order + 1;
      return { ...state, order: Math.max(state.order, order),
        slots: { ...state.slots, [event.slot]: { priority: event.priority, order, symbol: event.symbol, tier: event.tier } } };
    }
    case "gone": {
      if (!state.slots[event.slot]) return state;
      const slots = { ...state.slots };
      delete slots[event.slot];
      return { ...state, slots, player: state.player?.slot === event.slot ? null : state.player };
    }
    case "upgrade":
      return { ...state, upgrade: { from: event.from, fromPosition: event.fromPosition, to: event.to, toPosition: event.toPosition } };
    case "noUpgrade":
      if (!state.upgrade) return state;
      return { ...state, upgrade: null, player: state.player?.mode === "upgrade" ? null : state.player };
    case "finished": {
      const p = state.player;
      if (!p || p.slot !== event.slot || p.token !== event.token) return state;
      return { ...state, player: null, upgrade: p.mode === "upgrade" ? null : state.upgrade };
    }
    case "resolve": {
      if (!state.active || state.paused) return state;
      const p = state.player;
      // An upgrade takes over from an entrance, in a place seen with the new rank (a sighting of the old one may be
      // stale: she may have scrolled away since). Until then nothing new starts; whatever is playing keeps playing.
      if (state.upgrade) {
        const seen = p?.mode === "upgrade" ? null : best(state.slots, state.upgrade.to);
        if (!seen) return state;
        const [slot, info] = seen;
        const token = state.token + 1;
        return { ...state, token, entranceDone: true,
          player: { slot, mode: "upgrade", token, symbol: info.symbol, tier: info.tier, upgrade: state.upgrade } };
      }
      const pick = best(state.slots);
      if (!pick) return state;
      const [slot, info] = pick;
      if (p || state.entranceDone) return state;
      const token = state.token + 1;
      return { ...state, token, entranceDone: true, player: { slot, mode: "entrance", token, symbol: info.symbol, tier: info.tier, upgrade: null } };
    }
    default:
      return state;
  }
}
