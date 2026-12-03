// The products screen in «متحرّك وتفاعلي» (owner's brief §9): the search lens, the filters, grid ↔ list, «الكل», the
// favourite heart, the placeholder box, quick add and the field's clear. Each map below reads event → state → motion →
// settle. Every motion starts from where the parts are (a new event cancels the last), never holds the action it
// answers, settles back to a still pose, stops in the background, and becomes a clear still state under reduced motion.
// Icons repeated in the product list (heart, placeholder, quick add) draw on one or two layers and move only on their
// own real events, never while the list scrolls.
import React, { useEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { View, useWindowDimensions } from "react-native";
import { Circle, Path, Rect } from "react-native-svg";
import Animated, { Easing, Keyframe, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming,
  type SharedValue } from "react-native-reanimated";
import { usePalette, useThemeName } from "../Theme";
import { accentInk } from "../palettes";
import { EASE_OUT } from "../motion";
import { familyStroke, tintOpacity } from "./glyphs";
import { addBox, arrow, clearMark, heart, layers, lens, productBox, sliders, trackSpans, viewRects, type Box4 } from "./glyphs-products";
import { addReducer, afterBag, catalogueSight, filterReducer, heartReducer, initialAdd, initialFilters, initialHeart, productSprings, productTiming, settleGap, sheetClose, sightCheck } from "./products";
import { favoriteHints, flightClock, tabBarTop } from "./signals-products";
import { IconFrame, Part, ease, glide, halt, later, sequence } from "./parts";
import { entranceMemory } from "./memory";
import { useEntrance, useIconMotion } from "./runtime";
import { useIconTimers } from "./timers";

const APath = Animated.createAnimatedComponent(Path);
const ACircle = Animated.createAnimatedComponent(Circle);
const ARect = Animated.createAnimatedComponent(Rect);

// ---- Shared helpers of this part ---------------------------------------------------------------------------------
/** The finger lifting: a timed 170 ms strong ease-out back to rest (no spring). */
export const letGo = (to: number) => ease(to, productTiming.release);
/** The one short, low swing of this part. */
export const swing = (to: number) => withSpring(to, { ...productSprings.swing, reduceMotion: ReduceMotion.System });
const FALL = Easing.bezier(0.55, 0, 1, 0.45);
/** Only the vertical part of something landing (gravity). */
export const drop = (to: number, ms: number) => withTiming(to, { duration: ms, easing: FALL, reduceMotion: ReduceMotion.System });
/** Runs `change(previous)` when `value` changes after the first render (never on mount, never for a re-render). */
export function useChange<T>(value: T, change: (previous: T) => void) {
  const last = useRef(value);
  const latest = useRef(change);
  useEffect(() => { latest.current = change; });
  useEffect(() => {
    if (Object.is(last.current, value)) return;
    const previous = last.current;
    last.current = value;
    latest.current(previous);
  }, [value]);
}
/** Stops and settles when the app goes to the background (and when the icon leaves). */
function useSettle(active: boolean, settle: () => void, values: SharedValue<number>[]) {
  const latest = useRef(settle);
  useEffect(() => { latest.current = settle; });
  useEffect(() => { if (!active) latest.current(); }, [active]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => halt(...values), []);
}

// ---- Search lens -------------------------------------------------------------------------------------------------
// entrance (once per real visit) → sweep: the lens makes one small loop, starting toward the reading start, while the
//   gold glint circles once inside it; then still.
// focus of the field              → sweep again (at most once per 1.2 s); typing never moves it, nor the field.
// reduced motion                  → still.
export function SearchGlyph({ size = 20, color, focus = 0, visit, delay = 0, testID }: {
  size?: number; color: string; focus?: number; visit?: string; delay?: number; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const unit = size / 24;
  const x = useSharedValue(0), y = useSharedValue(0), turn = useSharedValue(0);
  const last = useRef(0);
  const settle = () => { halt(x, y, turn); x.set(0); y.set(0); turn.set(0); };
  const sweep = (wait = 0) => {
    if (reduced || !active) return;
    const now = Date.now();
    if (now - last.current < productTiming.focusGap) return;
    last.current = now;
    settle();
    // (0,0) → (1.2,−0.8) → (0,−1.6) → (−1.2,−0.8) → (0,0): 440 ms, right first (the reading start in Arabic).
    x.set(later(wait, sequence(glide(1.2, 110), glide(0, 110), glide(-1.2, 110), ease(0, 110))));
    y.set(later(wait, sequence(glide(-0.8, 110), glide(-1.6, 110), glide(-0.8, 110), ease(0, 110))));
    turn.set(later(wait, glide(360, 440)));
  };
  useEntrance(visit, "search", () => sweep(delay));
  useChange(focus, () => sweep());
  useSettle(active, settle, [x, y, turn]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() * unit }, { translateY: y.get() * unit }] }));
  const gleam = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() % 360}deg` }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Animated.View style={[{ position: "absolute", width: size, height: size }, move]}>
        <Part size={size}>
          <Circle cx={lens.ring.cx} cy={lens.ring.cy} r={lens.ring.r} stroke={color} strokeWidth={familyStroke} fill={color} fillOpacity={tintOpacity} />
          <Path d={lens.handle} stroke={color} strokeWidth={familyStroke + 0.2} strokeLinecap="round" />
        </Part>
        <Part size={size} origin={lens.origin} style={gleam}>
          <Path d={lens.glint} stroke={palette.gold} strokeWidth={1.6} strokeLinecap="round" />
        </Part>
      </Animated.View>
    </IconFrame>
  );
}

// ---- Filters -----------------------------------------------------------------------------------------------------
// See filterReducer (products.ts): the sheet opens → the knobs nudge; applied → they travel to the tuned pose and stay
// (the steady sign that filters are on); applied again → out and back; cleared → back to the free pose. Press → each
// knob nudges its own way and comes back when the finger lifts. Reduced motion → the pose changes in place.
function SliderRow({ row, x, first, color, gold, halo }: { row: number; x: SharedValue<number>; first: number; color: string; gold: string; halo: string }) {
  const yy = sliders.rows[row];
  const length = sliders.track;
  const leftProps = useAnimatedProps(() => ({ strokeDashoffset: length - trackSpans(x.get()).left }));
  const rightProps = useAnimatedProps(() => ({ strokeDashoffset: length - trackSpans(x.get()).right }));
  // One animated-props object per drawn element (Reanimated drives one view per object).
  const knobProps = useAnimatedProps(() => ({ cx: x.get() }));
  const knobTintProps = useAnimatedProps(() => ({ cx: x.get() }));
  // First paint only (the animated props own these values afterwards; a shared value is never read while rendering).
  const [start] = React.useState(() => ({ ...trackSpans(first), x: first }));
  const isGold = row === sliders.gold;
  return <>
    <APath d={`M${sliders.from} ${yy}H${sliders.to}`} stroke={color} strokeWidth={familyStroke} strokeLinecap="round"
      strokeDasharray={`${length} ${length + 4}`} strokeDashoffset={length - start.left} animatedProps={leftProps} />
    <APath d={`M${sliders.to} ${yy}H${sliders.from}`} stroke={color} strokeWidth={familyStroke} strokeLinecap="round"
      strokeDasharray={`${length} ${length + 4}`} strokeDashoffset={length - start.right} animatedProps={rightProps} />
    <ACircle cx={start.x} cy={yy} r={sliders.knob} stroke={color} strokeWidth={1.7} fill={isGold ? gold : halo}
      animatedProps={knobProps} />
    {!isGold && <ACircle cx={start.x} cy={yy} r={sliders.knob} fill={color} fillOpacity={tintOpacity} animatedProps={knobTintProps} />}
  </>;
}

export function FilterGlyph({ size = 20, color, halo, active: count, open = false, applied = 0, pressed = false, testID }: {
  size?: number; color: string; halo: string; active: number; open?: boolean; applied?: number; pressed?: boolean; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const [state, dispatch] = useReducer(filterReducer, { active: count, open, applied }, initialFilters);
  const pose = (tuned: boolean): readonly number[] => (tuned ? sliders.tuned : sliders.free);
  const [first] = React.useState(() => pose(count > 0));
  const k0 = useSharedValue<number>(first[0]), k1 = useSharedValue<number>(first[1]), k2 = useSharedValue<number>(first[2]);
  const knobs = [k0, k1, k2];
  useEffect(() => { dispatch({ active: count, open, applied }); }, [count, open, applied]);
  const rest = () => { halt(...knobs); knobs.forEach((k, i) => k.set(pose(state.active > 0)[i])); };
  useChange(state.seq, () => {
    const target = pose(state.active > 0);
    halt(...knobs);
    if (reduced || !active) { knobs.forEach((k, i) => k.set(target[i])); return; }
    // Rows in reading order (top first); each knob its own distance and direction. Applied from the sheet: once the
    // sheet has gone, so the motion is seen.
    const wait = state.afterSheet ? sheetClose : 0;
    knobs.forEach((k, i) => {
      const lag = wait + i * 50;
      switch (state.motion) {
        case "open": k.set(later(wait + i * 40, sequence(glide(target[i] + (i % 2 ? -1.2 : 1.2), 110), letGo(target[i])))); break;
        case "tune": case "clear": k.set(later(lag, glide(target[i], 280))); break;
        case "retune": k.set(later(lag, sequence(glide(target[i] + [2.2, -2.6, 2][i], 130), glide(target[i], 200)))); break;
        default: break;
      }
    });
  });
  const wasPressed = useRef(false);
  useEffect(() => {
    if (reduced) return;
    const target = pose(state.active > 0);
    if (pressed) { wasPressed.current = true; knobs.forEach((k, i) => k.set(ease(target[i] + [1, -1, 0.8][i], productTiming.press))); return; }
    if (!wasPressed.current) return;
    wasPressed.current = false;
    knobs.forEach((k, i) => k.set(letGo(target[i])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pressed, reduced]);
  useSettle(active, rest, knobs);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        {knobs.map((x, row) => <SliderRow key={row} row={row} x={x} first={first[row]} color={color} gold={palette.gold} halo={halo} />)}
      </Part>
    </IconFrame>
  );
}

// ---- Grid ↔ list -------------------------------------------------------------------------------------------------
// The button shows what it switches to (as the classic one does). The view changes → the four cards morph into two rows
// (a thumbnail on the reading-start side and a line of text) or back, 320 ms each, 30 ms apart (≈ 410 ms), from where
// they are. Reduced motion → the other drawing at once. The list keeps its place (CatalogScreen).
function MorphRect({ index, p, first, color, gold }: { index: number; p: SharedValue<number>; first: number; color: string; gold: string }) {
  const a: Box4 = viewRects.grid[index], b: Box4 = viewRects.list[index];
  const mix = (from: number, to: number, t: number) => { "worklet"; return from + (to - from) * t; };
  const props = useAnimatedProps(() => {
    const t = p.get();
    return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), width: mix(a.width, b.width, t), height: mix(a.height, b.height, t), rx: mix(a.rx, b.rx, t) };
  });
  const [t] = React.useState(first);
  return <ARect x={mix(a.x, b.x, t)} y={mix(a.y, b.y, t)} width={mix(a.width, b.width, t)} height={mix(a.height, b.height, t)} rx={mix(a.rx, b.rx, t)}
    stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={index === 0 ? gold : color} fillOpacity={index === 0 ? 0.9 : tintOpacity} animatedProps={props} />;
}

export function ViewGlyph({ size = 20, color, shows, testID }: { size?: number; color: string; shows: "grid" | "list"; testID?: string }) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const to = shows === "list" ? 1 : 0;
  const [first] = React.useState(to);
  const p0 = useSharedValue(to), p1 = useSharedValue(to), p2 = useSharedValue(to), p3 = useSharedValue(to);
  const cards = [p0, p1, p2, p3];
  useChange(shows, () => {
    halt(...cards);
    cards.forEach((p, i) => p.set(reduced || !active ? to : later(i * productTiming.morphStagger, glide(to, productTiming.morph))));
  });
  useSettle(active, () => { halt(...cards); cards.forEach((p) => p.set(to)); }, cards);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>{cards.map((p, i) => <MorphRect key={i} index={i} p={p} first={first} color={color} gold={palette.gold} />)}</Part>
    </IconFrame>
  );
}

// ---- «الكل» (layers) -----------------------------------------------------------------------------------------------
// chosen (and only the chosen chip) → the layers spread a little, top first, and gather again (≈ 420 ms), inside the
//   icon's box. Press → a small spread under the finger, gathered when it lifts. Others never replay. Reduced → still.
export function LayersGlyph({ size = 16, color, selected, pressed = false, testID }: {
  size?: number; color: string; selected: boolean; pressed?: boolean; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const unit = size / 24;
  const top = useSharedValue(0), middle = useSharedValue(0), bottom = useSharedValue(0);
  const all = [top, middle, bottom];
  const spread = [-1.6, -0.5, 0.7];
  useChange(selected, () => {
    if (!selected || reduced || !active) return;
    halt(...all);
    all.forEach((v, i) => v.set(later(i * 40, sequence(ease(spread[i], 120), ease(0, 220)))));
  });
  const wasPressed = useRef(false);
  useEffect(() => {
    if (reduced) return;
    if (pressed) { wasPressed.current = true; all.forEach((v, i) => v.set(ease(spread[i] * 0.5, productTiming.press))); return; }
    if (!wasPressed.current) return;
    wasPressed.current = false;
    all.forEach((v) => v.set(letGo(0)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pressed, reduced]);
  useSettle(active, () => { halt(...all); all.forEach((v) => v.set(0)); }, all);
  const styleOf = (v: SharedValue<number>) => () => { "worklet"; return { transform: [{ translateY: v.get() * unit }] }; };
  const topStyle = useAnimatedStyle(styleOf(top)), middleStyle = useAnimatedStyle(styleOf(middle)), bottomStyle = useAnimatedStyle(styleOf(bottom));
  const line = { stroke: color, strokeWidth: familyStroke, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={bottomStyle}><Path d={layers.bottom} {...line} /></Part>
      <Part size={size} style={middleStyle}><Path d={layers.middle} {...line} /></Part>
      <Part size={size} style={topStyle}><Path d={layers.top} {...line} fill={palette.gold} /></Part>
    </IconFrame>
  );
}

// ---- Favourite heart ---------------------------------------------------------------------------------------------
// See heartReducer (products.ts). The list of favourites changes at once (a reversible choice) and is saved; the heart
// follows that list: added → both halves draw up from the tip while it fills, one short elastic beat (≈ 400 ms) and the
// gold shine; removed → the fill drains with a small give; the save failed → back to what it was with a small refusal
// and a warning tint (the screen says why). Press → it gives under the finger. One layer: a list of hearts stays cheap.
export function HeartGlyph({ size = 20, color, on, item, pressed = false, testID }: {
  size?: number; color: string; on: boolean; item: string; pressed?: boolean; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const unit = size / 24;
  const [state, dispatch] = useReducer(heartReducer, undefined, () => initialHeart(item, on));
  const fill = useSharedValue(on ? 1 : 0);
  const draw = useSharedValue(1);
  const scale = useSharedValue(1);
  const shake = useSharedValue(0);
  const alarm = useSharedValue(0);
  useEffect(() => { dispatch({ type: "observe", item, on, at: Date.now() }); }, [item, on]);
  useEffect(() => favoriteHints.on((hint) => { if (hint.id === item) dispatch({ type: "failed", at: hint.at }); }), [item]);
  const rest = (full: boolean) => { timers.clear(); halt(fill, draw, scale, shake, alarm); fill.set(full ? 1 : 0); draw.set(1); scale.set(1); shake.set(0); alarm.set(0); };
  // A list cell reused for another product: its heart shows that product's state, still.
  useChange(state.item, () => rest(state.on));
  useChange(state.seq, () => {
    if (state.motion === "none") return;
    timers.clear();
    halt(fill, draw, scale, shake, alarm);
    shake.set(0); draw.set(1);
    if (reduced || !active) {
      fill.set(state.on ? 1 : 0); scale.set(1);
      if (state.motion === "rollback") { alarm.set(1); timers.after(productTiming.problem, () => alarm.set(0)); }
      return;
    }
    switch (state.motion) {
      case "fill":
        draw.set(0.2);
        draw.set(ease(1, productTiming.draw));
        fill.set(later(60, ease(1, 160)));
        scale.set(sequence(ease(1.14, 140), ease(0.97, 120), ease(1, 140)));
        break;
      case "empty":
        fill.set(ease(0, 150));
        scale.set(sequence(ease(0.94, 100), letGo(1)));
        break;
      case "rollback":
        fill.set(ease(state.on ? 1 : 0, 150));
        scale.set(letGo(1));
        shake.set(sequence(glide(2, 70), glide(-2, 80), glide(1.1, 70), ease(0, 90)));
        alarm.set(sequence(ease(1, 120), later(productTiming.problem - 400, ease(0, 260))));
        break;
    }
  });
  const wasPressed = useRef(false);
  useEffect(() => {
    if (reduced) return;
    if (pressed) { wasPressed.current = true; scale.set(ease(0.9, productTiming.press)); return; }
    if (!wasPressed.current) return;
    wasPressed.current = false;
    // The toggle that follows takes over; a press that changed nothing just lets go.
    scale.set(letGo(1));
  }, [pressed, reduced, scale]);
  useSettle(active, () => rest(state.on), [fill, draw, scale, shake, alarm]);
  const box = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() * unit }, { scale: scale.get() }] }));
  const [firstOn] = React.useState(on);
  const danger = palette.danger;
  const fillProps = useAnimatedProps(() => ({ fillOpacity: tintOpacity + (1 - tintOpacity) * fill.get() }));
  const half = heart.half;
  const leftProps = useAnimatedProps(() => ({ strokeDashoffset: (half + 1.5) * (1 - draw.get()) }));
  const rightProps = useAnimatedProps(() => ({ strokeDashoffset: (half + 1.5) * (1 - draw.get()) }));
  // The refusal is a warning-coloured outline laid over the heart (an opacity: colours animated as props do not reach
  // react-native-svg on the web export).
  const alarmProps = useAnimatedProps(() => ({ opacity: alarm.get() }));
  const shineProps = useAnimatedProps(() => ({ opacity: fill.get() * draw.get() }));
  return (
    <IconFrame size={size} testID={testID}>
      <Animated.View style={[{ position: "absolute", width: size, height: size }, box]}>
        <Part size={size}>
          <APath d={heart.fill} fill={color} fillOpacity={firstOn ? 1 : tintOpacity} animatedProps={fillProps} />
          <APath d={heart.left} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={`${half} ${half + 3}`} strokeDashoffset={0} animatedProps={leftProps} />
          <APath d={heart.right} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={`${half} ${half + 3}`} strokeDashoffset={0} animatedProps={rightProps} />
          <APath d={heart.shine} stroke={palette.gold} strokeWidth={1.6} strokeLinecap="round" opacity={firstOn ? 1 : 0} animatedProps={shineProps} />
          <APath d={heart.fill} stroke={danger} strokeWidth={familyStroke} strokeLinejoin="round" opacity={0} animatedProps={alarmProps} />
        </Part>
      </Animated.View>
    </IconFrame>
  );
}

// ---- Placeholder box ---------------------------------------------------------------------------------------------
// A product without a photo (only the placeholder; photos and videos stay as they are): the first time it is seen in a
// visit, its lid lifts and lands once (≈ 470 ms), staggered with the others appearing together. Seen means measured
// inside the list's visible area (createSight, sightCheck): never off screen or behind the tab bar, never again on
// scrolling back, still under reduced motion. One layer: the lid moves by its own `y`.
export function BoxGlyph({ size = 26, color, item, visit, testID }: { size?: number; color: string; item: string; visit?: string; testID?: string }) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const { height: windowHeight } = useWindowDimensions();
  const lift = useSharedValue(0);
  const frame = useRef<React.ComponentRef<typeof View>>(null);
  // Every list report and settled scroll asks the placeholders that have not entered to measure themselves again.
  const report = useSyncExternalStore(catalogueSight.subscribe, catalogueSight.version, catalogueSight.version);
  const play = useRef((_delay: number) => {});
  useEffect(() => {
    play.current = (delay: number) => {
      if (reduced || !active) return;
      halt(lift);
      lift.set(later(delay, sequence(ease(productBox.lift, 150), later(60, drop(-0.35, 150)), ease(0, 110))));
    };
  });
  useEffect(() => {
    const id = `box:${item}`;
    const node = frame.current;
    if (!visit || !node || !catalogueSight.active() || entranceMemory.seen(visit, id)) return;
    let live = true, tries = 0, previous: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => node.measureInWindow((_x, top, _width, height) => {
      if (!live) return;
      const answer = sightCheck(previous, top, height, catalogueSight.area(windowHeight, tabBarTop.get()));
      previous = top;
      if (answer === "enter") { if (catalogueSight.active() && entranceMemory.claim(visit, id)) play.current(catalogueSight.nextDelay()); return; }
      if (answer === "again" && ++tries < 6) timer = setTimeout(check, settleGap);
    });
    const raf = requestAnimationFrame(check);
    return () => { live = false; cancelAnimationFrame(raf); clearTimeout(timer); };
  }, [visit, item, report, windowHeight]);
  useSettle(active, () => { halt(lift); lift.set(0); }, [lift]);
  const lidY = productBox.lid.y;
  const lidProps = useAnimatedProps(() => ({ y: lidY - lift.get() }));
  return (
    <View ref={frame} collapsable={false} style={{ width: size, height: size }}>
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        <Path d={productBox.body} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        <Path d={productBox.slot} stroke={color} strokeWidth={familyStroke - 0.3} strokeLinecap="round" />
        <Path d={productBox.leaf} fill={palette.gold} fillOpacity={0.85} stroke={color} strokeWidth={1} strokeLinejoin="round" />
        <ARect x={productBox.lid.x} y={lidY} width={productBox.lid.width} height={productBox.lid.height} rx={productBox.lid.rx}
          stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} animatedProps={lidProps} />
      </Part>
    </IconFrame>
    </View>
  );
}

// ---- Quick add -------------------------------------------------------------------------------------------------
// See addReducer (products.ts). A real add (the product is now in the cart) → the lid lifts and closes on it, the plus
// leaves and a check is drawn: the edit state («تعديل»). It answers only once the bag has received the product (never
// two effects at once), and only on screen (an add made from a sheet or the product page plays when she is back).
// Removed from the cart → the check becomes the plus again. Press → the badge gives; the sheet opens at once.
export function AddGlyph({ size = 19, color, halo, item, inCart, here, pressed = false, testID }: {
  size?: number; color: string; halo: string; item: string; inCart: boolean; here: boolean; pressed?: boolean; testID?: string;
}) {
  const palette = usePalette();
  const { reduced, active } = useIconMotion();
  const timers = useIconTimers();
  const [state, dispatch] = useReducer(addReducer, undefined, () => initialAdd(item, inCart));
  const lift = useSharedValue(0);
  const plus = useSharedValue(inCart ? 0 : 1);
  const check = useSharedValue(inCart ? 1 : 0);
  const badge = useSharedValue(1);
  useEffect(() => { dispatch({ type: "observe", item, inCart, here }); }, [item, inCart, here]);
  const rest = (full: boolean) => { timers.clear(); halt(lift, plus, check, badge); lift.set(0); plus.set(full ? 0 : 1); check.set(full ? 1 : 0); badge.set(1); };
  useChange(state.item, () => rest(state.inCart));
  useChange(state.seq, () => {
    if (state.motion === "none") return;
    rest(state.motion === "release");
    if (reduced || !active) { rest(state.inCart); return; }
    const play = () => {
      if (state.motion === "accept") {
        lift.set(sequence(ease(addBox.lift, 120), drop(-0.25, 140), ease(0, 90)));
        plus.set(ease(0, 110));
        check.set(later(100, ease(1, 240)));
        badge.set(later(80, sequence(ease(1.12, 130), ease(1, 150))));
      } else {
        check.set(ease(0, 120));
        plus.set(later(80, ease(1, 160)));
        badge.set(sequence(ease(0.9, 100), letGo(1)));
      }
    };
    const wait = state.motion === "accept" ? afterBag(Date.now(), flightClock.last()) : 0;
    if (wait) timers.after(wait, play); else play();
  });
  const wasPressed = useRef(false);
  useEffect(() => {
    if (reduced) return;
    if (pressed) { wasPressed.current = true; badge.set(ease(0.86, productTiming.press)); return; }
    if (!wasPressed.current) return;
    wasPressed.current = false;
    badge.set(letGo(1));
  }, [pressed, reduced, badge]);
  useSettle(active, () => rest(state.inCart), [lift, plus, check, badge]);
  const lidY = addBox.lid.y;
  const lidProps = useAnimatedProps(() => ({ y: lidY - lift.get() }));
  // One layer for the whole icon (a list of cards stays cheap): the badge gives and pops by its own radius.
  const radius = addBox.badge.r;
  const badgeProps = useAnimatedProps(() => ({ r: radius * badge.get() }));
  const plusProps = useAnimatedProps(() => ({ opacity: plus.get() }));
  const checkLength = addBox.checkLength;
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: (checkLength + 1.5) * (1 - check.get()), opacity: Math.min(1, check.get() * 8) }));
  // The badge's mark on gold: the ink the new-order button uses on the same gold.
  const ink = accentInk(useThemeName());
  const [firstIn] = React.useState(inCart);
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size}>
        <Path d={addBox.body} stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} />
        <Path d={addBox.slot} stroke={color} strokeWidth={familyStroke - 0.3} strokeLinecap="round" />
        <ARect x={addBox.lid.x} y={lidY} width={addBox.lid.width} height={addBox.lid.height} rx={addBox.lid.rx}
          stroke={color} strokeWidth={familyStroke} strokeLinejoin="round" fill={color} fillOpacity={tintOpacity} animatedProps={lidProps} />
        <ACircle cx={addBox.badge.cx} cy={addBox.badge.cy} r={radius} fill={palette.gold} stroke={halo} strokeWidth={1.6} animatedProps={badgeProps} />
        <APath d={addBox.plus} stroke={ink} strokeWidth={1.8} strokeLinecap="round" opacity={firstIn ? 0 : 1} animatedProps={plusProps} />
        <APath d={addBox.check} stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={`${checkLength} ${checkLength + 3}`} strokeDashoffset={firstIn ? 0 : checkLength + 1.5} opacity={firstIn ? 1 : 0} animatedProps={checkProps} />
      </Part>
    </IconFrame>
  );
}

// ---- Clear (the field's ×) ---------------------------------------------------------------------------------------
// Press → the two strokes turn a quarter (an erasing twist; the × looks the same after it). The real clear empties the
// field and the button leaves with `clearExit` (scale and fade, 150 ms); the lens is back at rest. Reduced → no turn.
export const clearExit = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 0.6 }], easing: EASE_OUT },
}).duration(150).reduceMotion(ReduceMotion.System);

export function ClearGlyph({ size = 20, color, pressed = false, testID }: { size?: number; color: string; pressed?: boolean; testID?: string }) {
  const { reduced, active } = useIconMotion();
  const turn = useSharedValue(0);
  const base = useRef(0);
  useEffect(() => {
    if (!pressed || reduced || !active) return;
    base.current += 90;
    turn.set(glide(base.current, 140));
  }, [pressed, reduced, active, turn]);
  useSettle(active, () => { halt(turn); turn.set(base.current); }, [turn]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get()}deg` }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={style}><Path d={clearMark} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" /></Part>
    </IconFrame>
  );
}

// ---- Supporting arrow --------------------------------------------------------------------------------------------
// Press → it nudges toward where it leads (left in Arabic) and comes back when the finger lifts.
export function ArrowGlyph({ size = 18, color, pressed = false, testID }: { size?: number; color: string; pressed?: boolean; testID?: string }) {
  const { reduced } = useIconMotion();
  const unit = size / 24;
  const shift = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    shift.set(pressed ? ease(-1.4, productTiming.press) : letGo(0));
  }, [pressed, reduced, shift]);
  useEffect(() => () => halt(shift), [shift]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: shift.get() * unit }] }));
  return (
    <IconFrame size={size} testID={testID}>
      <Part size={size} style={style}>
        <Path d={arrow.shaft} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" />
        <Path d={arrow.head} stroke={color} strokeWidth={familyStroke} strokeLinecap="round" strokeLinejoin="round" />
      </Part>
    </IconFrame>
  );
}
