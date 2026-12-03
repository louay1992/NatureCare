// The two short cards at the top of «مكافآتي» (summary.ts decides what they hold): «خطوتكِ الأقرب», one real action,
// the whole card is its button; and «منذ زيارتكِ», what happened since her last visit, dated, shown only when there is
// something. Static: they arrive with the tab's own fade and never loop.
import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Award, ChevronLeft, Footprints, Gift, PlusCircle, SlidersHorizontal, TicketPercent } from "lucide-react-native";
import { Card, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { tabular } from "../storefront/ClubParts";
import type { NearestStep, VisitEvent } from "./summary";

export function NearestStepCard({ step, onPress }: { step: NearestStep; onPress: (step: NearestStep) => void }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`خطوتكِ الأقرب: ${step.title}. ${step.body}`} accessibilityHint={step.cta}
      onPress={() => onPress(step)} testID="plus-nearest-step">
      {({ pressed }) => (
        <Card style={[{ gap: space.xs, paddingVertical: space.md }, pressed && { backgroundColor: c.surfaceAlt, transform: [{ scale: 0.99 }] }]}>
          <View style={[s.row, { alignItems: "center" }]}>
            <View style={[s.tile, { backgroundColor: c.brandSoft }]}><Footprints size={20} color={c.brand} strokeWidth={1.8} aria-hidden /></View>
            <View style={s.flex}>
              <Txt kind="caption" tone="brand" style={{ fontFamily: "ArabicBold" }}>خطوتكِ الأقرب</Txt>
              <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{step.title}</Txt>
              <Txt kind="caption" tone="soft">{step.body}</Txt>
            </View>
            <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
          </View>
          <Txt kind="caption" tone="brand" style={{ paddingStart: 44 + space.sm }}>{step.cta}</Txt>
        </Card>
      )}
    </Pressable>
  );
}

const ICONS = { points: PlusCircle, adjust: SlidersHorizontal, voucher: TicketPercent, claim: Gift, level: Award } as const;

export function SinceVisitCard({ events }: { events: readonly VisitEvent[] }) {
  const c = usePalette();
  const s = useStyles();
  if (!events.length) return null;
  return (
    <View testID="plus-since-visit"><Card style={{ gap: space.sm, paddingVertical: space.md }}>
      <Txt kind="caption" tone="soft" accessibilityRole="header" style={{ fontFamily: "ArabicBold" }}>منذ زيارتكِ</Txt>
      {events.map((event) => {
        const Icon = ICONS[event.kind];
        return (
          <View key={event.key} style={[s.row, { alignItems: "center" }]} accessible accessibilityLabel={`${event.text}، ${event.day}`}>
            <Icon size={16} color={event.kind === "level" || event.kind === "voucher" ? c.goldInk : c.brand} strokeWidth={1.8} aria-hidden />
            <Txt kind="small" style={[s.flex, tabular]} numberOfLines={2}>{event.text}</Txt>
            <Txt kind="caption" tone="soft" numberOfLines={1}>{event.day}</Txt>
          </View>
        );
      })}
    </Card></View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  row: { ...rtlRow, gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  tile: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
}));
