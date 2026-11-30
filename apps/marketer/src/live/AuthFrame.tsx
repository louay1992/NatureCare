import React, { useEffect } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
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

export function AuthFrame({ title, subtitle, alternate = false, appearance, children }: {
  title: string;
  subtitle: string;
  alternate?: boolean;
  appearance?: AppearanceOptions;
  children: React.ReactNode;
}) {
  return <ThemeProvider value={appearance ?? "night"}>
    <AuthLayout title={title} subtitle={subtitle} alternate={alternate}>{children}</AuthLayout>
  </ThemeProvider>;
}

function AuthLayout({ title, subtitle, alternate, children }: {
  title: string;
  subtitle: string;
  alternate: boolean;
  children: React.ReactNode;
}) {
  const color = usePalette();
  const theme = useThemeName();
  const report = useChrome();
  useEffect(() => {
    report(color.heroFrom, true);
    return () => report(color.ivory, isDark(theme));
  }, [color.heroFrom, color.ivory, report, theme]);
  const styles = useStyles();
  const offset = useSharedValue(alternate ? -72 : 72);
  useEffect(() => { offset.set(timing(0, 360)); }, [offset]);
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }, { skewY: "-8deg" }],
  }));
  return (
    <KeyboardAvoidingView style={styles.scene} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.backdrop]}>
      <LinearGradient colors={[color.heroFrom, color.heroTo, color.heroFrom]}
        start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.85 }} style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[styles.panel, panel]}>
        <LinearGradient colors={[color.heroTo, color.heroFrom]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.scroll}>
        <View style={styles.column}>
          <View style={styles.identity}>
            <View style={styles.seal}><LiveBrandMark size={48} label="شعار NatureCare" /></View>
            <View style={styles.identityText}>
              <Txt kind="display" tone="onHero" style={styles.wordmark}>NatureCare</Txt>
              <Txt kind="small" style={styles.subtitle}>{subtitle}</Txt>
            </View>
          </View>
          <Animated.View entering={FadeInUp.duration(240).reduceMotion(ReduceMotion.System)} style={styles.glass}>
            <Txt kind="title" tone="onHero" accessibilityRole="header">{title}</Txt>
            {children}
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthLink({ title, onPress, expanded, disabled, icon: Icon }: {
  title: string;
  onPress: () => void;
  expanded?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
}) {
  const color = usePalette();
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{ expanded, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.link, (pressed || disabled) && styles.muted]}>
    {Icon && <Icon size={18} color={color.heroMuted} aria-hidden />}
    <Txt kind="small" style={styles.linkLabel}>{title}</Txt>
  </Pressable>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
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
  linkLabel: { flex: 1, minWidth: 0, textAlign: "center", color: color.heroMuted, textDecorationLine: "underline" },
  muted: { opacity: 0.58 },
}));
