// What cannot be taken back is held, not touched: a light spreads from under the finger until it fills the button, and letting go then does it.
// Letting go earlier, or leaving the button, does nothing, and the light goes back to where it came from. A reader and a keyboard do it at once.
import React, { useEffect, useRef, useState } from "react";
import { Animated, AppState, Easing, Platform, Pressable, View, type LayoutChangeEvent } from "react-native";
import { rtlRow } from "../internal";
import { ease, native } from "../motion";
import { useReduceMotion } from "../theme";
import { dragSurface } from "../webTouch";
import { Waiting } from "./Button";
import { glow, useLeaf } from "./colors";
import { useWords } from "./InPlace";
import { leaf } from "./shape";
import { L, LeafIcon } from "./text";

export function HoldButton({ label, note, busyLabel, seconds = 3, icon = "checkc", busy = false, disabled = false, danger, onDone, onHaptic, onWhy, testID, onLeaf }: {
  /** What it does. «اضغط مطوّلاً» is said by its second line. */ label: string; note?: string; busyLabel?: string; seconds?: number; icon?: string; busy?: boolean; disabled?: boolean; danger?: boolean;
  onDone: () => void; onHaptic?: (kind: "ready" | "done") => void; /** Pressed while it cannot be done yet: leads to what is missing. */ onWhy?: () => void; testID?: string; onLeaf?: boolean;
}) {
  const c = useLeaf(), reduced = useReduceMotion(), fill = useRef(new Animated.Value(0)).current, [box, setBox] = useState({ w: 0, h: 0 }), [from, setFrom] = useState({ x: 0, y: 0 });
  const hold = useRef({ on: false, ready: false, timer: null as ReturnType<typeof setTimeout> | null });
  const locked = busy || disabled, ground = disabled && !busy ? c.wash : danger ? c.redAction : onLeaf ? c.ivory : c.action, ink = disabled && !busy ? c.muted : onLeaf && !danger ? c.onIvory : "#FFFFFF";
  const drop = useRef((ms: number) => {
    const h = hold.current;
    h.on = h.ready = false;
    if (h.timer) { clearTimeout(h.timer); h.timer = null; }
    fill.stopAnimation();
    if (ms) Animated.timing(fill, { toValue: 0, duration: ms, easing: ease.out, useNativeDriver: native, isInteraction: false }).start(); else fill.setValue(0);
  }).current;
  const was = useRef(busy);
  // Refused, or no answer: the light drains, so a full button never says that it went through.
  useEffect(() => { if (was.current && !busy) drop(180); was.current = busy; }, [busy, drop]);
  useEffect(() => {
    const app = AppState.addEventListener("change", (state) => { if (state !== "active") drop(0); });
    return () => { app.remove(); drop(0); };
  }, [drop]);
  const done = () => { if (locked) return; hold.current.on = hold.current.ready = false; fill.stopAnimation(); fill.setValue(1); onHaptic?.("done"); onDone(); };
  const words = useWords() ?? 1, reach = Math.max(1, Math.hypot(Math.max(from.x, box.w - from.x), Math.max(from.y, box.h - from.y)));
  const says = note ?? (busy ? "انتظر ردّ الخادم" : seconds === 2 ? "اضغط مطوّلاً ثانيتين، ثم ارفع إصبعك" : `اضغط مطوّلاً ${seconds} ثوانٍ، ثم ارفع إصبعك`);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label + " بالضغط المطوّل"} accessibilityHint={says} accessibilityState={{ disabled: locked, busy }} accessibilityActions={[{ name: "activate", label }]}
      onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "activate") done(); }} disabled={busy} pressRetentionOffset={24} onLayout={(event: LayoutChangeEvent) => setBox({ w: event.nativeEvent.layout.width, h: event.nativeEvent.layout.height })}
      onPressIn={(event) => {
        if (locked) return;
        const h = hold.current;
        setFrom({ x: event.nativeEvent.locationX || box.w / 2, y: event.nativeEvent.locationY || box.h / 2 });
        h.on = true; h.ready = false;
        fill.stopAnimation(); fill.setValue(0);
        Animated.timing(fill, { toValue: 1, duration: seconds * 1000, easing: Easing.linear, useNativeDriver: native, isInteraction: false }).start();
        if (h.timer) clearTimeout(h.timer);
        // Its own clock: a recogniser gives up silently when the thumb drifts a little while the light still spreads. It is done on letting go:
        // a window that closes under a finger leaves the finger's end to the next window, which then takes no touch.
        h.timer = setTimeout(() => { h.timer = null; if (!h.on || AppState.currentState !== "active") return; h.ready = true; onHaptic?.("ready"); }, seconds * 1000);
      }}
      onPress={(event) => { if (disabled && !busy) onWhy?.(); else if (Platform.OS === "web" && "key" in event.nativeEvent) done(); }}
      onPressOut={() => {
        const h = hold.current;
        if (h.ready && AppState.currentState === "active") { if (h.timer) { clearTimeout(h.timer); h.timer = null; } done(); return; }
        if (h.on) drop(reduced ? 0 : 180);
      }}
      style={[{ minHeight: 68, overflow: "hidden", backgroundColor: ground, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 8, boxShadow: locked ? undefined : glow(ground) }, leaf("hold"),
        // In a browser a thumb that drifts a little in three seconds would begin to scroll the page, and the press would be lost.
        !locked && dragSurface]}>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: from.x - reach, top: from.y - reach, width: reach * 2, height: reach * 2, borderRadius: reach, backgroundColor: onLeaf && !danger ? "rgba(10,74,36,0.16)" : "rgba(255,255,255,0.24)", transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.001, 1] }) }] }} />
      <Animated.View testID="button-words" style={[rtlRow, { gap: 10, justifyContent: "center", opacity: words as never }]}>
        {busy ? <Waiting color={ink} /> : !!icon && <LeafIcon name={icon} size={24} color={ink} />}
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <L selectable={false} center weight={700} size={17} color={ink}>{busy ? busyLabel ?? label : label}</L>
          <L selectable={false} center size={13} color={ink} style={{ opacity: 0.94 }}>{says}</L>
        </View>
      </Animated.View>
    </Pressable>
  );
}
