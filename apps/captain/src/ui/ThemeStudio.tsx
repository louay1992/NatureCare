// Appearance with a live preview (Muhammad Anees, reference v1.7 section 2): the candidate theme and text size show on
// a miniature of the app before anything is saved. «اعتماد» saves with a circular reveal from the tapped point,
// «تجاهل» drops the candidate, and «الافتراضي» brings back NatureCare green at normal size.
import React, { useContext, useEffect, useRef, useState } from "react";
import { Animated, Easing, Modal, Platform, Pressable, View, useWindowDimensions } from "react-native";
import { Button, Icon, StatusBadge, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { palettes } from "./palettes";
import { defaults, themeIds, type Preferences } from "../domain/preferences";

const native = Platform.OS !== "web";
type Look = Pick<Preferences, "theme" | "font" | "navStyle">;

/** The bottom bar in the candidate shape: current (raised +), circular indicator, or compact. */
function NavPreview() {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const style = prefs.navStyle;
  const icons = ["home", "box", "plus", "store", "wallet"];
  return (
    <View testID={"nav-preview-" + style} style={[s.row, { justifyContent: "space-around", backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border, marginTop: style === "orb" ? 26 : 10, paddingVertical: style === "compact" ? 6 : 8 }]}>
      {icons.map((icon, i) => {
        const active = i === 0;
        if (icon === "plus")
          return (
            <View key={icon} style={{ width: style === "classic" ? 34 : 28, height: style === "classic" ? 34 : 28, borderRadius: 17, backgroundColor: colors.action, alignItems: "center", justifyContent: "center", marginTop: style === "classic" ? -14 : 0 }}>
              <Icon name="plus" size={style === "classic" ? 18 : 15} color="#fff" />
            </View>
          );
        if (active && style === "orb")
          return (
            <View key={icon} style={{ alignItems: "center", width: 44 }}>
              <View style={{ marginTop: -30, width: 40, height: 40, borderRadius: 20, borderWidth: 4, borderColor: colors.card, backgroundColor: colors.action, alignItems: "center", justifyContent: "center" }}>
                <Icon name={icon} size={16} color="#fff" />
              </View>
              <Text style={{ fontSize: 10, color: colors.primary, fontWeight: "700" }}>اليوم</Text>
            </View>
          );
        return (
          <View key={icon} style={{ alignItems: "center", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10, backgroundColor: active && style === "classic" ? colors.soft : "transparent" }}>
            <Icon name={icon} size={style === "compact" ? 16 : 18} color={active ? colors.primary : colors.muted} />
          </View>
        );
      })}
    </View>
  );
}

/** A miniature of the captain's day in the candidate look: header, an order card with its action, the bottom bar. */
function Preview() {
  const { colors, s } = useTheme();
  return (
    <View
      testID="theme-preview"
      accessible
      accessibilityLabel="معاينة المظهر"
      style={{ backgroundColor: colors.bg, borderRadius: 22, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}
    >
      <View style={[s.row, { paddingHorizontal: 12, paddingVertical: 10, gap: 8 }]}>
        <View style={{ width: 30, height: 30, borderRadius: 10, backgroundColor: colors.navy }} />
        <Text style={{ flex: 1, fontWeight: "700" }}>اليوم</Text>
        <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
          <Icon name="bell" size={15} color={colors.text} />
        </View>
      </View>
      <View style={{ marginHorizontal: 12, backgroundColor: colors.navy, borderRadius: 18, padding: 12, gap: 6 }}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <StatusBadge label="قيد التوصيل" tone="info" icon="truck" />
          <Text style={{ color: colors.headerText, fontSize: 12 }}>الطلب التالي</Text>
        </View>
        <Text style={{ color: "#fff", fontWeight: "700", fontSize: 18 }}>سارة أحمد</Text>
        <Text style={{ color: "#fff", fontWeight: "700", fontSize: 20, fontVariant: ["tabular-nums"] }}>65,000 ل.س</Text>
        <View style={[s.row, { minHeight: 40, borderRadius: 20, backgroundColor: colors.accent, justifyContent: "center", gap: 6 }]}>
          <Icon name="check" size={16} color={colors.onAccent} />
          <Text style={{ color: colors.onAccent, fontWeight: "700" }}>تم التسليم</Text>
        </View>
      </View>
      <View style={[s.row, { marginHorizontal: 12, marginTop: 8, backgroundColor: colors.card, borderRadius: 14, padding: 10, gap: 8, borderWidth: 1, borderColor: colors.border }]}>
        <Icon name="box" size={18} color={colors.primary} />
        <Text style={{ flex: 1 }}>جهّز منتجات الطلبات</Text>
        <Text style={[s.muted, { fontSize: 12 }]}>3 قطع</Text>
      </View>
      <NavPreview />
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
    Animated.timing(grow, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.cubic), useNativeDriver: native }).start(() => {
      covered.current();
      Animated.timing(fade, { toValue: 0, duration: 220, delay: 80, useNativeDriver: native }).start(() => done.current());
    });
  }, [at, grow, fade]);
  if (!at) return null;
  // The radius that reaches the farthest corner from the tap.
  const r = Math.ceil(Math.hypot(Math.max(at.x, width - at.x), Math.max(at.y, height - at.y))) + 8;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => {}}>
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
    </Modal>
  );
}

export function ThemeStudio({ value, onApply }: { value: Look; onApply: (look: Look) => void }) {
  const ui = useContext(UiContext);
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [look, setLook] = useState<Look>(value);
  const [reveal, setReveal] = useState<{ x: number; y: number; color: string } | null>(null);
  // A saved change made elsewhere (reset, another device) replaces an untouched candidate.
  const [base, setBase] = useState(value);
  if (base.theme !== value.theme || base.font !== value.font || base.navStyle !== value.navStyle) {
    setBase(value);
    setLook(value);
  }
  const dirty = look.theme !== value.theme || look.font !== value.font || look.navStyle !== value.navStyle;
  const isDefault = look.theme === defaults.theme && look.font === defaults.font && look.navStyle === defaults.navStyle;
  const apply = (x: number, y: number) => {
    if (!dirty) return;
    if (motion && look.theme !== value.theme) setReveal({ x, y, color: palettes[look.theme].bg });
    else onApply(look);
  };
  return (
    <View style={{ gap: 12 }}>
      <UiContext.Provider value={{ ...ui, prefs: { ...ui.prefs, ...look } }}>
        <Preview />
      </UiContext.Provider>
      <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
        {themeIds.map((id) => {
          const palette = palettes[id];
          const selected = look.theme === id;
          return (
            <Pressable
              key={id}
              testID={"theme-" + id}
              accessibilityRole="radio"
              accessibilityLabel={palette.name + (value.theme === id ? "، المعتمد حالياً" : "")}
              accessibilityState={{ checked: selected }}
              onPress={() => setLook({ ...look, theme: id })}
              style={[s.row, { minHeight: 52, paddingHorizontal: 12, paddingVertical: 8, gap: 10, backgroundColor: selected ? colors.soft : colors.card, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.primary : colors.border, borderRadius: 14 }]}
            >
              <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: selected ? colors.primary : colors.field, alignItems: "center", justifyContent: "center" }}>
                {selected && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} />}
              </View>
              <Text style={{ flex: 1, fontWeight: "700" }}>{palette.name}</Text>
              {value.theme === id && <Text style={[s.muted, { fontSize: 12 }]}>المعتمد</Text>}
              <View style={{ width: 64, height: 20, borderRadius: 6, overflow: "hidden", flexDirection: "row", flexShrink: 0, borderWidth: 1, borderColor: colors.border }}>
                <View style={{ flex: 6, backgroundColor: palette.bg }} />
                <View style={{ flex: 3, backgroundColor: palette.navy }} />
                <View style={{ flex: 1, backgroundColor: palette.accent }} />
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: "700" }}>حجم النص</Text>
        <View accessibilityRole="radiogroup" style={[s.row, { gap: 8 }]}>
          {(
            [
              ["normal", "عادي"],
              ["large", "كبير"],
            ] as const
          ).map(([k, label]) => (
            <Pressable
              key={k}
              accessibilityRole="radio"
              accessibilityLabel={"حجم النص " + label}
              accessibilityState={{ checked: look.font === k }}
              onPress={() => setLook({ ...look, font: k })}
              style={[s.chip, { flex: 1, justifyContent: "center", borderWidth: look.font === k ? 2 : 1, borderColor: look.font === k ? colors.primary : colors.border, backgroundColor: look.font === k ? colors.soft : colors.card }]}
            >
              <Text style={{ fontWeight: look.font === k ? "700" : "400", fontSize: k === "large" ? 17 : 15 }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: "700" }}>شكل القائمة السفلية</Text>
        <View accessibilityRole="radiogroup" style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
          {(
            [
              ["classic", "الشريط الحالي"],
              ["orb", "المؤشر الدائري"],
              ["compact", "المدمج"],
            ] as const
          ).map(([k, label]) => (
            <Pressable
              key={k}
              testID={"nav-" + k}
              accessibilityRole="radio"
              accessibilityLabel={"شكل القائمة " + label}
              accessibilityState={{ checked: look.navStyle === k }}
              onPress={() => setLook({ ...look, navStyle: k })}
              style={[s.chip, { borderWidth: look.navStyle === k ? 2 : 1, borderColor: look.navStyle === k ? colors.primary : colors.border, backgroundColor: look.navStyle === k ? colors.soft : colors.card }]}
            >
              {look.navStyle === k && <Icon name="check" size={16} />}
              <Text style={{ fontSize: 14, fontWeight: look.navStyle === k ? "700" : "400" }}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Text style={s.muted}>{dirty ? "المعاينة لا تُحفظ قبل «اعتماد»." : "60% للخلفيات، 30% للون الداعم، 10% للإبراز."}</Text>
      <View style={[s.row, { gap: 8 }]}>
        <View style={{ flex: 1 }}>
          <Pressable
            testID="theme-apply"
            accessibilityRole="button"
            accessibilityLabel="اعتماد المظهر"
            accessibilityState={{ disabled: !dirty }}
            disabled={!dirty}
            onPress={(e) => apply(e.nativeEvent.pageX, e.nativeEvent.pageY)}
            style={[s.row, { minHeight: 52, borderRadius: 26, justifyContent: "center", gap: 8, backgroundColor: colors.action, opacity: dirty ? 1 : 0.45 }]}
          >
            <Icon name="check" size={20} color="#fff" />
            <Text numberOfLines={1} style={{ color: "#fff", fontWeight: "700", fontSize: 17 }}>
              اعتماد
            </Text>
          </Pressable>
        </View>
        <Button style={{ flex: 1 }} outline label="تجاهل" icon="x" disabled={!dirty} onPress={() => setLook(value)} testID="theme-discard" />
      </View>
      <Button outline label="الافتراضي" icon="undo" disabled={isDefault} onPress={() => setLook({ theme: defaults.theme, font: defaults.font, navStyle: defaults.navStyle })} testID="theme-default" />
      <CircularReveal
        at={reveal}
        onCovered={() => onApply(look)}
        onDone={() => setReveal(null)}
      />
    </View>
  );
}
