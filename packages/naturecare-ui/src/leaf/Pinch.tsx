// Two fingers turn a page of his day between the next customer and the statement (pinch.ts). One finger is never taken: it scrolls and presses.
import React, { useEffect, useRef, useState } from "react";
import { Animated, Platform, View, type GestureResponderEvent } from "react-native";
import { native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { apart, between, gives, turns } from "./pinch";
import { settled, springOf, standsAfter } from "./spring";

type Says = { gathered: boolean; onTurn: () => void; onTick?: () => void; /** What is on it changes at once: it comes up with the page. */ dims?: boolean; still: boolean };
function pinching(says: Says) {
  const scale = new Animated.Value(1), seen = new Animated.Value(1);
  let from = 0, did = false, landing: (() => void) | undefined, dimmed: (() => void) | undefined, place: (at: { x: number; y: number } | null) => void = () => {}, ground = { x: 0, y: 0 };
  const rest = () => {
    landing?.();
    landing = landRun(Animated.spring(scale, { toValue: 1, ...springOf("release"), useNativeDriver: native, isInteraction: false }), () => { scale.setValue(1); place(null); }, standsAfter("release"));
  };
  const come = () => { seen.setValue(0.2); dimmed?.(); dimmed = landRun(Animated.timing(seen, { toValue: 1, duration: 220, easing: settled, useNativeDriver: native, isInteraction: false }), () => seen.setValue(1), 220); };
  const fingers = (event: GestureResponderEvent) => event.nativeEvent.touches;
  const two = (event: GestureResponderEvent) => fingers(event)?.length === 2 && apart(fingers(event)) > 24;
  return {
    scale, seen, leave: () => { landing?.(); dimmed?.(); place = () => {}; }, now: (next: Says) => { says = next; }, places: (to: typeof place) => { place = to; }, stands: (at: typeof ground) => { ground = at; },
    touch: {
      onStartShouldSetResponderCapture: two,
      onMoveShouldSetResponderCapture: two,
      onResponderGrant: (event: GestureResponderEvent) => { landing?.(); from = apart(fingers(event)); did = false; const at = between(fingers(event)); place({ x: at.x - ground.x, y: at.y - ground.y }); },
      onResponderMove: (event: GestureResponderEvent) => {
        if (did || fingers(event)?.length !== 2) return;
        const ratio = apart(fingers(event)) / from;
        if (turns(ratio, says.gathered, says.still)) { did = true; says.onTick?.(); says.onTurn(); rest(); if (says.dims) come(); return; }
        if (!says.still) scale.setValue(gives(ratio, says.gathered));
      },
      onResponderRelease: () => { if (!did) rest(); },
      onResponderTerminate: () => { if (!did) rest(); },
      onResponderTerminationRequest: () => false,
    },
  };
}

/** `gathered`: the statement is shown. `onTurn`: the other view, please. */
export function Pinch({ gathered, onTurn, onTick, dims, children }: Omit<Says, "still"> & { children: React.ReactNode }) {
  const still = useReduceMotion(), says = { gathered, onTurn, onTick, dims, still }, [pinch] = useState(() => pinching(says)), [at, setAt] = useState<{ x: number; y: number } | null>(null), box = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => { pinch.now(says); });
  useEffect(() => { pinch.places(setAt); return pinch.leave; }, [pinch]);
  return (
    <View ref={box} {...pinch.touch} onLayout={() => { const here = box.current?.getBoundingClientRect?.(); if (here) pinch.stands({ x: here.x, y: here.y }); }} style={[{ flex: 1 }, Platform.OS === "web" && ({ touchAction: "pan-x pan-y" } as object)]}>
      <Animated.View testID="pinched" style={[{ flex: 1 }, dims && { opacity: pinch.seen }, at && { transformOrigin: [at.x, at.y, 0], transform: [{ scale: pinch.scale }] }]}>{children}</Animated.View>
    </View>
  );
}
