// «مكافآتي» › «مستواي» in NatureCare Plus (owner's brief 1.2: everything that works lives in «مكافآتي»; «أهدافي» is an
// introduction page). The level card with the living rank, how the level is computed and the achievement garden (where
// a tier up blooms before its celebration, #140), then the challenges with their vouchers (used in «قسائمي», beside this
// section) and prize claims. Rendered straight inside «مكافآتي»'s section (after the points card and the sections row),
// so the level card's position is measured against that section (the celebration scrolls it into view).
import React, { useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { ChevronLeft, Settings2, Target, TicketPercent, Trophy } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui";
import { Button, Card, Txt } from "../../design/kit";
import { formatQty, pointsUnit } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { pressFeedback, pressTint } from "../../design/press";
import { radius, space, touch } from "../../design/tokens";
import type { Goal, Programme } from "../programme";
import { RankBadge } from "../rank/RankBadge";
import type { Rank } from "../rank/rank";
import { rtlRow } from "../storefront/controls";
import { ClubGarden } from "../storefront/ClubGarden";
import { AnimatedChevron, Collapsible, tabular } from "../storefront/ClubParts";
import { clubLevel, goalClaimAction, maskMoney } from "../storefront/club";
import type { GardenTier } from "../storefront/garden";
import { goalProgress, programmeDay } from "../storefront/pointsHistory";
import { goalVoucher, voucherValue } from "../storefront/vouchers";
import { Progress } from "./Progress";

export type LevelSectionProps = {
  data: Programme; hasClub: boolean; rank: Rank | null; owner: string; now: number; hidden: boolean; busy: boolean; pending: boolean;
  gardenProgress: number; personalTarget: boolean;
  /** The tier owed a celebration: its plant blooms in the garden first. */
  owed: GardenTier | null;
  onCelebrate: (tier: GardenTier) => void;
  onCardLayout: (event: LayoutChangeEvent) => void;
  onSettings: () => void;
  onNewOrder?: () => void;
  /** «مكافآتي» › «قسائمي». */
  onVouchers: () => void;
  onClaimGoal: (goal: Goal) => void;
  onTrack: () => void;
  onStore: () => void;
};

export function LevelSection(p: LevelSectionProps) {
  const { data, hasClub, rank, now, busy } = p;
  const c = usePalette();
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  const [levelDetails, setLevelDetails] = useState(false);
  const level = clubLevel(data);
  const goalsWithVoucher = new Set((data.vouchers ?? []).map((v) => v.goal_id));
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
            {(levelPoints != null || !level.next) && (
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
            {data.preferences?.garden !== "hide" && (
              <ClubGarden personalTarget={p.personalTarget} progress={p.gardenProgress} compact={data.preferences?.garden !== "show"} tiers={data.tiers}
                levelPoints={data.level_points} levelDays={data.level_days} memoryKey={p.owner} header={false} onNewOrder={p.onNewOrder}
                celebrate={p.owed} onCelebrate={p.onCelebrate} />
            )}
          </Card>
        </View>
      )}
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
            <Txt kind="small">{maskMoney(g.reward, p.hidden)}</Txt>
            {!!voucher && (earned ? (
              // Earned: the line leads to the voucher, in «مكافآتي» › «قسائمي».
              <Pressable accessibilityRole="link" accessibilityHint="يفتح قسائمي" onPress={p.onVouchers}
                style={({ pressed }) => [s.voucherLine, { minHeight: touch, opacity: pressed ? 0.75 : 1 }]}>
                <TicketPercent size={18} color={c.goldInk} strokeWidth={1.7} aria-hidden />
                <Txt kind="caption" tone="success" style={s.flex}>حصلتِ على قسيمة هذا الهدف · تجدينها في قسائمي</Txt>
                <ChevronLeft size={16} color={c.goldInk} aria-hidden />
              </Pressable>
            ) : (
              <View style={s.voucherLine}>
                <TicketPercent size={18} color={c.goldInk} strokeWidth={1.7} aria-hidden />
                <Txt kind="caption" tone="gold" style={s.flex}>{maskMoney(`قسيمة عند الإنجاز: ${voucherValue(voucher)} · صالحة ${voucher.days} يوماً`, p.hidden)}</Txt>
              </View>
            ))}
            {g.metric === "team_orders" && (
              <Txt kind="caption" tone="soft" style={tabular}>
                {typeof g.contribution === "number" ? `مساهمتكِ ${g.contribution} طلب` : "مساهمتكِ —"} · الحد الأدنى {g.minimum_contribution ?? 1}
              </Txt>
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
  voucherLine: { ...rtlRow, gap: space.sm, paddingVertical: space.xs, paddingHorizontal: space.sm, borderRadius: corners.sm, borderCurve: "continuous", backgroundColor: c.goldSoft },
}));
