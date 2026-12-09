import React from "react";
import { useRiseSound } from "../../sound/useRiseSound";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { columnWidth as readingWidth } from "../../design/webColumn";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInUp, ReduceMotion, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { ArrowLeft, Coins, Eye, EyeOff, SlidersHorizontal, TrendingUp, UserRound, Wallet } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { usePalette, useCorners, useTextScale, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { font, radius, scale, space, touch } from "../../design/tokens";
import { RollingAmount } from "../../design/RollingAmount";
import { ValuePulse } from "../../design/ValuePulse";
import { ToggleIcon } from "../../design/StateIcon";
import type { Profile } from "../model";
import type { Overview } from "../overview";
import { IconButton, rtlRow } from "./controls";
import type { AccountCardOptions } from "./accountCard";
import { RankBadge } from "../rank/RankBadge";
import type { Rank } from "../rank/rank";

/** Her living rank on the identity card: the rank, or why it is not there yet. */
export type RankView = { rank: Rank | null; loading: boolean; failed: boolean };

export function ProfileCard({ profile, photo, overview, options, hidden, locked, expected, wallet, points, customize, toggleHidden, preview = false, rank }: {
  profile: Profile; photo?: string; overview: Overview; options: AccountCardOptions; hidden: boolean; locked: boolean; expected: number;
  preview?: boolean; wallet: () => void; points: () => void; customize?: () => void; toggleHidden?: () => void;
  /** The living rank under her name. The card's own preview shows it at rest. */
  rank?: RankView;
}) {
  useRiseSound(overview.wallet?.balance);
  const color = usePalette();
  const corners = useCorners();
  const styles = useStyles();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  // In a wide browser window the screen reads in the centred column (design/webColumn): size from that, not the window.
  const width = readingWidth(windowWidth, Platform.OS);
  const textScale = useTextScale();
  const mask = hidden || locked;
  // The team line gives way to the badge's floating «وصلتِ إلى …» and comes back once it has gone.
  const underRank = useSharedValue(0);
  const teamStyle = useAnimatedStyle(() => ({ opacity: 1 - underRank.get() }));
  const pending = overview.loading ? "جارٍ التحميل…" : "غير متاح";
  const money = (amount?: number) => mask ? "••••" : amount == null ? pending : formatMoney(amount);
  const detailed = options.style !== "minimal";
  const profileFirst = options.style === "classic";
  // Reserve a whole money line at the user's effective font size. A narrow card
  // gives the balance its own row; the secondary points become a compact row.
  // Keep normal text scaling and the complete amount rather than truncating it.
  const effectiveScale = textScale * fontScale;
  const columnWidth = (width - space.md * 2 - space.lg * 2 - space.sm) / 2;
  const moneyWidth = (overview.wallet ? formatMoney(overview.wallet.balance) : pending).replace(/[\u202a\u202c]/g, "").length * scale.heading.size * 0.6 * effectiveScale + space.md * 2;
  const stacked = (effectiveScale > 1.1 && width < 500) || columnWidth < moneyWidth;
  const metrics = <View style={[styles.metrics, stacked && styles.stackedMetrics]}>
    {options.balance && <Pressable accessibilityRole="button" accessibilityLabel="فتح كشف الرصيد من بطاقتي" accessibilityValue={{ text: money(overview.wallet?.balance) }} disabled={preview} accessibilityState={{ disabled: preview }} onPress={wallet}
      style={({ pressed }) => [styles.metric, stacked && styles.stackedMetric, pressed && styles.pressed]}>
      <View style={styles.label}><Wallet color={color.heroMuted} size={16} aria-hidden /><Txt kind="caption" tone="onHero" style={styles.flex}>الرصيد المتاح</Txt><ArrowLeft size={14} color={color.heroMuted} aria-hidden /></View>
      {overview.wallet && !mask ? <RollingAmount value={overview.wallet.balance} kind="heading" tone="onHero" /> : <Txt kind="heading" tone="onHero">{money(overview.wallet?.balance)}</Txt>}
      {(overview.walletError || locked) && <Txt kind="caption" tone="onHero">{overview.walletError ? "تعذّر تحديث الرصيد" : "محمي بقفل المحفظة"}</Txt>}
    </Pressable>}
    {options.points && <Pressable accessibilityRole="button" accessibilityLabel="رصيد النقاط والمكافآت" disabled={preview} accessibilityState={{ disabled: preview }} onPress={points}
      style={({ pressed }) => [styles.metric, stacked && styles.stackedMetric, pressed && styles.pressed]}>
      <View style={stacked ? styles.compactPoints : undefined}>
      <View style={[styles.label, stacked && styles.flex]}><Coins color={color.heroMuted} size={16} aria-hidden /><Txt kind="caption" tone="onHero" style={styles.flex}>رصيد النقاط</Txt>{!stacked && <ArrowLeft size={14} color={color.heroMuted} aria-hidden />}</View>
      <ValuePulse value={mask ? "hidden" : overview.programme?.available ?? pending}><Txt kind="heading" tone="onHero">{mask ? "••••" : overview.programme?.available ?? pending}</Txt></ValuePulse>
      {stacked && <ArrowLeft size={14} color={color.heroMuted} aria-hidden />}
      </View>
      {(overview.pointsError || !!overview.programme?.expiring) && <Txt kind="caption" tone="onHero">{overview.pointsError ? "تعذّر تحديث النقاط" : mask ? "النقاط مخفية" : `${overview.programme?.expiring} ستنتهي قريباً`}</Txt>}
    </Pressable>}
  </View>;
  const identity = <View style={styles.identity}>
    <View style={[styles.avatar, { backgroundColor: color.brandSoft }]}>{photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" accessibilityLabel="الصورة الشخصية" /> : <UserRound size={24} color={color.brand} aria-hidden />}</View>
    <View style={styles.flex}><Txt kind={profileFirst ? "heading" : "body"} tone="onHero" style={styles.bold}>{profile.name}</Txt>
      {rank && <RankBadge rank={rank.rank} loading={rank.loading} failed={rank.failed} tone="hero" slot={preview ? undefined : "account"} priority={1}
        onPress={preview ? null : undefined} style={styles.rank} under={underRank} testID={preview ? "rank-badge-card-preview" : "rank-badge-account"} />}
      <Animated.View style={teamStyle}><Txt kind="caption" tone="onHero">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt></Animated.View></View>
  </View>;
  return <Animated.View entering={FadeInUp.duration(220).reduceMotion(ReduceMotion.System)}>
  <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[styles.hero, { borderRadius: corners.xl }]}>
    <View style={styles.heading}>
      <View style={styles.flex}>{identity}</View>
      {customize && <IconButton icon={SlidersHorizontal} dark label="تخصيص بطاقتي" onPress={customize} />}
    </View>
    {detailed && <View style={options.style === "wallet" ? styles.walletMetrics : undefined}>{metrics}</View>}
    {(toggleHidden || (detailed && (options.held || options.expected))) && <View style={styles.footer}>
      <View style={styles.details}>
      {detailed && options.held && <View style={styles.label}><Wallet color={color.heroMuted} size={14} aria-hidden /><Txt kind="caption" tone="onHero">محجوز للقبض {money(overview.wallet?.held)}</Txt></View>}
      {detailed && options.expected && <View style={styles.label}><TrendingUp color={color.heroMuted} size={14} aria-hidden /><Txt kind="caption" tone="onHero">ربح متوقع {money(expected)}</Txt></View>}
      </View>
      {toggleHidden && <Pressable accessibilityRole="button" accessibilityLabel={locked ? "الأرصدة محمية بقفل المحفظة" : hidden ? "إظهار المبالغ" : "إخفاء المبالغ"}
        accessibilityState={{ disabled: locked }} disabled={locked} onPress={toggleHidden}
        style={({ pressed }) => [styles.privacy, pressed && styles.pressed]}>
        <ToggleIcon first={Eye} second={EyeOff} active={mask} size={17} color={color.onHero} aria-hidden />
      </Pressable>}
    </View>}
    {!detailed && options.balance && <Pressable accessibilityRole="button" accessibilityLabel="فتح كشف الرصيد من بطاقتي" accessibilityValue={{ text: money(overview.wallet?.balance) }} disabled={preview} accessibilityState={{ disabled: preview }} onPress={wallet}
      style={({ pressed }) => [styles.heading, pressed && styles.pressed]}><Txt kind="small" tone="onHero" style={styles.flex}>رصيدك {money(overview.wallet?.balance)}</Txt><ArrowLeft color={color.onHero} size={18} /></Pressable>}
  </LinearGradient></Animated.View>;
}
const useStyles = themedStyles((color, corners) => StyleSheet.create({
  hero: { borderRadius: corners.xl, padding: space.lg, gap: space.sm },
  // Above the rows after it, so the badge's «وصلتِ إلى …» line can float over them without moving anything.
  heading: { ...rtlRow, gap: space.xs, zIndex: 2 }, identity: { ...rtlRow, gap: space.md }, flex: { flex: 1, minWidth: 0 },
  rank: { marginVertical: 3 },
  avatar: { width: touch, height: touch, borderRadius: radius.pill, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  walletMetrics: { borderTopWidth: 1, borderColor: color.heroMuted + "26", paddingTop: space.md },
  metrics: { ...rtlRow, alignItems: "stretch", gap: space.sm },
  stackedMetrics: { flexDirection: "column" },
  stackedMetric: { flexGrow: 0, flexShrink: 0, flexBasis: "auto", alignSelf: "stretch" },
  compactPoints: { ...rtlRow, gap: space.sm, minHeight: touch - space.md * 2 },
  metric: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: touch, backgroundColor: color.onHero + "12", borderRadius: corners.md, padding: space.md, gap: space.xs },
  label: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  footer: { ...rtlRow, gap: space.sm },
  details: { flex: 1, minWidth: 0, gap: space.xs }, bold: { fontFamily: font.bold },
  privacy: { width: touch, minHeight: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
}));
