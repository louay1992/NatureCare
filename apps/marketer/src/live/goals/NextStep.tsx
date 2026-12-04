// «خطوتكِ الأقرب»: one step from her own records, with the reason it was chosen, and under it «ميزان التحكّم»: what is in
// her hands and what waits on someone else, each with its word and its icon. A step is offered only where a record
// says there is something she can do; waiting on the captain, the stock or the customer is never worded as her task.
// Motion (map rows 9 and 10): the step cross-fades in 160 ms when the server changed it (never on the first paint),
// the step sinks a little under the finger and leads to the order or to a new order, and the balance opens as an
// accordion. Opening an order is not an achievement: nothing here celebrates.
import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { Bike, Building2, ChevronLeft, Footprints, Hand, Hourglass, PackageSearch, Scale, UserRound, type LucideIcon } from "lucide-react-native";
import { Card, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { tabular, AnimatedChevron, Collapsible } from "../storefront/ClubParts";
import { rtlRow } from "../storefront/controls";
import { controlRows, nextStep, ordersCount, type Control, type GoalsHome, type PersonalGoal } from "./model";
import { GOALS_MOTION } from "./motion";
import { PressCard } from "./parts";

const CONTROL_ICON: Record<Control, LucideIcon> = { yours: Hand, customer: UserRound, delivery: Bike, stock: PackageSearch, admin: Building2 };

export function NextStepCard({ home, goal, leader, onNewOrder, onOpenOrder }: {
  home: GoalsHome; goal: PersonalGoal | null; leader?: boolean; onNewOrder?: () => void; onOpenOrder?: (orderId: string) => void;
}) {
  const c = usePalette();
  const s = useStyles();
  const [open, setOpen] = useState(false);
  const step = nextStep(home, goal);
  const key = step.kind === "followup" ? `followup:${step.action.id}` : step.kind;
  // The first step is simply there; a step that replaced it after a refresh fades in.
  const [first] = useState(key);
  const changed = first !== key;
  const act = step.kind === "followup" ? (onOpenOrder ? () => onOpenOrder(step.action.order_id) : undefined) : leader ? undefined : onNewOrder;
  const rows = controlRows(home.balance);
  const hers = rows.filter((row) => row.hers), others = rows.filter((row) => !row.hers);
  const words = (
    <>
      <Txt kind="heading" style={tabular}>{step.title}</Txt>
      <Txt kind="small" tone="soft" style={tabular}>{step.reason}</Txt>
    </>
  );
  return (
    <Card style={s.card}>
      <View style={s.body} testID="goal-next-step">
        <View style={s.eyebrow}>
          <View style={s.tile}><Footprints size={16} color={c.brand} strokeWidth={1.9} aria-hidden /></View>
          <Txt kind="small" tone="brand" accessibilityRole="header" style={s.bold}>خطوتكِ الأقرب</Txt>
        </View>
        <Animated.View key={key} entering={changed ? FadeIn.duration(GOALS_MOTION.swap).reduceMotion(ReduceMotion.System) : undefined}>
          {act ? (
            <PressCard label={`${step.cta}: ${step.title}`} hint={step.reason} onPress={act} style={s.step} testID="goal-step-action">
              {words}
              <View style={s.cta}>
                <Txt kind="small" tone="onBrand" style={s.bold}>{step.cta}</Txt>
                <ChevronLeft size={16} color={c.onBrand} aria-hidden />
              </View>
            </PressCard>
          ) : <View style={s.step}>{words}</View>}
        </Animated.View>
        <Pressable accessibilityRole="button" accessibilityLabel="ميزان التحكّم" accessibilityHint="ما بيدكِ الآن وما ينتظر غيركِ" accessibilityState={{ expanded: open }} aria-expanded={open}
          onPress={() => setOpen((value) => !value)} style={({ pressed }) => [s.toggle, { opacity: pressed ? 0.7 : 1 }]}>
          <Scale size={16} color={c.brand} strokeWidth={1.9} aria-hidden />
          <Txt kind="small" tone="brand" style={[s.bold, s.flex]}>ميزان التحكّم</Txt>
          <AnimatedChevron open={open} color={c.brand} />
        </Pressable>
        <Collapsible open={open} gap={space.sm}>
          {!rows.length && <Txt kind="small" tone="soft">لا طلبات مفتوحة الآن: لا شيء ينتظركِ ولا ينتظر غيركِ.</Txt>}
          {!!hers.length && <ControlGroup title="بيدكِ الآن" rows={hers} mine />}
          {!!others.length && <ControlGroup title="ينتظر غيركِ" rows={others} />}
          {!!others.length && <Txt kind="caption" tone="soft">ما ينتظر العميل أو الكابتن أو المخزون أو الإدارة ليس مهمة عليكِ ولا تقصيراً منكِ.</Txt>}
          <View style={{ height: space.xs }} />
        </Collapsible>
      </View>
    </Card>
  );
}

function ControlGroup({ title, rows, mine }: { title: string; rows: ReturnType<typeof controlRows>; mine?: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const Mark = mine ? Hand : Hourglass;
  return (
    <View style={[s.group, { backgroundColor: mine ? c.brandSoft : c.surfaceAlt }]}>
      <View style={s.groupHead}>
        <Mark size={14} color={mine ? c.brand : c.inkSoft} strokeWidth={2} aria-hidden />
        <Txt kind="caption" tone={mine ? "brand" : "soft"} style={s.bold}>{title}</Txt>
      </View>
      {rows.map((row) => {
        const Icon = CONTROL_ICON[row.key];
        return (
          <View key={row.key} style={s.control} accessible accessibilityLabel={`${row.label}: ${ordersCount(row.count)}`}>
            <Icon size={17} color={mine ? c.brand : c.inkSoft} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" style={s.flex}>{mine ? "تنتظر قراركِ" : row.label}</Txt>
            <Txt kind="small" style={[s.bold, tabular]}>{ordersCount(row.count)}</Txt>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  card: { padding: 0 },
  body: { padding: space.lg, gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  eyebrow: { ...rtlRow, gap: space.sm },
  tile: { width: 30, height: 30, borderRadius: corners.sm, borderCurve: "continuous", backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" },
  step: { gap: space.xs },
  cta: { ...rtlRow, alignSelf: "stretch", justifyContent: "center", gap: space.xs, minHeight: touch, marginTop: space.sm, paddingHorizontal: space.lg, borderRadius: corners.md,
    borderCurve: "continuous", backgroundColor: c.brand },
  toggle: { ...rtlRow, gap: space.sm, minHeight: touch },
  group: { gap: space.xs, padding: space.md, borderRadius: corners.md, borderCurve: "continuous" },
  groupHead: { ...rtlRow, gap: space.xs, paddingBottom: 2 },
  control: { ...rtlRow, gap: space.sm, minHeight: 30 },
}));
