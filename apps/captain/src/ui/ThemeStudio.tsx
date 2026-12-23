// Appearance with a live preview (Muhammad Anees, reference v1.7 section 2): the candidate theme and text size show on
// a miniature of the app before anything is saved. Since 2 December 2026 the preferences keep one draft for everything and one
// «اعتماد التفضيلات» (see Preferences.tsx); a new theme lands with a circular reveal from the point that was pressed.
import React, { useContext, useEffect, useRef } from "react";
import { Animated, Easing, Modal, Platform, Pressable, View, useWindowDimensions } from "react-native";
import { landRun } from "@naturecare/ui";
import { Icon, Text, UiContext, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { palettes } from "./palettes";
import { type Preferences } from "../domain/preferences";

const native = Platform.OS !== "web";
export type Look = Pick<Preferences, "theme" | "font" | "navStyle">;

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

/** Compact example rendered with the candidate palette, including text scale. */
function Preview() {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  return <View testID="theme-preview" accessible accessibilityLabel="معاينة المظهر"
    style={{backgroundColor:colors.bg,padding:12,borderRadius:16,borderWidth:1,borderColor:colors.border,gap:12}}>
    <View style={[s.row,{gap:5}]}><Icon name="eye" size={16}/>
      <Text style={{flex:1,fontWeight:"700"}}>مثال للمظهر</Text><Text style={s.muted}>{prefs.font==="large"?"خط أكبر":"خط عادي"}</Text>
    </View>
    <View style={[s.row,{backgroundColor:colors.card,padding:10,borderRadius:14,gap:6,flexWrap:"wrap"}]}>
      <Icon name="box" size={16}/><Text style={{flex:1,fontWeight:"700"}}>طلب #45 · المزّة</Text>
      <View style={{backgroundColor:colors.primary,borderRadius:10,padding:8}}><Text style={{color:"#fff",fontSize:13}}>فتح الطلب</Text></View>
    </View>
  </View>;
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

/** The miniature of the captain's day, drawn in the candidate look. */
export function ThemePreview({ look }: { look: Look }) {
  const ui = useContext(UiContext);
  return (
    <UiContext.Provider value={{ ...ui, prefs: { ...ui.prefs, ...look } }}>
      <Preview />
    </UiContext.Provider>
  );
}

/** The bottom bar alone, in the candidate shape. */
export function NavShapePreview({ navStyle }: { navStyle: Look["navStyle"] }) {
  const ui = useContext(UiContext);
  const { colors } = useTheme();
  return (
    <UiContext.Provider value={{ ...ui, prefs: { ...ui.prefs, navStyle } }}>
      <View accessible accessibilityLabel="معاينة شكل القائمة" style={{ backgroundColor: colors.bg, borderRadius: 18, borderWidth: 1, borderColor: colors.border, overflow: "hidden", paddingTop: 4 }}>
        <NavPreview />
      </View>
    </UiContext.Provider>
  );
}

/** The three themes as radio rows with their 60/30/10 swatch; the applied one says so. */
export function ThemeList({ value, saved, onChange }: { value: Look["theme"]; saved: Look["theme"]; onChange: (theme: Look["theme"]) => void }) {
  const { colors, s } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="الثيم" style={[s.row,{gap:4,padding:8,flexWrap:"wrap"}]}>
      {(["coast","cedar","night","sun"] as const).map((id) => {
        const palette = palettes[id];
        const selected = value === id;
        return (
          <Pressable
            key={id}
            testID={"theme-" + id}
            accessibilityRole="radio"
            accessibilityLabel={palette.name + (saved === id ? "، المعتمد حالياً" : "")}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(id)}
            style={({pressed})=>[s.row,{flexGrow:1,flexBasis:"47%",minHeight:48,gap:5,justifyContent:"center",backgroundColor:selected?colors.soft:colors.card,borderRadius:12,opacity:pressed?0.76:1}]}
          >
            <View style={{width:22,height:22,borderRadius:11,backgroundColor:palette.primary,alignItems:"center",justifyContent:"center"}}>
              {selected&&<Icon name="check" size={15} color="#fff"/>}
            </View>
            <Text style={{fontWeight:"700",fontSize:14,flexShrink:1}}>{{coast:"الساحل",cedar:"الأخضر",night:"الليل",sun:"الشمس"}[id]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
