import React from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeft, Coins, Eye, EyeOff, SlidersHorizontal, TrendingUp, UserRound, Wallet } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { usePalette, useCorners } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { font, radius, space, touch } from "../../design/tokens";
import { RollingAmount } from "../../design/RollingAmount";
import type { Profile } from "../model";
import type { Overview } from "../overview";
import { IconButton, rtlRow } from "./controls";
import type { AccountCardOptions } from "./accountCard";

export function ProfileCard({ profile, photo, overview, options, hidden, locked, expected, wallet, points, customize, toggleHidden, preview = false }: {
  profile: Profile; photo?: string; overview: Overview; options: AccountCardOptions; hidden: boolean; locked: boolean; expected: number;
  preview?: boolean; wallet: () => void; points: () => void; customize?: () => void; toggleHidden?: () => void;
}) {
  const color = usePalette();
  const corners = useCorners();
  const { fontScale } = useWindowDimensions();
  const mask = hidden || locked;
  const pending = overview.loading ? "جارٍ التحميل…" : "غير متاح";
  const money = (amount?: number) => mask ? "••••" : amount == null ? pending : formatMoney(amount);
  const detailed = options.style !== "minimal";
  const profileFirst = options.style === "classic";
  const metrics = <View style={[styles.metrics, fontScale > 1.3 && { flexDirection: "column" }]}>
    {options.balance && <Pressable accessibilityRole="button" accessibilityLabel="فتح كشف الرصيد من بطاقتي" accessibilityValue={{ text: money(overview.wallet?.balance) }} disabled={preview} accessibilityState={{ disabled: preview }} onPress={wallet} style={styles.metric}>
      <View style={styles.label}><Wallet color={color.goldSoft} size={18} /><Txt kind="caption" tone="onHero">الرصيد المتاح</Txt></View>
      {overview.wallet && !mask ? <RollingAmount value={overview.wallet.balance} kind="heading" tone="onHero" /> : <Txt kind="heading" tone="onHero">{money(overview.wallet?.balance)}</Txt>}
      <Txt kind="caption" tone="onHero">{overview.walletError ? "تعذّر تحديث الرصيد" : locked ? "محمي بقفل المحفظة" : "كشف الحركات"}</Txt>
    </Pressable>}
    {options.points && <Pressable accessibilityRole="button" accessibilityLabel="رصيد النقاط والمكافآت" disabled={preview} accessibilityState={{ disabled: preview }} onPress={points} style={styles.metric}>
      <View style={styles.label}><Coins color={color.goldSoft} size={18} /><Txt kind="caption" tone="onHero">رصيد النقاط</Txt></View>
      <Txt kind="heading" tone="onHero">{mask ? "••••" : overview.programme?.available ?? pending}</Txt>
      <Txt kind="caption" tone="onHero">{overview.pointsError ? "تعذّر تحديث النقاط" : !mask && overview.programme?.expiring ? `${overview.programme.expiring} ستنتهي قريباً` : "النقاط والأهداف والمكافآت"}</Txt>
    </Pressable>}
  </View>;
  const identity = <View style={styles.identity}>
    <View style={[styles.avatar, { backgroundColor: color.brandSoft }]}>{photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory" accessibilityLabel="الصورة الشخصية" /> : <UserRound size={29} color={color.brand} />}</View>
    <View style={styles.flex}><Txt kind={profileFirst ? "title" : "heading"} tone="onHero">{profile.name}</Txt><Txt kind="caption" tone="onHero">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt></View>
  </View>;
  return <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={[styles.hero, { borderRadius: corners.xl }]}>
    <View style={styles.heading}><Txt kind="caption" tone="onHero" style={styles.flex}>مساحتك في NatureCare</Txt>
      {toggleHidden && <IconButton icon={mask ? EyeOff : Eye} dark label={locked ? "الأرصدة محمية بقفل المحفظة" : hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} disabled={locked} onPress={toggleHidden} />}
      {customize && <IconButton icon={SlidersHorizontal} dark label="تخصيص بطاقتي" onPress={customize} />}
    </View>
    {identity}
    {detailed && <View style={options.style === "wallet" ? styles.walletMetrics : undefined}>{metrics}</View>}
    {detailed && (options.held || options.expected) && <View style={styles.details}>
      {options.held && <View style={styles.label}><Wallet color={color.heroMuted} size={15} /><Txt kind="caption" tone="onHero">محجوز للقبض {money(overview.wallet?.held)}</Txt></View>}
      {options.expected && <View style={styles.label}><TrendingUp color={color.heroMuted} size={15} /><Txt kind="caption" tone="onHero">ربح متوقع {money(expected)}</Txt></View>}
    </View>}
    {!detailed && options.balance && <Pressable accessibilityRole="button" accessibilityLabel="فتح كشف الرصيد من بطاقتي" accessibilityValue={{ text: money(overview.wallet?.balance) }} disabled={preview} accessibilityState={{ disabled: preview }} onPress={wallet} style={styles.heading}><Txt kind="small" tone="onHero" style={styles.flex}>رصيدك {money(overview.wallet?.balance)}</Txt><ArrowLeft color={color.onHero} size={18} /></Pressable>}
  </LinearGradient>;
}
const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.md },
  heading: { ...rtlRow, gap: space.xs }, identity: { ...rtlRow, gap: space.md }, flex: { flex: 1, minWidth: 0 },
  avatar: { width: 60, height: 60, borderRadius: 30, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  walletMetrics: { borderTopWidth: 1, borderColor: "rgba(255,255,255,0.15)", paddingTop: space.md },
  metrics: { ...rtlRow, alignItems: "stretch", gap: space.sm },
  metric: { flex: 1, minWidth: 0, minHeight: touch, backgroundColor: "rgba(255,255,255,0.09)", borderRadius: radius.md, padding: space.md, gap: space.xs },
  label: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  details: { gap: space.xs }, bold: { fontFamily: font.bold },
});
