// «أهدافي» in NatureCare Plus: the introduction of the personal goals to come (Intros.tsx), then everything the club
// already built here, unchanged in behaviour: the level card with the living rank, how the level is computed and the
// achievement garden (where a tier up blooms before its celebration, #140), «قسائمي», and the challenges with their
// vouchers and prize claims. Rendered straight inside the screen's tab section, so the level card's position is measured
// against that section (the celebration scrolls it into view).
import React, { useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Settings2, Target, TicketPercent, Trophy } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { formatQty, pointsCount } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import type { Goal, GoalVoucher, Programme } from "../programme";
import { RankBadge } from "../rank/RankBadge";
import type { Rank } from "../rank/rank";
import { rtlRow } from "../storefront/controls";
import { ClubGarden } from "../storefront/ClubGarden";
import { AnimatedChevron, Collapsible, tabular } from "../storefront/ClubParts";
import { VoucherList } from "../storefront/GoalVouchers";
import { clubLevel, goalClaimAction } from "../storefront/club";
import type { GardenTier } from "../storefront/garden";
import { goalProgress, programmeDay } from "../storefront/pointsHistory";
import { goalVoucher, voucherValue } from "../storefront/vouchers";
import { GoalsIntro } from "./Intros";
import { Progress } from "./Progress";

export type GoalsTabProps = {
  data: Programme; hasClub: boolean; rank: Rank | null; owner: string; now: number; hidden: boolean; busy: boolean; pending: boolean;
  gardenProgress: number; personalTarget: boolean;
  fresh: ReadonlySet<string>; arrived: ReadonlySet<string>;
  /** The tier owed a celebration: its plant blooms in the garden first. */
  owed: GardenTier | null;
  onCelebrate: (tier: GardenTier) => void;
  onCardLayout: (event: LayoutChangeEvent) => void;
  onSettings: () => void;
  onNewOrder?: () => void;
  onUseVoucher: (voucher: GoalVoucher) => void; onArrived: (id: string) => void;
  onClaimGoal: (goal: Goal) => void;
  onTrack: () => void;
  onStore: () => void;
};

export function GoalsTab(p: GoalsTabProps) {
  const { data, hasClub, rank, now, busy } = p;
  const c = usePalette();
  const s = useStyles();
  const [levelDetails, setLevelDetails] = useState(false);
  const level = clubLevel(data);
  const goalsWithVoucher = new Set((data.vouchers ?? []).map((v) => v.goal_id));
  return (
    <>
      <GoalsIntro />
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
              <Pressable accessibilityRole="button" accessibilityLabel="تفضيلات NatureCare Plus" style={s.iconButton} onPress={p.onSettings}>
                <Settings2 color={c.brand} size={22} />
              </Pressable>
            </View>
            <Progress value={level.progress} label="التقدم للمستوى التالي" />
            <Txt kind="small" tone="soft">
              {level.next
                ? `${pointsCount(Math.max(0, level.next.threshold - (data.level_points ?? 0)))} إنجاز للوصول إلى ${level.next.title}`
                : "وصلتِ إلى أعلى مستوى تقدير"}
            </Txt>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: levelDetails }} aria-expanded={levelDetails}
              onPress={() => setLevelDetails((value) => !value)} style={({ pressed }) => ({ minHeight: touch, flexDirection: "row-reverse", gap: space.sm, alignItems: "center", opacity: pressed ? 0.7 : 1 })}>
              <Txt kind="small" tone="brand">كيف يُحسب مستواي؟</Txt><AnimatedChevron open={levelDetails} color={c.brand} />
            </Pressable>
            <Collapsible open={levelDetails}><Txt kind="caption" tone="soft">يُحسب مستواكِ من صافي نقاط الإنجاز خلال آخر {data.level_days} يوماً: نقاط الطلبات المسلَّمة بعد معالجة المرتجعات، مع تعديلات الإدارة إضافةً وخصماً. الاستبدال لا يخفض مستواكِ. وتُحتسب التحديات كذلك من تاريخ التسليم بعد معالجة المرتجعات.</Txt></Collapsible>
            {!!level.current?.benefits && <Txt kind="small">{level.current.benefits}</Txt>}
            {data.preferences?.garden !== "hide" && (
              <ClubGarden personalTarget={p.personalTarget} progress={p.gardenProgress} compact={data.preferences?.garden !== "show"} tiers={data.tiers}
                levelPoints={data.level_points} levelDays={data.level_days} memoryKey={p.owner} header={false} onNewOrder={p.onNewOrder}
                celebrate={p.owed} onCelebrate={p.onCelebrate} />
            )}
          </Card>
        </View>
      )}
      <VoucherList data={data} now={now} hidden={p.hidden} busy={busy} fresh={p.fresh} arrived={p.arrived} onUse={p.onUseVoucher} onArrived={p.onArrived} />
      <Txt kind="heading" accessibilityRole="header">تحديات تصنع فرقاً</Txt>
      {!data.goals.length && (
        <StatePanel icon={<Target size={28} color={c.brand} strokeWidth={1.6} />} title="بانتظار تحديك القادم"
          body="تظهر هنا التحديات التي تطلقها الإدارة لحسابك أو فريقك. حتى ذلك الحين، نقاطكِ تنتظركِ في المتجر."
          action={<Button small variant="secondary" title="تصفّحي متجر النقاط" onPress={p.onStore} />} />
      )}
      {data.goals.map((g) => {
        const action = goalClaimAction(g, now);
        const voucher = goalVoucher(g);
        const earned = goalsWithVoucher.has(g.id);
        return (
          <Card key={g.id}>
            <View style={s.row}>
              <Target color={c.brand} size={24} aria-hidden />
              <Txt kind="heading" style={s.flex}>{g.title}</Txt>
            </View>
            <Txt kind="heading" tone="brand" style={tabular}>{formatQty(g.progress)} من {formatQty(g.target)}</Txt>
            <Progress value={goalProgress(g.progress, g.target) / 100} label={`تقدم ${g.title}`} />
            <Txt kind="small">{g.reward}</Txt>
            {!!voucher && (
              <View style={s.voucherLine}>
                <TicketPercent size={18} color={c.goldInk} strokeWidth={1.7} aria-hidden />
                <Txt kind="caption" tone={earned ? "success" : "gold"} style={s.flex}>
                  {earned ? "حصلتِ على قسيمة هذا الهدف · تجدينها في قسائمي" : `قسيمة عند الإنجاز: ${voucherValue(voucher)} · صالحة ${voucher.days} يوماً`}
                </Txt>
              </View>
            )}
            {g.metric === "team_orders" && (
              <Txt kind="caption" tone="soft">مساهمتكِ {g.contribution ?? 0} طلب · الحد الأدنى {g.minimum_contribution ?? 1}</Txt>
            )}
            <Txt kind="caption" tone="soft">
              {Date.parse(g.ends_at) <= now ? `انتهت الفترة ${programmeDay(g.ends_at, now)}` : `حتى ${programmeDay(g.ends_at, now)}`}
            </Txt>
            {action === "claim" && <Button title="المطالبة بجائزة التحدي" small disabled={busy || p.pending} onPress={() => p.onClaimGoal(g)} />}
            {action === "track" && <Button title="متابعة جائزة التحدي" small variant="secondary" onPress={p.onTrack} />}
          </Card>
        );
      })}
    </>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  row: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  flex: { flex: 1, minWidth: 0 },
  iconButton: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  voucherLine: { ...rtlRow, gap: space.sm, paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: corners.sm, backgroundColor: c.goldSoft },
}));
