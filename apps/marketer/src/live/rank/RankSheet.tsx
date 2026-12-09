// «رتبتي»: the details behind the living badge. Her rank and its symbol (which plays its scene as the sheet opens: a tap
// on the badge replays it, the owner's rule), the level points of the rolling window, what is left to the next rank (or
// the top rank reached), the ladder of every rank, her rank's benefits, a way to watch the badge's motion again, and the
// way to her goals and how the level is counted. Loading, failure (with retry) and the
// way back are part of the same sheet; focus returns to the badge when it closes (RankStage).
import React, { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { CloudOff, Sparkles, Target } from "lucide-react-native";
import { SkeletonBlock, StatePanel } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { usePalette, useThemeName } from "../../design/Theme";
import { timing } from "../../design/motion";
import { formatQty, keepUnit, pointsCount } from "../../design/format";
import { radius, space, tabular } from "../../design/tokens";
import { Sheet, rtlRow, useSheetClose } from "../storefront/controls";
import { lastScene, rememberScene, scenePlays } from "./memory";
import { symbolAt, type Rank } from "./rank";
import { rankColors } from "./rankArt";
import { RankBadge, RankTitle } from "./RankBadge";
import { RankSymbolArt } from "./RankSymbol";
import { nextScene } from "./scenes";
import { rankSession, updateRankMemory, useRankMemory } from "./store";

/** Her progress to the next rank, filling from the right (where Arabic starts). The fill is a full-width bar moved by a
 * transform (never an animated width): shifted right by the share still to go, only its right part shows. */
function LevelProgress({ value, label }: { value: number; label: string }) {
  const c = usePalette();
  const p = useSharedValue(0), width = useSharedValue(0);
  useEffect(() => { p.set(timing(Math.max(0, Math.min(1, value)), 420)); }, [p, value]);
  const fill = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - p.get()) * width.get() }] }));
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
    onLayout={(event) => width.set(event.nativeEvent.layout.width)}
    style={{ height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: c.line }}>
    <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 4, backgroundColor: c.brand }, fill]} />
  </View>;
}

function Ladder({ rank }: { rank: Rank }) {
  const c = usePalette();
  const theme = useThemeName();
  return <View accessibilityRole="list" style={styles.ladder}>
    {rank.tiers.map((tier, i) => {
      const symbol = symbolAt(i, rank.count);
      const current = i === rank.position, reached = i < rank.position, next = i === rank.position + 1;
      const where = i === 0 ? "رتبة البداية لكل مسوّقة" : keepUnit(`من ${formatQty(tier.threshold)} نقطة إنجاز`);
      const state = current ? "رتبتك الآن" : reached ? "تجاوزتِها" : next ? keepUnit(`تبقّى ${pointsCount(rank.remaining)}`) : "";
      return <View key={tier.id} accessible accessibilityLabel={[tier.title, where, state].filter(Boolean).join("، ")}
        style={[styles.step, current && { backgroundColor: c.brandSoft, borderColor: c.brand }]}>
        <View style={{ opacity: current || reached ? 1 : 0.55 }}>
          <RankSymbolArt symbol={symbol} size={36} colors={rankColors(c, theme, "surface", symbol)} />
        </View>
        <View style={styles.flex}>
          <RankTitle title={tier.title} lines={2} style={{ fontFamily: current ? "ArabicBold" : "Arabic", fontSize: 15, lineHeight: 24, color: c.ink, textAlign: "right" }} />
          <Txt kind="caption" tone="soft">{where}</Txt>
        </View>
        {!!state && <Txt kind="caption" tone={current ? "brand" : "soft"} style={current ? styles.bold : undefined}>{state}</Txt>}
      </View>;
    })}
  </View>;
}

/** The sheet's own opening motion (controls.tsx Sheet, 260 ms) is nearly done: the scene starts as it settles. */
const SHEET_ARRIVES = 200;

function Body({ account, rank, dropped, onGoals }: { account: string; rank: Rank; dropped: boolean; onGoals?: () => void }) {
  const close = useSheetClose();
  const { memory, loaded } = useRankMemory(account);
  const [play, setPlay] = useState<{ token: number; scene?: ReturnType<typeof nextScene> }>({ token: 0 });
  const watch = () => {
    // The next scene of her rank, never the one played last (the same rotation as the badge on the pages).
    const scene = nextScene(rank.symbol, loaded ? lastScene(memory, rank.tier.id, rank.symbol) : play.scene ?? null);
    if (loaded) updateRankMemory(account, (m) => rememberScene(m, rank.tier.id, scene));
    setPlay((p) => ({ token: p.token + 1, scene }));
  };
  // The sheet opens from a tap on the badge: its symbol replays the scene once the sheet has arrived, waiting on its core
  // until then (never the complete symbol first).
  const [due] = useState(() => scenePlays(rankSession, account, "sheet", "tap"));
  useEffect(() => {
    if (!due) return;
    const t = setTimeout(watch, SHEET_ARRIVES);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per opening
  const days = rank.days;
  const status = rank.top ? "وصلتِ إلى أعلى رتبة في NatureCare Plus. حافظي على إنجازكِ لتبقى رتبتكِ معكِ."
    : keepUnit(`تبقّى ${pointsCount(rank.remaining)} إنجاز للوصول إلى ${rank.next!.title}`);
  return <>
    <View style={styles.hero}>
      <RankBadge rank={rank} size="hero" tone="surface" onPress={null} caption="رتبتك الحالية" playToken={play.token} scene={play.scene}
        waiting={due && play.token === 0} testID="rank-sheet-badge" />
    </View>
    <View style={styles.block}>
      <View style={[rtlRow, styles.between]}>
        <Txt kind="small" tone="soft" style={styles.flex}>{`نقاط الإنجاز خلال آخر ${days} يوماً`}</Txt>
        <Txt kind="heading" style={tabular}>{formatQty(rank.points)}</Txt>
      </View>
      <LevelProgress value={rank.progress} label={rank.top ? "أعلى رتبة" : `التقدم إلى ${rank.next!.title}`} />
      <Txt kind="small" tone={rank.top ? "brand" : "soft"} accessibilityLiveRegion="polite">{status}</Txt>
    </View>
    {dropped && <Banner tone="info" animate={false}
      message={`تُحسب رتبتك من نقاط الإنجاز خلال آخر ${days} يوماً، فتتغير مع إنجازك. تعودين إلى رتبتك السابقة حين يرتفع إنجازك من جديد.`} />}
    {!!rank.tier.benefits && <View style={styles.block}>
      <Txt kind="small" tone="brand" style={styles.bold}>مزايا رتبتك</Txt>
      <Txt kind="small">{rank.tier.benefits}</Txt>
    </View>}
    <Ladder rank={rank} />
    <Txt kind="caption" tone="soft">
      {`يُحسب مستواكِ من صافي نقاط الإنجاز خلال آخر ${days} يوماً: نقاط الطلبات المسلَّمة بعد معالجة المرتجعات، مع تعديلات الإدارة. رتبتكِ منفصلة عن رصيد النقاط، فالاستبدال لا يخفضها.`}
    </Txt>
    <View style={styles.actions}>
      <Button title="شاهدي حركة اللقب" icon={Sparkles} variant="secondary" small onPress={watch} />
      {onGoals && <Button title="مستواي وطريقة الحساب" icon={Target} variant="ghost" small onPress={() => { close?.(); onGoals(); }} />}
    </View>
  </>;
}

export function RankSheet({ account, rank, loading, failed, dropped, retry, onGoals, onClose }: {
  account: string; rank: Rank | null; loading: boolean; failed: boolean; dropped: boolean; retry?: () => void; onGoals?: () => void; onClose: () => void;
}) {
  const c = usePalette();
  let content: React.ReactNode;
  if (rank) content = <Body account={account} rank={rank} dropped={dropped} onGoals={onGoals} />;
  else if (loading) content = <View accessible accessibilityLabel="جارٍ تحميل رتبتك" style={[styles.hero, { gap: space.sm }]}>
    <SkeletonBlock width={104} height={104} radius={52} />
    <SkeletonBlock width={140} height={22} radius={radius.sm} />
    <SkeletonBlock width="100%" height={60} radius={radius.md} />
  </View>;
  else if (failed) content = <StatePanel tone="problem" icon={<CloudOff size={28} color={c.danger} strokeWidth={1.6} />} title="تعذّر تحميل رتبتك"
    body="تحقّقي من الاتصال ثم أعيدي المحاولة. رتبتكِ محفوظة ولا تتأثر بانقطاع الاتصال."
    action={retry ? <Button small variant="secondary" title="إعادة المحاولة" onPress={retry} /> : undefined} />;
  else content = <StatePanel title="المستويات غير مفعّلة بعد" body="تظهر رتبتكِ هنا حين تفعّل الإدارة النقاط والمستويات لحسابك." />;
  return <Sheet title="رتبتي" onClose={onClose}>{content}</Sheet>;
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", paddingVertical: space.sm },
  block: { gap: space.sm },
  between: { justifyContent: "space-between", gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: "ArabicBold" },
  ladder: { gap: space.xs },
  step: { ...rtlRow, gap: space.md, padding: space.sm, borderRadius: radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: "transparent" },
  actions: { gap: space.sm },
});
