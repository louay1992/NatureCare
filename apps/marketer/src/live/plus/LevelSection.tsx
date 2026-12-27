// «مكافآتي» › «مستواي»: the level and the garden, with an entry into the dedicated goals tab.
import React, { useState } from "react";
import { Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Settings2, Target, Trophy } from "lucide-react-native";
import { Button, Card, Txt } from "../../design/kit";
import { formatQty, pointsUnit } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { pressFeedback, pressTint } from "../../design/press";
import { radius, space, touch } from "../../design/tokens";
import type { Programme } from "../programme";
import { RankBadge } from "../rank/RankBadge";
import type { Rank } from "../rank/rank";
import { rtlRow } from "../storefront/controls";
import { ClubGarden } from "../storefront/ClubGarden";
import { AnimatedChevron, Collapsible, tabular } from "../storefront/ClubParts";
import { clubLevel } from "../storefront/club";
import type { GardenTier } from "../storefront/garden";
import { Progress } from "./Progress";

const GardenReview=React.lazy(()=>import("./unified/GardenReview"));
export type LevelSectionProps = {
  hidden?: boolean;
  data: Programme; hasClub: boolean; rank: Rank | null; owner: string;
  gardenProgress: number; personalTarget: boolean;
  /** The tier owed a celebration: its plant blooms in the garden first. */
  owed: GardenTier | null;
  gardenChosen: boolean;
  onCelebrate: (tier: GardenTier) => void;
  onCardLayout: (event: LayoutChangeEvent) => void;
  onSettings: () => void;
  onNewOrder?: () => void;
  onGoals: () => void;
};

export function LevelSection(p: LevelSectionProps) {
  const { data, hasClub, rank } = p;
  const c = usePalette();
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  const [levelDetails, setLevelDetails] = useState(false);
  // The tier popup takes ownership of the celebration (owed becomes null). Keep the same
  // native flowers mounted then and after dismissal until she explicitly opens «مستواي».
  const interactiveGarden = !p.owed && (Platform.OS !== "android" || p.gardenChosen);
  const level = clubLevel(data);
  const levelPoints = typeof data.level_points === "number" ? data.level_points : null;
  return (
    <>
      {hasClub && (
        <View onLayout={p.onCardLayout}>
          <Card>
            <View style={s.row}>
              {rank ? (
                <RankBadge rank={rank} size="large" tone="surface" slot="level" priority={2} style={s.flex}
                  caption={`مستواكِ خلال آخر ${data.level_days} يوماً`} testID="rank-badge-level" />
              ) : (
                <>
                  <Trophy color={c.goldInk} size={26} aria-hidden />
                  <View style={s.flex}>
                    <Txt kind="caption" tone="soft">مستواكِ خلال آخر {data.level_days} يوماً</Txt>
                    <Txt kind="title">{level.current?.title ?? "بداية"}</Txt>
                  </View>
                </>
              )}
              <Pressable accessibilityRole="button" accessibilityLabel="تفضيلات NatureCare Plus" onPress={p.onSettings}
                // Answers on pressIn like the rest of the card: a tint and a slight shrink (the shrink drops with reduced motion).
                style={({ pressed }) => [s.iconButton, pressTint(pressed, c.surfaceAlt), pressFeedback(pressed, { reduced, opacity: 1 })]}>
                <Settings2 color={c.brand} size={22} aria-hidden />
              </Pressable>
            </View>
            <Progress value={level.progress} label="التقدم للمستوى التالي" />
            {/* Unknown achievement points say nothing rather than a false distance. */}
            {!p.hidden && (levelPoints != null || !level.next) && (
              <Txt kind="small" tone="soft" style={tabular}>
                {level.next
                  ? (() => { const left = Math.max(0, level.next.threshold - (levelPoints ?? 0)); return `${formatQty(left)} ${pointsUnit(left)} إنجاز للوصول إلى ${level.next.title}`; })()
                  : "وصلتِ إلى أعلى مستوى تقدير"}
              </Txt>
            )}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: levelDetails }} aria-expanded={levelDetails}
              onPress={() => setLevelDetails((value) => !value)} style={({ pressed }) => ({ minHeight: touch, flexDirection: "row-reverse", gap: space.sm, alignItems: "center", opacity: pressed ? 0.7 : 1 })}>
              <Txt kind="small" tone="brand">كيف يُحسب مستواي؟</Txt><AnimatedChevron open={levelDetails} color={c.brand} />
            </Pressable>
            <Collapsible open={levelDetails}><Txt kind="caption" tone="soft">يُحسب مستواكِ من صافي نقاط الإنجاز خلال آخر {data.level_days} يوماً: نقاط الطلبات المسلَّمة بعد معالجة المرتجعات، مع تعديلات الإدارة إضافةً وخصماً. الاستبدال لا يخفض مستواكِ. وتُحتسب التحديات كذلك من تاريخ التسليم بعد معالجة المرتجعات.</Txt></Collapsible>
            {!!level.current?.benefits && <Txt kind="small">{level.current.benefits}</Txt>}
            {data.preferences?.garden !== "hide" && (rank && rank.count === 4 && interactiveGarden ?
              <React.Suspense fallback={<Txt kind="small" tone="soft">جارٍ فتح الحديقة…</Txt>}><GardenReview rank={rank} hidden={!!p.hidden}/></React.Suspense>:
              <ClubGarden personalTarget={p.personalTarget} progress={p.gardenProgress} compact={data.preferences?.garden !== "show"} tiers={data.tiers}
                levelPoints={data.level_points} levelDays={data.level_days} memoryKey={p.owner} header={false} onNewOrder={p.onNewOrder}
                celebrate={p.owed} onCelebrate={p.onCelebrate} />
            )}
          </Card>
        </View>
      )}
      <Button title="عرض الأهداف" icon={Target} variant="secondary" onPress={p.onGoals} />
    </>
  );
}

const useStyles = themedStyles(() => StyleSheet.create({
  row: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  flex: { flex: 1, minWidth: 0 },
  iconButton: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
}));
