import React, { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { BadgePercent, Gift, ShoppingBag, Truck } from "lucide-react-native";
import { formatMoney } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { Button, Card, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { rpc } from "../api";
import { programmeDate } from "../storefront/pointsHistory";
import { Progress } from "./Progress";
import { rewardTermsText, rewardVoucherLabels } from "./rewardVoucherModel";
import { adviceRequest, currentAdvice, type Advice, type AdviceInput } from "./rewardAdvice";

export type RewardAdviceProps = AdviceInput & {
  hidden: boolean;
  disabled?: boolean;
  browse?: () => void;
  choose: (id: string | null) => void;
};
const messages = {
  offer: "في السلة عرض لا يُجمع مع قسائم الجوائز. تبقى قسيمتكِ محفوظة لطلب دون عروض.",
  coverage: "قسيمة التوصيل لا تشمل هذه الوجهة. اختاري منطقة مشمولة أو أزيلي القسيمة.",
  product: "تحتاج القسيمة إلى منتج مؤهل بسعر الوحدة. لا تُجمع أسعار القطع لتحقيق الشرط.",
  over: "تجاوزت المنتجات الحد الأعلى للفاتورة المسموح به لهذه القسيمة.",
  unavailable: "تعذّر استخدام القسيمة في هذا الطلب. تحقّقي من الصلاحية ونوع الطلب وتوفّر المخزون.",
};

export function RewardAdviceCard(props: RewardAdviceProps) {
  const { channel, selected, hidden, disabled, choose, browse } = props;
  const palette = usePalette();
  const [answer, setAnswer] = useState<{ key: string; data: Advice | null }>();
  const [revision, refresh] = useState(0);
  const body = JSON.stringify(adviceRequest(props));
  const key = revision + ":" + body;
  useEffect(() => {
    if (body === "null") return;
    const request = new AbortController();
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    // Suppress old replies on rapid quantity changes. A hint failure never blocks manual selection or checkout.
    const debounce = setTimeout(() => {
      rpc<Advice | null>("marketer_reward_advice", JSON.parse(body), request.signal).then(data => {
        if (request.signal.aborted) return;
        setAnswer({ key, data });
        if (data && "voucher" in data) {
          const ms = Date.parse(data.voucher.expires_at) - Date.now();
          if (ms > 0) expiryTimer = setTimeout(() => refresh(n => n + 1), Math.min(2147483647, ms + 1));
        }
      }).catch(() => { if (!request.signal.aborted) setAnswer({ key, data: null }); });
    }, 280);
    const focus = AppState.addEventListener("change", state => { if (state === "active") refresh(n => n + 1); });
    return () => { clearTimeout(debounce); clearTimeout(expiryTimer); request.abort(); focus.remove(); };
  }, [body, key]);
  const hint = answer?.key === key ? currentAdvice(answer.data, channel, selected) : null;
  if (!hint) return null;
  const remove = !!selected && <Button title="متابعة بدون القسيمة" variant="ghost" onPress={() => choose(null)} disabled={disabled} />;
  if (!("voucher" in hint)) return <View style={{ gap: space.sm }} testID="reward-advice-unavailable">
    <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">{messages[hint.status]}</Txt>
    {remove}
  </View>;
  const v = hint.voucher;
  const Icon = v.kind === "delivery_min" ? Truck : v.kind === "gift_min" ? Gift : BadgePercent;
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const near = hint.status === "near";
  const target = Number(v.terms.min_products);
  const title = near
    ? hidden ? "اقتربتِ من شرط القسيمة" : `باقي ${money(hint.missing)} ${v.kind === "delivery_min" ? "للتوصيل المجاني" : "لهديتكِ"}`
    : selected ? "اخترتِ القسيمة لهذا الطلب" : "لديكِ قسيمة لهذا الطلب";
  return <Animated.View entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} testID="reward-advice">
    <Card tone="gold" style={{ padding: space.md, gap: space.sm }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
        <Icon size={24} color={palette.ink} aria-hidden />
        <Txt kind="heading" style={{ flex: 1 }} accessibilityLiveRegion="polite">{title}</Txt>
      </View>
      {near && !hidden && target > 0 && <Progress value={1 - hint.missing / target} label="إنجاز شرط القسيمة" />}
      <Txt kind="small">{hidden ? rewardVoucherLabels[v.kind] : rewardTermsText(v, money)}</Txt>
      <Txt kind="caption">السعر الإداري دون الربح والتوصيل · حتى {programmeDate(v.expires_at)}</Txt>
      {!props.area && <Txt kind="caption">نتحقّق من التغطية والمخزون عند اختيار المنطقة.</Txt>}
      {near ? browse && <Button title="استعرضي المنتجات" icon={ShoppingBag} disabled={disabled} onPress={browse} /> :
        !selected && <Button title="اختيار القسيمة" testID="reward-advice-select" disabled={disabled} onPress={() => {
          if (Date.parse(v.expires_at) <= Date.now()) refresh(n => n + 1);
          else choose(v.id);
        }} />}
      {remove}
    </Card>
  </Animated.View>;
}
