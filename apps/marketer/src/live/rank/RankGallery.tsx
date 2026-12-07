// Review gallery of the living rank badge, in preview builds only (PreviewTools): every rank and its three entrance
// scenes, the touch reaction, the upgrade from each rank to the next, reduced motion, light and night, a long name and
// larger text, on the badge as it appears in «حسابي» (compact on the dark card), in the club's level card (large) and in
// «رتبتي» (hero). It reads no account data: the ranks are built from the default club tiers.
import React, { useMemo, useState } from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { Hand, Play, SkipForward, TrendingUp, X } from "lucide-react-native";
import { Button, Chip, Txt } from "../../design/kit";
import { ToastLayer } from "@naturecare/ui";
import { ThemeProvider, usePalette, useTextScale } from "../../design/Theme";
import { radius, space } from "../../design/tokens";
import type { AppearanceOptions } from "../../design/appearance";
import { IconButton, rtlRow } from "../storefront/controls";
import { rankOf, type Rank, type RankFrom, type RankTier } from "./rank";
import { RankBadge } from "./RankBadge";
import { nextScene, RANK_SCENES, sceneTitle, type SceneId } from "./scenes";

const TIERS: RankTier[] = [
  { id: 1, title: "بداية", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة", threshold: 500, benefits: "" },
  { id: 3, title: "محترفة", threshold: 1500, benefits: "" },
  { id: 4, title: "سفيرة NatureCare", threshold: 3000, benefits: "" },
];
const LONG: RankTier[] = [
  { id: 1, title: "بداية الطريق الأخضر", threshold: 0, benefits: "" },
  { id: 2, title: "متألقة في خدمة العملاء", threshold: 500, benefits: "" },
  { id: 3, title: "محترفة التسويق المتكامل", threshold: 1500, benefits: "" },
  { id: 4, title: "سفيرة NatureCare المعتمدة", threshold: 3000, benefits: "" },
];
const rankAt = (tiers: RankTier[], i: number) => rankOf({ tiers, level_points: tiers[i].threshold + 120, level_days: 30 })!;

function Stage({ rank, from, scene, playToken, touchToken, upgradeToken, reduced, long }: {
  rank: Rank; from: RankFrom | null; scene: SceneId; playToken: number; touchToken: number; upgradeToken: number; reduced: boolean; long: boolean;
}) {
  const c = usePalette();
  const scale = useTextScale();
  const common = { rank, scene, playToken, touchToken, upgradeFrom: from, upgradeToken, reduced, onPress: null };
  return <View style={[styles.stage, { backgroundColor: c.ivory }]}>
    <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={styles.hero}>
      <Txt kind="caption" tone="onHero">كما في «حسابي»</Txt>
      <Txt kind={scale > 1.1 ? "body" : "heading"} tone="onHero" style={{ fontFamily: "ArabicBold" }}>{long ? "روان عبد الرحمن الخطيب المحمدي" : "روان الخطيب"}</Txt>
      <RankBadge {...common} tone="hero" testID="gallery-compact" />
      <Txt kind="caption" tone="onHero">فريق الساحل · اللاذقية</Txt>
    </LinearGradient>
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <RankBadge {...common} size="large" tone="surface" caption="مستواكِ خلال آخر 30 يوماً" testID="gallery-large" />
    </View>
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}>
      <RankBadge {...common} size="hero" tone="surface" caption="رتبتك الحالية" testID="gallery-hero" />
    </View>
  </View>;
}

export function RankGallery({ onClose }: { onClose: () => void }) {
  const c = usePalette();
  const [index, setIndex] = useState(1);
  const [scene, setScene] = useState<SceneId>("bloom");
  const [playToken, setPlayToken] = useState(0);
  const [touchToken, setTouchToken] = useState(0);
  const [upgrade, setUpgrade] = useState<{ token: number; from: RankFrom | null }>({ token: 0, from: null });
  const [reduced, setReduced] = useState(false);
  const [night, setNight] = useState(false);
  const [long, setLong] = useState(false);
  const [large, setLarge] = useState(false);
  const tiers = long ? LONG : TIERS;
  const rank = useMemo(() => rankAt(tiers, index), [tiers, index]);
  const scenes = RANK_SCENES[rank.symbol];
  const appearance: AppearanceOptions = { theme: night ? "night" : "nature", textSize: large ? "larger" : "normal", corners: "soft", icons: "classic" };
  const pickRank = (i: number) => { setIndex(i); setScene(RANK_SCENES[rankAt(tiers, i).symbol][0]); setUpgrade({ token: 0, from: null }); };
  const play = (next: SceneId) => { setUpgrade((u) => ({ token: u.token, from: null })); setScene(next); setPlayToken((t) => t + 1); };
  const upgradeFromPrevious = () => {
    if (index === 0) return;
    const before = rankAt(tiers, index - 1);
    setUpgrade((u) => ({ token: u.token + 1, from: { title: before.tier.title, symbol: before.symbol, position: before.position } }));
  };
  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={[styles.flex, { backgroundColor: c.ivory }]} testID="rank-gallery">
      <View style={[rtlRow, styles.header, { borderColor: c.line, backgroundColor: c.surface }]}>
        <View style={styles.flex}>
          <Txt kind="heading" accessibilityRole="header">معرض اللقب الحي</Txt>
          <Txt kind="caption" tone="soft">{`${rank.tier.title} · ${sceneTitle(scene)}`}</Txt>
        </View>
        <IconButton icon={X} label="إغلاق المعرض" onPress={onClose} />
      </View>
      {/* The badges stay in view while the controls below scroll. */}
      <ThemeProvider value={appearance}>
        <Stage key={`${index}:${long}:${night}:${large}`} rank={rank} from={upgrade.from} scene={scene} playToken={playToken}
          touchToken={touchToken} upgradeToken={upgrade.token} reduced={reduced} long={long} />
      </ThemeProvider>
      <ScrollView style={styles.flex} contentContainerStyle={styles.body}>
        <View style={styles.group}>
          <Txt kind="small" tone="soft">الرتبة</Txt>
          <View style={styles.wrap}>{tiers.map((t, i) => <Chip key={t.id} radio title={t.title} active={i === index} onPress={() => pickRank(i)} />)}</View>
        </View>
        <View style={styles.group}>
          <Txt kind="small" tone="soft">مشهد الدخول</Txt>
          <View style={styles.wrap}>{scenes.map((s) => <Chip key={s} radio title={sceneTitle(s)} active={s === scene} onPress={() => play(s)} />)}</View>
          <View style={styles.wrap}>
            <Button small icon={Play} title="تشغيل المشهد" onPress={() => play(scene)} />
            <Button small icon={SkipForward} variant="secondary" title="المشهد التالي" onPress={() => play(nextScene(rank.symbol, scene))} />
            <Button small icon={Hand} variant="secondary" title="لمسة" onPress={() => setTouchToken((t) => t + 1)} />
            <Button small icon={TrendingUp} variant="secondary" title="ترقية من الرتبة السابقة" disabled={index === 0} onPress={upgradeFromPrevious} />
          </View>
        </View>
        <View style={styles.group}>
          <Txt kind="small" tone="soft">العرض</Txt>
          <View style={styles.wrap}>
            <Chip title="تقليل الحركة" active={reduced} onPress={() => setReduced((v) => !v)} />
            <Chip title="الوضع الليلي" active={night} onPress={() => setNight((v) => !v)} />
            <Chip title="اسم طويل" active={long} onPress={() => setLong((v) => !v)} />
            <Chip title="نص أكبر" active={large} onPress={() => setLarge((v) => !v)} />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
    {/* A toast fired while the gallery is open shows above it, not behind its window. */}
    <ToastLayer />
  </Modal>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  header: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1 },
  body: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  group: { gap: space.xs },
  wrap: { flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm },
  stage: { gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  hero: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 2, borderRadius: radius.xl },
  card: { paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.lg, borderWidth: 1 },
});
