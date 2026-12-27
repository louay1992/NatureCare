import React, { useEffect, useState, type ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { PlusScene, SceneAmount } from "../goals/PlusScene";
import { Archive, ChevronLeft, CircleAlert, CircleCheck, CircleX, ClipboardCheck, Clock3, Eye, EyeOff, FilePenLine, Link2, MailCheck, PauseCircle, PlayCircle, ReceiptText, ShieldCheck, Wallet, type LucideIcon } from "lucide-react-native";
import { Landing } from "@naturecare/ui";
import { Badge, Card, Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { formatAmount } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { font, motion, space, touch } from "../../design/tokens";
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
  const tick = useFeedback();
  if (!shown) return null;
  return <Landing from="above" ms={motion.base}>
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
  </Landing>;
}

export function AdsHero({ wallet, hidden, currency, onToggle }: {
  wallet: AdsWorkspace["wallet"]; hidden: boolean; currency: string; onToggle: () => void;
}) {
  const s = useStyles();
  const color = usePalette();
  const spokenAmount = (value: number) => hidden ? "المبلغ مخفي" : `${formatAmount(value)} ${currency}`;
  const Icon = hidden ? Eye : EyeOff;
  const toggle = hidden ? "عرض الرصيد" : "إخفاء الرصيد";
  return <PlusScene scene="ads" title="تمويل الإعلانات" testID="ads-funding-card" extra={
    <View style={s.wallet}>
      {wallet && <Pressable testID="ads-toggle-funds" accessibilityLabel={toggle} accessibilityRole="button"
        onPress={onToggle} style={({ pressed }) => [s.toggle, pressed && s.held]}>
        <Icon size={16} color={color.onHero} aria-hidden />
        <Txt tone="onHero" kind="caption" style={s.bold}>{toggle}</Txt>
      </Pressable>}
      <Txt kind="caption" tone="onHero" style={s.network}>فيسبوك وإنستغرام</Txt>
    </View>
  }>
    {wallet ? <>
      <Txt kind="caption" tone="onHero">الرصيد المالي المتاح</Txt>
      <SceneAmount value={Number(wallet.available)} size={22} hidden={hidden} currency={currency}
        label={`الرصيد المالي المتاح: ${spokenAmount(wallet.available)}`} testID="ads-available" />
      <Txt kind="caption" tone="onHero" testID="ads-reserved" numeric>المحجوز للإعلانات · {spokenAmount(wallet.reserved)}</Txt>
    </> : <Txt tone="onHero" kind="small">تعذّر عرض الرصيد حالياً</Txt>}
  </PlusScene>;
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
  return animate && !reduced ? <Landing key={campaign?.archived_at ?? title} ms={motion.fast}>{badge}</Landing> : badge;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  pressed: { backgroundColor: color.surfaceAlt },
  entry: { ...rtlRow, gap: space.sm, paddingVertical: space.md, minHeight: touch },
  entryGlyph: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft },
  wallet: { ...rtlRow, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", gap: space.xs },
  network: { fontSize: 11, color: color.heroAccent, textShadowColor: color.heroFrom, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  toggle: { ...rtlRow, minHeight: touch, gap: 6, paddingHorizontal: space.md, borderRadius: touch / 2, alignItems: "center",
    borderWidth: 1, borderColor: color.onHero + "6B", backgroundColor: color.onHero + "0F" },
  held: { backgroundColor: color.onHero + "2E" },
}));
