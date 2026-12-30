// The shipment of an order on its card: its stage as a word with its icon, what is due or how the last call went beside it, and the waybill,
// the company and the way to follow the parcel, in view or behind the arrow by the density of the cards.
import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { L, Landing, LeafButton, RoundButton, StateWord, useLeaf, type LeafTone } from "@naturecare/ui";
import { shippingStages } from "../domain/shipping";
import type { Tone } from "../domain/model";
import type { ShippingStage } from "../domain/types";
import { badgeLabel, badgeSpec, contactChip, dueChip, stageIcon, type BadgeDensity } from "./shippingBadgeCore";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const toneOf: Partial<Record<Tone, LeafTone>> = { warning: "warn", danger: "bad", success: "good", info: "info" };

export function ShippingBadge({ stage, waybill, density, expanded, onToggle, company, trackingUrl, onTrack, onCopy, contact, due, testID }: {
  stage: ShippingStage; waybill?: string | null; density: BadgeDensity;
  /** The room the card has, and whether it is on screen: what stood still or moved by them is words now. */ room?: number; visible?: boolean;
  /** The details (waybill, company, tracking). Controlled with `onToggle`, otherwise the badge keeps its own state. */ expanded?: boolean; onToggle?: () => void;
  company?: string | null; trackingUrl?: string | null; onTrack?: () => void; /** Copies the whole waybill; the badge shows its own check. */ onCopy?: (waybill: string) => void;
  /** orders.shipping_contact: how the last call went, while the customer has not agreed. */ contact?: "no_answer" | "closed" | "other" | null;
  /** The due state of this order (captain_shipping_due). */ due?: { state: "pickup" | "return" } | null; testID?: string;
}) {
  const c = useLeaf(), spec = badgeSpec(density), meta = shippingStages[stage], [own, setOwn] = useState(false), [copied, setCopied] = useState(0);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(0), 1400); return () => clearTimeout(t); }, [copied]);
  const open = expanded ?? own, more = !!waybill || !!company || !!trackingUrl, all = !spec.toggle || (open && more);
  const say = stage === "awaiting_confirmation" ? contactChip(contact) : null, late = dueChip(due, stage);
  const copy = () => {
    if (!waybill) return;
    if (onCopy) onCopy(waybill); else void import("expo-clipboard").then((x) => x.setStringAsync(waybill)).catch(() => {});
    if (Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
    setCopied((n) => n + 1);
  };
  return (
    <View testID={testID} style={{ gap: 2 }}>
      <View style={[row, { flexWrap: "wrap", columnGap: 14, rowGap: 4 }]}>
        <Landing key={stage} from={{ y: 6 }} ms={220}>
          <View accessible accessibilityRole="text" accessibilityLiveRegion="polite" accessibilityLabel={badgeLabel(meta.label, waybill, company)}><StateWord icon={stageIcon(stage)} label={meta.label} tone={toneOf[meta.tone]} /></View>
        </Landing>
        {!!late && <StateWord icon="clock" label={late.label} tone={toneOf[late.tone]} />}
        {!!say && <StateWord icon="phoneoff" label={say.label} tone={toneOf[say.tone]} />}
        {spec.toggle && more && <RoundButton quiet size={48} icon="chev" testID={testID ? testID + "-toggle" : undefined} label={open ? "إخفاء تفاصيل الشحنة" : "إظهار تفاصيل الشحنة"} onPress={onToggle ?? (() => setOwn((v) => !v))} style={{ marginVertical: -12, transform: [{ rotate: open ? "180deg" : "0deg" }] }} />}
      </View>
      {!!waybill && (spec.waybillInline || all) && (
        <View style={[row, { gap: 6 }]}>
          <L size={14} color={c.muted}>بوليصة</L>
          <L size={14} weight={700} numberOfLines={1} testID={testID ? testID + "-waybill" : undefined} accessibilityLabel={"رقم البوليصة " + waybill} style={{ writingDirection: "ltr" }}>{waybill}</L>
          <RoundButton quiet size={48} icon={copied ? "check" : "copy"} label={copied ? "تم النسخ" : "نسخ رقم البوليصة"} onPress={copy} style={{ marginVertical: -8 }} />
        </View>
      )}
      {!!company && (spec.companyInline || all) && <L size={14} color={c.muted} numberOfLines={1}>{"مع " + company}</L>}
      {!!trackingUrl && !!onTrack && all && <LeafButton kind="text" size="small" icon="pin" label="تتبّع الشحنة" onPress={onTrack} style={{ alignSelf: "flex-end", marginRight: -10 }} />}
    </View>
  );
}
