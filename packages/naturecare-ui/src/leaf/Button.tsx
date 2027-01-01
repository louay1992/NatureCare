// The buttons of the leaf design. One main button on a page, on its own colour; beside it a quiet one on a tint; gold only for what waits for
// him; ivory is the main one on the green leaf, and dew whatever else he presses there. While its request runs a button keeps its place and
// its width, turns to the tint, and three small leaves breathe in it.
import React, { useEffect, useRef } from "react";
import { Animated, AppState, Easing, Pressable, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { rtlRow } from "../internal";
import { native } from "../motion";
import { useReduceMotion } from "../theme";
import { alpha, glow, useLeaf, type LeafColors } from "./colors";
import { useDew, type Dew } from "./Ground";
import { Count, useOnGround } from "./Rows";
import { useWords } from "./InPlace";
import { useGlow, useSqueeze } from "./press";
import { isBig, leaf } from "./shape";
import { L, LeafIcon, useLetters } from "./text";

export type ButtonKind = "main" | "second" | "quiet" | "gold" | "danger" | "dangerQuiet" | "ivory" | "dew" | "text";
export type ButtonSize = "large" | "medium" | "small";

function faceOf(c: LeafColors, dew: Dew, kind: ButtonKind, onGround: boolean): { ink: string; box: ViewStyle } {
  switch (kind) {
    case "main": return { ink: "#FFFFFF", box: { backgroundColor: c.action, boxShadow: glow(c.action) } };
    case "second": return { ink: c.primary, box: { backgroundColor: onGround ? c.paper : c.tint } };
    case "quiet": return { ink: c.primary, box: { backgroundColor: onGround ? c.paper : c.wash } };
    case "gold": return { ink: c.onAccent, box: { backgroundColor: c.accent, boxShadow: glow(c.accent) } };
    case "danger": return { ink: "#FFFFFF", box: { backgroundColor: c.redAction, boxShadow: glow(c.redAction) } };
    case "dangerQuiet": return { ink: c.red, box: { backgroundColor: c.redFill } };
    case "ivory": return { ink: c.onIvory, box: { backgroundColor: c.ivory, boxShadow: "0px 10px 20px -10px rgba(0,0,0,0.6)" } };
    case "dew": return { ink: "#FFFFFF", box: dew.face };
    case "text": return { ink: c.primary, box: {} };
  }
}

/** Three small leaves, one after the other: something runs, and nothing is said about how it ends. */
export function Waiting({ color, size = 7 }: { color: string; size?: number }) {
  const reduced = useReduceMotion(), at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const run = Animated.loop(Animated.timing(at, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: native, isInteraction: false }));
    const sync = (state: string) => { run.stop(); at.setValue(0); if (state === "active") { run.reset(); run.start(); } };
    sync(AppState.currentState || "active");
    const sub = AppState.addEventListener("change", sync);
    return () => { sub.remove(); run.stop(); };
  }, [reduced, at]);
  return (
    <View style={[rtlRow, { gap: size * 0.7, height: 22 }]} pointerEvents="none">
      {[0, 1, 2].map((n) => {
        const lag = n * 0.16, points = [0, lag + 0.001, lag + 0.25, lag + 0.5, 1];
        return <Animated.View key={n} style={{ width: size, height: size, borderRadius: size / 2, borderBottomLeftRadius: size * 0.12, backgroundColor: color, opacity: reduced ? 0.7 : at.interpolate({ inputRange: points, outputRange: [0.3, 0.3, 1, 0.3, 0.3] }) }} />;
      })}
    </View>
  );
}

export type LeafButtonProps = {
  label: string; onPress: (event: GestureResponderEvent) => void;
  kind?: ButtonKind; size?: ButtonSize; icon?: string;
  /** Its request runs: it cannot be pressed again. */
  busy?: boolean;
  disabled?: boolean;
  /** Something is missing: it is pale, and pressing it still says what. */
  soft?: boolean;
  /** Its name for a screen reader, when the words alone do not say what it is about. */
  name?: string; hint?: string;
  testID?: string; style?: StyleProp<ViewStyle>;
  /** Another ground and ink, where the caller knows them. */
  ground?: string; ink?: string;
  /** Its size where another part measures the room. */
  letters?: number; /** The air beside its words, where a narrow line asks for less. */ air?: number; /** How many lines its words may take: two, and three where the letters are large. */ lines?: number; count?: number;
  expanded?: boolean;
};

export function LeafButton({ label, onPress, kind = "main", size = "medium", icon, busy, disabled, soft, name, hint, testID, style, ground, ink, letters, air, lines, count, expanded }: LeafButtonProps) {
  const c = useLeaf(), dew = useDew(), onGround = useOnGround(), big = isBig(useLetters()), locked = !!(disabled || busy), press = useSqueeze(locked);
  const own = faceOf(c, dew, kind, onGround), pale = !busy && (disabled || soft) && kind !== "text" && kind !== "dew" && kind !== "ivory", light = useGlow(!pale && ["main", "gold", "danger", "dew"].includes(kind)), words = useWords();
  const face: ViewStyle = busy && kind !== "ivory" && kind !== "dew" ? { backgroundColor: c.tint } : pale ? { backgroundColor: onGround ? c.paper : c.wash } : ground ? { backgroundColor: ground, boxShadow: kind === "main" ? glow(ground) : undefined } : own.box;
  const word = busy && kind !== "ivory" && kind !== "dew" ? c.primary : pale ? c.muted : ink ?? own.ink;
  const large = size === "large", small = size === "small";
  const says = <>
    {busy ? <Waiting color={word} /> : !!icon && <LeafIcon name={icon} size={small ? 20 : 22} color={word} />}
    <L center numberOfLines={lines ?? (big ? 3 : 2)} adjustsFontSizeToFit minimumFontScale={0.8} size={letters ?? (large ? 20 : small ? 15 : 17)} weight={large ? 800 : 700} color={word} style={{ lineHeight: undefined }}>{label}</L>
    {!!count && <Count n={count} />}
  </>;
  return (
    <Pressable testID={testID} disabled={locked} onPress={onPress} accessibilityRole="button" accessibilityLabel={name ?? label} accessibilityHint={hint} aria-busy={!!busy} aria-expanded={expanded}
      accessibilityState={{ disabled: locked, busy: !!busy, ...(expanded === undefined ? null : { expanded }) }} onPressIn={(event) => { press.onPressIn(); light.onPressIn(event); }} onPressOut={() => { press.onPressOut(); light.onPressOut(); }} style={[{ minWidth: 0, flexShrink: 1 }, style]}>
      {({ pressed }) => (
        <Animated.View style={[rtlRow, { flexGrow: 1, justifyContent: "center", gap: small ? 7 : 10, minHeight: large ? 60 : small ? 48 : 56, paddingVertical: small ? 4 : 11, paddingHorizontal: air ?? (kind === "text" ? 10 : small ? 16 : 20), transform: [{ scale: press.scale }] },
          leaf(large ? "cta" : small ? "small" : "body"), face, (disabled && !busy && (kind === "text" || kind === "dew" || kind === "ivory")) && { opacity: 0.5 }, press.reduced && pressed && { opacity: 0.86 }]}>
          {light.draw(leaf(large ? "cta" : small ? "small" : "body"))}
          {words === null ? says : <Animated.View testID="button-words" style={[rtlRow, { flexShrink: 1, minWidth: 0, gap: small ? 7 : 10, opacity: words as never }]}>{says}</Animated.View>}
        </Animated.View>
      )}
    </Pressable>
  );
}

/** A round button of dew on the green leaf. */
export function DewButton({ icon, label, onPress, size = 44, count, on, disabled, testID, hint, expanded, children, ring }: {
  icon: string; label: string; onPress: () => void; size?: number; count?: number; on?: boolean; disabled?: boolean; testID?: string; hint?: string; expanded?: boolean;
  /** Drawn in place of the icon (a bell that rings, the mark that turns while the page is fetched). */ children?: React.ReactNode; ring?: string;
}) {
  const c = useLeaf(), dew = useDew(), press = useSqueeze(!!disabled, 0.94), light = useGlow(!on);
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} hitSlop={Math.max(0, (52 - size) / 2)} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled, ...(on === undefined ? null : { selected: on }), ...(expanded === undefined ? null : { expanded }) }} aria-expanded={expanded} onPressIn={(event) => { press.onPressIn(); light.onPressIn(event); }} onPressOut={() => { press.onPressOut(); light.onPressOut(); }}>
      {({ pressed }) => (
        <Animated.View style={[{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.5 : 1, transform: [{ scale: press.scale }] }, on ? { backgroundColor: c.ivory } : dew.round, press.reduced && pressed && { opacity: 0.8 }]}>
          {light.draw({ borderRadius: size / 2 })}
          {children ?? <LeafIcon name={icon} size={size >= 60 ? 26 : 23} color={on ? c.onIvory : "#FFFFFF"} />}
          {!!count && <Count n={count} style={{ position: "absolute", top: -3, left: -4 }} ring={ring ?? alpha(c.leaf, 1)} />}
        </Animated.View>
      )}
    </Pressable>
  );
}
