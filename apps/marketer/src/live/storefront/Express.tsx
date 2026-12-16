import React, { useEffect, useState } from "react";
import { AppState, Linking, View } from "react-native";
import { Button, Card, Row, Txt } from "../../design/kit";
import { ValuePulse } from "../../design/ValuePulse";
import { formatMoney } from "../../design/format";
import { rpc } from "../api";
import { localPhone, type Quote } from "../model";
import { shareText, textShareNotice } from "../share/shareText";
import { FlexSwitch } from "../../design/FlexSwitch";

type Policy = {
  updated: string;
  available: boolean;
  rural: boolean;
  minutes: number;
  factor: number;
  messages: boolean;
};
export type Payer = "regular" | "customer" | "profit";
export type ServiceSelection = {
  payer: Payer;
  updated: string;
  total: number;
  extra: number;
  whatsapp?: boolean;
  method: "seller";
};
const itemReasons = {
  wrong: "طلب منتجاً مختلفاً",
  unrequested: "لم يطلب هذا المنتج",
  quantity: "الكمية مختلفة",
};
type RecordForSeller = {
  dispute?: {
    shown: number;
    agreed?: number;
    difference?: number;
    note?: string;
    issues: {
      line: string;
      name: string;
      qty: number;
      reason: keyof typeof itemReasons;
    }[];
  } | null;
  total: number;
  fee: number;
  phase: string;
  approval: string;
  due: string | null;
  payer: Payer;
  applied: boolean;
  extra: number;
  profit: number;
};

function useServiceRead<T>(name: string, key: string, active: boolean) {
  const [result, setResult] = useState<{ key: string; value: T } | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true,
      running = false;
    const load = async () => {
      if (running || AppState.currentState === "background") return;
      running = true;
      try {
        const value = await rpc<T>(name, key ? { p_order: key } : {});
        if (live) setResult({ key, value });
      } catch {
        /* Keep the last quote policy. The server verifies its revision. */
      } finally {
        running = false;
      }
    };
    void load();
    const id = setInterval(load, 45000);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void load();
    });
    return () => {
      live = false;
      clearInterval(id);
      sub.remove();
    };
  }, [active, key, name]);
  return active && result?.key === key ? result.value : null;
}

export function useServiceAreas(active: boolean) {
  return useServiceRead<Record<string, Policy>>("express_areas", "", active);
}
export function useServiceOrder(id: string, active: boolean) {
  return useServiceRead<RecordForSeller>("express_my_order", id, active);
}

export function OrderServiceStatus({
  info,
  hideAmounts,
}: {
  info: RecordForSeller | null;
  hideAmounts: boolean;
}) {
  if (!info) return null;
  const claim = info.dispute;
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const phase: Record<string, string> = {
    regular: "توصيل عادي",
    offered: "Express · بانتظار قبول الكابتن",
    accepted: "قبل الكابتن طلب Express",
    moving: "Express · في الطريق",
    review: "تعذّر الاستعجال · راجعي الإدارة",
    late: "أُلغيت زيادة الاستعجال",
    completed: "تم التسليم",
    returned: "مرتجع",
    cancelled: "ملغى",
  };
  const decision: Record<string, string> = {
    pending: "لم يؤكد الزبون إلكترونياً",
    confirmed: "أكّد الزبون المنتجات والكميات والمبلغ",
    dispute: "اعترض الزبون · التنفيذ موقوف للمراجعة",
    unknown: "الزبون لم يطلب هذا الطلب",
  };
  return (
    <Card>
      <Txt kind="heading" tone="brand">
        {phase[info.phase]}
      </Txt>
      <Txt
        tone={
          info.approval === "confirmed"
            ? "success"
            : info.approval === "pending"
              ? "soft"
              : "danger"
        }
      >
        {decision[info.approval]}
      </Txt>
      {claim && (
        <View style={{ gap: 8 }}>
          {claim.agreed != null && claim.difference != null && (
            <>
              <Row label="المبلغ المعروض" value={money(claim.shown)} />
              <Row
                label="المتفق عليه بحسب الزبون"
                value={money(claim.agreed)}
              />
              <Row
                tone="danger"
                label={
                  claim.difference > 0
                    ? "المعروض أعلى بمقدار"
                    : "المعروض أقل بمقدار"
                }
                value={money(Math.abs(claim.difference))}
              />
            </>
          )}
          {claim.issues.map((item) => (
            <Txt key={item.line}>
              {item.name} × {item.qty} · {itemReasons[item.reason]}
            </Txt>
          ))}
          {!hideAmounts && !!claim.note && (
            <Txt tone="soft">ملاحظة الزبون «{claim.note}»</Txt>
          )}
          <Txt tone="soft">
            راجعي التفاصيل مع الزبون والإدارة. لم يتغيّر المبلغ تلقائياً.
          </Txt>
        </View>
      )}
      {!["dispute", "unknown"].includes(info.approval) &&
        info.due &&
        ["moving", "accepted", "offered"].includes(info.phase) && (
          <Txt>
            موعد التسليم اليوم{" "}
            {new Date(info.due).toLocaleTimeString("ar", {
              timeZone: "Asia/Damascus",
              hour: "numeric",
              minute: "2-digit",
            })}
          </Txt>
        )}
    </Card>
  );
}

export function PriceShare({
  total,
  phone,
  no,
}: {
  total: number;
  phone: string;
  no?: number;
}) {
  const [notice, setNotice] = useState("");
  const message =
    "NatureCare · " +
    (no ? "طلب رقم " + no + " · " : "") +
    "إجمالي طلبك " +
    formatMoney(total) +
    " شامل التوصيل." +
    (no ? "" : " يرجى تأكيد الموافقة على المبلغ.");
  const share = () =>
    void shareText(message)
      .then((result) => setNotice(textShareNotice(result) ?? ""))
      .catch(() => setNotice("تعذّرت المشاركة"));
  return (
    <View style={{ gap: 6 }}>
      <Button
        variant="secondary"
        title="مشاركة السعر عبر واتساب"
        onPress={() =>
          void Linking.openURL(
            "https://wa.me/963" +
              localPhone(phone).slice(1) +
              "?text=" +
              encodeURIComponent(message),
          ).catch(share)
        }
      />
      <Button
        small
        variant="ghost"
        title="نسخ أو مشاركة الملخص"
        onPress={share}
      />
      {!!notice && <Txt kind="small">{notice}</Txt>}
    </View>
  );
}

export function serviceChoice(
  policy: Policy | undefined,
  payer: Payer,
  q: Quote,
  margin: number,
  ad: boolean,
) {
  const delta = policy
    ? Math.ceil(
        (Math.round(q.delivery_fee * 100) *
          (Math.round(policy.factor * 100) - 100)) /
          10000,
      )
    : 0;
  const eligible =
    policy?.available &&
    !q.reward_voucher &&
    !q.delivery_discount &&
    (!q.payment_method || q.payment_method === "cash") &&
    delta > 0;
  const allowed =
    payer === "regular" ||
    (!!eligible && (payer === "profit" ? margin >= delta : !ad));
  const extra = payer === "regular" ? 0 : delta;
  const total = q.total + (payer === "customer" ? extra : 0);
  const selection: ServiceSelection | undefined = policy && {
    payer,
    updated: policy.updated,
    method: "seller",
    total,
    extra,
  };
  return {
    eligible,
    allowed,
    delta,
    total,
    selection,
    profit: margin - (payer === "profit" ? extra : 0),
  };
}

export function DeliveryReview({
  q,
  policy,
  margin,
  ad,
  phone,
  payer,
  pick,
  checked,
  approve,
  hide,
  whatsapp,
  consent,
}: {
  q: Quote;
  policy?: Policy;
  margin: number;
  ad: boolean;
  phone: string;
  payer: Payer;
  pick: (p: Payer) => void;
  checked: boolean;
  whatsapp: boolean;
  consent: () => void;
  approve: () => void;
  hide: (n: number) => string;
}) {
  const { eligible, allowed, delta, total, profit } = serviceChoice(
    policy,
    payer,
    q,
    margin,
    ad,
  );
  return (
    <View style={{ gap: 10 }} testID="express-review">
      <Txt kind="heading">سرعة التوصيل</Txt>
      <Txt tone="success">
        {policy?.rural ? "عادي · حتى ٧٢ ساعة للريف" : "عادي · خلال ٤٨ ساعة"}
      </Txt>
      <Button
        variant={payer === "regular" ? "primary" : "secondary"}
        title={"عادي · " + formatMoney(q.total)}
        onPress={() => pick("regular")}
      />
      {eligible && policy ? (
        <Card>
          <Txt kind="heading" tone="brand">
            Express · أجرة التوصيل ×{policy.factor}
          </Txt>
          <Txt>
            اليوم خلال{" "}
            {policy.minutes % 60
              ? policy.minutes + " دقيقة"
              : policy.minutes / 60 + " ساعة"}{" "}
            من التسجيل، بعد قبول الكابتن وبشرط ردّ الزبون وتواجده.
          </Txt>
          <Row
            label="الأجرة السريعة"
            value={formatMoney(q.delivery_fee + delta)}
          />
          <Row label="فرق الاستعجال" value={formatMoney(delta)} />
          <Txt>من يتحمّل الفرق؟</Txt>
          <Button
            disabled={ad}
            variant={payer === "customer" ? "primary" : "secondary"}
            title={"من الزبون · يدفع " + formatMoney(q.total + delta)}
            onPress={() => pick("customer")}
          />
          {ad && (
            <Txt kind="small">سعر الإعلان ثابت. يمكن تحمّل الزيادة من ربحك.</Txt>
          )}
          <Button
            disabled={margin < delta}
            variant={payer === "profit" ? "primary" : "secondary"}
            title={"من ربحي · يدفع " + formatMoney(q.total)}
            onPress={() => pick("profit")}
          />
          {margin < delta && (
            <Txt tone="danger">
              ينقص ربحك {hide(delta - margin)} لتغطية الفرق.
            </Txt>
          )}
        </Card>
      ) : policy?.available ? (
        <Txt>الاستعجال متاح للدفع النقدي دون قسيمة أو إعفاء توصيل.</Txt>
      ) : null}
      {!allowed ? (
        <Txt tone="danger">
          تغيّرت جاهزية Express. اختاري العادي أو أعيدي المراجعة.
        </Txt>
      ) : (
        <>
          {payer === "customer" && (
            <Txt>
              كان الإجمالي {formatMoney(q.total)} وأصبح {formatMoney(total)}.
              أبلغي الزبون بالسعر الجديد.
            </Txt>
          )}
          {payer === "profit" && (
            <Txt>
              كان ربحك {hide(margin)} وأصبح {hide(profit)}. يدفع الزبون المبلغ
              نفسه.
            </Txt>
          )}
          <ValuePulse value={total}>
            <Row
              label="على الزبون شامل التوصيل"
              value={formatMoney(total)}
              tone="brand"
              strong
            />
          </ValuePulse>
          <PriceShare total={total} phone={phone} />
          {policy?.messages && (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
            >
              <FlexSwitch
                value={whatsapp}
                onValueChange={consent}
                accessibilityLabel="موافقة الزبون على إشعارات واتساب"
              />
              <Txt style={{ flex: 1 }}>
                وافق الزبون على رسائل متابعة الطلب عبر واتساب. من دون موافقة
                يُستخدم SMS.
              </Txt>
            </View>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <FlexSwitch
              value={checked}
              onValueChange={approve}
              accessibilityLabel={"تأكيد المبلغ " + formatMoney(total)}
            />
            <Txt style={{ flex: 1 }}>
              {(payer === "profit" ? "أوافق على خصم الفرق من ربحي و" : "") +
                "أكّدت مع الزبون مبلغ " +
                formatMoney(total)}
            </Txt>
          </View>
        </>
      )}
    </View>
  );
}
