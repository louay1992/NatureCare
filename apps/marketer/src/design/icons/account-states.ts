// What the account and preference icons show (owner's brief §8), decided from real events only: a refresh the row
// started, a sign-out she confirmed, the phone's real notification binding, a balance the server sent, a customer list
// that grew, a protection that is really on. Pure (no React Native), so every rule is tested with node. The icons play
// the motion; nothing here saves, signs out or navigates.
//
// Event → state → motion → settle, per icon (the *Icon.tsx files play them):
//   wallet    enter → flap opens a little and closes | press → flap opens while held | balance changed (shown) → pulse
//             (flap opens, body takes it in, flap closes) | balance changed while hidden → nothing (no hint of it).
//   receipt   enter → lines drawn right to left | press → the foot lifts | pickup stage (waiting, approved, executed,
//             failed, cancelled) → the lines and the mark of that stage; the paid check only for a paid request.
//   profile   enter → head, then shoulders drawn from the centre | press → a nod | protection on → the lock badge
//             appears and its shackle shuts | protection off → the shackle lifts and the badge goes. No badge without it.
//   customers enter → the front person, then the second steps in | press → the front person steps forward |
//             a new customer in her list → a short plus, then still.
//   alerts    status → the mark of the real binding (none, slash, warning) | switch pressed → waiting (the bell holds
//             and breathes while the phone answers) | enabled → one short ring | disabled → the slash is drawn |
//             refused → a small recoil, the mark goes back to the real state, the screen gives the reason and retry.
//   palette   enter → the gold dot travels to the applied colours | colours applied → it travels to the new ones.
//   sliders   enter → the knobs slide different distances and settle | an option applied → only its group's knob moves.
//   grid      enter → the cards lift one after another | press → they dip | inside «تخصيص بطاقات الرئيسية» the slots
//             follow her real choice and order and go back when she discards it.
//   eye       hide → the amounts are masked in the same render, then the lid closes and the line is drawn | show → the
//             line retracts and the eye opens (the amounts come back with the setting, never during the motion).
//   refresh   press → a soft push back | still loading after a moment → turning, only while the request runs |
//             done → the arrows stop on a symmetric pose, then a short check | failed → a recoil and a warning mark that
//             stays until her next try or a success | a press turned away (another operation runs) → nothing at all.
//   logout    press → a short nudge (the confirmation opens at once) | confirmed → the arrow reaches the threshold and
//             waits for the sign-out | signed out → the arrow leaves and the door closes | failed → it comes back.

// ─── Timing of these icons (their own tokens; the family's are in tokens.ts) ───────────────────────────────────────
export const accountTiming = {
  /** A refresh that answers within this shows no turning at all (a half turn, then the check). */
  refreshGrace: 120,
  /** One turn while the request really runs (the only loop here, with the alerts' waiting breath). */
  refreshTurn: 900,
  /** The alerts bell breathes at this period while the phone answers. */
  waitBreath: 900,
  /** A plus, a check or a warning stays this long before the icon returns to rest. */
  hold: 700,
  problem: 1100,
  /** Changes that arrive together (a refresh, then the live update of the same balance) give one pulse or one plus:
   *  at most one per this window, like the bell's burst rule. */
  burst: 5000,
  /** The pickup detail sheet rises in 260 ms (storefront/controls Sheet): its stage mark hands off from it, starting
   *  just before it stands (60 ms of overlap), never while it still slides and fades in. */
  sheetRise: 260,
  /** The paid receipt's paper lands in 700 ms (design/Receipt): the check of its mark lands with it. */
  receiptLand: 700,
} as const;

/** One beat per burst: a wallet pulse or a customers plus plays only if the last one is at least a window old. */
export function beatAllowed(last: number | undefined, now: number) {
  return last === undefined || now - last >= accountTiming.burst;
}

/** Rows entering together: 80 ms after the first, then 60 ms between each (one wave down the visible rows). From the
 *  sixth row on, the rest arrive with the sixth: the wave never makes the last rows wait (≤ 320 ms of delay). */
export const ROW_WAVE = 6;
export function rowStagger(index: number) {
  if (index <= 0) return 0;
  return 80 + (Math.min(index, ROW_WAVE - 1) - 1) * 60;
}

// ─── Refresh ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type RefreshMotion = "none" | "push" | "success" | "failure";
export type RefreshState = { phase: "idle" | "loading" | "done" | "failed"; id: number; motion: RefreshMotion; seq: number };
/** start: her press started a request (a press turned away because another operation runs starts nothing, so it has
 *  no event and no result); end: that request answered. */
export type RefreshEvent = { type: "start"; id: number } | { type: "end"; id: number; ok: boolean };
export const initialRefresh: RefreshState = { phase: "idle", id: 0, motion: "none", seq: 0 };

export function refreshReducer(state: RefreshState, event: RefreshEvent): RefreshState {
  switch (event.type) {
    case "start":
      // A second press while the request runs starts nothing (no second request, no second push).
      if (state.phase === "loading") return state;
      return { phase: "loading", id: event.id, motion: "push", seq: state.seq + 1 };
    case "end":
      // A failure stays (the warning mark) until her next try or a success; a success is shown once, then rests.
      if (state.phase !== "loading" || event.id !== state.id) return state;
      return { ...state, phase: event.ok ? "done" : "failed", motion: event.ok ? "success" : "failure", seq: state.seq + 1 };
  }
}
/** The arrows turn only while the row's own request is running. */
export const refreshTurning = (state: RefreshState) => state.phase === "loading";

// ─── Logout ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type LogoutPhase = "idle" | "asking" | "leaving" | "left" | "failed";
export type LogoutState = { phase: LogoutPhase; seq: number };
export type LogoutEvent = { type: "press" } | { type: "confirm" } | { type: "result"; ok: boolean } | { type: "close" };
export const initialLogout: LogoutState = { phase: "idle", seq: 0 };

export function logoutReducer(state: LogoutState, event: LogoutEvent): LogoutState {
  const go = (phase: LogoutPhase): LogoutState => ({ phase, seq: state.seq + 1 });
  switch (event.type) {
    case "press":
      return state.phase === "idle" || state.phase === "left" ? go("asking") : state;
    case "confirm":
      // Only her confirmation in the sheet starts leaving; the drawing never does.
      return state.phase === "asking" || state.phase === "failed" ? go("leaving") : state;
    case "result":
      // The exit completes only after a confirmed sign-out that succeeded.
      if (state.phase !== "leaving") return state;
      return go(event.ok ? "left" : "failed");
    case "close":
      return state.phase === "asking" || state.phase === "failed" ? go("idle") : state;
  }
}

// ─── Order notifications (the switch in «إشعارات الطلبات») ───────────────────────────────────────────────────────────
export type AlertMode = "unknown" | "unavailable" | "on" | "off" | "denied";
export type AlertMotion = "none" | "wait" | "ring" | "mute" | "refuse" | "mark";
export type AlertState = { mode: AlertMode; waiting: boolean | null; motion: AlertMotion; seq: number };
export type AlertEvent =
  | { type: "status"; mode: AlertMode }
  | { type: "start"; enable: boolean }
  | { type: "end"; ok: boolean; mode: AlertMode };
export const initialAlerts = (mode: AlertMode = "unknown"): AlertState => ({ mode, waiting: null, motion: "none", seq: 0 });

type PushStatus = { configured: boolean; bound: boolean; permission: string; web?: string } | null | undefined;
/** The row's mark from the phone's real state. A refusal in the phone's settings wins over her own switch. */
export function alertMode(status: PushStatus): AlertMode {
  if (!status) return "unknown";
  // An iPhone tab: off until the app is added to the home screen (she can turn them on there); other browsers that cannot
  // receive them are unavailable, like a build without push.
  if (!status.configured) return status.web === "install" ? "off" : "unavailable";
  if (status.permission === "denied") return "denied";
  return status.bound ? "on" : "off";
}

export function alertsReducer(state: AlertState, event: AlertEvent): AlertState {
  const play = (motion: AlertMotion, patch: Partial<AlertState>): AlertState => ({ ...state, ...patch, motion, seq: state.seq + 1 });
  switch (event.type) {
    case "status":
      // While the phone answers, a read of the state waits for the answer (the end event carries the final state).
      if (state.waiting !== null || event.mode === state.mode) return state;
      // The first read is not a change; later ones redraw the mark without a ring.
      return state.mode === "unknown" ? { ...state, mode: event.mode } : play("mark", { mode: event.mode });
    case "start":
      if (state.waiting !== null) return state;
      return play("wait", { waiting: event.enable });
    case "end": {
      if (state.waiting === null) return state;
      const asked = state.waiting;
      if (!event.ok) return play("refuse", { waiting: null, mode: event.mode });
      // A ring only when enabling was really approved (the phone now holds the binding).
      if (asked && event.mode === "on") return play("ring", { waiting: null, mode: event.mode });
      if (!asked && event.mode !== "on") return play("mute", { waiting: null, mode: event.mode });
      return play("mark", { waiting: null, mode: event.mode });
    }
  }
}

// ─── Wallet ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A real balance change from the server: a pulse when amounts are shown; nothing at all when they are hidden. */
export function balanceBeat(seen: number | undefined, next: number | undefined, hidden: boolean): { pulse: boolean; seen: number | undefined } {
  if (next == null || !Number.isFinite(next)) return { pulse: false, seen };
  if (seen == null) return { pulse: false, seen: next };
  if (next === seen) return { pulse: false, seen };
  return { pulse: !hidden, seen: next };
}

// ─── Customers ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Phones of her customers: a phone not seen before (after the first list) is a customer added. */
export function customersAdded(seen: ReadonlySet<string> | undefined, phones: readonly string[]): { added: number; seen: ReadonlySet<string> } {
  const next = new Set(phones);
  if (!seen) return { added: 0, seen: next };
  let added = 0;
  for (const phone of next) if (!seen.has(phone)) added += 1;
  return { added, seen: next };
}

// ─── Profile ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** The lock badge follows the real protection of this phone; its motion plays only on a change of it. */
export function profileMotion(previous: boolean | undefined, secured: boolean): "none" | "lock" | "unlock" {
  if (previous === undefined || previous === secured) return "none";
  return secured ? "lock" : "unlock";
}

// ─── Sliders ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** Which knob answers which preferences of «تفضيلات العرض»: top = what she sees, middle = moving around, bottom =
 *  the home, tracking and pickups. Anything else moves the top knob. */
const knobOf: Record<string, number> = {
  priceDisplay: 0, orderDensity: 0, accountLayout: 0, pausePromotions: 0, autofillFromBalance: 0, accountCard: 0, categoryLayout: 0, rewardsLayout: 0, investLayout: 0,
  haptics: 1, sound: 1, soundStyle: 1, navSwipe: 1, tabMode: 1, transition: 1, cartIcon: 1,
  homeTaskKinds: 2, homePickupShortcut: 2, liveTracking: 2, trackingProfit: 2, trackingNotes: 2, pickup: 2,
};
/** The knobs of the groups whose options really changed between two applied versions (none for the first read). */
export function changedKnobs(previous: Record<string, unknown> | undefined, next: Record<string, unknown>): number[] {
  if (!previous) return [];
  const knobs = new Set<number>();
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)]))
    if (JSON.stringify(previous[key]) !== JSON.stringify(next[key])) knobs.add(knobOf[key] ?? 0);
  return [...knobs].sort();
}

// ─── Palette ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** The dot (0–3 along the arc) of a theme. Themes beyond four share dots; a change to a theme on the same dot still
 *  travels (out to the neighbour and back), so an applied change never goes unseen. */
export function themeDot(theme: string, themes: readonly string[]) {
  const index = Math.max(0, themes.indexOf(theme));
  return index % 4;
}
/** The stops the gold dot passes through, from one dot to another, in order. */
export function dotPath(from: number, to: number): number[] {
  if (from === to) return [from, from === 3 ? 2 : from + 1, from];
  const step = to > from ? 1 : -1;
  const stops = [from];
  for (let i = from + step; i !== to + step; i += step) stops.push(i);
  return stops;
}

// ─── Pickups (inside «طلبات القبض») ───────────────────────────────────────────────────────────────────────────────
export type PickupStage = "waiting" | "approved" | "executed" | "failed" | "cancelled";
type PickupLike = { status: string; stage?: string | null; captain?: string | null; cancelled_by_owner?: boolean };
/** The stage the receipt shows, from the request as the server sent it. Paid (executed) only when it is paid. */
export function pickupStage(request: PickupLike): PickupStage {
  if (request.cancelled_by_owner) return "cancelled";
  if (request.status === "paid") return "executed";
  if (request.status === "rejected") return "failed";
  if (request.status === "pending") return request.stage || request.captain ? "approved" : "waiting";
  return "cancelled";
}
export const pickupStageLabels: Record<PickupStage, string> = {
  waiting: "بانتظار الإسناد", approved: "قيد التنفيذ", executed: "صُرف", failed: "مرفوض", cancelled: "ملغى",
};
/** How much of each part of the receipt is drawn (0–1): the three lines, the check, the cross, and
 *  how strong the outline is. */
export type ReceiptPose = { lines: [number, number, number]; check: number; cross: number; outline: number };
export function receiptPose(stage: PickupStage | "rest"): ReceiptPose {
  switch (stage) {
    case "waiting": return { lines: [1, 0.45, 0], check: 0, cross: 0, outline: 1 };
    case "approved": case "rest": return { lines: [1, 1, 1], check: 0, cross: 0, outline: 1 };
    case "executed": return { lines: [1, 1, 0], check: 1, cross: 0, outline: 1 };
    case "failed": return { lines: [1, 0, 0], check: 0, cross: 1, outline: 1 };
    case "cancelled": return { lines: [0, 0, 0], check: 0, cross: 0, outline: 0.55 };
  }
}

// ─── Home cards (inside «تخصيص بطاقات الرئيسية») ────────────────────────────────────────────────────────────────────
/** The slots of the mark: one per card in her order, filled while the card is chosen. */
export function cardSlots(chosen: readonly string[], all: readonly string[]) {
  const order = [...chosen, ...all.filter((card) => !chosen.includes(card))];
  return order.map((card) => ({ card, chosen: chosen.includes(card) }));
}
/** The slots that changed between two versions (moved or chosen differently): they lift; the rest stay still. */
export function liftedSlots(previous: readonly string[], next: readonly string[], all: readonly string[]): number[] {
  const before = cardSlots(previous, all), after = cardSlots(next, all);
  return after.flatMap((slot, i) => (before[i]?.card !== slot.card || before[i]?.chosen !== slot.chosen ? [i] : []));
}

// ─── Eye («إخفاء المبالغ والأرباح») ───────────────────────────────────────────────────────────────────────────────
export type EyeState = { masked: boolean; motion: "none" | "close" | "open"; seq: number };
/** The masking follows the setting in the same step (the amounts are hidden before any motion); the lid's motion is
 *  only what follows. */
export function eyeStep(state: EyeState, hidden: boolean): EyeState {
  if (hidden === state.masked) return state;
  return { masked: hidden, motion: hidden ? "close" : "open", seq: state.seq + 1 };
}
