import React, { useEffect, useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Archive, ChevronLeft, CircleAlert, CircleCheck, CircleX, ClipboardCheck, Clock3, Eye, FilePenLine, Link2, LockKeyhole, MailCheck, PauseCircle, PlayCircle, ReceiptText, ShieldCheck, Wallet, type LucideIcon } from "lucide-react-native";
import Animated, { FadeIn, FadeInUp } from "react-native-reanimated";
import { PumpCounter } from "@naturecare/ui";
import { Badge, Card, Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { formatAmount } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { font, motion, scale, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { readAdsWorkspace } from "./api";
import { campaignState, campaignTracks, pageState, type AdCampaign, type AdPage, type AdsWorkspace, type CampaignStatus, type PageStatus } from "./model";
import { AdsMark } from "./Motion";

export function useAdsAvailability(owner: string, active: boolean, turn: number) {
  const [availability, setAvailability] = useState<{ owner: string; shown: boolean }>();
  useEffect(() => {
    if (!active) return;
    let current = true;
    void readAdsWorkspace().then((workspace) => {
      if (current) setAvailability({ owner, shown: workspace.enabled === true || !!workspace.campaigns?.length });
    }).catch(() => {
      if (current) setAvailability((previous) => previous?.owner === owner ? previous : { owner, shown: false });
    });
    return () => { current = false; };
  }, [owner, active, turn]);
  if (!active) return false;
  return availability?.owner === owner ? availability.shown : undefined;
}

export function AdsEntry({ owner, open, turn }: { owner: string; open: () => void; turn: number }) {
  const shown = useAdsAvailability(owner, true, turn);
  const color = usePalette();
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  const tick = useFeedback();
  if (!shown) return null;
  return <Animated.View entering={reduced ? undefined : FadeInUp.duration(motion.base).easing(EASE_OUT)}>
    <Pressable testID="ads-entry" accessibilityRole="button" accessibilityLabel="إعلاناتي" accessibilityHint="يفتح إدارة الحملات والتمويل"
      onPress={() => { tick(); open(); }}>
      {({ pressed }) => <Card style={[s.entry, pressed && s.pressed]}>
        <View style={s.entryGlyph}><AdsMark size={22} /></View>
        <View style={s.flex}>
          <Txt kind="small" style={s.bold}>إعلاناتي</Txt>
          <Txt kind="caption" tone="soft">روّجي من صفحتكِ وتابعي التمويل والنتائج.</Txt>
        </View>
        <ChevronLeft size={18} color={color.inkSoft} aria-hidden />
      </Card>}
    </Pressable>
  </Animated.View>;
}

export function AdsHero({ wallet, hidden, currency }: { wallet: AdsWorkspace["wallet"]; hidden: boolean; currency: string }) {
  const color = usePalette();
  const s = useStyles();
  const spokenAmount = (value: number) => hidden ? "المبلغ مخفي" : `${formatAmount(value)} ${currency}`;
  return <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={s.hero}>
    <View style={s.heroHeader}>
      <View style={s.heroGlyph}><AdsMark size={23} inverse /></View>
      <View style={s.flex}>
        <Txt tone="onHero" style={s.bold} accessibilityRole="header">تمويل الإعلانات</Txt>
        <Txt kind="caption" tone="onHero" style={s.heroSecondary}>فيسبوك وإنستغرام</Txt>
      </View>
    </View>
    {wallet && <>
      <View>
        <Txt kind="small" tone="onHero" style={s.heroSecondary}>الرصيد المالي المتاح</Txt>
        <PumpCounter value={Number(wallet.available)} color={color.onHero} size={scale.display.size} hidden={hidden} currency={currency}
          accessibilityLabel={`الرصيد المالي المتاح: ${spokenAmount(wallet.available)}`} testID="ads-available" />
      </View>
      <View style={s.wallet}>
        <View style={s.heldLabel}>
          <LockKeyhole size={15} color={color.gold} strokeWidth={1.8} aria-hidden />
          <Txt kind="caption" tone="onHero" style={s.heroSecondary}>المحجوز للإعلانات</Txt>
        </View>
        <PumpCounter value={Number(wallet.reserved)} color={color.onHero} size={scale.body.size} hidden={hidden} currency={currency}
          accessibilityLabel={`المحجوز للإعلانات: ${spokenAmount(wallet.reserved)}`} testID="ads-reserved" />
      </View>
    </>}
  </LinearGradient>;
}

const campaignGlyph: Record<CampaignStatus, LucideIcon> = {
  draft: FilePenLine, submitted: Eye, changes_needed: CircleAlert, quoted: ClipboardCheck, funded: Wallet,
  meta_review: Clock3, active: PlayCircle, pause_requested: Clock3, paused: PauseCircle, stopped: ReceiptText,
  settled: CircleCheck, cancelled: CircleX, rejected: CircleX,
};
const pageGlyph: Record<PageStatus, LucideIcon> = {
  pending: MailCheck, awaiting_meta: Link2, verification: Eye, verified: ShieldCheck, rejected: CircleAlert, revoked: CircleX,
};

export function StatusBadge({ campaign, page, animate = false }: { campaign?: AdCampaign; page?: AdPage; animate?: boolean }) {
  const reduced = useReducedMotionSetting();
  const [title, tone]: [string, ComponentProps<typeof Badge>["tone"]] = campaign ? campaignState[campaign.status] ? campaignTracks(campaign).primary : ["بانتظار التحديث", "neutral"]
    : page?.access_state && page.status === "awaiting_meta" && page.access_state !== "pending" ? ["قيد المتابعة", "info"]
    : page?.meta_discovered_id && page.status === "pending" && !page.access_state ? ["متصلة", "info"]
    : page?.meta_discovered_id && page.status === "pending" ? ["قيد التحقق", "info"]
    : page ? pageState[page.status] ?? ["بانتظار التحديث", "neutral"] : ["بانتظار التحديث", "neutral"];
  const icon = campaign?.archived_at ? Archive : campaign ? campaignGlyph[campaign.status] : page ? pageGlyph[page.status] : Clock3;
  const badge = <Badge title={campaign?.archived_at ? `${title} · مؤرشفة` : title} tone={tone} icon={icon} />;
  return animate && !reduced ? <Animated.View key={campaign?.archived_at ?? title} entering={FadeIn.duration(motion.fast)}>{badge}</Animated.View> : badge;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  pressed: { backgroundColor: color.surfaceAlt },
  entry: { ...rtlRow, gap: space.sm, paddingVertical: space.md, minHeight: touch },
  entryGlyph: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft },
  hero: { borderRadius: corners.xl, borderCurve: "continuous", overflow: "hidden", padding: space.lg, gap: space.md, backgroundColor: color.heroFrom },
  heroHeader: { ...rtlRow, gap: space.sm },
  heroGlyph: { width: 38, height: 38, borderRadius: corners.sm, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  heroSecondary: { opacity: 0.82 },
  wallet: { ...rtlRow, flexWrap: "wrap", justifyContent: "space-between", gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.heroMuted },
  heldLabel: { ...rtlRow, gap: space.xs },
}));
