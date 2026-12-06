// «العضوية»: the compact membership card at the top of NatureCare Plus (the Plus mark itself is the screen's title in the
// top bar). Her name and her living rank, then the two ledgers as two quiet chips that are never mixed: the points she
// can spend (opens «مكافآتي») and her achievement points over the level window (opens «أهدافي»). No dashboard, no
// onboarding: about a hundred points tall, so the tabs and the first content stay on the first screen.
//
// - The rank badge joins the screen's <RankStage> (place «plus»): its scene plays on the first appearance of Plus in the
//   app session only; later visits show it settled.
// - Unknown values are never shown as 0: a quiet skeleton while loading, a dash when nothing could be read.
// - The space is fixed: loading, failure and the values take the same height, so the tabs below never move.
// - «الأجواء الموسمية»: the scene the administration chose (ambience/) is drawn behind this content, in the card's
//   bottom-left corner (weather over the whole card). An occasion's title sits at the end of the chips row beside its
//   art and opens the full greeting; a tap anywhere else on the card replays the entrance. Weather has no title. With no
//   valid scene (none chosen, ended, offline past its end) the card is exactly the basic membership card.
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Sprout, Star } from "lucide-react-native";
import { SkeletonBlock } from "@naturecare/ui";
import { TITLE_INSET } from "@naturecare/ui/src/ambience";
import { Txt } from "../../design/kit";
import { formatQty, pointsCount, pointsUnit } from "../../design/format";
import { themedStyles, useCorners, usePalette, useThemeName } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { RankBadge } from "../rank/RankBadge";
import { useRankStage } from "../rank/context";
import { AmbienceLayer, isWeather } from "./ambience/AmbienceLayer";
import { AmbienceSheet } from "./ambience/AmbienceSheet";
import { sceneTexts, type SceneTexts } from "./ambience/catalog";
import { useAmbience } from "./ambience/useAmbience";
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

/** The occasion's title at the end of the chips row, beside its art: opens the full greeting. */
function OccasionTitle({ texts, accent, onPress }: { texts: SceneTexts; accent: string; onPress: () => void }) {
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={texts.subtitle ? `${texts.title}، ${texts.subtitle}` : texts.title}
      accessibilityHint="يفتح التهنئة" onPress={onPress} hitSlop={{ top: 9, bottom: 9, left: 6, right: 6 }} style={s.titleSlot} testID="ambience-title">
      {({ pressed }) => (
        <View style={[s.title, pressed && { opacity: 0.72 }]}>
          <View style={s.titleText}>
            <Txt kind="small" tone="onHero" numberOfLines={1} style={{ color: accent, fontFamily: font.bold }}>{texts.title}</Txt>
            {!!texts.subtitle && <Txt kind="small" tone="onHero" numberOfLines={1} style={{ opacity: 0.82 }}>{texts.subtitle}</Txt>}
          </View>
          <ChevronLeft size={14} color={accent} strokeWidth={2} aria-hidden />
        </View>
      )}
    </Pressable>
  );
}

export function PlusHeader({ owner, name, rank, data, loading, failed, onPoints, onLevel, bench = false, still = false }: {
  /** Her account: the seasonal scene and what she has already seen are kept per account. */
  owner: string;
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
  /** The card is scrolled away or a window covers it: the seasonal scene holds still. */
  still?: boolean;
}) {
  const s = useStyles();
  const c = usePalette();
  const corners = useCorners();
  const stage = useRankStage();
  const watching = stage ? stage.active : true;
  const { ambience, seen, ready, markSeen } = useAmbience(owner, watching);
  const [open, setOpen] = useState(false);
  const [replay, setReplay] = useState(0);
  const occasion = ambience && !isWeather(ambience.scene) ? ambience : null;
  const texts = occasion ? sceneTexts(occasion.scene, occasion, { firstName: occasion.firstName, years: occasion.years }) : null;
  // Gold on the dark band: the light gold in every theme (night's goldSoft is dark).
  const accent = useThemeName() === "night" ? c.gold : c.goldSoft;
  const club = data?.club_schema === 1 ? data : null;
  const waiting = data === undefined && loading;
  const points = data ? data.available : null;
  const level = club ? club.level_points ?? null : null;
  const days = club?.level_days;
  return (
    // A tap on the card outside its buttons replays the occasion's entrance (TalkBack has the replay in its window).
    <Pressable accessible={false} disabled={!occasion} onPress={() => setReplay((n) => n + 1)} testID="plus-card">
    <LinearGradient colors={[c.heroFrom, c.heroTo]} style={s.card}>
      {ambience && <AmbienceLayer ambience={ambience} seen={seen} ready={ready} markSeen={markSeen} still={still || open || !watching}
        replay={replay} radius={corners.lg} />}
      <View style={s.identity}>
        <Txt kind="heading" tone="onHero" numberOfLines={2} style={s.flex}>{name.trim() || "مسوّقة NatureCare"}</Txt>
        {(rank || loading || failed) && (
          <View style={s.rankSlot}>
            <RankBadge rank={rank} loading={!rank && loading} failed={!rank && failed} tone="hero" slot="hero" priority={1} bench={bench} testID="rank-badge-hero" />
          </View>
        )}
      </View>
      {(data !== null || texts) && (
        <View style={s.chips}>
          {data !== null && <>
          <Chip loading={waiting} onPress={onPoints} hint="يفتح مكافآتي"
            icon={<Star size={14} color={accent} fill={points ? accent : "none"} strokeWidth={1.8} aria-hidden />}
            text={points == null ? null : `${formatQty(points)} ${pointsUnit(points)}`}
            spoken={points == null ? "رصيد النقاط غير متاح الآن" : `رصيدكِ ${pointsCount(points)} متاحة`} />
          <Chip loading={waiting} onPress={onLevel} hint="يفتح مستواي"
            icon={<Sprout size={14} color={accent} strokeWidth={1.8} aria-hidden />}
            text={level == null ? null : `${formatQty(level)} ${pointsUnit(level)} إنجاز`}
            spoken={level == null ? "نقاط الإنجاز غير متاحة الآن" : `نقاط الإنجاز ${pointsCount(level)}${days ? ` خلال آخر ${days} يوماً` : ""}`} />
          </>}
          {texts && <OccasionTitle texts={texts} accent={accent} onPress={() => setOpen(true)} />}
        </View>
      )}
    </LinearGradient>
    {open && occasion && texts && <AmbienceSheet ambience={occasion} texts={texts} me={name.trim()} onClose={() => setOpen(false)} />}
    </Pressable>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  card: { paddingHorizontal: space.lg, paddingVertical: 10, gap: space.sm, borderRadius: corners.lg, borderCurve: "continuous" },
  identity: { flexDirection: "row-reverse", alignItems: "center", gap: space.md, minHeight: 40 },
  rankSlot: { flexShrink: 1, maxWidth: "50%", alignItems: "center" },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  // In the row-reverse chips row the title is the last item: the auto margin keeps it at the end (left), TITLE_INSET from
  // the padding so the art settles beside it; with no room it wraps to its own line, still at the end.
  titleSlot: { marginRight: "auto", marginLeft: TITLE_INSET, flexShrink: 1, maxWidth: "100%" },
  title: { flexDirection: "row-reverse", alignItems: "center", gap: 4, minHeight: 30, paddingHorizontal: 2 },
  titleText: { flexShrink: 1, alignItems: "flex-end" },
  chip: { flexDirection: "row-reverse", alignItems: "center", gap: 6, minHeight: 30, paddingHorizontal: space.md, borderRadius: radius.pill,
    borderCurve: "continuous", backgroundColor: "rgba(255,255,255,0.12)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.28)" },
}));
