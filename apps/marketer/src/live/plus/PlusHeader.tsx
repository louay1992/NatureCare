// «العضوية»: the compact membership card at the top of NatureCare Plus (the Plus mark itself is the screen's title in the
// top bar). Her name and her living rank, then the two ledgers as two quiet chips that are never mixed: the points she
// can spend (opens «مكافآتي») and her achievement points over the level window (opens «أهدافي»). No dashboard, no
// onboarding: about a hundred points tall, so the tabs and the first content stay on the first screen.
//
// - The rank badge joins the screen's <RankStage> (place «plus»): its scene plays on the first appearance of Plus in the
//   app session only; later visits show it settled.
// - Unknown values are never shown as 0: a quiet skeleton while loading, a dash when nothing could be read.
// - The space is fixed: loading, failure and the values take the same height, so the tabs below never move.
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Sprout, Star } from "lucide-react-native";
import { SkeletonBlock } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { formatQty, pointsCount, pointsUnit } from "../../design/format";
import { themedStyles, usePalette, useThemeName } from "../../design/Theme";
import { radius, space } from "../../design/tokens";
import { RankBadge } from "../rank/RankBadge";
import type { Rank } from "../rank/rank";
import type { Programme } from "../programme";
import { tabular } from "../storefront/ClubParts";

function Chip({ icon, text, spoken, hint, loading, onPress }: {
  icon: React.ReactNode; text: string | null; spoken: string; hint: string; loading: boolean; onPress: () => void;
}) {
  const s = useStyles();
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={spoken} accessibilityHint={hint} onPress={onPress} hitSlop={{ top: 9, bottom: 9 }}>
      {({ pressed }) => (
        <View style={[s.chip, pressed && { backgroundColor: "rgba(255,255,255,0.20)", transform: [{ scale: 0.98 }] }]}>
          {icon}
          {loading
            ? <View style={{ opacity: 0.3 }}><SkeletonBlock width={72} height={14} radius={radius.sm} style={{ backgroundColor: c.heroMuted }} /></View>
            : <Txt kind="small" tone="onHero" numberOfLines={1} style={[tabular, { fontFamily: "ArabicBold" }]}>{text ?? "—"}</Txt>}
        </View>
      )}
    </Pressable>
  );
}

export function PlusHeader({ name, rank, data, loading, failed, onPoints, onLevel, bench = false }: {
  name: string;
  rank: Rank | null;
  /** The programme: undefined before the first answer, null when the club is not enabled for her. */
  data: Programme | null | undefined;
  loading: boolean;
  failed: boolean;
  onPoints: () => void;
  onLevel: () => void;
  /** A celebration is about to scroll the level card into view: this badge shows settled and leaves the session's scene
   * (or the upgrade) to the level card, so nothing plays while it scrolls away. */
  bench?: boolean;
}) {
  const s = useStyles();
  const c = usePalette();
  // Gold on the dark band: the light gold in every theme (night's goldSoft is dark).
  const accent = useThemeName() === "night" ? c.gold : c.goldSoft;
  const club = data?.club_schema === 1 ? data : null;
  const waiting = data === undefined && loading;
  const points = data ? data.available : null;
  const level = club ? club.level_points ?? null : null;
  const days = club?.level_days;
  return (
    <LinearGradient colors={[c.heroFrom, c.heroTo]} style={s.card}>
      <View style={s.identity}>
        <Txt kind="heading" tone="onHero" numberOfLines={2} style={s.flex}>{name.trim() || "مسوّقة NatureCare"}</Txt>
        {(rank || loading || failed) && (
          <View style={s.rankSlot}>
            <RankBadge rank={rank} loading={!rank && loading} failed={!rank && failed} tone="hero" slot="hero" priority={1} bench={bench} testID="rank-badge-hero" />
          </View>
        )}
      </View>
      {data !== null && (
        <View style={s.chips}>
          <Chip loading={waiting} onPress={onPoints} hint="يفتح مكافآتي"
            icon={<Star size={14} color={accent} fill={points ? accent : "none"} strokeWidth={1.8} aria-hidden />}
            text={points == null ? null : `${formatQty(points)} ${pointsUnit(points)}`}
            spoken={points == null ? "رصيد النقاط غير متاح الآن" : `رصيدكِ ${pointsCount(points)} متاحة`} />
          <Chip loading={waiting} onPress={onLevel} hint="يفتح مستواي"
            icon={<Sprout size={14} color={accent} strokeWidth={1.8} aria-hidden />}
            text={level == null ? null : `${formatQty(level)} ${pointsUnit(level)} إنجاز`}
            spoken={level == null ? "نقاط الإنجاز غير متاحة الآن" : `نقاط الإنجاز ${pointsCount(level)}${days ? ` خلال آخر ${days} يوماً` : ""}`} />
        </View>
      )}
    </LinearGradient>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  card: { paddingHorizontal: space.lg, paddingVertical: 10, gap: space.sm, borderRadius: corners.lg, borderCurve: "continuous" },
  identity: { flexDirection: "row-reverse", alignItems: "center", gap: space.md, minHeight: 40 },
  rankSlot: { flexShrink: 1, maxWidth: "50%", alignItems: "center" },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  chip: { flexDirection: "row-reverse", alignItems: "center", gap: 6, minHeight: 30, paddingHorizontal: space.md, borderRadius: radius.pill,
    borderCurve: "continuous", backgroundColor: "rgba(255,255,255,0.12)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.28)" },
}));
