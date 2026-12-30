// The colours and the letters of the app, shown before they are kept: each palette is a small page of the app drawn in it, and one real line
// answers the size of the letters. A palette that is kept opens from the finger that chose it (CircularReveal).
import React, { useContext, useEffect, useRef } from "react";
import { Animated, Easing, Modal, Platform, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { L, LeafGround, Mark, OrderRow, Squeeze, landRun, leaf, useLeaf } from "@naturecare/ui";
import { UiContext } from "./primitives";
import { useAnimatedValue } from "./animation";
import { KitTheme } from "./KitBridge";
import { choiceNames } from "../domain/prefChanges";
import { themeIds, type Preferences } from "../domain/preferences";

const native = Platform.OS !== "web";
const rtlRow = { flexDirection: "row-reverse", alignItems: "center" } as const;

/** What stands in it is drawn with choices that are not kept yet, by the same parts as the app itself. */
export function Dressed({ prefs, children }: { prefs: Partial<Preferences>; children: React.ReactNode }) {
  const ui = useContext(UiContext);
  return <UiContext.Provider value={{ ...ui, prefs: { ...ui.prefs, ...prefs } }}><KitTheme>{children}</KitTheme></UiContext.Provider>;
}

const said: Record<Preferences["theme"], string> = { cedar: "المعتاد", sun: "أوضح في الضوء القوي", coast: "أزرق هادئ", night: "للعتمة" };
const order: readonly Preferences["theme"][] = ["cedar", "sun", "coast", "night"].filter((id): id is Preferences["theme"] => (themeIds as readonly string[]).includes(id));

/** A page of the app the size of a stamp: his order on the leaf, the next one on the paper, and the button. */
function Mini({ ring }: { ring: string }) {
  const c = useLeaf(), figures = { writingDirection: "ltr" as const, lineHeight: undefined }, still = { allowFontScaling: false, selectable: false };
  const flat = { lineHeight: undefined } as const, { width } = useWindowDimensions(), small = width < 360;
  return (
    <View style={[{ backgroundColor: c.leaf, borderRadius: 28, borderBottomLeftRadius: 10, boxShadow: ring }]}>
      <View style={{ overflow: "hidden", borderRadius: 28, borderBottomLeftRadius: 10 }}>
        <LeafGround tone="" />
        <View style={[rtlRow, { height: 72, paddingHorizontal: small ? 10 : 12, gap: small ? 6 : 8 }]}>
          <L {...still} size={small ? 26 : 33} weight={800} color="#FFFFFF" style={figures}>45</L>
          <View style={{ flex: 1, minWidth: 0 }}>
            <L {...still} size={12} weight={600} color="#FFFFFF" numberOfLines={1} style={flat}>{small ? "سمر" : "سمر حمدان"}</L>
            <L {...still} size={12} weight={600} color="#FFFFFF" numberOfLines={1} style={flat}>{small ? "215,000" : "215,000 ل.س"}</L>
          </View>
        </View>
        <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 9, paddingVertical: 12, gap: 10 }}>
          <View style={[rtlRow, { gap: 5, minHeight: 30 }]}>
            <View style={[{ width: 24, height: 26, alignItems: "center", justifyContent: "center", backgroundColor: c.tint }, leaf("dot")]}><L {...still} size={12} weight={700} color={c.primary} style={figures}>46</L></View>
            <L {...still} size={10.5} weight={600} color={c.text} numberOfLines={1} style={[flat, { flex: 1 }]}>{small ? "سمر" : "سمر حمدون"}</L>
            <L {...still} size={10.5} weight={700} color={c.text} numberOfLines={1} style={figures}>187,500</L>
          </View>
          <View style={[{ minHeight: 30, alignItems: "center", justifyContent: "center", backgroundColor: c.action }, leaf("check")]}><L {...still} size={12.5} weight={700} color="#FFFFFF" style={flat}>راجع ثم سلّم</L></View>
        </View>
      </View>
    </View>
  );
}

/** The four palettes, two by two. */
export function ThemeTiles({ value, onChange }: { value: Preferences["theme"]; onChange: (theme: Preferences["theme"]) => void }) {
  const c = useLeaf(), tile = (id: Preferences["theme"]) => {
    const on = id === value;
    return (
      <Squeeze key={id} testID={"theme-" + id} accessibilityRole="radio" aria-checked={on} accessibilityState={{ checked: on }} accessibilityLabel={`${choiceNames.theme[id]}، ${said[id]}`} onPress={() => { if (!on) onChange(id); }} to={0.97} style={{ flex: 1, minWidth: 0 }} face={{ gap: 10 }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none">
          <Dressed prefs={{ theme: id, font: "normal" }}><Mini ring={on ? `0px 0px 0px 3px ${c.bg}, 0px 0px 0px 6px ${c.action}` : `0px 0px 0px 1px ${c.hair}`} /></Dressed>
        </View>
        <View style={[rtlRow, { alignItems: "flex-start", gap: 8, paddingHorizontal: 4 }]}>
          <Mark kind="radio" on={on} />
          <View style={{ flex: 1, minWidth: 0 }}><L weight={600}>{choiceNames.theme[id]}</L><L size={13} color={c.muted}>{said[id]}</L></View>
        </View>
      </Squeeze>
    );
  };
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="ألوان التطبيق" style={{ gap: 16, paddingHorizontal: 1, paddingVertical: 6 }}>
      {[0, 2].map((i) => <View key={i} style={[rtlRow, { alignItems: "flex-start", gap: 14 }]}>{order.slice(i, i + 2).map(tile)}</View>)}
    </View>
  );
}

/** One line of his list in the colours and the letters he is choosing. */
export function LiveLine({ prefs, style }: { prefs: Pick<Preferences, "theme" | "font">; style?: StyleProp<ViewStyle> }) {
  return <Dressed prefs={prefs}><Line style={style} /></Dressed>;
}
function Line({ style }: { style?: StyleProp<ViewStyle> }) {
  const c = useLeaf();
  return (
    <View testID="theme-preview" accessible accessibilityLabel="هكذا يظهر الطلب في القائمة" style={[{ backgroundColor: c.bg, borderRadius: 24, paddingHorizontal: 10 }, style]}>
      <OrderRow no={45} tone="now" name="سمر حمدان" place="الطابق 3، بناء الياسمين 14" amount="215,000" amountColor={c.text} lines={[{ icon: "note", text: "الجرس معطّل، اتصل عند وصولك", tone: "quiet" }]} />
    </View>
  );
}

/** Circular reveal: the new background grows from the tapped point, the theme switches underneath, then it fades. */
export function CircularReveal({ at, onCovered, onDone }: { at: { x: number; y: number; color: string } | null; onCovered: () => void; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const grow = useAnimatedValue(0),
    fade = useAnimatedValue(1);
  const covered = useRef(onCovered),
    done = useRef(onDone);
  useEffect(() => {
    covered.current = onCovered;
    done.current = onDone;
  }, [onCovered, onDone]);
  useEffect(() => {
    if (!at) return;
    grow.setValue(0);
    fade.setValue(1);
    // The window covers the whole app until `done`: both steps come even if the phone never reports an end.
    landRun(Animated.timing(grow, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }), () => {
      covered.current();
      landRun(Animated.timing(fade, { toValue: 0, duration: 220, delay: 80, useNativeDriver: native }), () => done.current(), 300);
    }, 420);
  }, [at, grow, fade]);
  if (!at) return null;
  // The radius that reaches the farthest corner from the tap.
  const r = Math.ceil(Math.hypot(Math.max(at.x, width - at.x), Math.max(at.y, height - at.y))) + 8;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => {}}>
      {/* A modal renders outside the app root, which fixes the direction to ltr (rows mirror with row-reverse); without
          the same direction here the web page's rtl mirrors the menu a second time. */}
      <View style={{ flex: 1, direction: "ltr" }}>
      <Animated.View pointerEvents="none" style={{ flex: 1, opacity: fade }}>
        <Animated.View
          style={{
            position: "absolute",
            left: at.x - r,
            top: at.y - r,
            width: r * 2,
            height: r * 2,
            borderRadius: r,
            backgroundColor: at.color,
            transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [0.01, 1] }) }],
          }}
        />
      </Animated.View>
      </View>
    </Modal>
  );
}
