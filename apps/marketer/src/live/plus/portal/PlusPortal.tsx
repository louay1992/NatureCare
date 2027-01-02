// «نبض Plus»: the living NatureCare Plus mark (owner's brief 1.2 and his direction of 3 December 2026). One free mark over
// the four main tabs, on a clear background: the company's flower exactly as its logo draws it, and above it the word
// «PLUS», two parts that move on their own and belong together. The engine (packages/naturecare-ui/src/portal.ts)
// decides; this component plays.
//
// - The look: the flower at 44 dp (in a 56 dp touch box) with a soft shadow of its own outline (no circle, no tile, no
//   frame), and «PLUS» in Cinzel capitals in relief on an arc round it, both in the chosen appearance's colour (the green
//   themes keep the logo's greens), with a thin outline in the surface colour, so it reads over a card, a photo or the dark
//   hero band. After each scene «PLUS» moves to another seat round the head: over it, or over its right at 35° or 50°. The shadow turns with the flower's outline but always falls below
//   it, and on a tour the ground shadow follows the step it lands on.
// - Its life: between varied gaps the flower plays a scene on its own (an elastic hop, a somersault, a spin, a dance, a
//   short tour, a greeting), each with its own path and rhythm. «PLUS» is never scripted with it: it rides a spring toward
//   its place above the flower on the UI thread, so it trails a jump and floats down after it, sways a beat late in a
//   dance, swings a little with a turn and stays readable, and settles above the flower at the same distance every time.
//   Its trail and lean grow with the hand's speed (a soft leash), so it never sits at one fixed offset while she drags.
//   Now and then, after a scene, the flower turns on by one leaf (45°: eight leaves, so it lands on the same picture, and
//   the turn carries on from there instead of snapping back).
// - Her hand comes first: the touch area is the flower where she sees it, even mid-scene. The first touch stops the scene
//   where it is; a tap opens Plus from there; a long press (350 ms) picks it up there and it follows her finger 1:1 while
//   «PLUS» trails by the speed and direction of her hand (and swings round when she turns back); the drop place is kept.
//   A scene, a press without a drag and the way back from Plus all return to the kept place without changing it.
// - Her throw (owner, 6 December 2026): a drag let go fast enough throws the flower (toss.ts plans the whole story at the
//   release and the word's frame callback plays it): it flies and spins, hits the walls and falls, «PLUS» flies off
//   farther by the force of the throw, and the flower lies dazed, gets up, gets angry, marches to its word, lifts it back
//   onto its head with a leaf and goes home to its kept place (a throw never moves it). A touch on the thrown flower
//   catches it: held at once, «PLUS» flies back to its head, and a drop sends it home (or a fast one throws it again).
// - Reduced motion (the system), or «ثابتة», and TalkBack: no scene, no idle turn and no throw (one already playing stops
//   at once); with reduced motion «PLUS» stays exactly above the flower, a drag still moves it and the drop is final.
//
// Threads: the drag writes shared values from the touch responder (no React render per move, and nothing that renders
// the shell until the drop); every curve and the word's spring run on the UI thread (Reanimated). The word's frame
// callback sleeps once everything has settled and wakes on the next movement, so a resting mark costs no frames. The
// drag stays on the touch responder (no gesture library) so the change reaches the owner's preview build by OTA; moving
// it to react-native-gesture-handler (one more frame of latency saved) waits for the next app build.
import React, { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef } from "react";
import { AppState, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import Animated, {
  cancelAnimation, Easing, ReduceMotion, useAnimatedReaction, useDerivedValue, useAnimatedStyle, useFrameCallback, useSharedValue, withDelay, withSequence, withSpring, withTiming, type FrameInfo,
  type SharedValue,
} from "react-native-reanimated";
import { Gift, X } from "lucide-react-native";
import { scheduleOnRN, scheduleOnUI } from "react-native-worklets";
import {
  CUE_STRIDE, SOUND_STRIDE, TOSS, TOSS_SOUNDS, endTouchHere, FLOWER_SHADE_DROP, FLOWER_SIDE_DROP, FLOWER_STRIDE, NO_TOSS_ROWS, PORTAL_FRAME, PORTAL_MOTION, PORTAL_REST, WORD_STRIDE, boundsOf, buildScene, clampPoint,
  cueStart, flushRelief, followStep, isLight, isThrow, nearestFree, nextSeat, pickScene, planToss, portalStep, releaseVelocity, restingPoint, sampleRows, sceneGap, sceneRoom,
  settleMs, spotOf, tiltOf, tossRows as typedRows, wordAnchor,
  FlowerShade as FlowerShadeDrawing, FlowerSide as FlowerSideDrawing, NatureCareFlower as FlowerDrawing, PlusWord as PlusWordDrawing, type Bounds, type Personality,
  type PointerSample, type PortalEffect, type PortalEvent, type PortalPhase, type PortalSpot, type PortalVisibility, type Rect, type Relief, type SceneEase, type SceneId,
  type Size, type TossPlan, type TossPoint, type TossRows, type TossSound, type TrackName,
} from "@naturecare/ui";
import { Txt } from "../../../design/kit";
import { RowLayer } from "./RowLayer";
import { useJasmine, usePalette } from "../../../design/Theme";
import { EASE_IN_OUT, EASE_OUT, rubberClamp, springRelease } from "../../../design/motion";
import { watchScreenReader } from "../../../design/screenReader";
import { font, radius, space } from "../../../design/tokens";
// «PLUS»'s capitals and the arc they ride round the flower (the flight flies the same word).
import { WORD_ARC, WORD_CAP } from "./PortalFlight";
import { usePlusRelief } from "./usePlusRelief";
import { dragHintText } from "./hint";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";

import { JasmineIcon } from "../../../design/JasmineIcon";
import { homeRowShift, returnToDock, type JasmineDock } from "./jasmineDock";

// The mark's drawing (the flower, its side and shade, the «PLUS» word) only changes with the theme. Memoized, it is not
// drawn again when the portal itself re-renders, as when it steps aside for the cart's flight and comes back
// (performance review, 6 December 2026).
const FlowerShade = memo(FlowerShadeDrawing);
const FlowerSide = memo(FlowerSideDrawing);
const NatureCareFlower = memo(FlowerDrawing);
const PlusWord = memo(PlusWordDrawing);

const LOGO = PORTAL_FRAME.logo;
/** The mark's touch box: the flower is drawn smaller than a comfortable target, so the box keeps 56 dp round it. */
const TOUCH = 56;
/** The throw's overlays (flush, stars, vein, reaching leaf) mount this long before their first cue shows, and never
 * sooner than CUE_MIN after the release, so mounting them never lands on the launch frames. */
const CUE_LEAD = 350;
const CUE_MIN = 250;
/** The throw's first frames ease from where the flower and «PLUS» were drawn onto the plan over this long. */
const FIX_MS = 120;
const INSET = (TOUCH - LOGO) / 2;
const WORD_H = PORTAL_FRAME.word;
const WORD_W = PORTAL_FRAME.wordWidth;
const NEVER = ReduceMotion.Never;
const EASES: Record<SceneEase, Parameters<typeof withTiming>[1] extends infer C ? C extends { easing?: infer E } ? NonNullable<E> : never : never> = {
  out: EASE_OUT, inOut: EASE_IN_OUT, linear: Easing.linear,
  // Gravity: a jump decelerates to its peak and accelerates back down; `settle` lands with one small overshoot.
  rise: Easing.out(Easing.quad), fall: Easing.in(Easing.quad), settle: Easing.bezier(0.34, 1.4, 0.64, 1),
};
/** How far the word swings round with the flower's turn (degrees at the turn's widest), so it moves with a spin or a
 * flip and never goes round under it. */
const SWING = 26;
const HINT_W = 196;
const SHADOW_W = LOGO * 0.8;
const SHADOW_INK = "#0b1a10";
const TRACKS: readonly TrackName[] = ["x", "y", "rotate", "scaleX", "scaleY", "wr", "gy", "wx", "wy", "arm"];
/** The leaf the flower reaches out to fetch «PLUS» (the fetch scene): drawn ARM_W × ARM_H and stretched to the word. */
const ARM_W = 14;
const ARM_H = 100;
// A leaf, not a spike: wide in its middle, tapering to a point at the tip, a little fuller on one side, with its midrib.
const ARM_LEAF = "M7 0C13.6 22 13 64 7 100C1.6 70 0.4 28 7 0Z";
const ARM_RIB = "M7 6Q8.6 50 7 94";
/** How the word moves to a new seat round the head after a scene (ms). */
const SEAT_MS = 520;
/** Frames of complete stillness before the word's frame callback goes to sleep. */
const SLEEP_AFTER = 12;
/** How far her finger moves (dp) while a flower caught outside its area (at a jump's peak) eases back inside. */
const CATCH_UP = 48;
/** The smallest span (dp) the drag's rubber band measures against, so a thin area still gives a gentle pull. */
const RUBBER_MIN = 120;
/** A caught throw: «PLUS» flies back to the flower's head in this long (ms), from wherever it was lying or flying. */
const RECALL_MS = 360;
/** The anger mark (the four strokes of a vein) and the daze stars, in dp. */
const VEIN = 16;
const STAR = 12;
/** How strongly the red covers the leaves at the height of the anger (a little green still shows through its veins). */
const FLUSH = 0.9;
// The anger mark: four short strokes, each curving round the middle, as comics draw a throbbing vein.
const VEIN_PATHS = ["M6 1.5Q6.4 5.6 1.5 6", "M10 1.5Q9.6 5.6 14.5 6", "M1.5 10Q5.6 10.4 6 14.5", "M14.5 10Q10.4 10.4 10 14.5"];
// A small four-point star.
const STAR_PATH = "M4.5 0Q5.1 3.9 9 4.5Q5.1 5.1 4.5 9Q3.9 5.1 0 4.5Q3.9 3.9 4.5 0Z";
/** The gallery's throws (preview builds and the web journeys), toward the side with more room. */
const GALLERY_TOSS: Record<"soft" | "hard", TossPoint> = { soft: { x: 1300, y: -900 }, hard: { x: 3000, y: -1500 } };

/** The touch's own time (ms) when the platform gives one, so a busy JS thread never squeezes her moves together. */
function stampOf(e: GestureResponderEvent) {
  const t = e.nativeEvent.timestamp;
  return typeof t === "number" && t > 0 ? t : Date.now();
}

/** The leaf the flower reaches out with, in the flower's material (`relief`); `id` names its gradient, unique per drawing. */
function ArmLeaf({ id, relief }: { id: string; relief: Relief }) {
  return (
    <Svg width={ARM_W} height={ARM_H} viewBox={`0 0 ${ARM_W} ${ARM_H}`}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={relief.crest} />
          <Stop offset="0.55" stopColor={relief.body} />
          <Stop offset="1" stopColor={relief.edge} />
        </LinearGradient>
      </Defs>
      <Path d={ARM_LEAF} fill={`url(#${id})`} stroke={relief.side} strokeOpacity={0.5} strokeWidth={0.6} />
      <Path d={ARM_RIB} fill="none" stroke={relief.side} strokeOpacity={0.35} strokeWidth={0.8} />
    </Svg>
  );
}

/** The scenes played this app session (the process), so remounting never resets the rotation. Never stored. */
const sessionHistory: SceneId[] = [];
/** Scenes played this app session, for the leaf turn after every third one (the history above is capped). */
let scenesPlayed = 0;

/** Where «PLUS» is drawn now (its box in the area's coordinates and its lean), so the flight into Plus starts from it. */
export type PortalWord = Rect & { tilt: number };

export type PortalHandle = {
  /** Plays one scene now (the preview's scene gallery). */
  play(id: SceneId): void;
  /** Throws the flower from its place toward the side with more room (the preview's gallery and the web journeys). */
  toss(kind: "soft" | "hard"): void;
  /** The logo's rectangle at its kept place, in the area's coordinates (where Plus closes back to). */
  restRect(): Rect | null;
};
export type PlusPortalProps = {
  surface?: string;
  dock?: JasmineDock;
  seated?: boolean;
  blocked?: boolean;
  /** The area the mark floats in (between the top bar and the navigation bar). */
  area: Size | null;
  visibility: PortalVisibility;
  /** Hidden at once, without its exit (a flight to or from Plus is drawing the mark instead). */
  masked: boolean;
  personality: Personality;
  reduced: boolean;
  spot: PortalSpot;
  reserved: readonly Rect[];
  /** A real new event to announce once, with where its tap leads. */
  capsule: { key: string; label: string; onPress: () => void } | null;
  /** The first-time introduction, until answered. */
  intro: { onEnter: () => void; onLater: () => void } | null;
  /** The first drag shows its hint once («اسحبي لتغيير المكان»، و«أو ارميه» when a throw can happen: hint.ts). */
  dragHint: boolean;
  onDragHintShown: () => void;
  onOpen: (origin: Rect, word: PortalWord) => void;
  /** Keeps the dropped place; a rejection leaves the mark where it is and the parent says so. */
  onMove: (spot: PortalSpot, reset?: boolean) => void;
  onLift: () => void;
  besideInset?: number;
  onMoving?: (moving: boolean) => void;
  /** A moment of the throw to feel (an impact, a stamp, the catch of its word, a landing): a light haptic, governed by
   * the preference; `strong` for the hardest impact. */
  onBeat: (strong: boolean) => void;
  /** A sound of the throw on its frame (the release by its speed, each knock by its strength, the fall, the daze, the
   *  anger, the steps, the catch of its word and the way home), played with the app's UI sounds. */
  onSound?: (id: TossSound | "toss_throw", strength: number) => void;
  onMoveBy: (action: "left" | "right" | "reset") => void;
};

type Values = Record<TrackName, SharedValue<number>>;

export const PlusPortal = React.forwardRef<PortalHandle, PlusPortalProps>(function PlusPortal(props, ref) {
  const c = usePalette();
  const jasmine = useJasmine();
  const { area, visibility, masked, personality, reduced, spot } = props;
  const live = useRef(props);
  live.current = props;
  const bounds = area ? boundsOf(area) : null;
  if (bounds && props.dock) bounds.minY = Math.min(39, bounds.minY);
  const boundsRef = useRef<Bounds | null>(bounds);
  boundsRef.current = bounds;
  const dark = !isLight(c.surface);

  // The logo centre at its place (or under the finger while dragging) and the scene's offsets.
  const bx = useSharedValue(0);
  const by = useSharedValue(0);
  const sx = useSharedValue(0);
  const sy = useSharedValue(0);
  const sr = useSharedValue(0);
  const ssx = useSharedValue(1);
  const ssy = useSharedValue(1);
  const swr = useSharedValue(0);
  const sgy = useSharedValue(0);
  const swx = useSharedValue(0);
  const swy = useSharedValue(0);
  const sarm = useSharedValue(0);
  // One object for the life of the mark: the worklets below capture it, so a render never rebuilds their mappers.
  const v = useMemo(() => ({ x: sx, y: sy, rotate: sr, scaleX: ssx, scaleY: ssy, wr: swr, gy: sgy, wx: swx, wy: swy, arm: sarm }) satisfies Values,
    [sx, sy, sr, ssx, ssy, swr, sgy, swx, swy, sarm]);
  /** Where «PLUS» sits round the head (degrees toward the right; PLUS_SEATS): a new seat after each scene. */
  const seat = useSharedValue(0);
  const seatNow = useRef(0);
  const epoch = useRef(Date.now());
  const relief = usePlusRelief();
  /** The flower flushed with anger (a throw's story): the logo's relief in the appearance's warning red. */
  const angry = useMemo(() => flushRelief(c.danger), [c.danger]);
  // The word's spring (its centre, velocity and lean) and the logo's last height, for the push.
  const wx = useSharedValue(0);
  const wy = useSharedValue(0);
  const wvx = useSharedValue(0);
  const wvy = useSharedValue(0);
  const tilt = useSharedValue(0);
  const lastY = useSharedValue(0);
  /** 1: the word jumps to its place on the next frame (a placement at once, the way back from Plus). */
  const reset = useSharedValue(1);
  const lift = useSharedValue(0);
  const press = useSharedValue(0);
  const shown = useSharedValue(0);
  const turn = useSharedValue(0);
  /** 1 while a scene or a throw plays: the floor shadow exists only then (the hand shadow follows `lift`). */
  const airborne = useSharedValue(0);
  const snap = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { snap.set(reduced ? 1 : 0); }, [reduced, snap]);
  /** The word's frame callback: 1 while it runs, and the count of frames in a row with nothing moving. */
  const awake = useSharedValue(0);
  const calm = useSharedValue(0);
  // The throw (toss.ts): its rows, played by the word's frame callback from its first frame (`tossT0`), and where each
  // read got to. `tossTurn` is the flower's own turn from throws: a whole number of leaves at rest, so it is the same
  // picture, and the next throw spins on from it.
  const tossOn = useSharedValue(0);
  /** The number of the throw playing (its beats and its end name it, so a stopped throw sends nothing). */
  const tossId = useSharedValue(0);
  const tossT0 = useSharedValue(-1);
  const tossRows = useSharedValue<TossRows>(NO_TOSS_ROWS);
  // Where the flower and «PLUS» were drawn when the throw started, less the plan's first row (their first frames ease
  // from there onto the plan, so the word that kept moving while the plan was made never jumps back).
  const fixFx = useSharedValue(0);
  const fixFy = useSharedValue(0);
  const fixWx = useSharedValue(0);
  const fixWy = useSharedValue(0);
  const fixWr = useSharedValue(0);
  const fRow = useSharedValue(0);
  const wRow = useSharedValue(0);
  const cRow = useSharedValue(0);
  const bRow = useSharedValue(0);
  const sRow = useSharedValue(0);
  const tossTurn = useSharedValue(0);
  /** 1 while «PLUS» is off its spring: thrown, lying on the floor, or lifted back by the leaf. */
  const free = useSharedValue(0);
  const anger = useSharedValue(0);
  const daze = useSharedValue(0);
  const vein = useSharedValue(0);
  /** The throw's clock (ms), for the stars' orbit and the vein's throb. */
  const clock = useSharedValue(0);
  // A caught throw calls «PLUS» back: from where it was (and its turn) to its seat, over RECALL_MS from its first frame.
  const recalling = useSharedValue(0);
  const recallT0 = useSharedValue(-1);
  const recallX = useSharedValue(0);
  const recallY = useSharedValue(0);
  const recallTilt = useSharedValue(0);

  const phase = useRef<PortalPhase>("rest");
  const placed = useRef(false);
  const wasMasked = useRef(masked);
  const sceneToken = useRef(0);
  const timers = useRef<{ scene?: ReturnType<typeof setTimeout>; long?: ReturnType<typeof setTimeout>; settle?: ReturnType<typeof setTimeout>; fallback?: ReturnType<typeof setTimeout>;
    toss?: ReturnType<typeof setTimeout>; tossFade?: ReturnType<typeof setTimeout>; cues?: ReturnType<typeof setTimeout> }>({});
  // px, py: where her drag last put the flower (NaN before it moves), kept here because a write from this thread reaches
  // the UI thread a moment later, so reading the shared value back at the release may still give the move before.
  const grab = useRef({ id: "", x0: 0, y0: 0, bx: 0, by: 0, ox: 0, oy: 0, t: 0, lx: 0, ly: 0, speed: 0, hinted: false, px: NaN, py: NaN });
  /** Her finger's last moves while she drags (for the release velocity), and the velocity of the release that throws. */
  const trail = useRef<PointerSample[]>([]);
  const fling = useRef<TossPoint>({ x: 0, y: 0 });
  /** Where the flower itself was drawn over the same moves, and its velocity as she let go: past an edge it moves
   * slower than her finger (the rubber band), and the settling spring carries the flower's speed, not the finger's. */
  const carry = useRef<PointerSample[]>([]);
  const carried = useRef<TossPoint>({ x: 0, y: 0 });
  /** The throw playing now (its plan), and whether the overlays it needs (the angry flush, the vein, the stars) are on. */
  const tossPlan = useRef<TossPlan | null>(null);
  const [tossing, setTossing] = React.useState(false);
  const [held, setHeld] = React.useState(false);
  /** It is on its way to its place on another screen, by itself: it flies over that screen's rows, and a press there is
   * theirs, never the flower's. */
  const seatedOn = props.seated ? props.dock?.page : undefined;
  const [seenOn, setSeenOn] = React.useState(seatedOn);
  const [flying, setFlying] = React.useState(false);
  // Every move starts a new flight, a quick return to the screen it has just left too.
  if (seenOn !== seatedOn) { setSeenOn(seatedOn); setFlying(true); }
  const travelling = flying && !reduced && !!seatedOn && seatedOn !== "home";
  useEffect(() => {
    const timer = setTimeout(() => setFlying(false), 280);
    return () => clearTimeout(timer);
  }, [seatedOn]);
  const onMoving = props.onMoving;
  useEffect(() => {
    if (!onMoving) return;
    if (held || tossing) { onMoving(true); return; }
    const timer = setTimeout(() => onMoving(false), reduced ? 0 : 280);
    return () => clearTimeout(timer);
  }, [held, tossing, reduced, onMoving]);
  /** The throw's overlays are mounted (a while after the release, just before their first cue: `cueStart`). */
  const [cues, setCues] = React.useState(false);
  const appActive = useRef(AppState.currentState === "active");
  const screenReader = useRef(false);
  const [hinting, setHinting] = React.useState(false);
  /** Whether the hint on screen offers the throw (decided at the lift: `canThrow`). */
  const [hintToss, setHintToss] = React.useState(false);

  // Her kept place, or the nearest place out of a reserved zone when the area has one there (the products entry's taller
  // brand bar over a place she chose on another tab).
  const home = useCallback(() => (live.current.seated && live.current.dock ? live.current.dock.plus : boundsRef.current ? restingPoint(live.current.spot, boundsRef.current, live.current.reserved) : null), []);
  // Called from the UI thread during a throw (stable, so the frame callback captures them once).
  // Each throw has its own number: a beat or an end that arrives for a throw already caught or stopped (or once the mark
  // is gone) is dropped.
  const tossSeq = useRef(0);
  const mounted = useRef(true);
  const onBeatNow = useCallback((strong: boolean, id: number) => {
    if (mounted.current && id === tossSeq.current && phase.current === "tossed") live.current.onBeat(strong);
  }, []);
  const onSoundNow = useCallback((code: number, strength: number, id: number) => {
    const sound = TOSS_SOUNDS[code];
    if (sound && mounted.current && id === tossSeq.current && phase.current === "tossed") live.current.onSound?.(sound, strength);
  }, []);
  const tossDoneRef = useRef<(id: number) => void>(() => {});
  const tossDone = useCallback((id: number) => tossDoneRef.current(id), []);

  // ------------------------------------------------------------------------------------------------- the word
  // Every frame while something moves: the word's place above the logo (swung a little by the logo's turn), then one
  // spring step toward it. Once nothing has moved for a few frames the callback goes to sleep (no frames at rest); the
  // reaction below wakes it on the next movement.
  const step = useCallback((frame: FrameInfo) => {
    "worklet";
    // A throw playing: the flower, the word (while it is off its spring) and the cues come from its rows.
    const throwing = tossOn.get() === 1;
    if (throwing) {
      const plan = tossRows.get();
      if (tossT0.get() < 0) tossT0.set(frame.timestamp);
      const t = Math.min(frame.timestamp - tossT0.get(), plan.total);
      // Its first frames ease from where it was drawn when the throw started onto the plan (the share left: (1 − p)³).
      const fp = Math.min(1, t / FIX_MS);
      const fix = (1 - fp) * (1 - fp) * (1 - fp);
      const fo = [0, 0, 0, 0, 0];
      fRow.set(sampleRows(plan.f, FLOWER_STRIDE, t, fRow.get(), fo));
      const fy = fo[1] + fixFy.get() * fix;
      bx.set(fo[0] + fixFx.get() * fix); by.set(fy); tossTurn.set(fo[2]); v.scaleX.set(fo[3]); v.scaleY.set(fo[4]);
      const co = [0, 0, 0, 0, 0];
      cRow.set(sampleRows(plan.c, CUE_STRIDE, t, cRow.get(), co));
      v.arm.set(co[0]); anger.set(co[1]); daze.set(co[2]); vein.set(co[3]);
      // Its shadow lies on the floor through the story and rises to the kept place with the last hop.
      v.gy.set(co[4] - fy);
      clock.set(t);
      const wo = [0, 0, 0, 0];
      wRow.set(sampleRows(plan.w, WORD_STRIDE, t, wRow.get(), wo));
      free.set(wo[3] > 0.5 ? 1 : 0);
      if (wo[3] > 0.5) { wx.set(wo[0] + fixWx.get() * fix); wy.set(wo[1] + fixWy.get() * fix); tilt.set(wo[2] + fixWr.get() * fix - seat.get()); wvx.set(0); wvy.set(0); }
      // Its haptics on the frame they happen (impacts, stamps, the catch, the landings).
      let beat = bRow.get();
      while (beat * 2 < plan.b.length && plan.b[beat * 2] <= t) { scheduleOnRN(onBeatNow, plan.b[beat * 2 + 1] === 1, tossId.get()); beat++; }
      bRow.set(beat);
      let tick = sRow.get();
      while (tick * SOUND_STRIDE < plan.s.length && plan.s[tick * SOUND_STRIDE] <= t) {
        scheduleOnRN(onSoundNow, plan.s[tick * SOUND_STRIDE + 1], plan.s[tick * SOUND_STRIDE + 2], tossId.get());
        tick++;
      }
      sRow.set(tick);
      if (t >= plan.total) { tossOn.set(0); scheduleOnRN(tossDone, tossId.get()); }
    }
    const cx = bx.get() + v.x.get();
    const cy = by.get() + v.y.get() - lift.get() * 3;
    const swing = Math.sin((v.rotate.get() * Math.PI) / 180) * SWING;
    const anchor = wordAnchor(cx, cy - lift.get() * 4, swing + seat.get());
    // The fetch walks the word off its seat (wx, wy); every other scene leaves them at 0.
    const target = { x: anchor.x + v.wx.get(), y: anchor.y + v.wy.get() };
    const dt = frame.timeSincePreviousFrame == null ? 1 / 60 : frame.timeSincePreviousFrame / 1000;
    const logoVy = dt > 0 ? (cy - lastY.get()) / dt : 0;
    const moved = cy !== lastY.get();
    lastY.set(cy);
    let resting = !moved && !throwing;
    if (recalling.get() === 1) {
      // Caught mid-throw: «PLUS» flies back to its seat over the flower wherever she holds it, then rides its spring.
      if (recallT0.get() < 0) recallT0.set(frame.timestamp);
      const p = Math.min(1, (frame.timestamp - recallT0.get()) / RECALL_MS);
      const e = 1 - (1 - p) * (1 - p) * (1 - p);
      wx.set(recallX.get() + (target.x - recallX.get()) * e);
      wy.set(recallY.get() + (target.y - recallY.get()) * e - Math.sin(p * Math.PI) * 14);
      tilt.set(recallTilt.get() * (1 - e));
      wvx.set(0); wvy.set(0);
      if (p >= 1) recalling.set(0);
      resting = false;
    } else if (free.get() === 1) {
      // Off its spring (written above from the throw's rows).
      resting = false;
    } else if (snap.get() || reset.get()) {
      reset.set(0);
      if (wx.get() !== target.x || wy.get() !== target.y) { wx.set(target.x); wy.set(target.y); resting = false; }
      if (wvx.get() !== 0) wvx.set(0);
      if (wvy.get() !== 0) wvy.set(0);
      if (tilt.get() !== 0) tilt.set(0);
    } else {
      // What is drawn: squash and stretch pin the flower's base, so a stretched flower's top reaches higher (logoStyle).
      const drawnY = cy + LOGO * (1 - v.scaleY.get());
      const f = followStep({ x: wx.get(), y: wy.get(), vx: wvx.get(), vy: wvy.get() }, target, { x: cx, y: drawnY, vy: logoVy }, dt);
      if (f.x !== wx.get()) { wx.set(f.x); resting = false; }
      if (f.y !== wy.get()) { wy.set(f.y); resting = false; }
      if (f.vx !== wvx.get()) wvx.set(f.vx);
      if (f.vy !== wvy.get()) wvy.set(f.vy);
      const lean = tiltOf(f.x - target.x);
      if (lean !== tilt.get()) { tilt.set(lean); resting = false; }
      if (f.vx !== 0 || f.vy !== 0) resting = false;
    }
    calm.set(resting ? calm.get() + 1 : 0);
    if (calm.get() >= SLEEP_AFTER && awake.get()) {
      awake.set(0);
      scheduleOnRN(sleepWord);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const follower = useFrameCallback(step, false);
  const visibleNow = useRef(false);
  /** Starts the word's frames (when the mark is on screen and the app in front). */
  const wakeWord = useCallback(() => {
    if (!visibleNow.current || !appActive.current) return;
    awake.set(1);
    calm.set(0);
    follower.setActive(true);
  }, [awake, calm, follower]);
  /** Stops them, unless something moved again in the meantime. */
  function sleepWord() {
    if (!awake.get()) follower.setActive(false);
  }
  // Any movement of the logo (a scene, a drag, a lift, a placement) wakes the word: one call when it was asleep.
  useAnimatedReaction(
    () => bx.get() + by.get() * 3 + v.x.get() * 5 + v.y.get() * 7 + v.rotate.get() * 11 + v.scaleY.get() * 13 + lift.get() * 17 + reset.get() * 19
      + seat.get() * 23 + v.wx.get() * 29 + v.wy.get() * 31 + tossOn.get() * 37 + recalling.get() * 41,
    (now, before) => {
      if (before === null || now === before || awake.get() || shown.get() === 0) return;
      awake.set(1);
      calm.set(0);
      scheduleOnRN(wakeWord);
    },
  );

  // ------------------------------------------------------------------------------------------------- the machine
  // The artwork shrinks only at the small seats. The original throw,
  // independent word, rotation, catch and drop coordinates stay full size.
  const compact = props.dock ? !!props.seated && props.dock.page !== "home"
    : !jasmine && (props.surface === "orders" || props.surface === "account");
  const focus = useSharedValue(compact ? 1 : 0);
  const seatX = useSharedValue(0), seatY = useSharedValue(0);
  const destination = home();
  const targetX = destination?.x, targetY = destination?.y;
  const quiet = reduced || personality === "still";
  useLayoutEffect(() => {
    if (compact && targetX !== undefined && targetY !== undefined) { seatX.set(targetX); seatY.set(targetY); }
    const end = compact ? 1 : 0;
    focus.set(quiet || !placed.current || shown.get() < .01 ? end :
      withTiming(end, {duration:jasmine ? 218 : 178, easing:EASE_IN_OUT, reduceMotion:ReduceMotion.System}));
  },[targetX,targetY,quiet,compact,focus,jasmine,seatX,seatY,shown]);
  const blend = useDerivedValue(() => {
    const weight = focus.get();
    if (!weight) return 0;
    const smooth = (v:number) => v <= 0 ? 0 : v >= 1 ? 1 : v*v*(3-2*v);
    const d = Math.hypot(bx.get()-seatX.get(), by.get()-seatY.get());
    const range = 1-smooth((d-1)/(jasmine ? 52 : 45));
    const flight = tossOn.get() ? smooth(Math.min(clock.get(),tossRows.get().total-clock.get())/136) : 0;
    return weight*range*(1-flight);
  });
  const compactWord = useDerivedValue(() => {
    const k=blend.get(), x=bx.get()+v.x.get(), y=by.get()+v.y.get()-3*lift.get();
    const angle=tilt.get()+v.wr.get()+seat.get();
    return { x:wx.get()*(1-k)+k*(x+Math.max(-1,Math.min(1,v.wx.get()*.24))),
      y:wy.get()*(1-k)+k*(y-20.35+.15*v.wy.get()),angle:angle*(1-k)+k*3*Math.tanh(angle/5),scale:1-(1-32/WORD_W)*k };
  });
  function flowerBox(x:number,y:number) {
    const size=LOGO-12*blend.get();
    return {x:x-size/2,y:y-size/2,width:size,height:size};
  }

  const dispatch = useCallback((event: PortalEvent): PortalEffect[] => {
    const step = portalStep(phase.current, event);
    // Correlate UIAutomator misses with the actual responder on the isolated Android fixture.
    if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android" &&
        (event.type === "pressIn" || event.type === "release" || event.type === "cancel" || event.type === "opened")) {
      console.info("[portal-logo]", event.type, phase.current, step.phase, step.effects.join(","));
    }
    phase.current = step.phase;
    return step.effects;
  }, []);

  const clearTimer = (name: keyof typeof timers.current) => {
    const id = timers.current[name];
    if (id) clearTimeout(id);
    timers.current[name] = undefined;
  };

  /** All scene values back to rest: at once (hidden, the app left), or quickly from where they are (a quiet moment).
   * `fold` (her touch mid-scene): the scene's offset becomes part of the place, so the flower stays under her finger.
   * The values move in one step on the UI thread, so no frame runs between stopping a curve and reading where it was. */
  const restScene = useCallback((instant: boolean, fold = false) => {
    sceneToken.current += 1;
    clearTimer("fallback");
    scheduleOnUI(() => {
      "worklet";
      for (const name of TRACKS) cancelAnimation(v[name]);
      if (fold) {
        bx.set(bx.get() + v.x.get());
        by.set(by.get() + v.y.get());
        v.x.set(0);
        v.y.set(0);
      }
      v.rotate.set(((v.rotate.get() % 360) + 540) % 360 - 180);
      for (const name of TRACKS) {
        v[name].set(instant ? PORTAL_REST[name] : withTiming(PORTAL_REST[name], { duration: fold ? 140 : 220, easing: EASE_OUT, reduceMotion: NEVER }));
      }
      airborne.set(instant ? 0 : withTiming(0, { duration: 160, easing: EASE_OUT, reduceMotion: NEVER }));
    });
    if (phase.current === "scene") dispatch({ type: "sceneEnd" });
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The idle leaf turn to a whole number of leaves now (reduced motion or «ثابتة» switched on mid-turn). */
  const stopTurn = useCallback(() => {
    cancelAnimation(turn);
    turn.set((Math.round(turn.get() / 45) * 45) % 360);
  }, [turn]);

  /** Back to the kept place after a scene was folded in, a press let go or a drag cancelled. */
  const goHome = useCallback((ms = 260) => {
    const target = home();
    if (!target) return;
    const config = { duration: ms, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System };
    bx.set(withTiming(target.x, config));
    by.set(withTiming(target.y, config));
  }, [home, bx, by]);

  /** The mark at its kept place now, the word above it, nothing in flight. */
  const placeNow = useCallback(() => {
    const at = home();
    if (!at) return;
    cancelAnimation(bx); cancelAnimation(by);
    bx.set(at.x); by.set(at.y);
    reset.set(1);
  }, [home, bx, by, reset]);

  // ---------------------------------------------------------------------------------------------------- throws
  /** Whether a fast release may throw now: never with reduced motion, «ثابتة» or TalkBack, nor away from the app. */
  const canThrow = () => {
    const p = live.current;
    return !p.reduced && p.personality !== "still" && !screenReader.current && appActive.current && p.visibility !== "hidden" && !p.masked
      && !!p.area && !!boundsRef.current;
  };

  /** Plans the throw from where the flower and «PLUS» are drawn now (the flower from where her drag left it, `from`) and
   * plays it on the UI thread. */
  const startToss = useCallback((velocity: TossPoint, from?: TossPoint) => {
    const area = live.current.area;
    const at = home();
    if (!area || !at) { dispatch({ type: "tossEnd" }); return; }
    sceneToken.current += 1;
    clearTimer("fallback"); clearTimer("scene"); clearTimer("settle"); clearTimer("long"); clearTimer("toss"); clearTimer("tossFade"); clearTimer("cues");
    const id = ++tossSeq.current;
    const plan = planToss({
      world: area,
      flower: { x: from ? from.x : bx.get() + v.x.get(), y: from ? from.y : by.get() + v.y.get(), r: tossTurn.get() + v.rotate.get() },
      word: { x: wx.get(), y: wy.get(), vx: wvx.get(), vy: wvy.get(), r: tilt.get() + v.wr.get() + seat.get() },
      velocity, home: at, seat: seatNow.current, wordRadius: WORD_ARC,
    });
    tossPlan.current = plan;
    const rows = typedRows(plan);
    // The release: a whoosh as hard as the throw (from the least throw to the fastest the plan allows).
    live.current.onSound?.("toss_throw", 0.3 + 0.7 * Math.max(0, Math.min(1, (Math.hypot(velocity.x, velocity.y) - TOSS.minSpeed) / (TOSS.maxSpeed - TOSS.minSpeed))));
    setTossing(true);
    timers.current.cues = setTimeout(() => { if (mounted.current && tossSeq.current === id) setCues(true); }, Math.max(CUE_MIN, cueStart(plan.cues) - CUE_LEAD));
    scheduleOnUI(() => {
      "worklet";
      for (const name of TRACKS) cancelAnimation(v[name]);
      cancelAnimation(bx); cancelAnimation(by); cancelAnimation(tossTurn);
      fixFx.set(bx.get() + v.x.get() - rows.f[1]); fixFy.set(by.get() + v.y.get() - rows.f[2]);
      fixWx.set(wx.get() - rows.w[1]); fixWy.set(wy.get() - rows.w[2]);
      fixWr.set(tilt.get() + v.wr.get() + seat.get() - rows.w[3]);
      // Its first row is where it is drawn now: the scene's offsets fold into the throw.
      v.x.set(0); v.y.set(0); v.rotate.set(0); v.wr.set(0); v.wx.set(0); v.wy.set(0);
      tossRows.set(rows);
      tossId.set(id);
      fRow.set(0); wRow.set(0); cRow.set(0); bRow.set(0); sRow.set(0);
      recalling.set(0);
      free.set(1);
      tossT0.set(-1);
      tossOn.set(1);
      airborne.set(withTiming(1, { duration: 120, easing: EASE_OUT, reduceMotion: NEVER }));
    });
    wakeWord();
    // The UI thread ends it on its last frame; this covers a lost callback.
    timers.current.toss = setTimeout(() => { tossOn.set(0); tossDoneRef.current(id); }, plan.total + 1000);
  }, [dispatch, home, wakeWord]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The throw stops where it is: the flower's turn folds into whole leaves (the rest eases out unless `instant`), its
   * squash and the cues ease away, and «PLUS» flies back to its head (or is put there at once). */
  const haltToss = useCallback((instant: boolean) => {
    clearTimer("toss"); clearTimer("tossFade"); clearTimer("cues");
    tossSeq.current += 1;
    tossPlan.current = null;
    // The flush, the stars and the vein fade out before they go (at once when it is put home at once).
    if (instant) { setTossing(false); setCues(false); }
    else timers.current.tossFade = setTimeout(() => { setTossing(false); setCues(false); }, 240);
    scheduleOnUI(() => {
      "worklet";
      tossOn.set(0);
      const turnNow = tossTurn.get();
      const whole = Math.round(turnNow / 45) * 45;
      tossTurn.set(((whole % 360) + 360) % 360);
      const fade = (to: number, ms: number) => (instant ? to : withTiming(to, { duration: ms, easing: EASE_OUT, reduceMotion: NEVER }));
      v.rotate.set(turnNow - whole);
      v.rotate.set(fade(0, 160));
      // The floor shadow fades where it lies (airborne, 200 ms), and only then does its ground come back under the flower.
      v.scaleX.set(fade(1, 140)); v.scaleY.set(fade(1, 140)); v.gy.set(instant ? 0 : withDelay(200, withTiming(0, { duration: 0, reduceMotion: NEVER })));
      v.arm.set(fade(0, 160)); anger.set(fade(0, 200)); daze.set(fade(0, 160)); vein.set(fade(0, 160));
      // Its floor shadow goes (held, the lift draws its own).
      airborne.set(fade(0, 200));
      if (free.get() === 1 && !instant) {
        // Back to its seat the short way, however many turns it took in the air.
        const turned = tilt.get();
        recallX.set(wx.get()); recallY.set(wy.get()); recallTilt.set((((turned % 360) + 540) % 360) - 180);
        recallT0.set(-1);
        recalling.set(1);
      } else recalling.set(0);
      free.set(0);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Stops a throw at once and puts the mark back at its kept place (hidden, the app left, the area changed). */
  const stopToss = useCallback(() => {
    if (phase.current !== "tossed") return;
    haltToss(true);
    dispatch({ type: "tossEnd" });
    airborne.set(0);
    placeNow();
  }, [dispatch, haltToss, placeNow, airborne]);

  // Its last frame: exact at its kept place, upright on a whole leaf, «PLUS» on its spring, then back to its life.
  tossDoneRef.current = (id: number) => {
    if (!mounted.current || id !== tossSeq.current) return;
    clearTimer("toss"); clearTimer("cues");
    const plan = tossPlan.current;
    if (phase.current !== "tossed" || !plan) return;
    tossPlan.current = null;
    dispatch({ type: "tossEnd" });
    setTossing(false); setCues(false);
    const upright = ((plan.upright % 360) + 360) % 360;
    scheduleOnUI(() => {
      "worklet";
      tossTurn.set(upright);
      v.scaleX.set(1); v.scaleY.set(1); v.gy.set(0); v.arm.set(0);
      anger.set(0); daze.set(0); vein.set(0); free.set(0);
      airborne.set(withTiming(0, { duration: 200, easing: EASE_OUT, reduceMotion: NEVER }));
    });
    // The kept place may have changed while it was away (the side buttons): it goes there from where it landed.
    const at = home();
    if (at && Math.hypot(at.x - bx.get(), at.y - by.get()) > 0.5) goHome(260);
    // A throw may land just before the old ten-second tick. Start a fresh
    // interval at landing so an idle scene never interrupts the word settling.
    if (live.current.dock) epoch.current = Date.now();
    schedule(false);
  };

  // --------------------------------------------------------------------------------------------------- scenes
  const canPlay = () => {
    const p = live.current;
    return p.visibility === "shown" && !p.masked && p.personality !== "still" && !p.reduced && appActive.current && !screenReader.current && (!p.capsule || !!p.dock) && !p.blocked && !p.intro
      && !!boundsRef.current;
  };

  const endScene = useCallback((token: number) => {
    if (token !== sceneToken.current) return;
    clearTimer("fallback");
    for (const name of TRACKS) { cancelAnimation(v[name]); v[name].set(PORTAL_REST[name]); }
    airborne.set(withTiming(0, { duration: 200, easing: EASE_OUT, reduceMotion: NEVER }));
    dispatch({ type: "sceneEnd" });
    // Every third scene, once it has landed, the flower turns on by one leaf: eight leaves, so 45° ends on the same picture.
    // It never snaps back (the traced leaves are a hair off a perfect eighth): a full turn wraps to 0, which is exact.
    if (scenesPlayed % 3 === 0 && !live.current.reduced && live.current.personality !== "still") {
      const next = turn.get() + 45;
      turn.set(withTiming(next, { duration: 900, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }, (finished) => {
        "worklet";
        if (finished && next >= 360) turn.set(next - 360);
      }));
    }
    // «PLUS» moves to another seat round the head (over it, or over its right at 35° or 50°), sliding round the rim.
    if (!live.current.reduced && live.current.personality !== "still") {
      seatNow.current = nextSeat(seatNow.current, Math.random);
      seat.set(withTiming(seatNow.current, { duration: SEAT_MS, easing: EASE_IN_OUT, reduceMotion: ReduceMotion.System }));
    }
    schedule(false);
  }, [dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  const roomAt = (at: { x: number; y: number }, limitsNow: Bounds) => live.current.dock && at.y < 78
    ? {up:96,dir:1 as const,roll:24,tour:{dx:53,dy:-52}}
    : sceneRoom(at, limitsNow, live.current.reserved, Math.random);

  const playScene = useCallback((id: SceneId) => {
    const limitsNow = boundsRef.current;
    const at = home();
    if (!limitsNow || !at || phase.current !== "rest") return;
    const scene = buildScene(id, roomAt(at, limitsNow), Math.random() < 0.5 ? 1 : -1);
    if (live.current.dock && at.y < 78) {
      for (const step of scene.tracks.y ?? []) step.to = live.current.capsule ? Math.min(5,Math.abs(step.to)) : step.to < 0 ? -step.to : step.to * 0.56;
      for (const step of scene.tracks.x ?? []) step.to *= 0.74;
      for (const step of scene.tracks.gy ?? []) step.to *= -1;
    }
    if(!scene.tracks.wr && scene.total>500){
      const sign=Math.sign(scene.tracks.rotate?.[0]?.to||scene.tracks.x?.[0]?.to||1);
      const amp=(jasmine?4.7:6.8)*sign;
      const wait=Math.round(scene.total*.14),snap=Math.round(scene.total*.25),swing=Math.round(scene.total*.28);
      scene.tracks.wr=[{ms:wait,to:0,ease:"linear"},{ms:snap,to:-amp,ease:"inOut"},
        {ms:swing,to:amp*.62,ease:"inOut"},{ms:scene.total-wait-snap-swing,to:0,ease:"settle"}];
    }
    if (compact) {
      const limits = { x:1.55, y:1.15, wx:2.35, wy:1.55, gy:1.2, wr:5.1, scaleX:.039, scaleY:.039 };
      for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
        const track=scene.tracks[key];
        if (!track) continue;
        const base=key.startsWith("scale") ? 1 : 0;
        const max=Math.max(limits[key],...track.map(frame=>Math.abs(frame.to-base)));
        for (const frame of track) frame.to=base+(frame.to-base)*limits[key]/max;
      }
    }
    const token = ++sceneToken.current;
    dispatch({ type: "sceneStart" });
    sessionHistory.push(id);
    if (sessionHistory.length > 12) sessionHistory.shift();
    scenesPlayed += 1;
    const tracks = Object.entries(scene.tracks) as [TrackName, { to: number; ms: number; ease: SceneEase }[]][];
    // Started on the UI thread, in turn after a scene stopped just before it (restScene): set from here, a scene asked
    // for while another played was cancelled by that stop a frame later on the web, and the flower never moved.
    scheduleOnUI(() => {
      "worklet";
      airborne.set(withTiming(1, { duration: 120, easing: EASE_OUT, reduceMotion: NEVER }));
      let ender = true;
      for (const [name, segments] of tracks) {
        const steps = segments.map((segment, index) => {
          const last = ender && index === segments.length - 1;
          return withTiming(segment.to, { duration: segment.ms, easing: EASES[segment.ease], reduceMotion: NEVER }, last ? (finished) => {
            "worklet";
            if (finished) scheduleOnRN(endScene, token);
          } : undefined);
        });
        ender = false;
        v[name].set(steps.length === 1 ? steps[0] : withSequence(...steps));
      }
    });
    // The UI thread's callback ends the scene; this covers a lost callback.
    timers.current.fallback = setTimeout(() => endScene(token), scene.total + 500);
  }, [dispatch, endScene, home, compact, jasmine]); // eslint-disable-line react-hooks/exhaustive-deps

  const schedule = useCallback((first: boolean) => {
    clearTimer("scene");
    if (!canPlay()) return;
    const untilNext = 10000 - ((Date.now() - epoch.current) % 10000);
    const gap = live.current.dock ? (untilNext < 80 ? 10000 : untilNext) : sceneGap(live.current.personality, Math.random, first);
    if (gap === null) return;
    timers.current.scene = setTimeout(function waitForRest() {
      if (!canPlay() || phase.current !== "rest") { schedule(false); return; }
      // Keep the pending random scene. Only its start waits for the row to
      // stop scrolling. A throw, a catch or a scene in flight is independent.
      if (live.current.seated && live.current.dock?.flow?.following?.()) {
        timers.current.scene = setTimeout(waitForRest, 400);
        return;
      }
      const at = home();
      const limitsNow = boundsRef.current;
      if (!at || !limitsNow) return;
      const next = pickScene({ personality: live.current.personality, history: sessionHistory, room: roomAt(at, limitsNow), random: Math.random });
      if (next) playScene(next);
      else schedule(false);
    }, gap);
  }, [home, playScene]);

  useImperativeHandle(ref, () => ({
    play(id) {
      if (phase.current === "scene") restScene(true);
      if (phase.current === "rest") playScene(id);
    },
    toss(kind) {
      if (!canThrow() || (phase.current !== "rest" && phase.current !== "scene")) return;
      const at = { x: bx.get() + v.x.get() };
      const dir = at.x < (live.current.area?.width ?? 0) / 2 ? 1 : -1;
      const effects = dispatch({ type: "throw" });
      if (effects.includes("toss")) startToss({ x: GALLERY_TOSS[kind].x * dir, y: GALLERY_TOSS[kind].y });
    },
    // (A scene always starts from the kept place: playScene reads it, never a folded one.)
    restRect() {
      const at = home();
      return at ? flowerBox(at.x,at.y) : null;
    },
  }), [home, playScene, restScene, startToss, dispatch]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------------------------------- place and presence
  // The kept place, fitted to the area: at once the first time, while hidden and before it has appeared (so it never
  // slides in from the default place to hers), with a short move otherwise (a rotation, the side buttons). Never while
  // she holds it.
  const boundsKey = bounds ? `${bounds.minX},${bounds.maxX},${bounds.minY},${bounds.maxY}` : "";
  const lastBounds = useRef(boundsKey);
  const lastSeat = useRef(props.seated ? props.dock : undefined);
  useLayoutEffect(() => {
    if (!bounds) return;
    // A throw is planned for this area: a new area (a rotation) stops it at home; a new kept place waits for its end.
    const areaChanged = lastBounds.current !== boundsKey;
    lastBounds.current = boundsKey;
    const currentDock = props.seated ? props.dock : undefined;
    const shift = homeRowShift(lastSeat.current, currentDock);
    lastSeat.current = currentDock;
    // The row may re-pin just before or after pressIn. Preserve the in-flight
    // displacement until the responder folds it in, and keep the word's speed.
    if (shift && !areaChanged && placed.current && !masked && visibility !== "hidden" &&
        (phase.current === "scene" || phase.current === "pressed")) {
      const rebase = () => {
        "worklet";
        by.set(by.get() + shift);
        wy.set(wy.get() + shift);
        lastY.set(lastY.get() + shift);
      };
      if (Platform.OS === "web") rebase();
      else scheduleOnUI(rebase);
      return;
    }
    if (phase.current === "tossed") { if (areaChanged) { stopToss(); schedule(false); } return; }
    if (phase.current === "pressed" || phase.current === "armed" || phase.current === "caught" || phase.current === "dragging") return;
    if (!placed.current || visibility === "hidden" || masked || shown.get() < 0.01) {
      placed.current = true;
      placeNow();
      return;
    }
    if (phase.current === "scene") { restScene(false); schedule(false); }
    // On home it moves with the page under it: the word is placed with it, or the flower passes the word in one frame and
    // holds it below, over «بلاس».
    if (props.seated && props.dock?.page === "home") { placeNow(); return; }
    goHome(reduced ? 0 : 260);
  }, [props.dock, props.seated, spot.fx, spot.fy, bounds?.minX, bounds?.maxX, bounds?.minY, bounds?.maxY, props.reserved]); // eslint-disable-line react-hooks/exhaustive-deps

  // A layout effect: the mask set for a flight (and cleared at its landing) reaches the mark before the frame that shows
  // the flight, so there is never a frame with no mark, and the flight's first frame covers the mark exactly.
  useLayoutEffect(() => {
    const hidden = visibility === "hidden" || masked || !bounds;
    const unmasked = wasMasked.current && !masked;
    wasMasked.current = masked;
    visibleNow.current = !hidden;
    if (hidden) {
      cancelAnimation(shown);
      shown.set(masked || reduced ? 0 : withTiming(0, { duration: 120, easing: EASE_OUT }));
      clearTimer("scene");
      clearTimer("long");
      stopToss();
      if (phase.current === "dragging" || phase.current === "armed" || phase.current === "caught" || phase.current === "pressed") cancelGesture();
      restScene(true);
      placeNow();
      awake.set(0);
      follower.setActive(false);
      return;
    }
    wakeWord();
    // Back from Plus the flight has drawn the mark onto its place: it is simply there (no fade from nothing).
    if (unmasked) { placeNow(); cancelAnimation(shown); shown.set(1); }
    else shown.set(reduced ? 1 : withTiming(1, { duration: 200, easing: EASE_OUT }));
    // «ثابتة» or reduced motion switched on while a scene or a throw plays: it stops now (and the leaf turn with it).
    if (personality === "still" || reduced) {
      stopTurn();
      if (phase.current === "scene") restScene(reduced);
      stopToss();
    }
    if (visibility === "quiet") {
      clearTimer("scene");
      if (phase.current === "scene") restScene(false);
      return;
    }
    schedule(!sessionHistory.length);
    return () => clearTimer("scene");
  }, [visibility, masked, !bounds, personality, reduced, !!props.capsule, !!props.intro, !!props.dock, props.blocked]); // eslint-disable-line react-hooks/exhaustive-deps

  // TalkBack on: no scenes (its focus box would sit on a moving button); off again, they come back. (The web build, for
  // the browser journeys only, always answers "on", so it is not asked there.)
  useEffect(() => {
    return watchScreenReader((on: boolean) => {
      screenReader.current = on;
      if (on) { clearTimer("scene"); if (phase.current === "scene") restScene(true); stopTurn(); stopToss(); }
      else schedule(false);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      appActive.current = state === "active";
      if (state === "active") { wakeWord(); schedule(false); return; }
      // Leaving the app: stop at once, never replay missed scenes on return, never keep a half-made drag, and no frames
      // while it is away.
      clearTimer("scene");
      if (phase.current === "dragging" || phase.current === "armed" || phase.current === "caught" || phase.current === "pressed") cancelGesture();
      stopToss();
      restScene(true);
      stopTurn();
      awake.set(0);
      follower.setActive(false);
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    mounted.current = false;
    for (const name of Object.keys(timers.current) as (keyof typeof timers.current)[]) clearTimer(name);
    follower.setActive(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ----------------------------------------------------------------------------------------------------- touch
  function liftUp() {
    if (live.current.reduced) lift.set(1);
    else lift.set(withTiming(1, { duration: PORTAL_MOTION.lift, easing: EASE_OUT, reduceMotion: NEVER }));
    setHeld(true);
    live.current.onLift();
    // The hint shows now; it is remembered on the drop, so nothing renders the whole shell while she holds the mark.
    if (live.current.dragHint) { setHintToss(canThrow()); setHinting(true); grab.current.hinted = true; }
  }

  function putDown(ms = 200) {
    setHeld(false);
    lift.set(live.current.reduced ? 0 : withTiming(0, { duration: ms, easing: EASE_OUT, reduceMotion: NEVER }));
    press.set(withTiming(0, { duration: 140, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    setHinting(false);
    if (grab.current.hinted) { grab.current.hinted = false; live.current.onDragHintShown(); }
  }

  function apply(effects: PortalEffect[]) {
    for (const effect of effects) {
      if (effect === "stopScene") restScene(false, true);
      if (effect === "lift") liftUp();
      if (effect === "drop") { putDown(); goHome(260); finishSettle(280); }
      if (effect === "open") {
        putDown(120);
        // Plus opens from where the flower and the word are now (mid-scene too). The mark stays exactly there until the
        // flight covers it (masked), and only then goes back to its kept place for the way back.
        const origin = flowerBox(bx.get()+v.x.get(),by.get()+v.y.get());
        live.current.onOpen(origin, wordNow());
        dispatch({ type: "opened" });
      }
      if (effect === "commit") commitDrop();
      if (effect === "revert") { putDown(); goHome(260); finishSettle(280); }
      if (effect === "toss") { putDown(160); startToss(fling.current, dragged() ?? undefined); }
      if (effect === "catch") haltToss(false);
    }
  }

  function wordNow(): PortalWord {
    const w=compactWord.get(),width=WORD_W*w.scale,height=WORD_H*w.scale;
    return {x:w.x-width/2,y:w.y-height/2,width,height,tilt:w.angle};
  }

  /** Where her drag last put the flower, if it moved. */
  function dragged(): TossPoint | null {
    const g = grab.current;
    return Number.isFinite(g.px) ? { x: g.px, y: g.py } : null;
  }

  function commitDrop() {
    const limitsNow = boundsRef.current;
    if (!limitsNow) return;
    const dropped = dragged() ?? { x: bx.get(), y: by.get() };
    const dock = live.current.dock;
    const reset = dock && returnToDock(dropped,dock);
    const target = reset ? dock.plus : nearestFree(dock ? {...dropped, y:Math.max(105,dropped.y)} : dropped, limitsNow, live.current.reserved);
    const moved = Math.hypot(target.x - dropped.x, target.y - dropped.y) > 0.5;
    // No throw: the flower stays where she let go (a short move only out of a reserved zone); the word does the settling.
    if (moved) {
      // Her finger let go: a critically damped spring that carries the flower's own speed as it left her hand (px/s from
      // its drawn places → px/ms; past an edge that is the rubber band's slower speed, not her finger's), so a mark
      // pulled past the edge keeps going the way it went for a moment and settles back from where it is, never from a
      // fresh start and never with a jump.
      if (live.current.reduced) { bx.set(target.x); by.set(target.y); }
      else {
        bx.set(withSpring(target.x, springRelease(carried.current.x / 1000, { duration: 220, flick: false })));
        by.set(withSpring(target.y, springRelease(carried.current.y / 1000, { duration: 220, flick: false })));
      }
    }
    putDown(220);
    live.current.onMove(spotOf(target, limitsNow), reset);
    finishSettle(live.current.reduced ? 0 : settleMs(grab.current.speed));
  }

  function finishSettle(ms: number) {
    if (live.current.dock) epoch.current = Date.now();
    clearTimer("settle");
    timers.current.settle = setTimeout(() => { dispatch({ type: "settled" }); schedule(false); }, ms);
  }

  function cancelGesture() {
    clearTimer("long");
    apply(dispatch({ type: "cancel" }));
  }

  const onGrant = (e: GestureResponderEvent) => {
    clearTimer("scene");
    clearTimer("settle");
    if (phase.current === "settling") { cancelAnimation(bx); cancelAnimation(by); }
    const caught = phase.current === "tossed";
    const { pageX, pageY, identifier } = e.nativeEvent;
    // (Set before the effects: a catch lifts it at once, and the lift remembers whether it showed the hint.)
    grab.current = { id: String(identifier), x0: pageX, y0: pageY, bx: bx.get(), by: by.get(), ox: 0, oy: 0, t: Date.now(), lx: pageX, ly: pageY, speed: 0, hinted: false, px: NaN, py: NaN };
    trail.current = [];
    carry.current = [];
    carried.current = { x: 0, y: 0 };
    const effects = dispatch({ type: "pressIn" });
    apply(effects);
    if (phase.current !== "pressed" && !(caught && phase.current === "caught")) return;
    press.set(withTiming(1, { duration: PORTAL_MOTION.press, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
    clearTimer("long");
    // A caught throw is held already; only a press from rest waits for the long press.
    if (!caught) timers.current.long = setTimeout(() => apply(dispatch({ type: "longPress" })), PORTAL_MOTION.longPress);
  };

  const onMove = (e: GestureResponderEvent) => {
    const g = grab.current;
    // Only the finger that took it moves it (a second finger on the screen never makes it jump).
    const touch = e.nativeEvent.touches?.find((t) => String(t.identifier) === g.id)
      ?? (String(e.nativeEvent.identifier) === g.id ? e.nativeEvent : null);
    if (!touch) return;
    const { pageX, pageY } = touch;
    const distance = Math.hypot(pageX - g.x0, pageY - g.y0);
    if (phase.current === "pressed" || phase.current === "armed" || phase.current === "caught") {
      const effects = dispatch({ type: "move", distance });
      if ((phase.current as PortalPhase) !== "dragging") { if (effects.length) { clearTimer("long"); apply(effects); } return; }
      // The drag starts from where she held it: the place the scene stopped at, never the centre under her finger. Caught
      // outside its area (at a jump's peak), it stays under her finger and eases back inside over the first few dp.
      g.bx = bx.get(); g.by = by.get();
      if (boundsRef.current) {
        const inside = clampPoint({ x: g.bx, y: g.by }, boundsRef.current);
        g.ox = g.bx - inside.x; g.oy = g.by - inside.y;
      }
      g.x0 = pageX; g.y0 = pageY;
    }
    if (phase.current !== "dragging" || !boundsRef.current) return;
    trail.current.push({ t: stampOf(e), x: pageX, y: pageY });
    if (trail.current.length > 16) trail.current.shift();
    const now = Date.now();
    const dt = Math.max(1, now - g.t);
    g.speed = g.speed * 0.6 + (Math.hypot(pageX - g.lx, pageY - g.ly) / dt) * 1000 * 0.4;
    g.t = now; g.lx = pageX; g.ly = pageY;
    const travelled = Math.hypot(pageX - g.x0, pageY - g.y0);
    const outside = Math.max(0, 1 - travelled / CATCH_UP);
    // Past an edge of its area the mark follows her finger with resistance (a rubber band), never a dead stop; letting
    // go brings it back inside (commitDrop's nearestFree). The resistance is measured against the area's span.
    const b = boundsRef.current;
    const rawX = g.bx - g.ox + pageX - g.x0, rawY = g.by - g.oy + pageY - g.y0;
    const next = { x: rubberClamp(rawX, b.minX, b.maxX, Math.max(RUBBER_MIN, b.maxX - b.minX)), y: rubberClamp(rawY, b.minY, b.maxY, Math.max(RUBBER_MIN, b.maxY - b.minY)) };
    g.px = next.x + g.ox * outside;
    g.py = next.y + g.oy * outside;
    if(compact && live.current.dock && Math.abs(g.by-seatY.get())<6 && Math.abs(g.bx-seatX.get())<6){
      const t=Math.min(1,Math.abs(g.px-g.bx)/47);
      g.py+=t*t*(3-2*t)*Math.max(0,Math.min(56,seatY.get()+53-g.py));
    }
    bx.set(g.px);
    by.set(g.py);
    carry.current.push({ t: stampOf(e), x: g.px, y: g.py });
    if (carry.current.length > 16) carry.current.shift();
  };

  const onRelease = (e: GestureResponderEvent) => {
    // The badge answers the finger and flies away (pointerEvents none): the browser's click after it would press the card under it.
    endTouchHere(e);
    clearTimer("long");
    // A drag let go while still moving fast is a throw (when one may play); a drag that ends still keeps its place.
    let toss = false;
    if (phase.current === "dragging") {
      fling.current = releaseVelocity(trail.current, stampOf(e));
      carried.current = releaseVelocity(carry.current, stampOf(e));
      toss = isThrow(fling.current) && canThrow();
    }
    trail.current = [];
    carry.current = [];
    const effects = dispatch({ type: "release", toss });
    if (!effects.length) { putDown(); return; }
    apply(effects);
  };

  const onTerminate = () => {
    if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android")
      console.info("[portal-logo]", "terminate", phase.current);
    cancelGesture();
  };

  // ---------------------------------------------------------------------------------------------------- styles
  // The mark's place and size, squash and stretch included (in the screen's axes: it presses into the ground whatever
  // its angle); the flower and its shadow turn inside it, so the shadow's drop always points down.
  const logoStyle = useAnimatedStyle(() => {
    const s = (1 + lift.get() * (PORTAL_MOTION.liftScale - 1)) * (1 - press.get() * 0.04) * (0.94 + 0.06 * shown.get());
    // Squash and stretch about the flower's base, so it presses into the ground instead of shrinking in the air.
    const squash = (1 - v.scaleY.get()) * LOGO / 2;
    const k=blend.get(),hit=1-k/7;
    return {
      opacity: shown.get(),
      transform: [
        { translateX: bx.get() + v.x.get()*(1-k) - TOUCH / 2 },
        { translateY: by.get() - TOUCH / 2 + (v.y.get()+squash-lift.get()*3)*(1-k) },
        { scaleX: hit*(1+(s*v.scaleX.get()-1)*(1-k)) },
        { scaleY: hit*(1+(s*v.scaleY.get()-1)*(1-k)) },
      ],
    };
  });
  const drawingStyle=useAnimatedStyle(()=>{
    const k=blend.get(), hit=1-k/7, ratio=(1-k*12/LOGO)/hit;
    const squash=(1-v.scaleY.get())*LOGO/2;
    const s=(1+lift.get()*(PORTAL_MOTION.liftScale-1))*(1-.04*press.get())*(.94+.06*shown.get());
    return {transform:[{translateX:k*v.x.get()/hit},{translateY:k*(3+v.y.get()+squash-3*lift.get())/hit},
      {scaleX:ratio*(1+k*(s*v.scaleX.get()-1))},{scaleY:ratio*(1+k*(s*v.scaleY.get()-1))}]};
  });
  const turnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${v.rotate.get() + turn.get() + tossTurn.get()}deg` }] }));
  const shadeTurnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${v.rotate.get() + turn.get() + tossTurn.get()}deg` }] }));
  // The leaves' thickness turns with the flower but stays dropped below it on the screen, like the shadow.
  const sideTurnStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${v.rotate.get() + turn.get() + tossTurn.get()}deg` }] }));
  // The angry flush: the same flower in red over it, turning with it, as strong as the anger.
  const angryStyle = useAnimatedStyle(() => ({
    opacity: anger.get() * FLUSH,
    transform: [{ rotate: `${v.rotate.get() + turn.get() + tossTurn.get()}deg` }],
  }));
  // The leaves' thickness and the reaching leaf flush with it.
  const angrySideStyle = useAnimatedStyle(() => ({
    opacity: anger.get() * FLUSH,
    transform: [{ rotate: `${v.rotate.get() + turn.get() + tossTurn.get()}deg` }],
  }));
  const angryArmStyle = useAnimatedStyle(() => ({ opacity: anger.get() * FLUSH }));
  // The vein over the flower's top right (it does not turn with it), popping in and throbbing while it is angry.
  const veinStyle = useAnimatedStyle(() => {
    const top = by.get() + LOGO / 2 - LOGO * v.scaleY.get();
    const throb = 1 + 0.14 * Math.max(0, Math.sin((clock.get() / 1000) * Math.PI * 2 * 2.4));
    return {
      opacity: shown.get() * Math.min(1, vein.get() * 3),
      transform: [{ translateX: bx.get() + LOGO * 0.34 - VEIN / 2 }, { translateY: top - 2 - VEIN / 2 }, { scale: Math.max(0.01, vein.get() * throb) }],
    };
  });

  // Two shadows, each with one meaning (audit, 6 December 2026), so neither ever jumps or sweeps through the air:
  // - the one under her hand follows the flower and fades where it is when she puts it down or throws it;
  // - the floor shadow stays on the ground (the step a tour lands on, the floor of a throw), shrinks and fades as the
  //   flower rises, and is darkest as it lands.
  // Each is a soft dark ellipse whose opacity and scale move (never an animated elevation).
  const handShadowStyle = useAnimatedStyle(() => ({
    opacity: shown.get() * lift.get() * 0.9 * (1-.84*blend.get()),
    transform: [
      { translateX: bx.get() + v.x.get() - SHADOW_W / 2 },
      { translateY: by.get() + v.y.get() + LOGO / 2 - 5 + lift.get() * 3 },
      { scaleX: (1 + lift.get() * 0.2) * (2 - v.scaleY.get()) },
    ],
  }));
  const floorShadowStyle = useAnimatedStyle(() => {
    const height = Math.max(0, v.gy.get() - v.y.get());
    const far = Math.min(1, height / 80);
    return {
      opacity: shown.get() * airborne.get() * (1 - far * 0.6) * (1-.9*blend.get()),
      transform: [
        { translateX: bx.get() + v.x.get() - SHADOW_W / 2 },
        { translateY: by.get() + v.gy.get() + LOGO / 2 - 5 },
        { scaleX: (1 - far * 0.45) * (2 - v.scaleY.get()) },
      ],
    };
  });

  const safeWord=!!props.dock && compact;
  const wordStyle=useAnimatedStyle(()=>{
    const w=compactWord.get(),y=w.y-WORD_H/2;
    return {opacity:shown.get(),transform:[{translateX:w.x-WORD_W/2},
      {translateY:safeWord&&y<5?2+3*Math.exp((y-5)/3):y},
      {rotate:w.angle+"deg"},{scale:w.scale*(.94+.06*shown.get())}]};
  });

  // The fetch's leaf: rooted at the flower's heart (hidden behind it), it reaches toward the word where it is now and
  // holds it while the flower draws it home. Only `arm` (0 at rest, so every other scene never shows it) grows it.
  const armTurnStyle = useAnimatedStyle(() => {
    const dx = wx.get() - (bx.get() + v.x.get());
    const dy = wy.get() - (by.get() + v.y.get());
    return {
      opacity: shown.get() * Math.min(1, v.arm.get() * 5)*(1-blend.get()),
      transform: [
        { translateX: bx.get() + v.x.get() },
        { translateY: by.get() + v.y.get() },
        { rotate: `${(Math.atan2(dx, -dy) * 180) / Math.PI}deg` },
      ],
    };
  });
  const armReachStyle = useAnimatedStyle(() => {
    const dx = wx.get() - (bx.get() + v.x.get());
    const dy = wy.get() - (by.get() + v.y.get());
    const reach = v.arm.get() * Math.max(0, Math.hypot(dx, dy) - 4);
    // Grown from its root (the bottom of the drawing), never from its middle.
    return { transform: [{ translateY: ARM_H / 2 }, { scaleY: Math.max(0.01, reach / ARM_H) }, { translateY: -ARM_H / 2 }] };
  });

  // Three stars circling over the dazed flower, on a flat ellipse over its (flattened) top: bigger and brighter in front.
  // Each style reads the shared values itself and hands them to the helper: a style runs again only for the values its
  // own function captures (tests/worklets.test.ts).
  const starAt = (index: number, t: number, dazed: number, x: number, top: number, seen: number) => {
    "worklet";
    const a = (t / 1000) * Math.PI * 2 * 0.9 + (index * Math.PI * 2) / 3;
    const front = (Math.sin(a) + 1) / 2;
    return {
      opacity: seen * dazed * (0.45 + 0.55 * front),
      transform: [
        { translateX: x + Math.cos(a) * 20 - STAR / 2 },
        { translateY: top - 8 + Math.sin(a) * 5 - STAR / 2 },
        { scale: (0.7 + 0.35 * front) * (0.6 + 0.4 * dazed) },
      ],
    };
  };
  const star0 = useAnimatedStyle(() => starAt(0, clock.get(), daze.get(), bx.get(), by.get() + LOGO / 2 - LOGO * v.scaleY.get(), shown.get()));
  const star1 = useAnimatedStyle(() => starAt(1, clock.get(), daze.get(), bx.get(), by.get() + LOGO / 2 - LOGO * v.scaleY.get(), shown.get()));
  const star2 = useAnimatedStyle(() => starAt(2, clock.get(), daze.get(), bx.get(), by.get() + LOGO / 2 - LOGO * v.scaleY.get(), shown.get()));

  // The drag hint rides above the word (or the flower, whichever is higher) where they are now, kept on screen.
  const areaWidth = area?.width ?? 0;
  const hintStyle = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [
      { translateX: Math.min(areaWidth - HINT_W - space.sm, Math.max(space.sm, bx.get() - HINT_W / 2)) },
      { translateY: Math.min(wy.get() - WORD_H / 2, by.get() - LOGO / 2 - lift.get() * 3) - 8 },
    ],
  }));
  const fadeStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

  if (!area || !bounds) return null;
  const at = props.dock && props.seated ? props.dock.plus : restingPoint(spot, bounds, props.reserved);
  const onLeft = at.x < area.width / 2;
  const hidden = visibility === "hidden" || masked || !!props.blocked;
  const farEdge = Math.max(space.sm, props.besideInset ?? 0);
  // On the Jasmine home the flower stands in the row of shortcuts: a message beside it would cover them, so it goes under
  // the row while there is room.
  const under = props.dock?.page === "home" && props.seated && at.y + LOGO / 2 + 78 < area.height;
  const besideBox = under ? {top:at.y+LOGO/2+26,left:10,right:10,height:48} : props.dock && at.y<78 ? {top:67,left:10,right:Math.max(10,Math.min(151,area.width-162)),height:48} : onLeft ? { left: at.x + LOGO / 2 + space.sm, right: farEdge } : { right: area.width - at.x + LOGO / 2 + space.sm, left: farEdge };

  return (
    // Layout-only on purpose: React Native flattens it, so no screen-sized native view ever sits over the content and takes
    // its taps (tests/portal-touch.test.ts). Hiding from TalkBack is done on the mark itself.
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <RowLayer flow={props.seated ? props.dock?.flow : undefined} free={held||tossing} reduced={reduced}>
      {/* Two soft shadows, each a wide faint ellipse and a narrow darker core (no blur on Android): the floor's, then the
          one under her hand. */}
      <Animated.View pointerEvents="none" style={[styles.shadow, floorShadowStyle]}>
        <View style={[styles.shadowOuter, { backgroundColor: SHADOW_INK }]} />
        <View style={[styles.shadowCore, { backgroundColor: SHADOW_INK }]} />
      </Animated.View>
      <Animated.View pointerEvents="none" style={[styles.shadow, handShadowStyle]}>
        <View style={[styles.shadowOuter, { backgroundColor: SHADOW_INK }]} />
        <View style={[styles.shadowCore, { backgroundColor: SHADOW_INK }]} />
      </Animated.View>
      {/* The leaf the flower reaches out with in the fetch scene, behind the word it holds and the flower it grows from. */}
      <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.armRoot, armTurnStyle]}>
        <Animated.View style={[styles.arm, armReachStyle]}>
          <ArmLeaf id="portalArm" relief={relief.flower} />
          {cues && <Animated.View style={[StyleSheet.absoluteFill, angryArmStyle]}><ArmLeaf id="portalArmAngry" relief={angry} /></Animated.View>}
        </Animated.View>
      </Animated.View>
      {/* «PLUS» is part of the button's name, so TalkBack never stops on it alone. */}
      <Animated.View pointerEvents="none" testID="portal-word" accessibilityLabel="PLUS" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
        style={[styles.word, wordStyle]}>
        <PlusWord cap={WORD_CAP} bend={1} radius={WORD_ARC} halo={c.surface} relief={relief.word} />
      </Animated.View>
      <Animated.View testID="portal-logo" collapsable={false} pointerEvents={hidden || travelling ? "none" : "auto"}
        importantForAccessibility={hidden ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={hidden}
        accessible accessibilityRole="button" accessibilityLabel="NatureCare Plus — المكافآت والنمو"
        accessibilityHint="يفتح مساحة المكافآت. اضغطي مطوّلاً ثم اسحبي لتغيير مكانها."
        accessibilityActions={[{ name: "activate" }, { name: "moveLeft", label: "نقل إلى اليسار" }, { name: "moveRight", label: "نقل إلى اليمين" }, { name: "reset", label: "استعادة الموضع الافتراضي" }]}
        onAccessibilityAction={(e) => {
          const name = e.nativeEvent.actionName;
          if (name === "activate") { const rest = home(); if (rest) props.onOpen(flowerBox(rest.x,rest.y), wordNow()); }
          if (name === "moveLeft") props.onMoveBy("left");
          if (name === "moveRight") props.onMoveBy("right");
          if (name === "reset") props.onMoveBy("reset");
        }}
        {...(process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android" ? {
          onTouchStart: () => console.info("[portal-logo]", "start"),
        } : {})}
        onStartShouldSetResponder={() => {
          const accept = !hidden && !travelling;
          if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android") {
            console.info("[portal-logo]", "responder", accept, "hidden", hidden, "travelling", travelling,
              "blocked", !!props.blocked, "visibility", visibility, "masked", masked);
          }
          return accept;
        }}
        onResponderGrant={onGrant} onResponderMove={onMove} onResponderRelease={onRelease}
        onResponderTerminationRequest={() => phase.current === "pressed" || phase.current === "rest"}
        onResponderTerminate={onTerminate}
        style={[styles.logo, logoStyle]}>
        <Animated.View testID={compact && !quiet && !held && !tossing ? "plus-seated105":undefined} pointerEvents="none" style={[{width:TOUCH,height:TOUCH,alignItems:"center",justifyContent:"center"},drawingStyle]}>
        <Animated.View style={[styles.shade, shadeTurnStyle]}><FlowerShade size={LOGO} strength={dark ? 1.4 : 1} /></Animated.View>
        <Animated.View style={[styles.side, sideTurnStyle]}><FlowerSide size={LOGO} color={relief.flower.side} /></Animated.View>
        {cues && <Animated.View pointerEvents="none" style={[styles.side, angrySideStyle]}><FlowerSide size={LOGO} color={angry.side} /></Animated.View>}
        <Animated.View style={turnStyle}>{props.dock ? <JasmineIcon name="petal" size={LOGO}/> :
          <NatureCareFlower size={LOGO} side={false} relief={relief.flower} />}</Animated.View>
        {cues && <Animated.View pointerEvents="none" style={[styles.flush, angryStyle]}><NatureCareFlower size={LOGO} side={false} relief={angry} /></Animated.View>}
        </Animated.View>
      </Animated.View>
      {/* A throw's cues: the daze stars over the fallen flower and the anger vein (they never take a touch). */}
      {cues && (
        <>
          {[star0, star1, star2].map((style, index) => (
            <Animated.View key={index} testID={`portal-star-${index}`} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.cue, style]}>
              <Svg width={STAR} height={STAR} viewBox="-0.5 -0.5 10 10">
                {/* On a light page a fine deeper rim keeps the pale gold readable; on a dark one it reads by itself. */}
                <Path d={STAR_PATH} fill={c.gold} stroke={dark ? "none" : c.goldInk} strokeWidth={0.7} strokeLinejoin="round" />
              </Svg>
            </Animated.View>
          ))}
          <Animated.View testID="portal-vein" pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.cue, veinStyle]}>
            <Svg width={VEIN} height={VEIN} viewBox="0 0 16 16">
              {VEIN_PATHS.map((d) => <Path key={d} d={d} fill="none" stroke={c.danger} strokeWidth={2.2} strokeLinecap="round" />)}
            </Svg>
          </Animated.View>
        </>
      )}
      {/* The drag hint rides above the mark (it never takes touches). The capsule and the introduction are laid out in the
          area itself, beside the kept place (they only show while the mark rests there), so Android delivers their taps. */}
      {!hidden && hinting && !tossing && (
        <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.beside, hintStyle]}>
          <View style={[styles.hint, { backgroundColor: c.ink }, props.dock && at.y<78 && {top:85,bottom:undefined,width:Math.min(190,area.width-150)}]}>
            <Txt kind="caption" maxFontSizeMultiplier={1.3} style={{ color: c.surface, textAlign: "center" }}>{dragHintText(hintToss)}</Txt>
          </View>
        </Animated.View>
      )}
      {!hidden && !hinting && !tossing && !!props.capsule && (
        <Animated.View pointerEvents="box-none" style={[styles.besideBox, { top: at.y - 30, height: 60, justifyContent: "center" }, besideBox,
          { alignItems: onLeft ? "flex-start" : "flex-end" }, fadeStyle]}>
          <Pressable key={props.capsule.key} testID="portal-capsule" accessibilityRole="button" accessibilityLabel={`${props.capsule.label}، في NatureCare Plus`}
            onPress={props.capsule.onPress} hitSlop={8}
            style={({ pressed }) => [styles.capsule, { backgroundColor: c.surface, borderColor: c.gold, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
            <Gift size={15} color={c.goldInk} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.bold, color: c.ink, flexShrink: 1 }}>{Platform.OS!=="web" && !jasmine && area.width<=470 && props.capsule.label.startsWith("جديد في مكافآتك") ? "جديد" : props.capsule.label}</Txt>
          </Pressable>
        </Animated.View>
      )}
      {/* The first-time introduction: one line beside the flower, like a capsule, so it never covers the page. A tap on it
          enters; × (or any touch on the page, or a few seconds in view: PortalHost) answers it. */}
      {!hidden && !hinting && !tossing && !props.capsule && !!props.intro && (
        <Animated.View pointerEvents="box-none" testID="portal-intro" accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.besideBox, { top: at.y - 40, height: 80, justifyContent: "center" }, besideBox,
          { alignItems: onLeft ? "flex-start" : "flex-end" }, fadeStyle]}>
          <View style={[styles.capsule, styles.introBubble, { backgroundColor: c.surface, borderColor: c.gold }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="هذه مساحتكِ للمكافآت والنمو. ادخلي إلى NatureCare Plus"
              accessibilityHint="واضغطي مطوّلاً على الشعار ثم اسحبيه لتغيير مكانه." onPress={props.intro.onEnter} hitSlop={6}
              style={({ pressed }) => ({ flexShrink: 1, opacity: pressed ? 0.7 : 1 })}>
              <Txt kind="small" numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ fontFamily: font.bold, color: c.ink }}>هذه مساحتكِ للمكافآت والنمو</Txt>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="لاحقاً" onPress={props.intro.onLater} hitSlop={10}
              style={({ pressed }) => [styles.introClose, { backgroundColor: pressed ? c.surfaceAlt : "transparent" }]}>
              <X size={16} color={c.inkSoft} strokeWidth={2} aria-hidden />
            </Pressable>
          </View>
        </Animated.View>
      )}
      </RowLayer>
    </View>
  );
});

const styles = StyleSheet.create({
  logo: { position: "absolute", left: 0, top: 0, width: TOUCH, height: TOUCH, alignItems: "center", justifyContent: "center" },
  shadow: { position: "absolute", left: 0, top: 0, width: SHADOW_W, height: 10, alignItems: "center", justifyContent: "center" },
  shadowOuter: { position: "absolute", width: SHADOW_W, height: 10, borderRadius: 5, opacity: 0.08 },
  shadowCore: { position: "absolute", width: SHADOW_W * 0.62, height: 5, borderRadius: 2.5, opacity: 0.16 },
  word: { position: "absolute", left: 0, top: 0, width: WORD_W, height: WORD_H, alignItems: "center", justifyContent: "center", overflow: "visible" },
  beside: { position: "absolute", left: 0, top: 0, width: 0, height: 0 },
  armRoot: { position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "visible" },
  arm: { position: "absolute", left: -ARM_W / 2, top: -ARM_H, width: ARM_W, height: ARM_H },
  besideBox: { position: "absolute" },
  hint: { position: "absolute", left: 0, bottom: 0, width: HINT_W, alignItems: "center", paddingVertical: 4, paddingHorizontal: space.sm, borderRadius: radius.pill },
  flush: { position: "absolute", left: INSET, top: INSET, width: LOGO, height: LOGO },
  cue: { position: "absolute", left: 0, top: 0 },
  shade: { position: "absolute", left: INSET, top: INSET + (FLOWER_SHADE_DROP * LOGO) / 56, width: LOGO, height: LOGO },
  side: { position: "absolute", left: INSET, top: INSET + (FLOWER_SIDE_DROP * LOGO) / 56, width: LOGO, height: LOGO },
  capsule: {
    minHeight: 34, maxWidth: "100%", flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: space.md, paddingVertical: 4,
    borderRadius: radius.pill, borderWidth: 1, boxShadow: "0 3px 8px rgba(11,26,16,0.12)",
  },
  introBubble: { minHeight: 40, paddingVertical: 6, paddingEnd: 6, gap: space.xs },
  introClose: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
