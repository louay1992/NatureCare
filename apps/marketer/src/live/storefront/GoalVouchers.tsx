// «قسائمي»: vouchers earned from goals or issued by the admin, with their status (four shared meanings plus cancelled), and the sheet that redeems one.
// A fixed voucher goes straight to the balance; a percent voucher applies to one delivered order placed after it was
// issued. The server checks ownership, expiry, single use and the goal again; the sheet only offers what it accepts.
import React, { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Check, TicketCheck, TicketPercent } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui";
import { Banner, Button, Card, Row, Txt } from "../../design/kit";
import { usePalette, useCorners } from "../../design/Theme";
import { formatMoney, isolateLtr } from "../../design/format";
import { space, touch } from "../../design/tokens";
import { rtlRow, Sheet } from "./controls";
import { programmeDate } from "./pointsHistory";
import type { GoalVoucher, Programme, VoucherOrder } from "../programme";
import { daysLeft, sortedVouchers, voucherBadges, voucherCredit, voucherDetail, voucherHeadline, voucherOrders, voucherStatus } from "./vouchers";

const masked = (hidden: boolean, amount: number) => (hidden ? "••••" : formatMoney(amount));
// The code is read out or typed by staff: a fixed-width face keeps its letters and digits distinct.
const codeFace = { fontFamily: Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, Menlo, Consolas, monospace" }), letterSpacing: 1 };

function VoucherCard({ voucher, now, hidden, busy, onUse, index }: { voucher: GoalVoucher; now: number; hidden: boolean; busy: boolean; onUse: () => void; index: number }) {
  const c = usePalette(), corners = useCorners();
  const status = voucherStatus(voucher, now), badge = voucherBadges[status], usable = status === "active" || status === "soon";
  const Icon = status === "used" ? TicketCheck : TicketPercent;
  return (
    <Animated.View entering={FadeInUp.duration(220).delay(Math.min(index, 5) * 70).reduceMotion(ReduceMotion.System)}>
      <Card style={{ gap: space.sm, borderStyle: usable ? "dashed" : "solid", borderColor: usable ? c.gold : c.line, opacity: status === "expired" || status === "cancelled" ? 0.78 : 1 }}>
        <View style={{ ...rtlRow, gap: space.md, alignItems: "flex-start" }}>
          <View accessible={false} style={{ width: 48, height: 48, borderRadius: corners.md, alignItems: "center", justifyContent: "center",
            backgroundColor: usable ? c.goldSoft : c.surfaceAlt }}>
            <Icon size={24} color={usable ? c.goldInk : c.inkSoft} strokeWidth={1.7} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Txt kind="caption" tone="soft" numberOfLines={1}>قسيمة · {voucher.title}</Txt>
            <Txt kind="heading" tone={usable ? "ink" : "soft"}>{voucherHeadline(voucher)}</Txt>
            <Txt kind="small" tone="soft">{voucherDetail(voucher)}</Txt>
            {!!voucher.reason && <Txt kind="caption" tone="soft">{voucher.reason}</Txt>}
            <Txt kind="caption" tone="soft" selectable style={codeFace} accessibilityLabel={`رمز القسيمة ${voucher.code.split("").join(" ")}`}>{isolateLtr(voucher.code)}</Txt>
          </View>
          <MeaningBadge label={badge.label} meaning={badge.meaning} icon />
        </View>
        <Txt kind="small" tone={status === "soon" ? "warning" : "soft"}>
          {status === "used"
            ? `استُخدمت ${voucher.used_at ? programmeDate(voucher.used_at) : ""} · أُضيف ${masked(hidden, Number(voucher.amount))}${voucher.order_no ? ` · طلب ${voucher.order_no}` : ""}`
            : status === "cancelled"
              ? `أُلغيت ${voucher.cancelled_at ? programmeDate(voucher.cancelled_at) : ""}${voucher.cancel_reason ? ` · ${voucher.cancel_reason}` : ""}`
            : status === "expired"
              ? `انتهت صلاحيتها ${programmeDate(voucher.expires_at)}`
              : `صالحة حتى ${programmeDate(voucher.expires_at)} · باقي ${daysLeft(voucher, now)} ${daysLeft(voucher, now) === 1 ? "يوم" : "أيام"}`}
        </Txt>
        {usable && <Button small title={voucher.kind === "fixed" ? "أضيفي القسيمة إلى رصيدي" : "اختاري طلباً للقسيمة"} disabled={busy} onPress={onUse}
          hint={voucher.kind === "percent" ? "على طلب مسلَّم أرسلتِه بعد إصدارها" : undefined} />}
      </Card>
    </Animated.View>
  );
}

export function VoucherList({ data, now, hidden, busy, onUse }: { data: Programme; now: number; hidden: boolean; busy: boolean; onUse: (voucher: GoalVoucher) => void }) {
  const c = usePalette();
  const list = sortedVouchers(data, now);
  const usable = list.filter((v) => ["active", "soon"].includes(voucherStatus(v, now))).length;
  if (data.voucher_schema !== 1) return null;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ ...rtlRow, gap: space.sm }}>
        <Txt kind="heading" accessibilityRole="header" style={{ flex: 1 }}>قسائمي</Txt>
        {!!usable && <Txt kind="caption" tone="brand">{usable === 1 ? "قسيمة جاهزة للاستخدام" : `${usable} قسائم جاهزة للاستخدام`}</Txt>}
      </View>
      {!list.length && (
        <Card style={{ alignItems: "center", gap: space.sm, paddingVertical: space.xl }}>
          <TicketPercent size={30} color={c.goldInk} strokeWidth={1.6} aria-hidden />
          <Txt kind="heading" style={{ textAlign: "center" }}>قسيمتكِ الأولى في الطريق</Txt>
          <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>حين تبلغين هدفاً فيه قسيمة تصدر لكِ تلقائياً هنا، وتُستخدم مرة واحدة خلال صلاحيتها.</Txt>
        </Card>
      )}
      {list.map((v, index) => <VoucherCard key={v.id} voucher={v} now={now} hidden={hidden} busy={busy} index={index} onUse={() => onUse(v)} />)}
    </View>
  );
}

export function VoucherSheet({ voucher, data, hidden, busy, error, onClose, onConfirm }: {
  voucher: GoalVoucher; data: Programme; hidden: boolean; busy: boolean; error: string; onClose: () => void; onConfirm: (order: string | null) => void;
}) {
  const c = usePalette(), corners = useCorners();
  const orders = voucherOrders(voucher, data.voucher_orders);
  const [selected, setSelected] = useState<string | null>(orders[0]?.id ?? null);
  const order: VoucherOrder | undefined = orders.find((o) => o.id === selected);
  const percent = voucher.kind === "percent";
  const credit = voucherCredit(voucher, order);
  return (
    <Sheet title="استخدام القسيمة" busy={busy} onClose={onClose}
      footer={<Button send title={percent && !orders.length ? "لا طلب مناسب بعد" : "تأكيد استخدام القسيمة"} loading={busy}
        disabled={percent ? !order || credit <= 0 : false} onPress={() => onConfirm(percent ? selected : null)} />}>
      <View style={{ ...rtlRow, gap: space.md }}>
        <TicketPercent size={28} color={c.goldInk} strokeWidth={1.6} aria-hidden />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt kind="heading">{voucherHeadline(voucher)}</Txt>
          <Txt kind="small" tone="soft">{voucherDetail(voucher)}</Txt>
          <Txt kind="caption" tone="soft">{voucher.title} · <Txt kind="caption" tone="soft" style={codeFace}>{isolateLtr(voucher.code)}</Txt></Txt>
        </View>
      </View>
      {percent && (
        <>
          <Txt kind="heading" accessibilityRole="header">اختاري الطلب</Txt>
          {!orders.length && <Txt kind="small" tone="soft">تُطبَّق على طلب مسلَّم أرسلتِه بعد {programmeDate(voucher.issued_at)}. أرسلي طلباً قبل {programmeDate(voucher.expires_at)} وعودي إليها بعد تسليمه.</Txt>}
          <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
            {orders.map((o) => {
              const active = o.id === selected;
              return (
                <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: active, disabled: busy }} aria-checked={active}
                  accessibilityLabel={`طلب ${o.order_no}، تضيف القسيمة ${masked(hidden, voucherCredit(voucher, o))}`} disabled={busy} onPress={() => setSelected(o.id)}
                  style={({ pressed }) => ({ ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: corners.md,
                    borderWidth: active ? 2 : 1, borderColor: active ? c.brand : c.line, backgroundColor: active ? c.brandSoft : c.surface, opacity: pressed ? 0.8 : 1 })}>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: active ? c.brand : c.lineStrong, backgroundColor: active ? c.brand : "transparent",
                    alignItems: "center", justifyContent: "center" }}>{active && <Check size={14} color={c.onBrand} strokeWidth={3} />}</View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>طلب {o.order_no}</Txt>
                    <Txt kind="caption" tone="soft">{o.delivered_at ? `سُلّم ${programmeDate(o.delivered_at)}` : programmeDate(o.created_at)}</Txt>
                  </View>
                  <Txt kind="small" tone="brand">+{masked(hidden, voucherCredit(voucher, o))}</Txt>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      <Row label="يُضاف إلى رصيدك" value={percent && !order ? "—" : masked(hidden, credit)} strong tone="brand" />
      <Row label="الصلاحية" value={`حتى ${programmeDate(voucher.expires_at)}`} />
      <Txt kind="caption" tone="soft">تُستخدم القسيمة مرة واحدة، ويظهر أثرها في كشف حسابك باسم «{voucher.source === "manual" ? "قسيمة" : "قسيمة هدف"}». {percent ? "لا يتغير سعر الطلب نفسه." : ""}</Txt>
      {!!error && <Banner tone="warning" message={error} />}
    </Sheet>
  );
}
