import React, { useEffect } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { KeyboardRoom } from "@naturecare/ui";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInUp, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import type { LucideIcon } from "lucide-react-native";
import { useChrome } from "../design/Chrome";
import { ThemeProvider, themedStyles, usePalette, useThemeName } from "../design/Theme";
import type { AppearanceOptions } from "../design/appearance";
import { Txt } from "../design/kit";
import { timing } from "../design/motion";
import { font, space, touch } from "../design/tokens";
import { isDark } from "../design/palettes";
import { LiveBrandMark } from "./BrandLogo";

export function AuthFrame({ title, subtitle, alternate = false, appearance, publicAuth = false, children }: {
  title: string;
  subtitle: string;
  alternate?: boolean;
  appearance?: AppearanceOptions;
  publicAuth?: boolean;
  children: React.ReactNode;
}) {
  return <ThemeProvider value={appearance ?? (publicAuth ? "nature" : "night")}>
    <AuthLayout title={title} subtitle={subtitle} alternate={alternate} publicAuth={publicAuth}>{children}</AuthLayout>
  </ThemeProvider>;
}

function AuthLayout({ title, subtitle, alternate, publicAuth, children }: {
  title: string;
  subtitle: string;
  alternate: boolean;
  publicAuth: boolean;
  children: React.ReactNode;
}) {
  const color = usePalette();
  const theme = useThemeName();
  const report = useChrome();
  useEffect(() => {
    report(publicAuth ? color.ivory : color.heroFrom, !publicAuth);
    return () => report(color.ivory, isDark(theme));
  }, [color.heroFrom, color.ivory, publicAuth, report, theme]);
  const styles = useStyles();
  const offset = useSharedValue(alternate ? -72 : 72);
  useEffect(() => { offset.set(timing(0, 360)); }, [offset]);
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }, { skewY: "-8deg" }],
  }));
  return (
    // On the web the on-screen keyboard ends the scene (KeyboardRoom), and the focused field comes into view with the
    // form's action under it when both fit («إنشاء الحساب» under «كود الفريق»), so she never closes the keyboard to send.
    <KeyboardRoom reveal style={[styles.scene, publicAuth && styles.publicScene]} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop, publicAuth && {opacity:0.065}]}>
      <LinearGradient colors={[color.heroFrom, color.heroTo, color.heroFrom]}
        start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.85 }} style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[styles.panel, panel]}>
        <LinearGradient colors={[color.heroTo, color.heroFrom]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={[styles.scroll,publicAuth && styles.publicScroll]}>
        <View style={[styles.column,publicAuth && styles.publicColumn]}>
          <View style={[styles.identity,publicAuth && styles.publicIdentity]}>
            <View style={[styles.seal,publicAuth && {backgroundColor:color.surface,borderColor:color.line}]}><LiveBrandMark animated size={48} label="شعار NatureCare" /></View>
            <View style={styles.identityText}>
              <Txt kind="display" tone={publicAuth ? "brand" : "onHero"} style={styles.wordmark}>NatureCare</Txt>
              <Txt kind="small" style={[styles.subtitle,publicAuth && {color:color.inkSoft}]}>{subtitle}</Txt>
            </View>
          </View>
          <Animated.View entering={FadeInUp.duration(240).reduceMotion(ReduceMotion.System)} style={[styles.glass,publicAuth && styles.publicGlass]}>
            {publicAuth && <View style={styles.eyebrow}><View style={[styles.statusDot,{backgroundColor:color.brand}]} /><Txt kind="caption" tone="brand">{alternate ? "خطوتك الأولى مع NatureCare" : "مساحتك للبيع والإنجاز"}</Txt></View>}
            <Txt kind="title" tone={publicAuth ? undefined : "onHero"} accessibilityRole="header">{title}</Txt>
            {children}
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardRoom>
  );
}

export function AuthLink({ title, onPress, expanded, disabled, publicAuth = false, icon: Icon }: {
  title: string;
  onPress: () => void;
  expanded?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  publicAuth?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{ expanded, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.link, (pressed || disabled) && styles.muted]}>
    {Icon && <Icon size={18} color={publicAuth ? color.brand : color.heroMuted} aria-hidden />}
    <Txt kind="small" style={[styles.linkLabel,{color:publicAuth ? color.brand : color.heroMuted}]}>{title}</Txt>
  </Pressable>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  publicScene: { backgroundColor: color.ivory },
  publicScroll: { paddingVertical: space.lg },
  publicColumn: { gap: space.lg },
  publicIdentity: { paddingHorizontal: space.xs },
  publicGlass: { backgroundColor:color.surface,borderColor:color.line,padding:space.lg,borderRadius:28,boxShadow:"0 12px 30px rgba(10,40,24,0.06)" },
  eyebrow: {flexDirection:"row-reverse",alignItems:"center",gap:space.sm},
  statusDot:{width:6,height:6,borderRadius:3},
  scene: { flex: 1, backgroundColor: color.heroFrom },
  backdrop: { overflow: "hidden" },
  scroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: space.lg, paddingVertical: space.xl },
  column: { width: "100%", maxWidth: 488, gap: space.xl },
  panel: { position: "absolute", top: -86, right: -70, left: -70, height: "58%", borderBottomWidth: 1, borderColor: color.fieldLine, opacity: 0.62 },
  identity: { flexDirection: "row-reverse", alignItems: "center", gap: space.md, paddingHorizontal: space.md },
  seal: { width: 60, height: 60, alignItems: "center", justifyContent: "center", borderRadius: corners.lg,
    borderWidth: 1, borderColor: color.fieldLine, backgroundColor: color.heroFrom },
  identityText: { flex: 1, minWidth: 0 },
  wordmark: { fontFamily: font.wordmark, fontSize: 30, lineHeight: 39, writingDirection: "ltr" },
  subtitle: { color: color.heroMuted },
  glass: { padding: space.xl, gap: space.lg, borderWidth: 1, borderColor: color.fieldLine, borderRadius: corners.xl,
    backgroundColor: color.authGlass },
  link: { minHeight: touch, alignSelf: "stretch", paddingHorizontal: space.sm, paddingVertical: space.xs, alignItems: "center", justifyContent: "center", flexDirection: "row-reverse", gap: space.sm },
  linkLabel: { flex: 1, minWidth: 0, textAlign: "center", color: color.brand, textDecorationLine: "underline" },
  muted: { opacity: 0.58 },
}));
