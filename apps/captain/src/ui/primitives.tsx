// The controls every screen of the captain's app uses, in the shapes of the approved design. Each is a thin hand on the kit's part
// (packages/naturecare-ui/src/leaf): the names and what they take stay the app's own. base.tsx holds the theme, the text and the shared shapes;
// Sheet.tsx the window that rises from the foot of the screen.
import { useAnimatedValue } from "./animation";
import { parseTabs, placeOrder } from "../domain/navigation";
import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Animated, AppState, Platform, View, useWindowDimensions, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { Ground, LeafButton, PaleFlower, RoundButton, duration as motionDuration, ease, type ButtonKind } from "@naturecare/ui";
import { Text, UiContext, useMotion, useTheme } from "./base";
export { Icon, Text, UiContext, useFit, useLetters, useMotion, useSystemReducedMotion, useTheme, themes, toneColors, type Tone } from "./base";
export { Sheet, useKeyboardHold, type Anchor } from "./Sheet";

/** A button of the app. One main button on a page, on its own colour; `outline` the quiet one beside it, on a tint; `accent` gold, for what
 *  waits for him; `compact` the small one inside a card or a line. */
export function Button({ label, onPress, icon, color, outline = false, accent = false, compact = false, disabled = false, busy, style, testID, about }: {
  label: string;
  /** What it is about, for a screen reader, where several buttons on a page say the same word. */
  about?: string;
  onPress: (event: GestureResponderEvent) => void;
  icon?: string; color?: string; outline?: boolean; accent?: boolean; compact?: boolean; field?: boolean; disabled?: boolean; busy?: boolean;
  style?: StyleProp<ViewStyle>; testID?: string;
}) {
  const { colors } = useTheme();
  // Existing forms already bind their progress text and disabled state to the pending request.
  const pending = busy ?? (disabled && /^جار[ٍي]?\s/.test(label));
  const kind: ButtonKind = outline ? (color === colors.red ? "dangerQuiet" : "second") : color === colors.red ? "danger" : accent ? "gold" : "main";
  // The red and the green of words are pale at night: under white words a filled button takes the ground made for it.
  const own = color && color !== colors.red && color !== colors.green && color !== colors.primary && color !== colors.action ? color : undefined;
  const ground = outline ? (color === colors.green ? colors.successFill : color === colors.warning ? colors.warningFill : undefined) : own;
  return (
    <LeafButton testID={testID} label={label} name={about ? label + ": " + about : undefined} onPress={onPress} kind={kind} size={compact ? "small" : "medium"} icon={icon} busy={pending} disabled={disabled}
      ground={ground} ink={outline && color ? color : undefined} lines={Platform.OS === "web" || label.length > 18 ? 2 : 1} style={style} />
  );
}
/** Copies, and says so where it was pressed: the icon turns into a check for a moment. */
export function CopyButton({ value, label, compact }: { value: string; label: string; compact?: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(t);
  }, [done]);
  return <RoundButton icon={done ? "check" : "copy"} label={done ? "تم النسخ" : "نسخ " + label} size={compact ? 44 : 48} quiet={compact} box={!compact}
    onPress={() => { void import("expo-clipboard").then((c) => c.setStringAsync(value)).then(() => setDone(true)).catch(() => {}); }} />;
}
/** A surface: one thing and what belongs to it. */
export function Card({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { s } = useTheme();
  return <Ground testID={testID} style={[s.card, style]}>{children}</Ground>;
}
/** Nothing here yet: the pale flower with what belongs here in its heart, what that means, and the way on when there is one. */
export function Empty({ title = "لا توجد بيانات بعد", detail, icon = "box", testID, children }: {
  title?: string; detail?: string; icon?: string; testID?: string;
  /** An optional way forward under the text (one action). */ children?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View testID={testID} style={{ alignItems: "center", paddingVertical: 30, paddingHorizontal: 20, gap: 6 }}>
      <PaleFlower icon={icon} />
      <Text style={{ fontWeight: "700", fontSize: 20, textAlign: "center", marginTop: 8 }}>{title}</Text>
      {detail && <Text style={{ color: colors.muted, textAlign: "center", maxWidth: 420 }}>{detail}</Text>}
      {children && <View style={{ marginTop: 12, alignSelf: "stretch", alignItems: "center" }}>{children}</View>}
    </View>
  );
}
export type ScreenMotionKind = "fade" | "forward" | "back";
const screenMotion = {
  fade: { duration: motionDuration.feedback, distance: 0, opacity: 0.94 },
  forward: { duration: motionDuration.enter, distance: -28, opacity: 0.88 },
  back: { duration: motionDuration.enter, distance: 28, opacity: 0.88 },
} satisfies Record<ScreenMotionKind, { duration: number; distance: number; opacity: number }>;

export function Motion({
  children,
  identity,
  testID,
  fill = true,
  kind = "fade",
}: {
  children: React.ReactNode;
  identity: string;
  testID?: string;
  fill?: boolean;
  kind?: ScreenMotionKind;
}) {
  const a = useAnimatedValue(1);
  const motion = useMotion();
  const previous = useRef(identity);
  const [moving, setMoving] = useState<number|null>(null);
  const {prefs}=useContext(UiContext);
  const bar=placeOrder(parseTabs(prefs.navTabs,prefs.privateProfit)).join(",");
  const { width, height } = useWindowDimensions();
  const { duration, distance, opacity } = screenMotion[kind];
  useLayoutEffect(() => {
    const order=bar.split(",");
    const origin=order.indexOf(previous.current),destination=order.indexOf(identity);
    const changed = previous.current !== identity;
    previous.current = identity;
    a.stopAnimation();
    if (!motion || !changed) {
      a.setValue(1);
      setMoving(null);
      return;
    }
    let live = true;
    const settle = () => {
      if (!live) return;
      a.stopAnimation();
      a.setValue(1);
      setMoving(null);
    };
    // Destinations on the RTL bar follow the actual order picked by this captain.
    const delta=kind==="fade" && origin>=0 && destination>=0 ? Math.sign(origin-destination)*18 : distance;
    setMoving(delta);
    a.setValue(0);
    const run = Animated.timing(a, {
      toValue: 1,
      duration,
      easing: ease.out,
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    // Native transitions can be interrupted by backgrounding or rapid navigation. A starting offset is temporary.
    const deadline = setTimeout(settle, duration + 120);
    const appState = AppState.addEventListener("change", settle);
    run.start(({ finished }) => { if (finished) settle(); });
    return () => {
      live = false;
      clearTimeout(deadline);
      appState.remove();
      run.stop();
      a.setValue(1);
    };
  }, [identity, motion, a, duration, width, height, bar, kind, distance]);
  return (
    <Animated.View
      testID={testID}
      style={{
        flex: fill ? 1 : undefined,
        minWidth: 0,
        alignSelf: "stretch",
        ...(motion && moving!==null && {
          opacity: a.interpolate({ inputRange: [0, 1], outputRange: [opacity, 1] }),
          ...(moving !== 0 && { transform: [
            { translateX: a.interpolate({ inputRange: [0, 1], outputRange: [moving, 0] }) },
            { scale: a.interpolate({ inputRange: [0, 1], outputRange: [kind==="back"?1.009:.991, 1] }) },
          ] }),
        }),
      }}
    >
      {children}
    </Animated.View>
  );
}
