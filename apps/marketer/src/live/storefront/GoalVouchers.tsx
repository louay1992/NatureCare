// «قسائمي»: vouchers earned from goals or issued by the admin, with their status (four shared meanings plus cancelled), and the sheet that redeems one.
// A fixed voucher goes straight to the balance; a percent voucher applies to one delivered order placed after it was
// issued. The server checks ownership, expiry, single use and the goal again; the sheet only offers what it accepts.
// Usable vouchers lead; used, expired and cancelled ones are retired under «القسائم السابقة» and can never be used.
// A voucher she has not seen yet carries «جديدة» and arrives once with the kit's Arrival (rare event).
import React, { memo, useCallback, useMemo, useState } from "react";
import { Platform, Pressable, useWindowDimensions, View } from "react-native";
import { CalendarX, Check, MessageSquareQuote, Sprout, TicketCheck, TicketPercent, TicketX } from "lucide-react-native";
import { Arrival, MeaningBadge, OfferTag, StatePanel } from "@naturecare/ui";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { usePalette, useCorners, useTextScale } from "../../design/Theme";
import { formatMoney, isolateLtr, keepUnit, signedMoney } from "../../design/format";
import { shadow, space, tabular, touch } from "../../design/tokens";
import { tearable, voucherAvailable } from "../goals/companyRewards";
import { maskMoney } from "./club";
import { rtlRow, Sheet } from "./controls";
import { AnimatedChevron, Collapsible } from "./ClubParts";
import { programmeDate, programmeDateOnly } from "./pointsHistory";
import type { GoalVoucher, Programme, VoucherOrder } from "../programme";
import { expiryPhrase, readyVouchersLine, sortedVouchers, usableStatus, validityLeft, voucherBadges, voucherCredit, voucherDetail, voucherHeadline, voucherOrders, voucherStatus,
  type VoucherStatus } from "./vouchers";

const masked = (hidden: boolean, amount: number) => (hidden ? "••••" : keepUnit(formatMoney(amount)));
// The code is read out or typed by staff: a fixed-width face keeps its letters and digits distinct.
const codeFace = { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, Consolas, monospace" }), letterSpacing: 1 };
const NBSP = "\u00A0";
const source = (v: GoalVoucher) => (v.source === "manual" ? "قسيمة من الإدارة" : "قسيمة هدف");
const statusIcons: Record<VoucherStatus, typeof TicketPercent> = { active: TicketPercent, soon: TicketPercent, used: TicketCheck, expired: CalendarX, cancelled: TicketX };

/** The admin's reason for a manual voucher (or the cancel reason), as a quiet quoted line. */
function ReasonLine({ text, label }: { text: string; label: string }) {
  const c = usePalette();
  return (
    <View style={{ ...rtlRow, gap: space.sm, alignItems: "flex-start" }}>
      <MessageSquareQuote size={16} color={c.inkSoft} strokeWidth={1.7} aria-hidden style={{ marginTop: 3 }} />
      <Txt kind="caption" tone="soft" selectable style={{ flex: 1, minWidth: 0 }}>{label}: {text}</Txt>
    </View>
  );
}

/** A thin bar of the validity left, with the plain phrase beside it. Only «تنتهي قريباً» is warm. */
function Validity({ voucher, now, soon }: { voucher: GoalVoucher; now: number; soon: boolean }) {
  const c = usePalette();
  const left = validityLeft(voucher, now);
  return (
    <View style={{ gap: space.xs }}>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={`${expiryPhrase(voucher, now)}، صالحة حتى ${programmeDateOnly(voucher.expires_at, now)}`}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(left * 100) }}
        style={{ height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: c.line }}>
        <View style={{ height: 4, width: `${Math.max(4, left * 100)}%`, alignSelf: "flex-end", borderRadius: 2, backgroundColor: soon ? c.warning : c.gold }} />
      </View>
      <Txt kind="caption" tone="soft" style={tabular}>
        <Txt kind="caption" tone={soon ? "warning" : "soft"} style={{ fontFamily: soon ? "ArabicBold" : undefined }}>{expiryPhrase(voucher, now)}</Txt>
        {` · حتى${NBSP}${programmeDateOnly(voucher.expires_at, now)}`}
      </Txt>
    </View>
  );
}

type CardProps = { voucher: GoalVoucher; now: number; hidden: boolean; busy: boolean; fresh: boolean; arrive: boolean;
  onUse: (voucher: GoalVoucher) => void; onArrived: (id: string) => void };

/** The value with the currency glued to it and a percent value split: the figure stands out, its basis reads small. */
function Headline({ voucher, retired, usable, hidden }: { voucher: GoalVoucher; retired: boolean; usable: boolean; hidden: boolean }) {
  const text = maskMoney(voucherHeadline(voucher), hidden).replace(" ل.س", NBSP + "ل.س");
  // Retired values keep one size, so the strike-through reads as one line.
  const cut = voucher.kind === "percent" && !retired ? text.indexOf(" ") : -1;
  return (
    <Txt kind="heading" tone={usable ? "ink" : "soft"} numberOfLines={retired ? 2 : 1} style={[tabular, retired && { textDecorationLine: "line-through" }]}>
      {cut > 0 ? text.slice(0, cut) : text}
      {cut > 0 && <Txt kind="small" tone="soft">{text.slice(cut)}</Txt>}
    </Txt>
  );
}

const VoucherCard = memo(function VoucherCard({ voucher, now, hidden, busy, fresh, arrive, onUse, onArrived }: CardProps) {
  const c = usePalette(), corners = useCorners();
  const status = voucherStatus(voucher, now), badge = voucherBadges[status], usable = usableStatus(status);
  const retired = status === "expired" || status === "cancelled";
  const Icon = statusIcons[status];
  const done = useCallback(() => onArrived(voucher.id), [onArrived, voucher.id]);
  const [more, setMore] = useState(false);
  // Only exceptions get a pill in the active list («فعّالة» is implied there); past vouchers always say what they are.
  const pill = status === "active" ? null : badge;
  return (
    <Arrival play={arrive} onDone={done} radius={corners.lg}>
      <Card style={[{ gap: space.xs, padding: space.md, borderStyle: usable ? "dashed" : "solid", borderColor: usable ? c.gold : c.line },
        // Retired: the card dims (flat, on the alternate surface), the text keeps its contrast.
        retired && { backgroundColor: c.surfaceAlt, ...shadow.none }]}>
        <View style={{ ...rtlRow, gap: space.md, alignItems: "flex-start" }}>
          <View accessible={false} style={{ width: 40, height: 40, borderRadius: corners.sm, borderCurve: "continuous", alignItems: "center", justifyContent: "center",
            backgroundColor: usable ? c.goldSoft : retired ? c.surface : c.surfaceAlt }}>
            <Icon size={20} color={usable ? c.goldInk : c.inkSoft} strokeWidth={1.7} aria-hidden />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt kind="caption" tone="soft" numberOfLines={1}>{maskMoney(voucher.title, hidden)}</Txt>
            <Headline voucher={voucher} retired={retired} usable={usable} hidden={hidden} />
            {!retired && <Txt kind="caption" tone="soft" numberOfLines={2}>{maskMoney(voucherDetail(voucher), hidden).replace(/ ل\.س/g, NBSP + "ل.س")}</Txt>}
          </View>
          {(!!pill || (fresh && usable)) && (
            <View style={{ alignItems: "flex-end", gap: space.xs, flexShrink: 0, maxWidth: "38%" }}>
              {!!pill && <MeaningBadge label={pill.label} meaning={pill.meaning} icon style={{ alignSelf: "flex-end" }} />}
              {fresh && usable && <OfferTag label="جديدة" tone="brand" accessibilityLabel="قسيمة جديدة" icon={<Sprout size={12} color={c.brand} strokeWidth={2} aria-hidden />} />}
            </View>
          )}
        </View>
        {usable && <Validity voucher={voucher} now={now} soon={status === "soon"} />}
        {/* One line of actions: use (when usable) and «التفاصيل»; a past voucher puts its status in place of the button. */}
        <View style={{ ...rtlRow, gap: space.sm, alignItems: "center" }}>
          {usable ? <View style={{ flex: 1 }}><Button small title={tearable(voucher) && !voucher.received_at ? "استلمي جائزتكِ" : voucher.kind === "fixed" ? "أضيفي إلى رصيدي" : "اختاري طلباً"} disabled={busy} onPress={() => onUse(voucher)} /></View> : (
            <Txt kind="caption" tone="soft" selectable={status === "used"} style={[tabular, { flex: 1 }]}>
              {status === "used"
                ? `استُخدمت ${voucher.used_at ? programmeDateOnly(voucher.used_at, now) : ""} · أُضيف ${masked(hidden, Number(voucher.amount))}${voucher.order_no ? ` · طلب ${voucher.order_no}` : ""}`
                : status === "cancelled"
                  ? `أُلغيت ${voucher.cancelled_at ? programmeDateOnly(voucher.cancelled_at, now) : ""} · لا يمكن استخدامها`
                  : `انتهت ${programmeDateOnly(voucher.expires_at, now)} · لا يمكن استخدامها`}
            </Txt>
          )}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} aria-expanded={more} accessibilityLabel={`تفاصيل القسيمة ${maskMoney(voucher.title, hidden)}`}
            onPress={() => setMore((v) => !v)}
            style={({ pressed }) => ({ ...rtlRow, gap: space.xs, alignItems: "center", minHeight: touch, paddingHorizontal: space.sm, borderRadius: corners.sm,
              backgroundColor: pressed ? c.surfaceAlt : "transparent" })}>
            <Txt kind="small" tone="brand" style={{ fontFamily: "ArabicBold" }}>التفاصيل</Txt>
            <AnimatedChevron open={more} color={c.brand} size={16} />
          </Pressable>
        </View>
        <Collapsible open={more} gap={space.xs}>
          <Txt kind="caption" tone="soft">{source(voucher)}</Txt>
          {!!voucher.reason && <ReasonLine label="السبب" text={maskMoney(voucher.reason, hidden)} />}
          {status === "cancelled" && !!voucher.cancel_reason && <ReasonLine label="سبب الإلغاء" text={maskMoney(voucher.cancel_reason, hidden)} />}
          <Txt kind="caption" tone="soft" selectable style={codeFace} accessibilityLabel={`رمز القسيمة ${voucher.code.split("").join(" ")}`}>{isolateLtr(voucher.code)}</Txt>
          {voucher.kind === "percent" && usable && <Txt kind="caption" tone="soft">على طلب مسلَّم أرسلتِه بعد إصدارها.</Txt>}
        </Collapsible>
      </Card>
    </Arrival>
  );
});

export function VoucherList({ data, now, hidden, busy, fresh, arrived, onUse, onArrived, heading = true }: {
  data: Programme; now: number; hidden: boolean; busy: boolean;
  /** «قسائمي» as the section's own heading; off under a tab already named «قسائمي» (NatureCare Plus). */
  heading?: boolean;
  /** Usable vouchers she has not seen before this visit. */
  fresh: ReadonlySet<string>;
  /** Fresh vouchers whose arrival already played in this visit (a tab switch must not replay it). */
  arrived: ReadonlySet<string>;
  onUse: (voucher: GoalVoucher) => void; onArrived: (id: string) => void;
}) {
  const c = usePalette();
  const { ready, past } = useMemo(() => {
    const ready: GoalVoucher[] = [], past: GoalVoucher[] = [];
    for (const v of sortedVouchers(data, now)) (usableStatus(voucherStatus(v, now)) ? ready : past).push(v);
    return { ready, past };
  }, [data, now]);
  // Folded by default when something is usable: the past list is history, not a task.
  const [showPast, setShowPast] = useState<boolean | null>(null);
  const pastOpen = showPast ?? !ready.length;
  if (data.voucher_schema !== 1) return null;
  const freshCount = ready.reduce((n, v) => n + Number(fresh.has(v.id)), 0);
  const summary = readyVouchersLine(ready.length);
  const card = (v: GoalVoucher) => <VoucherCard key={v.id} voucher={v} now={now} hidden={hidden} busy={busy} fresh={fresh.has(v.id)}
    arrive={fresh.has(v.id) && !arrived.has(v.id)} onUse={onUse} onArrived={onArrived} />;
  return (
    <View style={{ gap: space.md }}>
      {(heading || !!summary) && <View style={{ ...rtlRow, gap: space.sm, flexWrap: "wrap", alignItems: "center" }}>
        {heading && <Txt kind="heading" accessibilityRole="header" style={{ flex: 1, minWidth: 120 }}>قسائمي</Txt>}
        {/* The one live summary of this section: badges and cards are not live regions. */}
        <Txt kind="caption" tone="brand" accessibilityLiveRegion="polite"
          accessibilityLabel={summary ? `${summary}${freshCount ? `، منها ${freshCount === 1 ? "قسيمة جديدة" : `${freshCount} جديدة`}` : ""}` : undefined}>{summary}</Txt>
      </View>}
      {!ready.length && !past.length && (
        <StatePanel tone="gold" icon={<TicketPercent size={28} color={c.goldInk} strokeWidth={1.6} />} title="قسيمتكِ الأولى في الطريق"
          body="حين تبلغين هدفاً فيه قسيمة، أو تمنحكِ الإدارة قسيمة، تصدر لكِ هنا وتُستخدم مرة واحدة خلال صلاحيتها." />
      )}
      {!ready.length && !!past.length && <Txt kind="small" tone="soft">لا قسيمة جاهزة الآن. تصدر القسيمة التالية حين تبلغين هدفاً فيه قسيمة.</Txt>}
      {ready.map(card)}
      {!!past.length && (
        <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: pastOpen }} aria-expanded={pastOpen}
            accessibilityLabel={`القسائم السابقة، ${past.length}`} onPress={() => setShowPast(!pastOpen)}
            style={({ pressed }) => ({ ...rtlRow, gap: space.sm, alignItems: "center", minHeight: touch, opacity: pressed ? 0.7 : 1 })}>
            <Txt kind="small" tone="brand" style={{ flex: 1, fontFamily: "ArabicBold" }}>القسائم السابقة <Txt kind="small" tone="soft" style={tabular}>({past.length})</Txt></Txt>
            <AnimatedChevron open={pastOpen} color={c.brand} />
          </Pressable>
          <Collapsible open={pastOpen} gap={space.md}>{past.map(card)}</Collapsible>
        </>
      )}
    </View>
  );
}

export function VoucherSheet({ voucher, data, now, hidden, busy, error, onClose, onConfirm }: {
  voucher: GoalVoucher; data: Programme; now: number; hidden: boolean; busy: boolean; error: string; onClose: () => void; onConfirm: (order: string | null) => void;
}) {
  const c = usePalette(), corners = useCorners();
  // Read the voucher from the latest data: a refresh may have cancelled or used it while the sheet was open.
  const current = data.vouchers?.find((v) => v.id === voucher.id);
  const live = current ?? voucher;
  const usable = voucherAvailable(current, now);
  const orders = voucherOrders(live, data.voucher_orders);
  const [selected, setSelected] = useState<string | null>(orders[0]?.id ?? null);
  const order: VoucherOrder | undefined = orders.find((o) => o.id === selected);
  const percent = live.kind === "percent";
  const credit = voucherCredit(live, order);
  const minimum = Number(live.min_order);
  // From about 1.2× text (the app's «أكبر» or the system scale) two columns squeeze figures: stack them instead.
  const large = useTextScale() * useWindowDimensions().fontScale >= 1.2;
  return (
    <Sheet title="استخدام القسيمة" busy={busy} onClose={onClose}
      footer={<Button send title={!usable ? "القسيمة غير متاحة" : percent && !orders.length ? "لا طلب مناسب بعد" : "تأكيد استخدام القسيمة"} loading={busy}
        disabled={!usable || (percent ? !order || credit <= 0 : false)} onPress={() => onConfirm(percent ? selected : null)} />}>
      <View style={{ ...rtlRow, gap: space.md }}>
        <TicketPercent size={28} color={c.goldInk} strokeWidth={1.6} aria-hidden />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt kind="heading" style={tabular}>{maskMoney(voucherHeadline(live), hidden)}</Txt>
          <Txt kind="small" tone="soft">{keepUnit(maskMoney(voucherDetail(live), hidden))}</Txt>
          <Txt kind="caption" tone="soft">{maskMoney(live.title, hidden)}</Txt>
          {/* The code on its own line, selectable like the card's details: she may quote it to support. */}
          <Txt kind="caption" tone="soft" selectable style={codeFace} accessibilityLabel={`رمز القسيمة ${live.code.split("").join(" ")}`}>{isolateLtr(live.code)}</Txt>
        </View>
      </View>
      {!usable && <Banner tone="warning" message={voucherStatus(live, now) === "cancelled" ? "أُلغيت هذه القسيمة ولم تعد قابلة للاستخدام." : "لم تعد هذه القسيمة قابلة للاستخدام."} />}
      {!!live.reason && <ReasonLine label="السبب" text={maskMoney(live.reason, hidden)} />}
      {percent && usable && (
        <>
          <Txt kind="heading" accessibilityRole="header">اختاري الطلب</Txt>
          {!orders.length && <Txt kind="small" tone="soft">تُطبَّق على طلب مسلَّم أرسلتِه بعد {programmeDate(live.issued_at)}{minimum > 0 ? ` بقيمة ${masked(hidden, minimum)} على الأقل` : ""}. أرسلي طلباً قبل {programmeDate(live.expires_at)} وعودي إليها بعد تسليمه.</Txt>}
          <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
            {orders.map((o) => {
              const active = o.id === selected;
              return (
                <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: active, disabled: busy }} aria-checked={active}
                  accessibilityLabel={`طلب ${o.order_no}، تضيف القسيمة ${hidden ? "مبلغاً مخفياً" : formatMoney(voucherCredit(live, o))}`} disabled={busy} onPress={() => setSelected(o.id)}
                  style={({ pressed }) => ({ ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: corners.md, borderCurve: "continuous",
                    borderWidth: active ? 2 : 1, borderColor: active ? c.brand : c.line, backgroundColor: active ? c.brandSoft : c.surface, opacity: pressed ? 0.8 : 1 })}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: active ? c.brand : c.lineStrong, backgroundColor: active ? c.brand : "transparent",
                    alignItems: "center", justifyContent: "center" }}>{active && <Check size={14} color={c.onBrand} strokeWidth={3} />}</View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>طلب {o.order_no}</Txt>
                    <Txt kind="caption" tone="soft">{o.delivered_at ? `سُلّم ${programmeDate(o.delivered_at)}` : programmeDate(o.created_at)}</Txt>
                    {large && <Txt kind="small" tone="brand" numberOfLines={1} style={[tabular, { fontFamily: "ArabicBold" }]}>يُضاف {hidden ? "••••" : signedMoney(voucherCredit(live, o))}</Txt>}
                  </View>
                  {!large && <View style={{ alignItems: "flex-start", flexShrink: 0 }}>
                    <Txt kind="caption" tone="soft">يُضاف</Txt>
                    <Txt kind="small" tone="brand" numberOfLines={1} style={[tabular, { fontFamily: "ArabicBold" }]}>{hidden ? "••••" : signedMoney(voucherCredit(live, o))}</Txt>
                  </View>}
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      <Row label="يُضاف إلى رصيدك" value={!usable || (percent && !order) ? "—" : masked(hidden, credit)} strong tone="brand" stacked={large} />
      {percent && minimum > 0 && <Row label="الحد الأدنى للطلب" value={masked(hidden, minimum)} stacked={large} />}
      <Row label="الصلاحية" value={`حتى ${programmeDateOnly(live.expires_at, now)}`} stacked={large} />
      <Txt kind="caption" tone="soft">تُستخدم القسيمة مرة واحدة، ويظهر أثرها في كشف حسابك باسم «{live.source === "manual" ? "قسيمة" : "قسيمة هدف"}». {percent ? "لا يتغير سعر الطلب نفسه." : ""}</Txt>
      {!!error && <Banner tone="warning" message={error} />}
    </Sheet>
  );
}
