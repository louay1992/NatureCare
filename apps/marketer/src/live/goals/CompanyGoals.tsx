import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Calculator, CloudOff, Gift, TicketPercent, Trophy } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";
import { FLOWER_PETALS, FLOWER_VIEWBOX, StatePanel } from "@naturecare/ui";
import { Banner, Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney, formatQty } from "../../design/format";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { useCoversScene } from "../plus/ambience/screen";
import type { Goal, GoalVoucher, Programme } from "../programme";
import { maskMoney } from "../storefront/club";
import { AnimatedChevron, Collapsible } from "../storefront/ClubParts";
import { rtlRow, Sheet } from "../storefront/controls";
import { goalVoucher, voucherBadges, voucherBasis, voucherCreditForBase, voucherStatus } from "../storefront/vouchers";
import { damascusMoment } from "./challenge";
import { companyNotice, currentCompanyGoals, giftAvailable, goalDescription, prizeDeadline, voucherAvailable } from "./companyRewards";
import { GoalCover, GoalDeck, type GoalPreview } from "./GoalDeck";
import { GoalMeter } from "./GoalMeter";
import { GoalGalleryWaiting } from "./GoalGalleryWaiting";
import type { GoalBrowse } from "./GoalsHome";
import { companyPreview } from "./goalViews";
import { daysCount } from "./model";
import { ToolRow } from "./parts";

type Props = {
  data?: Programme | null; now: number; hidden: boolean; busy: boolean; stale: boolean;
  loading: boolean; error: string; prizeOpen: boolean;
  browse: GoalBrowse; requested?: string;
  onRetry: () => void; onClaim: (goal: Goal) => void; onTrack: () => void; onVouchers: () => void;
  onVoucher: (voucher: GoalVoucher) => void;
};

export function CompanyGoals(p: Props) {
  const c = usePalette();
  const [detail, setDetail] = useState<{ id?: string; request?: string }>(() => ({ id: p.requested, request: p.requested }));
  if (detail.request !== p.requested) setDetail({ id: p.requested, request: p.requested });
  const goals = currentCompanyGoals(p.data?.goals ?? [], p.now);
  const selected = goals.find((g) => g.id === detail.id);
  const closeRef = useRef<(() => void) | null>(null);
  const next = useRef<(() => void) | null>(null);
  const open = (id: string) => { next.current = null; setDetail({ id, request: p.requested }); };
  const afterClose = (action: () => void) => {
    next.current = action;
    closeRef.current?.();
  };
  const closed = () => {
    setDetail({ request: p.requested });
    const action = next.current;
    next.current = null;
    action?.();
  };
  const voucherFor = (id: string) => p.data?.vouchers?.find((v) => v.goal_id === id && v.source !== "manual");
  const disabled = p.busy || p.loading || p.stale || !!p.error;
  useCoversScene(!!selected);

  if (p.loading && !p.data) return <GoalGalleryWaiting layout={p.browse.layout} testID="company-goals-loading" label="جارٍ تحميل أهداف الشركة" />;
  if (p.error && !p.data) {
    return <StatePanel tone="problem" icon={<CloudOff color={c.danger} size={26} />} title="تعذّر تحميل أهداف الشركة"
      action={<Button title="إعادة المحاولة" small onPress={p.onRetry} />} testID="company-goals-error" />;
  }

  function preview(goal: Goal): GoalPreview {
    const issued = voucherFor(goal.id);
    const item = companyPreview(goal, issued, p.now, p.hidden);
    const voucherDue = issued && voucherAvailable(issued, p.now) && !issued.received_at;
    const giftDue = giftAvailable(goal, p.now) && !goal.prize_received_at;
    const done = !!(issued?.received_at || issued?.state === "used" || goal.prize_received_at || goal.claim_id);
    const notice = companyNotice(goal, issued, p.now);
    return {
      ...item,
      ticket: (issued || goal.prize || notice) && <View style={{ gap: space.sm }}>
        {item.coverLine && !!item.period && <Txt kind="caption" tone="soft">{item.period}</Txt>}
        {!!item.context && <Txt kind="small" tone="soft">{item.context}</Txt>}
        <RewardTicket goal={goal} issued={issued} now={p.now} hidden={p.hidden} />
        {!!notice && <Txt kind="small" tone="soft">{notice}</Txt>}
      </View>,
      claim: voucherDue || giftDue || done ? {
        done: done && !voucherDue && !giftDue, disabled,
        label: voucherDue && giftDue ? "اختاري جائزتكِ" : voucherDue || giftDue ? "استلمي جائزتكِ" : "تم استلام الجائزة",
        onPress: () => {
          if (voucherDue && giftDue) open(goal.id);
          else if (voucherDue && issued) p.onVoucher(issued);
          else if (giftDue) p.onClaim(goal);
        },
      } : undefined,
    };
  }
  const issued = selected && voucherFor(selected.id);
  const canUse = issued && voucherAvailable(issued, p.now);
  const canRequest = giftAvailable(selected, p.now);
  const gifts = p.data?.goals.filter((g) => giftAvailable(g, p.now)) ?? [];
  const saved = gifts.some((g) => g.prize_received_at) || p.data?.vouchers?.some((v) => v.received_at && voucherAvailable(v, p.now));
  return (
    <>
      {p.requested && !p.loading && !goals.some((g) => g.id === p.requested) && <Banner tone="neutral" message="الهدف غير متاح الآن. راجعي قسائمكِ وجوائزكِ أدناه." />}
      {p.error && <Banner tone="warning" message="تعذّر التحديث. نعرض آخر قراءة لأهداف الشركة." action={{ title: "إعادة المحاولة", onPress: p.onRetry }} />}
      {goals.length ?
        <GoalDeck items={goals.map(preview)} {...p.browse} onOpen={open} testID="company-goals-gallery" dialogOpen={!!selected || p.prizeOpen} /> :
        <StatePanel icon={<Trophy size={28} color={c.goldInk} />} title="لا أهداف نشطة الآن"
          body="تظهر هنا أهداف الشركة المتاحة لكِ عند نشرها." testID="company-goals-empty" />}
      <ToolRow standalone icon={TicketPercent} title="قسائمي" detail={saved ? "لديكِ قسيمة محفوظة، استخدميها الآن" : "راجعي قسائم الأهداف وصلاحيتها"} testID="company-goal-vouchers" onPress={p.onVouchers} />
      <ToolRow standalone icon={Gift} title="جوائز الأهداف" detail={gifts.length ? "لديكِ جائزة متاحة للطلب" : "تابعي طلبات استلام الجوائز"} testID="company-goal-claims" onPress={p.onTrack} />
      {selected && <Sheet title="تفاصيل الهدف" onClose={closed} closeRef={closeRef} opensItself={selected.id === p.requested}
        footer={(canUse || canRequest || !!selected.claim_id) && <>
          {canUse && <Button title={issued.received_at ? "استخدمي القسيمة الآن" : "استلمي القسيمة"} icon={TicketPercent}
            disabled={disabled} onPress={() => afterClose(() => p.onVoucher(issued))} />}
          {canRequest && <Button title={selected.prize_received_at ? "اطلبي هديتكِ الآن" : "استلمي هديتكِ"} icon={Gift}
            disabled={disabled} onPress={() => afterClose(() => p.onClaim(selected))} />}
          {!!selected.claim_id && <Button title="متابعة طلب الجائزة" variant="secondary" onPress={() => afterClose(p.onTrack)} />}
        </>}>
        <CompanyDetails goal={selected} issued={issued} now={p.now} hidden={p.hidden} onVouchers={() => afterClose(p.onVouchers)} />
      </Sheet>}
    </>
  );
}

function RewardTicket({ goal, issued, now, hidden }: { goal: Goal; issued?: GoalVoucher; now: number; hidden: boolean }) {
  const c = usePalette(), s = useStyles();
  const terms = issued ?? goalVoucher(goal);
  const value = terms ? terms.kind === "fixed" ? formatMoney(Number(terms.value)) : formatQty(Number(terms.value)) + "%"
    : goal.prize?.name || goal.reward;
  if (!value) return null;
  const label = terms ? terms.kind === "fixed" ? "قسيمة رصيد" : "قسيمة نسبة"
    : goal.prize ? "جائزة الهدف" : "وصف الجائزة";
  const subtitle = issued ? voucherAvailable(issued, now) ? "صالحة حتى " + damascusMoment(issued.expires_at)
    : voucherBadges[voucherStatus(issued, now)].label : giftAvailable(goal, now) ? "يمكنكِ طلبها حتى " + damascusMoment(new Date(prizeDeadline(goal)).toISOString()) : "";
  return <View style={s.ticket}>
    <View style={s.grow}>
      <Txt kind="caption" tone="gold">{label}</Txt>
      <Txt kind="heading" tone="gold">{goalDescription(value, hidden)}</Txt>
      {terms?.kind === "percent" && terms.cap != null && <Txt kind="caption" tone="gold">{maskMoney("حتى " + formatMoney(Number(terms.cap)), hidden)}</Txt>}
      {terms && goal.prize && <Txt kind="small" tone="gold">وهدية {goalDescription(goal.prize.name, hidden)}</Txt>}
      {!!subtitle && <Txt kind="caption" tone="gold">{subtitle}</Txt>}
    </View>
    <View style={s.stub} aria-hidden>
      <View style={s.medal}><Svg width={30} height={30} viewBox={FLOWER_VIEWBOX} accessible={false}><Path d={FLOWER_PETALS} fillRule="evenodd" fill={c.goldInk} /></Svg></View>
    </View>
  </View>;
}

function CompanyDetails({ goal, issued, now, hidden, onVouchers }: {
  goal: Goal; issued?: GoalVoucher; now: number; hidden: boolean; onVouchers: () => void;
}) {
  const c = usePalette(), s = useStyles(), reduced = useReducedMotionSetting();
  const [expanded, setExpanded] = useState(false);
  const [width, setWidth] = useState(0);
  const item = companyPreview(goal, issued, now, hidden);
  const terms = goalVoucher(goal);
  const voucher = issued ?? terms;
  const notice = companyNotice(goal, issued, now);
  const start = goal.starts_at && damascusMoment(goal.starts_at);
  const end = damascusMoment(goal.ends_at);

  return (
    <View style={{ gap: space.md }} testID="company-goal-details" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 && <><GoalCover item={item} inner={width} active={false} />
        <GoalMeter item={item} width={width} animate reduced={reduced} /></>}
      {!!item.context && <Txt kind="small" tone="soft">{item.context}</Txt>}
      <RewardTicket goal={goal} issued={issued} now={now} hidden={hidden} />
      {giftAvailable(goal, now) && <Txt kind="small" tone="soft">نراجع الشروط وتوفّر الهدية عند تأكيد طلبها. حفظ القسيمة لا يحجز الكمية.</Txt>}
      {!!notice && <Banner tone="neutral" message={notice} />}
      {!!goal.max_winners && <View style={s.fact}>
        <Trophy size={21} color={c.goldInk} aria-hidden />
        <View style={s.grow}><Txt kind="small" style={s.bold}>الجوائز لأول {formatQty(goal.max_winners)} مستحقّة</Txt>
          <Txt kind="caption" tone="soft">{issued || goal.claim_id ? "جائزتكِ ضمن العدد المحدد." : "تشترك المسوّقات والمشرفات في العدد نفسه."}</Txt>
        </View>
      </View>}
      {voucher?.kind === "percent" && <Txt kind="small" tone="soft">تُحسب على أساس {voucherBasis(voucher.seller_role)} في طلب مؤهل. تُضاف قيمتها إلى الرصيد عند استخدامها بعد التسليم.</Txt>}
      {voucher?.kind === "percent" && !hidden && (issued ? voucherAvailable(issued, now) : goal.winner_available !== false) && <VoucherEstimate voucher={voucher} />}
      {issued && <Button variant="secondary" small title="فتح قسائمي" icon={TicketPercent} onPress={onVouchers} />}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} aria-expanded={expanded} accessibilityLabel="كيف احتسبنا تقدّمكِ؟"
        style={({ pressed }) => [s.toggle, { opacity: pressed ? 0.67 : 1 }]} onPress={() => setExpanded(!expanded)}>
        <Txt kind="small" style={s.bold}>كيف احتسبنا تقدّمكِ؟</Txt>
        <AnimatedChevron open={expanded} color={c.brand} />
      </Pressable>
      <Collapsible open={expanded} gap={space.sm}>
        <Txt kind="small">{item.rule} الطلبات غير المسلَّمة خارج التقدّم المؤكد.</Txt>
        {!!goal.product_id && <Txt kind="small" tone="soft">يُحتسب المنتج المحدّد في شروط هذا الهدف.</Txt>}
        {(start || end) && <Txt kind="small" tone="soft">{[start && `من ${start}`, end && `حتى ${end}`].filter(Boolean).join(" · ")} بتوقيت دمشق</Txt>}
        {issued ? <Txt kind="small" tone="soft">تاريخ الإصدار {damascusMoment(issued.issued_at)} · الصلاحية حتى {damascusMoment(issued.expires_at)}</Txt>
          : terms && terms.days > 0 && <Txt kind="small" tone="soft">تبقى القسيمة صالحة {daysCount(terms.days)} من إصدارها.</Txt>}
      </Collapsible>
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  ticket: { ...rtlRow, alignItems: "stretch", borderRadius: corners.md, borderCurve: "continuous", borderWidth: 1, borderColor: c.gold, backgroundColor: c.goldSoft },
  grow: { flex: 1, minWidth: 0, gap: 2, justifyContent: "center", padding: space.sm },
  stub: { width: "24%", alignItems: "center", justifyContent: "center", borderRightWidth: 1, borderStyle: "dashed", borderColor: c.gold },
  medal: { padding: space.xs, borderRadius: 28, borderColor: c.gold, backgroundColor: c.surface, borderWidth: 2 },
  bold: { fontFamily: font.bold, flexShrink: 1 },
  fact: { ...rtlRow, alignItems: "center", gap: space.xs },
  toggle: { ...rtlRow, justifyContent: "space-between", gap: space.sm, minHeight: touch, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
}));

function VoucherEstimate({ voucher }: { voucher: NonNullable<ReturnType<typeof goalVoucher>> | GoalVoucher }) {
  const [raw, setRaw] = useState("");
  const input = raw.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) - (digit >= "۰" ? 1776 : 1632))).replace(/[٬,\s]/g, "");
  const base = /^\d{1,12}$/.test(input) ? Number(input) : 0;
  return (
    <Card>
      <Txt kind="heading" accessibilityRole="header">احسبي قيمة القسيمة</Txt>
      <Txt kind="small" tone={base ? "brand" : "soft"} accessibilityLiveRegion="polite" testID={base ? "company-voucher-estimate" : undefined}>
        {base ? `التقدير ${formatMoney(voucherCreditForBase(voucher, base))}` : "أدخلي قيمة المنتجات لعرض التقدير."}
      </Txt>
      <Field label={`قيمة المنتجات ب${voucherBasis(voucher.seller_role)}`} suffix="ل.س" icon={Calculator} value={raw} onChangeText={setRaw} inputMode="numeric"
        maxLength={16} ltr error={raw && !base ? "أدخلي مبلغاً صحيحاً أكبر من صفر." : undefined} testID="company-voucher-base" />
    </Card>
  );
}
