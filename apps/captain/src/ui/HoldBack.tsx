// Going back with the finger: he pulls the leaf of a page down, or draws the page in from an edge of the phone. It comes off under his finger,
// smaller the further he takes it, and the page it came from shows behind it. Let go far enough or thrown, it goes home; else it stands again.
import React, { useEffect, useImperativeHandle, useState } from "react";
import { Animated, StyleSheet, View, type GestureResponderEvent } from "react-native";
import { landRun, springOf } from "@naturecare/ui";
import { standsAfter } from "@naturecare/ui/src/leaf/spring";
import { native } from "@naturecare/ui/src/motion";
import { fingerTrail } from "@naturecare/ui/src/sheetDrag";
import { AT_REST, drawn, goesBack, heldAt, holdOf, type Hold, type How } from "../domain/holdBack";

type Says = {
  on: boolean; /** Nothing moves by itself: let go, it is where it belongs at once. */ still?: boolean; width: number; /** It grew out of a line: it gets smaller. Any other page moves aside. */ shrinks: boolean;
  /** Whether this height of the screen is the leaf of a page that stands at its beginning. */ onLeaf: (y: number) => boolean;
  /** He took hold of it, and it stands again after he let it go. */ onHold: (held: boolean) => void;
  /** He takes it back; false when something keeps him here. */ onBack: () => boolean;
};
export type Held = { /** Where it is held now: what is measured on it is measured there. */ at: () => Hold;
  /** It goes home from under the finger: its own part of the way takes this long. */ goHome: (ms: number, easing: (t: number) => number) => void };
const SIDES = ["x", "y", "s"] as const;

function holding(says: Says) {
  const moved = { x: new Animated.Value(0), y: new Animated.Value(0), s: new Animated.Value(1) }, trail = fingerTrail();
  let from = { x: 0, y: 0 }, how: How | null = null, at = AT_REST, landing: (() => void)[] = [], taken = false, loosen = (_loose: boolean) => {};
  const stop = () => { for (const end of landing.splice(0)) end(); };
  const free = () => { if (!taken) return; taken = false; loosen(false); says.onHold(false); };
  const put = (hold: Hold) => { at = hold; for (const side of SIDES) moved[side].setValue(hold[side]); };
  const way = (event: GestureResponderEvent) => ({ dx: event.nativeEvent.pageX - from.x, dy: event.nativeEvent.pageY - from.y });
  const stand = () => {
    how = null;
    at = AT_REST;
    if (says.still) { put(AT_REST); free(); return; }
    landing = SIDES.map((side) => landRun(Animated.spring(moved[side], { toValue: AT_REST[side], ...springOf("release"), useNativeDriver: native, isInteraction: false }),
      () => { moved[side].setValue(AT_REST[side]); if (side === "s") free(); }, standsAfter("release")));
  };
  const end = (event: GestureResponderEvent | null) => {
    if (!how) return;
    const speed = event ? trail.velocity(event.nativeEvent.timestamp) : { x: 0, y: 0 }, { dx, dy } = event ? way(event) : { dx: 0, dy: 0 };
    if (event && goesBack({ how, d: drawn(how, dx, dy), speed: how === "down" ? speed.y : how === "right" ? speed.x : -speed.x, width: says.width }) && says.onBack()) return;
    stand();
  };
  const held: Held = {
    at: () => at,
    goHome: (ms, easing) => {
      if (!how) return;
      stop();
      const far = { ...AT_REST, x: says.shrinks || how === "down" ? 0 : how === "right" ? says.width : -says.width };
      landing = SIDES.map((side) => landRun(Animated.timing(moved[side], { toValue: far[side], duration: ms, easing, useNativeDriver: native, isInteraction: false }), () => moved[side].setValue(far[side]), ms));
    },
  };
  return {
    moved, held, leave: () => { stop(); free(); }, loosens: (change: (loose: boolean) => void) => { loosen = change; },
    now: (next: Says) => { says = next; },
    touch: {
      // Where the finger went down is kept, and the touch is left to the page and its buttons.
      onStartShouldSetResponderCapture: (event: GestureResponderEvent) => { if (!how) from = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY }; return false; },
      onMoveShouldSetResponderCapture: (event: GestureResponderEvent) => {
        if (!says.on || how || (event.nativeEvent.touches?.length ?? 1) > 1) return false;
        how = holdOf({ at: from.x, ...way(event), width: says.width, onLeaf: says.shrinks && says.onLeaf(from.y) });
        return !!how;
      },
      // Something else keeps the touch: nothing is held.
      onResponderReject: () => { how = null; },
      onResponderGrant: () => { stop(); trail.reset(); if (taken) return; taken = true; loosen(true); says.onHold(true); },
      onResponderMove: (event: GestureResponderEvent) => {
        if (!how) return;
        const { dx, dy } = way(event);
        trail.note(event.nativeEvent.timestamp, event.nativeEvent.pageX, event.nativeEvent.pageY);
        put(says.shrinks ? heldAt(how, from, dx, dy) : { s: 1, x: how === "right" ? Math.max(0, dx) : Math.min(0, dx), y: 0 });
      },
      onResponderRelease: (event: GestureResponderEvent) => end(event),
      onResponderTerminate: () => end(null),
      onResponderTerminationRequest: () => false,
    },
  };
}

export function HoldBack({ held, children, ...says }: Says & { held: React.Ref<Held>; children: React.ReactNode }) {
  const [hold] = useState(() => holding(says)), [loose, setLoose] = useState(false), { x, y, s } = hold.moved;
  useEffect(() => { hold.now(says); });
  useEffect(() => { hold.loosens(setLoose); return () => { hold.loosens(() => {}); hold.leave(); }; }, [hold]);
  useImperativeHandle(held, () => hold.held, [hold]);
  return (
    <View {...hold.touch} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View pointerEvents="box-none" testID="held-page" style={[StyleSheet.absoluteFill, { justifyContent: "flex-end", transformOrigin: "left top" }, loose && { borderRadius: says.shrinks ? 26 : 0, overflow: "hidden", transform: [{ translateX: x }, { translateY: y }, { scale: s }] }]}>{children}</Animated.View>
    </View>
  );
}
