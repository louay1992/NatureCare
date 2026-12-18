import React, { createContext, useContext, useEffect } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Path } from "react-native-svg";
import { GradientFill, KeyboardRoom } from "@naturecare/ui";
import Animated, { FadeIn, FadeInUp, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import type { LucideIcon } from "lucide-react-native";
import { useChrome } from "../design/Chrome";
import { ThemeProvider, themedStyles, usePalette, useThemeName } from "../design/Theme";
import type { AppearanceOptions } from "../design/appearance";
import { Txt } from "../design/kit";
import { timing } from "../design/motion";
import { font, space, touch } from "../design/tokens";
import { isDark } from "../design/palettes";
import { leaveTest, makeTestDevice, pairedTag, activateTestDevice } from "./otpPairing";
import { LiveBrandMark } from "./BrandLogo";

/*
 * The public sign-in and sign-up pages (owner's auth brief, 7 December 2026). One column inside the safe area: the
 * app's name stays fixed on a calm NatureCare backdrop (a deep green band, ivory below, faint leaves), and under it a
 * glossy glass card holds the form. Only the card turns between the two faces (AuthPages): the name and the backdrop
 * stay put, so the eye keeps its place while the card flips.
 *
 * The glass is a translucent ivory fill (about 72%) on the surface layer only, with a broad diagonal reflection, a
 * lighter top edge and a soft gleam at the corners; the title, fields and buttons on it are fully opaque. There is no
 * blur on native (no blur module in the app); on the web the browser blurs what is behind it.
 *
 * Other screens (the temporary password, the lock) keep the dark frame below, without a stage.
 */
const AuthStage = createContext(false);

/** The fixed part of the public pages: backdrop, safe column and the app's name. Children are the card(s). */
export function AuthScene({ subtitle, page, children, onTrial }: { onTrial?: (proof: string) => Promise<boolean>; subtitle: string; page?: string; children: React.ReactNode }) {
  return <ThemeProvider value="nature"><AuthStage.Provider value><PublicScene onTrial={onTrial} subtitle={subtitle} page={page}>{children}</PublicScene></AuthStage.Provider></ThemeProvider>;
}

function PublicScene({ subtitle, page, children, onTrial }: { onTrial?: (proof: string) => Promise<boolean>; subtitle: string; page?: string; children: React.ReactNode }) {
  const [device, setDevice] = React.useState<Awaited<ReturnType<typeof makeTestDevice>>>();
  const [paired, setPaired] = React.useState(pairedTag);
  const [trialError, setTrialError] = React.useState(false);
  const [problem, setProblem] = React.useState(false);
  const openPairing = () => {
    if (device || paired) return;
    setTrialError(false); setProblem(false);
    void makeTestDevice().then(setDevice, () => setProblem(true));
  };
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (page && Platform.OS === "web") scroll.current?.scrollTo({ y: 0, animated: false });
  }, [page]);
  const color = usePalette();
  const report = useChrome();
  const styles = useStyles();
  useEffect(() => {
    // The status bar sits on the green band: light content on it.
    report(color.heroFrom, true);
    return () => report(color.ivory, false);
  }, [color.heroFrom, color.ivory, report]);
  return (
    // On the web the on-screen keyboard ends the scene (KeyboardRoom), and the focused field comes into view with the
    // form's action under it when both fit («إنشاء الحساب» under «كود الفريق»), so she never closes the keyboard to send.
    <KeyboardRoom reveal style={styles.publicScene} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <Backdrop />
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.publicScroll}>
        <View style={styles.publicColumn}>
          <Pressable style={({ pressed }) => [styles.publicIdentity, pressed && styles.identityPressed]} accessible accessibilityLabel={"NatureCare، " + subtitle}
            accessibilityRole="button" accessibilityHint="اضغطي مطوّلاً لإظهار معرّف اختبار المالك"
            onLongPress={openPairing} delayLongPress={900}
            accessibilityActions={[{ name: "activate", label: "معرّف اختبار المالك" }]}
            onAccessibilityAction={openPairing}>
            <Txt kind="display" tone="onHero" style={styles.publicWordmark}>NatureCare</Txt>
            <Txt kind="small" style={styles.publicSubtitle}>{subtitle}</Txt>
          </Pressable>
          {problem && <Txt tone="onHero" accessibilityRole="alert">تعذّر إنشاء المعرّف. أعيدي المحاولة.</Txt>}
          {!!(device || paired) && <View style={[styles.card, { backgroundColor: color.ivory, padding: space.lg, gap: space.sm }]}>
            <Txt kind="heading">{paired ? "جهاز اختبار · بانتظار تحقق الخادم" : "ربط جهاز الاختبار"}</Txt>
            <Txt kind="small">{paired ? "يعمل الرمز المؤقت بموافقة المالك فقط. استعادة كلمة المرور عبر راسل." :
              "انسخي المعرّف إلى إعدادات راسل في لوحة المالك، ثم ابدئي الاختبار هنا. يبقى الربط حتى إغلاق التطبيق أو تحديث الصفحة."}</Txt>
            <Txt selectable style={{ writingDirection: "ltr", textAlign: "center" }}>{paired ?? device?.tag}</Txt>
            {device && onTrial && <AuthLink publicAuth wide title="تجربة الدخول الذكي عبر راسل" onPress={() => {
              void onTrial(device.proof).then(ok => { if (ok) setDevice(undefined); else setTrialError(true); });
            }} />}
            {trialError && <Txt kind="small">تحقّقي من اعتماد المعرّف في صفحة الانتقال.</Txt>}
            {device && <AuthLink publicAuth wide title="استخدام رمز الاختبار" onPress={() => {
              activateTestDevice(device); setPaired(device.tag); setDevice(undefined);
            }} />}
            <AuthLink publicAuth title={paired ? "العودة لراسل على هذا الجهاز" : "إلغاء"} onPress={() => {
              leaveTest(); setDevice(undefined); setPaired(undefined);
            }} />
          </View>}
          {children}
        </View>
      </ScrollView>
    </KeyboardRoom>
  );
}

// Leaves drawn as decoration only, faint, so the fields always read first.
const LEAF = "M12 2C6 6 4 11 5 16c.6 3 3 5.5 7 6 4-.5 6.4-3 7-6 1-5-1-10-7-14Zm0 3v16";
function Leaf({ size, style, tint, opacity }: { size: number; style: ViewStyle; tint: string; opacity: number }) {
  return <View pointerEvents="none" style={[{ position: "absolute", width: size, height: size, opacity }, style]}>
    <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={LEAF} fill={tint} stroke={tint} strokeWidth={0.6} strokeLinejoin="round" /></Svg>
  </View>;
}

function Backdrop() {
  const color = usePalette();
  const styles = useStyles();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} accessible={false} importantForAccessibility="no-hide-descendants">
      {/* The gradients here are SVG (GradientFill), drawn once: expo-linear-gradient on Android redraws under anything
          that moves over it (the logo, the flip, the glow), and that took the emulator's renderer down (#260). */}
      <GradientFill colors={[color.ivory, color.goldSoft, color.ivory]} start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 1 }} />
      <View style={styles.band}>
        <GradientFill colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
        <Leaf size={150} tint={color.heroMuted} opacity={0.07} style={{ top: -24, left: -36, transform: [{ rotate: "-28deg" }] }} />
        <Leaf size={92} tint={color.gold} opacity={0.12} style={{ top: 70, right: -18, transform: [{ rotate: "34deg" }] }} />
        <Leaf size={56} tint={color.heroMuted} opacity={0.08} style={{ bottom: 36, left: "38%", transform: [{ rotate: "12deg" }] }} />
      </View>
      <Leaf size={210} tint={color.brand} opacity={0.06} style={{ bottom: -40, right: -60, transform: [{ rotate: "-18deg" }] }} />
      <Leaf size={120} tint={color.gold} opacity={0.14} style={{ bottom: "24%", left: -34, transform: [{ rotate: "40deg" }] }} />
      <Leaf size={70} tint={color.brand} opacity={0.08} style={{ top: "46%", right: 14, transform: [{ rotate: "-52deg" }] }} />
    </View>
  );
}

/**
 * The glass card: a top medallion (the NatureCare logo on sign-in, the face's own mark elsewhere), the title, then the
 * form. `mark` replaces the logo, as sign-up's user mark does.
 */
export function AuthCard({ title, lead, mark, swapTitle = false, children }: {
  title: string; lead?: string; mark?: React.ReactNode;
  /** The title changes in place on this face (the code step's «تم التحقق»): the new words fade in rather than jump. */
  swapTitle?: boolean;
  children: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <View pointerEvents="none" style={styles.cardSheen} accessible={false} importantForAccessibility="no-hide-descendants">
        <GradientFill colors={["#ffffffc7", "#ffffff2e", "#ffffff00", "#ffffff0f", "#f0d6a047"]}
          locations={[0, 0.22, 0.5, 0.8, 1]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
        <View style={styles.topEdge}>
          <GradientFill colors={["#ffffff00", "#fffffff2", "#ffffff00"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
        </View>
      </View>
      <View style={styles.cardHead}>
        <View style={styles.medallion}>
          {mark ?? <LiveBrandMark animated size={52} label="شعار NatureCare" />}
        </View>
        {swapTitle ? (
          <Animated.View key={title} entering={FadeIn.duration(220).reduceMotion(ReduceMotion.Never)} style={styles.cardHead}>
            <Txt kind="title" accessibilityRole="header" style={styles.cardTitle}>{title}</Txt>
            {!!lead && <Txt kind="body" style={[styles.cardLead, { color: color.ink }]}>{lead}</Txt>}
          </Animated.View>
        ) : <>
          <Txt kind="title" accessibilityRole="header" style={styles.cardTitle}>{title}</Txt>
          {!!lead && <Txt kind="body" style={[styles.cardLead, { color: color.ink }]}>{lead}</Txt>}
        </>}
      </View>
      {children}
    </View>
  );
}

export function AuthFrame({ title, subtitle, lead, mark, alternate = false, appearance, publicAuth = false, swapTitle = false, children }: {
  title: string;
  subtitle: string;
  /** Public pages: the short line under the title («أهلًا بعودتكِ»). */
  lead?: string;
  /** Public pages: the card's medallion in place of the logo. */
  mark?: React.ReactNode;
  alternate?: boolean;
  appearance?: AppearanceOptions;
  publicAuth?: boolean;
  /** Public pages: the title changes in place (see AuthCard). */
  swapTitle?: boolean;
  children: React.ReactNode;
}) {
  const staged = useContext(AuthStage);
  if (publicAuth && staged) return <AuthCard title={title} lead={lead} mark={mark} swapTitle={swapTitle}>{children}</AuthCard>;
  if (publicAuth) return <AuthScene subtitle={subtitle}><AuthCard title={title} lead={lead} mark={mark} swapTitle={swapTitle}>{children}</AuthCard></AuthScene>;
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
    <KeyboardRoom reveal style={styles.scene} behavior={Platform.OS === "ios" ? "padding" : "height"}>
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
            <View style={styles.seal}><LiveBrandMark animated size={48} label="شعار NatureCare" /></View>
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
    </KeyboardRoom>
  );
}

/**
 * A secondary action on the auth pages. `wide` makes it a full-width, bordered row with its icon (the brief's
 * «مسوّقة جديدة؟ أنشئي حسابًا»): the whole row, label and icon, is the touch target.
 */
export function AuthLink({ title, onPress, expanded, disabled, publicAuth = false, wide = false, icon: Icon }: {
  title: string;
  onPress: () => void;
  expanded?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  publicAuth?: boolean;
  wide?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const ink = publicAuth ? color.brand : color.heroMuted;
  return <Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{ expanded, disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.link, wide && styles.wideLink, wide && pressed && { backgroundColor: color.brandSoft }, (pressed || disabled) && styles.muted]}>
    {Icon && <Icon size={wide ? 20 : 18} color={ink} aria-hidden />}
    <Txt kind={wide ? "body" : "small"} style={[styles.linkLabel, { color: ink }, wide && styles.wideLabel]}>{title}</Txt>
  </Pressable>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  publicScene: { flex: 1, backgroundColor: color.ivory },
  band: { position: "absolute", top: 0, left: 0, right: 0, height: "36%", overflow: "hidden", borderBottomLeftRadius: 56, borderBottomRightRadius: 56 },
  publicScroll: { flexGrow: 1, alignItems: "center", paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.xxl },
  publicColumn: { width: "100%", maxWidth: 460, gap: space.lg },
  publicIdentity: { alignItems: "center", gap: 2, paddingTop: space.sm },
  identityPressed: { opacity: 0.68 },
  publicWordmark: { fontFamily: font.wordmark, fontSize: 32, lineHeight: 42, letterSpacing: 0.3, writingDirection: "ltr", textAlign: "center" },
  publicSubtitle: { color: color.heroMuted, textAlign: "center" },
  // The glass: translucent ivory on the surface only; the content drawn on it stays fully opaque.
  card: { borderRadius: corners.xl, padding: space.xl, paddingTop: space.lg, gap: space.lg, overflow: "hidden",
    backgroundColor: "rgba(250,251,246,0.74)", borderWidth: 1, borderColor: "rgba(255,255,255,0.78)",
    boxShadow: "0 18px 40px rgba(8,52,29,0.16), 0 2px 6px rgba(8,52,29,0.08)",
    ...(Platform.OS === "web" ? ({ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" } as object) : null) },
  cardSheen: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  topEdge: { position: "absolute", top: 0, left: space.lg, right: space.lg, height: 1.5 },
  cardHead: { alignItems: "center", gap: space.xs },
  medallion: { width: 72, height: 72, borderRadius: 24, alignItems: "center", justifyContent: "center", marginBottom: space.xs,
    backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.gold, boxShadow: "0 6px 16px rgba(122,85,22,0.18)" },
  cardTitle: { textAlign: "center", color: color.ink },
  cardLead: { textAlign: "center" },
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
  wideLink: { minHeight: touch + 4, borderRadius: corners.lg, borderWidth: 1.5, borderColor: color.brand, paddingHorizontal: space.lg, backgroundColor: "rgba(255,255,255,0.55)" },
  linkLabel: { flex: 1, minWidth: 0, textAlign: "center", color: color.brand, textDecorationLine: "underline" },
  wideLabel: { fontFamily: font.bold, textDecorationLine: "none" },
  muted: { opacity: 0.58 },
}));
