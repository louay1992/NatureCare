import React from "react";
import { useRiseSound } from "../../sound/useRiseSound";
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Landing, withAlpha } from "@naturecare/ui";
import { columnWidth as readingWidth } from "../../design/webColumn";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ArrowLeft, Coins, Eye, EyeOff, SlidersHorizontal, TrendingUp, UserRound, Wallet } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { JasmineIcon } from "../../design/JasmineIcon";
import { useReducedMotionSetting } from "../../design/motion";
import { JasmineSky, ProfileName, JasmineBalance, AccountEye, AccountHidden } from "./JasmineProfile";
import { useJasmine, usePalette, useCorners, useTextScale, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { font, radius, scale, space, touch, shadow } from "../../design/tokens";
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

export function ProfileCard({ salesMetrics, profile, photo, overview, options, hidden, locked, expected, wallet, points, customize, toggleHidden, preview = false, rank }: {
  salesMetrics?: React.ReactNode;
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
  const jasmine = useJasmine();
  const reduced = useReducedMotionSetting();
  const press = useSharedValue(0);
  const bloomMotion = useAnimatedStyle(() => ({
    transform: [{ rotate: (5 * press.get()) + "deg" }, { scale: 1 + 0.04 * press.get() }],
  }));
  const respond = (value: number) => {
    if (jasmine && !reduced) press.set(withTiming(value, {duration: value ? 190 : 420}));
  };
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
  const compactBloom = width < 370 || effectiveScale > 1.1 || profile.name.length > 16;
  const bloom = compactBloom ? 46 : Math.min(96, Math.round(width * 0.22));
  const strip = jasmine && { gap: 0, borderColor: withAlpha(color.heroAccent,0.27), borderWidth:1,
    borderRadius: corners.md, backgroundColor: withAlpha(color.onHero,0.07) };
  const tile = jasmine && { backgroundColor:"transparent", paddingHorizontal:space.sm };
  const duo = options.balance && options.points;
  const caption = jasmine && {fontFamily:font.bold};
  const metrics = <View style={[styles.metrics, strip, stacked && styles.stackedMetrics]}>
    {options.balance && <Pressable accessibilityRole="button" accessibilityLabel="فتح كشف الرصيد من بطاقتي" accessibilityValue={{ text: money(overview.wallet?.balance) }} disabled={preview} accessibilityState={{ disabled: preview }} onPress={wallet}
      style={({ pressed }) => [styles.metric, tile, jasmine && !stacked && { flexGrow:1.15 }, stacked && styles.stackedMetric, pressed && styles.pressed]}>
      <View style={styles.label}>{jasmine ? <JasmineIcon name="wallet" size={21} /> : <Wallet color={color.heroMuted} size={16} aria-hidden />}<Txt kind="caption" tone="onHero" style={[styles.flex,caption]}>الرصيد المتاح</Txt><ArrowLeft size={14} color={color.heroMuted} aria-hidden /></View>
      {overview.wallet && !mask ? jasmine ? <JasmineBalance amount={overview.wallet.balance} wide={stacked || !duo} /> : <RollingAmount value={overview.wallet.balance} kind="heading" tone="onHero" /> : <Txt kind="heading" tone="onHero">{money(overview.wallet?.balance)}</Txt>}
      {(overview.walletError || locked) && <Txt kind="caption" tone="onHero">{overview.walletError ? "تعذّر تحديث الرصيد" : "محمي بقفل المحفظة"}</Txt>}
    </Pressable>}
    {jasmine && duo && <View pointerEvents="none" style={[{ backgroundColor:withAlpha(color.heroAccent,0.33), justifyContent:"center", alignItems:"center" },
      stacked ? { height:1, marginHorizontal:15 } : { width:1, marginVertical:13 }]}>
      <View style={{backgroundColor:color.heroAccent,width:4,height:4,transform:[{rotate:"45deg"}]}} />
    </View>}
    {options.points && <Pressable accessibilityRole="button" accessibilityLabel="رصيد النقاط والمكافآت" disabled={preview} accessibilityState={{ disabled: preview }} onPress={points}
      style={({ pressed }) => [styles.metric, tile, stacked && styles.stackedMetric, pressed && styles.pressed]}>
      <View style={stacked ? styles.compactPoints : undefined}>
      <View style={[styles.label, stacked && styles.flex]}>{jasmine ? <JasmineIcon name="coin" size={21} /> : <Coins color={color.heroMuted} size={16} aria-hidden />}<Txt kind="caption" tone="onHero" style={[styles.flex,caption]}>رصيد النقاط</Txt>{!stacked && <ArrowLeft size={14} color={color.heroMuted} aria-hidden />}</View>
      <ValuePulse value={mask ? "hidden" : overview.programme?.available ?? pending}><Txt kind={jasmine && !mask && overview.programme ? "title" : "heading"} tone="onHero" numeric style={jasmine && {color:color.heroAccent,flexShrink:1}}>{mask ? "••••" : overview.programme?.available ?? pending}</Txt></ValuePulse>
      {stacked && <ArrowLeft size={14} color={color.heroMuted} aria-hidden />}
      </View>
      {(overview.pointsError || !!overview.programme?.expiring) && <Txt kind="caption" tone="onHero">{overview.pointsError ? "تعذّر تحديث النقاط" : mask ? "النقاط مخفية" : `${overview.programme?.expiring} ستنتهي قريباً`}</Txt>}
    </Pressable>}
  </View>;
  const identity = <View style={[styles.identity, jasmine && {paddingRight:4, gap:14}]}>
    <View style={[styles.avatar, { backgroundColor: jasmine ? color.onHero : color.brandSoft }, jasmine && {
      borderWidth: 1.5, borderColor: color.gold, boxShadow: `0 0 0 2px ${color.heroFrom}, 0 0 0 3px ${color.gold}` }]}>{photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" accessibilityLabel="الصورة الشخصية" /> : jasmine ? <JasmineIcon name="account" size={33} /> : <UserRound size={24} color={color.brand} aria-hidden />}</View>
    <View style={styles.flex}>{jasmine ? <ProfileName name={profile.name} classic={profileFirst} />
      : <Txt kind={profileFirst ? "heading" : "body"} tone="onHero" style={styles.bold}>{profile.name}</Txt>}
      {rank && <RankBadge rank={rank.rank} loading={rank.loading} failed={rank.failed} tone="hero" slot={preview ? undefined : "account"} priority={1}
        onPress={preview ? null : undefined} style={styles.rank} under={underRank} testID={preview ? "rank-badge-card-preview" : "rank-badge-account"} />}
      <Animated.View style={teamStyle}><Txt kind="caption" tone="onHero">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt></Animated.View></View>
  </View>;
  return <Landing from="above" ms={220}>
  <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
    onTouchStart={() => respond(1)} onTouchEnd={() => respond(0)} onTouchCancel={() => respond(0)}
    onPointerDown={() => respond(1)} onPointerUp={() => respond(0)} onPointerCancel={() => respond(0)} onPointerLeave={() => respond(0)}
    style={[styles.hero, { borderRadius: corners.xl }, jasmine && { ...shadow.raised, borderWidth:1,
      borderColor:withAlpha(color.gold,0.65), paddingHorizontal:15, paddingVertical:14 }]}>
    {jasmine && <JasmineSky radius={corners.xl} />}
    <View style={styles.heading}>
      <View style={styles.flex}>{identity}</View>
      {jasmine && <Animated.View pointerEvents="none" aria-hidden style={[compactBloom && {
        position:"absolute", top:-7, left:0 }, bloomMotion]}>
        <JasmineIcon name="jasmine" size={bloom} />
      </Animated.View>}
      {customize && (jasmine ? <Pressable accessibilityRole="button" accessibilityLabel="تخصيص بطاقتي" onPress={customize}
        style={({ pressed }) => [styles.privacy, compactBloom && { marginTop:44 }, pressed && styles.pressed]}>
        <View style={[styles.lens,{width:39,height:39}]}><JasmineIcon name="sliders" size={25} /></View>
      </Pressable> : <IconButton icon={SlidersHorizontal} dark label="تخصيص بطاقتي" onPress={customize} />)}
    </View>
    {salesMetrics ?? (detailed && (!jasmine || options.balance || options.points) && <View style={options.style === "wallet" ? styles.walletMetrics : undefined}>{metrics}</View>)}
    {(toggleHidden || (detailed && (options.held || options.expected))) && <View style={styles.footer}>
      <View style={styles.details}>
      {detailed && options.held && <View style={styles.label}>{jasmine ? <JasmineIcon name="wallet" size={18} /> : <Wallet color={color.heroMuted} size={14} aria-hidden />}<Txt kind="caption" tone="onHero">محجوز للقبض {money(overview.wallet?.held)}</Txt></View>}
      {detailed && options.expected && <View style={styles.label}>{jasmine ? <JasmineIcon name="chart" size={18} /> : <TrendingUp color={color.heroMuted} size={14} aria-hidden />}<Txt kind="caption" tone="onHero">ربح متوقع {money(expected)}</Txt></View>}
      </View>
      {toggleHidden && <Pressable accessibilityRole="button" accessibilityLabel={locked ? "الأرصدة محمية بقفل المحفظة" : hidden ? "إظهار المبالغ" : "إخفاء المبالغ"}
        accessibilityState={{ disabled: locked }} disabled={locked} onPress={toggleHidden}
        style={({ pressed }) => [styles.privacy, pressed && styles.pressed]}>
        {jasmine ? <View style={styles.lens}><ToggleIcon first={AccountEye} second={AccountHidden} active={mask} size={22} aria-hidden /></View>
          : <ToggleIcon first={Eye} second={EyeOff} active={mask} size={17} color={color.onHero} aria-hidden />}
      </Pressable>}
    </View>}
    {!detailed && options.balance && <Pressable accessibilityRole="button" accessibilityLabel="فتح كشف الرصيد من بطاقتي" accessibilityValue={{ text: money(overview.wallet?.balance) }} disabled={preview} accessibilityState={{ disabled: preview }} onPress={wallet}
      style={({ pressed }) => [styles.heading, strip, jasmine && {padding:10}, pressed && styles.pressed]}><Txt kind={jasmine ? "body" : "small"} tone="onHero" style={[styles.flex,caption]}>رصيدك {money(overview.wallet?.balance)}</Txt><ArrowLeft color={color.onHero} size={18} /></Pressable>}
  </LinearGradient></Landing>;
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
  lens: { width:36, height:36, borderRadius:radius.pill, alignItems:"center", justifyContent:"center",
    backgroundColor:withAlpha(color.onHero,0.08), borderColor:withAlpha(color.heroAccent,0.45), borderWidth:1 },
  privacy: { width: touch, minHeight: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.7 },
}));
