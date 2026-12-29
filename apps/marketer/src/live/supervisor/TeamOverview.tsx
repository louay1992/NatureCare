import { TeamShortcuts } from "./TeamMotion";
// The same stage as the shop, held on her chosen figure while she reads. Swiping and the two arrows both
// turn it. The order rows stay in place as she turns, each leading to the same snapshot that produced its count.
import React, { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { ArrowLeft, ChevronLeft, PackageCheck, Wallet, type LucideIcon } from "lucide-react-native";
import { ClipboardList, Clock3, Truck, UsersRound } from "../../design/icons/pathGlyphs";
import { MetricTile, withAlpha } from "@naturecare/ui";
import { HeroStage, StageRise, type StagePanel } from "@naturecare/ui/src/HeroStage";
import { StageRing, StageRoll } from "@naturecare/ui/src/StageFigures";
import { stageStep } from "@naturecare/ui/src/stage";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { useKitHaptics } from "../../design/Feedback";
import { Card, Txt } from "../../design/kit";
import { JasmineTeamHero } from "./JasmineTeamHero";
import { JasmineIcon } from "../../design/JasmineIcon";
import { PumpCounter } from "@naturecare/ui/src/PumpCounter";
import { usePalette, useTextScale, useJasmine } from "../../design/Theme";
import { font, radius, scale as typeScale, space, touch } from "../../design/tokens";
import { useSound } from "../../sound/SoundProvider";
import { rtlRow } from "../storefront/controls";
import { stageAccents } from "../storefront/StagePanels";
import { figureTarget, type HomeFigures, type MemberFilter, type OrderState, type SupervisorTeam } from "./data";
import { capacityView } from "./lists";
import { heroAmount, heroTextSize, orderFigures, shownMoney } from "./overview";

const mark = (Icon: LucideIcon) => function TeamMark(size: number, color: string) {
  return <Icon size={size} color={color} strokeWidth={0.9} aria-hidden />;
};

type Props = {
  team: SupervisorTeam; period?: number; openChallenges?: () => void; figures: HomeFigures; hidden: boolean;
  openBoard: () => void; openGifts: () => void; openShowcases?: () => void; openEarnings: () => void; openStatement: () => void;
  openTeam: (filter: MemberFilter) => void; openOrders: (state: OrderState) => void;
};

export function TeamOverview({ team, period = 30, openChallenges, figures: f, hidden, openBoard, openGifts, openShowcases, openEarnings, openStatement, openTeam, openOrders }: Props) {
  const c = usePalette();
  const jasmine = useJasmine();
  const colors = stageAccents(c);
  const [index, setIndex] = useState(0);
  const haptic = useKitHaptics();
  const sound = useSound();
  const panels: StagePanel[] = [
    { id: "net", accent: colors.gold, mark: mark(Wallet), render: () => (
      <EarningsPanel title="حصتي من الإشراف" teamName={team.name} amount={f.my_share} icon={Wallet} accent={colors.gold} testID="figure-share"
        note={!hidden && f.returned ? `صافي الفترة بعد ردّ ${shownMoney(f.returned, hidden)}` : "صافي الفترة بعد حصة النائبة والمرتجعات"}
        hidden={hidden} open={openEarnings} />
    ) },
    { id: "members", accent: colors.mint, mark: mark(UsersRound), render: () => (
      <MembersPanel team={team} open={openTeam} accent={colors.mint} />
    ) },
    { id: "expected", accent: colors.sky, mark: mark(Truck), render: () => (
      <EarningsPanel title="حصتي المتوقعة الآن" teamName={team.name} amount={f.expected} icon={Truck} accent={colors.sky} testID="figure-expected"
        note="كل الفترات · بانتظار التسليم أو التحصيل" hidden={hidden} open={openEarnings} />
    ) },
  ];
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const figures = orderFigures(f, hidden);
  const columns = width / scale >= (jasmine ? 304 : 360) && figures.every(row => row.note.length <= 16 && String(row.count).length <= 6);
  const deputy = f.deputy_share !== 0 || f.deputy_expected !== 0;
  return (
    <View testID="supervisor-figures" style={{ gap: space.md }}>
      {jasmine && <JasmineTeamHero figures={f} team={team} period={period} hidden={hidden}
        openEarnings={openEarnings} openMembers={() => openTeam("all")} />}
      <Card style={{ paddingVertical: jasmine ? 6 : space.xs, paddingHorizontal: columns ? space.xs : space.md, gap: 0, flexDirection: columns ? "row-reverse" : "column" }}>
        {figures.map(({ key, label, count, note }, i) => {
          const Icon = key === "created" ? ClipboardList : key === "delivered" ? PackageCheck : Clock3;
          const jewel = key === "created" ? "order" : key === "delivered" ? "package" : "clock";
          const accent = key === "delivered" ? c.success : key === "open" && count ? c.warning : c.brand;
          const tint = key === "delivered" ? c.successSoft : key === "open" && count ? c.warningSoft : c.brandSoft;
          return (
            <Pressable key={key} testID={`figure-${key}`} accessibilityRole="button"
              accessibilityLabel={`${label}: ${count}، ${note}`} accessibilityHint={`فتح قائمة ${label}`}
              onPress={() => openOrders(figureTarget[key].state)} style={({ pressed }) => [columns ? styles.column : styles.order, {
                borderTopWidth: !columns && i ? StyleSheet.hairlineWidth : 0, borderTopColor: c.line,
                borderRightWidth: columns && i ? StyleSheet.hairlineWidth : 0, borderRightColor: c.line,
                backgroundColor: pressed ? c.surfaceAlt : c.surface,
              }]}>
              {columns ? <>
                <Txt kind="small" style={{ fontFamily: font.bold, textAlign: "center" }}>{label}</Txt>
                <View style={[rtlRow, { gap: space.xs }]}>
                  {jasmine ? <JasmineIcon name={jewel} size={24} /> : <Icon size={17} color={accent} aria-hidden />}
                  {jasmine && count < 10000 ? <PumpCounter value={count} size={21} color={accent} currency={false} accessible={false} pace="meter" />
                    : <Txt kind="heading" numeric style={{ color: accent }}>{count}</Txt>}
                </View>
                <Txt kind="caption" tone="soft" numeric={key !== "open"} style={{ textAlign: "center" }}>{note}</Txt>
              </> : <>
              {jasmine ? <JasmineIcon name={jewel} size={32} /> : <View style={[styles.round, { backgroundColor: tint }]}><Icon size={18} color={accent} aria-hidden /></View>}
              <View style={[rtlRow, styles.rowCopy]}>
                <View style={[rtlRow, { maxWidth: "100%", columnGap: space.sm, flexWrap: "wrap" }]}>
                  <Txt kind="small" style={{ fontFamily: font.bold }}>{label}</Txt>
                  <Txt kind="heading" numeric style={{ color: accent }}>{count}</Txt>
                </View>
                <Txt kind="small" tone="soft" numeric={key !== "open"} style={{ flexShrink: 1 }}>{note}</Txt>
              </View>
              <ChevronLeft size={17} color={c.inkFaint} aria-hidden />
              </>}
            </Pressable>
          );
        })}
      </Card>
      <TeamShortcuts challenges={openChallenges} board={openBoard} rewards={openGifts} showcases={openShowcases} />
      {!jasmine && <HeroStage panels={panels} autoplay={false} onHaptic={haptic} testID="team-stage" index={index} onStep={(by) => {
        const next = stageStep(index, by, panels.length);
        sound("swipe_card", { index: next });
        setIndex(next);
      }} />}
      {(deputy || f.held > 0) && (
        <View style={{ flexDirection: "row-reverse", gap: space.sm, flexWrap: "wrap" }}>
          {deputy && (
            <MetricTile label="صافي النائبة في الفترة" value={shownMoney(f.deputy_share, hidden)} hidden={hidden} style={{ minWidth: 150 }}
              note={`متوقّع الآن · كل الفترات ${shownMoney(f.deputy_expected, hidden)}`}
              onPress={openEarnings} hint="تفتح أرباحي من الفريق" testID="figure-deputy" />
          )}
          {f.held > 0 && (
            <MetricTile label="محجوز من رصيدي" value={shownMoney(f.held, hidden)} hidden={hidden} tone="attention" style={{ minWidth: 150 }}
              note="تفاصيل المبالغ المحجوزة" onPress={openStatement} hint="يفتح كشفي" testID="figure-held" />
          )}
        </View>
      )}
    </View>
  );
}

function EarningsPanel({ title, teamName, amount, icon: Icon, accent, note, testID, hidden, open }: {
  title: string; teamName: string; amount: number; icon: LucideIcon; accent: string; note: string; testID: string;
  hidden: boolean; open: () => void;
}) {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const size = useTextScale();
  const scale = size * Math.min(fontScale, 1.6);
  const available = width - space.lg * 4;
  const figure = heroAmount(amount, hidden, available, scale);
  return (
    <View style={styles.frame}>
      <StageRise style={[rtlRow, { gap: space.sm }]}>
        <Icon size={19} color={accent} aria-hidden />
        <Txt tone="onHero" style={{ flex: 1, fontFamily: font.bold }}>{title}</Txt>
      </StageRise>
      <StageRise order={1} style={{ alignItems: "flex-end", justifyContent: "center" }}>
        {figure.roll ? <StageRoll size={34} value={amount} color={c.onHero} accessibilityLabel={figure.text} />
          : <Txt kind="display" tone="onHero" numeric numberOfLines={1} adjustsFontSizeToFit
            style={{ maxWidth: "100%", fontSize: heroTextSize(figure.text, available, Math.round(typeScale.display.size * size)) }}
            accessibilityLabel={hidden ? "المبلغ مخفي" : figure.text}>{figure.text}</Txt>}
      </StageRise>
      <StageRise order={2}><Txt kind="small" style={{ color: c.heroMuted }}>{note}</Txt></StageRise>
      <StageRise order={3} style={[rtlRow, { gap: space.md }]}>
        <StageLink label="تفاصيل الأرباح" onPress={open} testID={testID} />
        {available / scale >= 230 && <Txt kind="small" style={{ flex: 1, textAlign: "left", color: c.heroMuted }} numberOfLines={1}>{teamName}</Txt>}
      </StageRise>
    </View>
  );
}

function MembersPanel({ team, open, accent }: { team: SupervisorTeam; open: (filter: MemberFilter) => void; accent: string }) {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * fontScale;
  const roomy = width >= 360 && scale < 1.25;
  const cap = capacityView(team);
  return (
    <View style={[styles.frame, rtlRow, { gap: space.sm }]}>
      <View style={{ flex: 1, gap: space.sm }}>
        <StageRise><Txt kind="small" style={{ color: c.heroMuted }}>المسوّقات المفعّلات</Txt></StageRise>
        <StageRise order={1}>
          <Txt kind="title" tone="onHero" numeric>{`${team.active_members} من ${team.capacity}`}</Txt>
        </StageRise>
        <StageRise order={2}>
          <Txt kind="small" style={{ color: accent }}>{cap.pending || (cap.full ? "اكتمل الفريق" : "لا طلبات انضمام معلّقة")}</Txt>
        </StageRise>
        <StageRise order={3} style={{ alignItems: "flex-end" }}>
          <StageLink label={cap.pending ? "مراجعة الطلبات" : "عرض المسوّقات"} onPress={() => open(cap.pending ? "pending" : "all")} testID="figure-members" />
        </StageRise>
      </View>
      {roomy && <StageRing value={cap.ratio} color={accent}><UsersRound size={32} color={c.onHero} aria-hidden /></StageRing>}
    </View>
  );
}

function StageLink({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} testID={testID} onPress={onPress}
      style={({ pressed }) => [styles.link, { backgroundColor: pressed ? withAlpha(c.onHero, 0.82) : c.onHero }]}>
      <Txt kind="small" style={{ fontFamily: font.bold, color: c.heroFrom, flexShrink: 1 }}>{label}</Txt>
      <ArrowLeft size={16} color={c.heroFrom} aria-hidden />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, paddingTop: space.sm, paddingHorizontal: space.lg, paddingBottom: space.xs, justifyContent: "space-between" },
  column: { flex: 1, minHeight: touch, padding: space.xs, alignItems: "center", justifyContent: "center" },
  order: { ...rtlRow, minHeight: touch + space.xs, gap: space.sm, paddingVertical: space.xs },
  rowCopy: { flex: 1, flexWrap: "wrap", justifyContent: "space-between", columnGap: space.sm },
  round: { width: 34, height: 34, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  link: { ...rtlRow, flexShrink: 1, paddingHorizontal: space.md, borderRadius: radius.pill, gap: space.sm, minHeight: touch, justifyContent: "center" },
});
