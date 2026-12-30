// What stands at the far end of a line he chooses: a switch he turns, a box he ticks, a circle he picks. The same three everywhere, and each moves
// from where the eye sees it.
import React, { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { ease, native } from "../motion";
import { landRun } from "../readableFade";
import { useReduceMotion } from "../theme";
import { lift, useLeaf } from "./colors";
import { leaf } from "./shape";
import { springOf, standsAfter } from "./spring";
import { LeafIcon } from "./text";

/** On or off, moving under the finger. */
function SwitchMark({ on }: { on: boolean }) {
  const c = useLeaf(), reduced = useReduceMotion(), at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { at.setValue(on ? 1 : 0); return; }
    return landRun(Animated.spring(at, { toValue: on ? 1 : 0, ...springOf("choice"), useNativeDriver: native, isInteraction: false }), () => at.setValue(on ? 1 : 0), standsAfter("choice"));
  }, [on, reduced, at]);
  return (
    <View style={{ width: 54, height: 34, borderRadius: 17, backgroundColor: c.art === "flat" ? c.field : c.rule, overflow: "hidden" }}>
      <Animated.View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.action, opacity: at }} />
      <Animated.View style={{ position: "absolute", top: 3, right: 3, width: 28, height: 28, borderRadius: 14, backgroundColor: "#FFFFFF", boxShadow: lift(c), transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, -20] }) }] }} />
    </View>
  );
}
function CheckMark({ on }: { on: boolean }) {
  const c = useLeaf(), reduced = useReduceMotion(), at = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    return landRun(Animated.timing(at, { toValue: on ? 1 : 0, duration: reduced ? 1 : 160, easing: ease.out, useNativeDriver: native, isInteraction: false }), () => at.setValue(on ? 1 : 0), 160);
  }, [on, reduced, at]);
  return (
    <View style={[{ width: 30, height: 28, borderWidth: 2, borderColor: on ? c.action : c.field, alignItems: "center", justifyContent: "center", overflow: "hidden" }, leaf("check")]}>
      <Animated.View style={{ position: "absolute", top: -2, left: -2, right: -2, bottom: -2, backgroundColor: c.action, opacity: at }} />
      <Animated.View style={{ opacity: at, transform: [{ scale: at.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }] }}><LeafIcon name="check" size={18} color="#FFFFFF" stroke={2.6} /></Animated.View>
    </View>
  );
}
function RadioMark({ on }: { on: boolean }) {
  const c = useLeaf();
  return <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: on ? 8 : 2, borderColor: on ? c.action : c.field, backgroundColor: c.bg }} />;
}

export type MarkKind = "check" | "radio" | "switch";
export function Mark({ kind, on }: { kind: MarkKind; on: boolean }) {
  return kind === "check" ? <CheckMark on={on} /> : kind === "radio" ? <RadioMark on={on} /> : <SwitchMark on={on} />;
}
