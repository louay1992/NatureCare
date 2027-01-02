// How the parts of the design answer a finger: at once, under it. A button gives a little and comes back; a line is never squeezed, it is
// lit, with the leaf's corners and a little past its words. Without motion both only change their light. A line that can be held rises a little
// under a finger that stays, and opens what it holds when the finger leaves.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type PointerEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { alpha, useLeaf } from "./colors";
import { SLIP, makeRest, makeTouch, type Spot } from "./held";
import { leaf, type LeafSize } from "./shape";

const BACK = Easing.bezier(0.25, 1.25, 0.4, 1);

/** The answer of a button: the scale to put on what is drawn, and the two handlers. A locked button lets go by itself. */
export function useSqueeze(locked = false, to = 0.97) {
  const reduced = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (locked || reduced) { scale.stopAnimation(); scale.setValue(1); }
    return () => scale.stopAnimation();
  }, [locked, reduced, scale]);
  const go = (value: number, ms: number, easing: (t: number) => number) =>
    Animated.timing(scale, { toValue: value, duration: ms, easing, useNativeDriver: native, isInteraction: false }).start();
  return {
    scale,
    reduced,
    onPressIn: () => { if (!reduced && !locked) go(to, 70, Easing.linear); },
    onPressOut: () => { if (!reduced) go(1, 220, BACK); },
  };
}

type Finger = GestureResponderEvent | PointerEvent;
/** Where the finger is, in the page. A keyboard and a reader press without one. */
const spotOf = (event: Finger): Spot | null => {
  const n = event.nativeEvent as { touches?: { pageX: number; pageY: number }[]; changedTouches?: { pageX: number; pageY: number }[]; pageX: number; pageY: number }, at = n.touches?.[0] ?? n.changedTouches?.[0] ?? n;
  return Number.isFinite(at.pageX) && Number.isFinite(at.pageY) && (at.pageX || at.pageY) ? { x: at.pageX, y: at.pageY } : null;
};
/** Where it is inside what it presses. */
const within = (event: Finger): Spot | null => {
  const at = spotOf(event), box = (event.currentTarget as unknown as { getBoundingClientRect?: () => { x: number; y: number; width: number } } | null)?.getBoundingClientRect?.();
  return at && box?.width ? { x: at.x - box.x, y: at.y - box.y } : null;
};
/** A light that is strongest under the finger. */
const gathers = (at: Spot | null, colour: string, far: number): ViewStyle => ({ backgroundImage: `radial-gradient(circle at ${at ? `${Math.round(at.x)}px ${Math.round(at.y)}px` : "50% 50%"}, ${colour} 0px, ${colour.replace(/,\s*[\d.]+\)$/, ",0)")} ${far}px)` });

/** The light that gathers under the finger on a button and goes out after it: in the shape of its face, under its words. `bright`: the button is
 *  dark or stands on the leaf. In full sun nothing is a gradient. */
export function useGlow(bright: boolean) {
  const c = useLeaf(), [light] = useState(() => new Animated.Value(0)), [spot, setSpot] = useState<{ at: Spot | null } | null>(null), goes = useRef<() => void>(undefined), colour = bright ? "rgba(255,255,255,0.42)" : alpha(c.primary, 0.26), flat = c.art === "flat";
  useEffect(() => () => goes.current?.(), []);
  return {
    onPressIn: (event: GestureResponderEvent) => { if (flat) return; goes.current?.(); setSpot({ at: within(event) }); light.stopAnimation(); light.setValue(1); },
    onPressOut: () => { if (flat) return; goes.current?.(); goes.current = landRun(Animated.timing(light, { toValue: 0, duration: 240, easing: Easing.linear, useNativeDriver: native, isInteraction: false }), () => setSpot(null), 240); },
    draw: (shape: ViewStyle) => (spot ? <Animated.View testID="touch-light" pointerEvents="none" style={[StyleSheet.absoluteFill, shape, gathers(spot.at, colour, 78), { opacity: light }]} /> : null),
  };
}
/** The corners of a face, if it has any: a light without them would show a box where there is none. */
const cornersOf = (face: StyleProp<ViewStyle>): ViewStyle | null => {
  const { borderRadius, borderTopLeftRadius, borderTopRightRadius, borderBottomLeftRadius, borderBottomRightRadius, backgroundColor } = StyleSheet.flatten(face) ?? {};
  return backgroundColor && (borderRadius ?? borderTopLeftRadius) ? { borderRadius, borderTopLeftRadius, borderTopRightRadius, borderBottomLeftRadius, borderBottomRightRadius } : null;
};

/** A button's body: whatever it draws gives under the finger. `style` places it, `face` is drawn. */
export function Squeeze({ children, style, face, to, disabled, ...props }: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; face?: StyleProp<ViewStyle>; to?: number;
}) {
  const press = useSqueeze(!!disabled, to), glow = useGlow(false), corners = cornersOf(face);
  return (
    <Pressable {...props} disabled={disabled} style={style}
      onPressIn={(event) => { press.onPressIn(); if (corners) glow.onPressIn(event); props.onPressIn?.(event); }} onPressOut={(event) => { press.onPressOut(); if (corners) glow.onPressOut(); props.onPressOut?.(event); }}>
      {({ pressed }) => <Animated.View style={[face, { transform: [{ scale: press.scale }] }, press.reduced && pressed && { opacity: 0.86 }]}>{corners && glow.draw(corners)}{children}</Animated.View>}
    </Pressable>
  );
}

const LIFT = { after: 130, ms: 280, to: 1.022, past: 8 }, UP = Easing.bezier(0.2, 0.9, 0.3, 1);
export type Rising = { up: Animated.Value; stage: "" | "up" | "down"; raise: () => void; drop: () => void };
/** The rise of a line under a finger that stays. A tap and a scroll are over before it begins, so they draw nothing. */
export function useRise(): Rising {
  const [up] = useState(() => new Animated.Value(0)), [stage, setStage] = useState<Rising["stage"]>(""), wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);
  useEffect(() => {
    if (!stage) return;
    const to = stage === "up" ? 1 : 0, run = Animated.timing(up, { toValue: to, duration: LIFT.ms, easing: UP, useNativeDriver: native, isInteraction: false });
    return landRun(run, () => { up.setValue(to); if (!to) setStage(""); }, LIFT.ms);
  }, [stage, up]);
  return {
    up, stage,
    raise: () => { clearTimeout(wait.current); wait.current = setTimeout(() => setStage("up"), LIFT.after); },
    drop: () => { clearTimeout(wait.current); setStage((was) => (was === "up" ? "down" : was)); },
  };
}
/** What rises: the whole line, on a ground of its own. `onLeaf`: it lies on the green leaf and only grows. */
export function Rise({ by, children, style, onLeaf }: { by: Rising; children: React.ReactNode; style?: StyleProp<ViewStyle>; onLeaf?: boolean }) {
  const c = useLeaf(), reduced = useReduceMotion();
  return (
    <Animated.View style={[style, !reduced && { transform: [{ scale: by.up.interpolate({ inputRange: [0, 1], outputRange: [1, LIFT.to] }) }] }]}>
      {!onLeaf && !!by.stage && <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: -LIFT.past, right: -LIFT.past, borderRadius: 24, backgroundColor: c.bg, boxShadow: `0px 18px 38px -18px ${alpha(c.shadow, 0.5)}`, opacity: by.up }} />}
      {children}
    </Animated.View>
  );
}

/** What opens under a finger that stays, and is moved in until the finger leaves. `open` says whether there was anything to open; `lost`: the phone
 *  took the touch away, or it was only a slow tap. */
export type Holding = { open: () => boolean; move: (finger: Spot) => void; end: (lost: boolean) => void };
/** So long a finger that has not moved is still only slow, in milliseconds. */
const SLOW = 500;
/** A button that is touched, and that holds something of its own (`hold`) for a finger that rests on it. Where that has nothing to show, resting does
 *  what touching does, at once. */
export function useRest(onPress: () => void, hold?: Holding): PressableProps {
  const [rest] = useState(() => makeRest()), now = useRef({ onPress, hold }), held = useRef<{ from: Spot; at: number; inside: boolean; slid: boolean } | null>(null);
  useEffect(() => { now.current = { onPress, hold }; });
  useEffect(() => () => { rest.cancel(); if (held.current?.inside) now.current.hold?.end(true); held.current = null; }, [rest]);
  const end = (lost: boolean) => {
    const was = held.current, opened = rest.up();
    held.current = null;
    if (!was?.inside) return opened;
    const slow = !lost && !was.slid && Date.now() - was.at < SLOW;
    now.current.hold?.end(lost || slow);
    if (slow) now.current.onPress();
    return true;
  };
  const down = (at: Spot | null, fingers = 1) => {
    if (!at || fingers > 1) { end(true); rest.cancel(); return; }
    const mine = held.current = { from: at, at: Date.now(), inside: false as boolean, slid: false };
    rest.down(at, () => { mine.inside = now.current.hold?.open() ?? false; if (!mine.inside) now.current.onPress(); });
  };
  const move = (at: Spot | null) => {
    const was = held.current;
    if (!at || !was) return;
    if (Math.hypot(at.x - was.from.x, at.y - was.from.y) > SLIP) was.slid = true;
    if (was.inside) now.current.hold?.move(at); else rest.move(at);
  };
  const mouse = (event: PointerEvent) => event.nativeEvent.pointerType === "mouse";
  return {
    onPress: () => { if (rest.tap()) onPress(); },
    onTouchStart: (event) => down(spotOf(event), event.nativeEvent.touches?.length),
    onTouchMove: (event) => move(spotOf(event)),
    // On the web a touch is followed by a click, which would land on what has just opened.
    onTouchEnd: (event) => { if (end(false) && Platform.OS === "web" && event.cancelable) event.preventDefault(); },
    onTouchCancel: () => { end(true); },
    onPointerDown: (event) => {
      if (!mouse(event) || event.nativeEvent.button) return;
      // What he drags with a mouse leaves the button: it still tells the button where it is.
      (event.currentTarget as unknown as { setPointerCapture?: (id: number) => void }).setPointerCapture?.(event.nativeEvent.pointerId);
      down(spotOf(event));
    },
    onPointerMove: (event) => { if (mouse(event) && event.nativeEvent.buttons) move(spotOf(event)); },
    onPointerUp: (event) => { if (mouse(event)) end(false); },
    onPointerCancel: (event) => { if (mouse(event)) end(true); },
  };
}

/** A line that opens something: its light. `past` is how far it reaches beyond the line's own box on each side. `onLongPress` runs when a finger
 *  that stood still has left, `onHeld` at the moment it has stayed long enough. */
export function Lit({ children, style, past = 10, shape = "small", ground, disabled, onPress, onLongPress, onHeld, rise, ...props }: Omit<PressableProps, "style" | "children" | "onLongPress"> & {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; past?: number; shape?: LeafSize; ground?: string; onLongPress?: () => void; onHeld?: () => void; rise?: Rising;
}) {
  const c = useLeaf(), light = useRef(new Animated.Value(0)).current, lit = useRef(false), [touch] = useState(() => makeTouch()), holds = !!onLongPress && !disabled, risen = rise?.stage === "up", [spot, setSpot] = useState<Spot | null>(null);
  useEffect(() => () => light.stopAnimation(), [light]);
  useEffect(() => () => touch.cancel(), [touch]);
  const go = (value: number, ms: number) => Animated.timing(light, { toValue: value, duration: ms, easing: Easing.linear, useNativeDriver: native, isInteraction: false }).start();
  // The line has a ground of its own once it has risen: its light would only be a stain on it.
  useEffect(() => { if (!risen) return; const run = Animated.timing(light, { toValue: 0, duration: 120, easing: Easing.linear, useNativeDriver: native, isInteraction: false }); run.start(); return () => run.stop(); }, [risen, light]);
  const down = (event: Finger, fingers = 1) => { const at = spotOf(event); if (!at || fingers > 1) return lost(); touch.down(at); rise?.raise(); };
  // A finger that has set out is taking the line somewhere, or the page: the line is not pressed any more.
  const move = (event: Finger) => { const at = spotOf(event); if (!at || touch.move(at)) return; rise?.drop(); if (lit.current) { lit.current = false; go(0, 160); } };
  const left = (event: Finger) => { move(event); const opens = touch.up(); rise?.drop(); return opens; };
  const lost = () => { touch.cancel(); rise?.drop(); };
  const finger: PressableProps | undefined = holds ? {
    onTouchStart: (event) => down(event, event.nativeEvent.touches?.length),
    onTouchMove: move,
    // On the web a touch is followed by a click, which would land on what has just opened.
    onTouchEnd: (event) => { if (left(event) && Platform.OS === "web" && event.cancelable) event.preventDefault(); },
    onTouchCancel: lost,
    onPointerDown: (event) => { if (event.nativeEvent.pointerType === "mouse") down(event); },
    onPointerMove: (event) => { if (event.nativeEvent.pointerType === "mouse" && event.nativeEvent.buttons) move(event); },
    onPointerUp: (event) => { if (event.nativeEvent.pointerType === "mouse") left(event); },
    onPointerCancel: lost,
  } : undefined;
  return (
    <Pressable {...props} {...finger} disabled={disabled} style={style}
      onPress={holds && onPress ? (event) => { if (!spotOf(event) || touch.tap()) onPress(event); } : onPress}
      onLongPress={holds ? (event) => { if (!spotOf(event)) onLongPress!(); else if (touch.hold(onLongPress!)) onHeld?.(); } : undefined}
      onPressIn={(event) => { lit.current = true; if (c.art !== "flat") setSpot(within(event)); go(1, 40); props.onPressIn?.(event); }} onPressOut={(event) => { go(0, 280); props.onPressOut?.(event); }}>
      <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 0, bottom: 0, left: -past, right: -past, backgroundColor: ground ?? c.pressed, opacity: light }, !!spot && gathers({ x: spot.x + past, y: spot.y }, c.pressed, 170), leaf(shape)]} />
      {children}
    </Pressable>
  );
}

/** A box that stands where a pressable one would, and tells instead of asking. */
export function Still({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View style={style} testID={testID}>{children}</View>;
}
