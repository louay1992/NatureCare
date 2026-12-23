import React, { useRef, useState } from "react";
import { View } from "react-native";
import { resolutionReasons } from "@naturecare/ui/src/orderConfirmation";
import { Button, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { rpc } from "../api";

/** Why a product was disputed, in the seller's words. */
export const itemReasons = {
  wrong: "طلب منتجاً مختلفاً",
  unrequested: "لم يطلب هذا المنتج",
  quantity: "الكمية مختلفة",
};

export function ResolveDispute({
  order,
  revision,
  total,
  onRefresh,
  onSaved,
  disabled,
  by = "seller",
}: {
  order: string;
  revision: number;
  total: number;
  onRefresh?: () => void;
  /** Told once the resolution is saved (the supervisor's card keeps a line after the objection leaves). */
  onSaved?: () => void;
  disabled?: boolean;
  /** The supervisor never sees the customer's number: she reaches the customer through the marketer or the captain. */
  by?: "seller" | "supervisor";
}) {
  const [reason, select] = useState<string | null>(null);
  const [saving, busy] = useState(false);
  const [saved, markSaved] = useState(false);
  const [message, show] = useState("");
  const lock = useRef(false);
  async function submit() {
    if (!reason || disabled || lock.current) return;
    lock.current = true;
    busy(true);
    try {
      await rpc("express_staff", {
        p_order: order,
        p_action: "settle",
        p_revision: revision,
        p_data: { reason, total, contacted: true },
      });
      markSaved(true);
      onSaved?.();
      onRefresh?.();
    } catch (e) {
      show((e as Error).message);
    } finally {
      lock.current = false;
      busy(false);
    }
  }
  if (saved) return <Txt accessibilityLiveRegion="polite">تم حل الاعتراض</Txt>;
  return (
    <View style={{ gap: 8 }}>
      {reason === null ? (
        <Button
          title="حل الاعتراض"
          disabled={disabled}
          onPress={() => {
            select("");
            show("");
          }}
        />
      ) : (
        <>
          <Txt>
            {by === "supervisor"
              ? "تواصلي مع الزبون عبر المسوّقة أو الكابتن، واحفظي أي تعديل مطلوب قبل تسجيل الحل."
              : "تواصلي مع الزبون واحفظي أي تعديل مطلوب قبل تسجيل الحل."}{" "}
            هذا الإجراء لا يغيّر الفاتورة. الإجمالي الحالي {formatMoney(total)}
          </Txt>
          {Object.entries(resolutionReasons).map(([key, label]) => (
            <Button
              key={key}
              title={label}
              variant={reason === key ? "primary" : "secondary"}
              disabled={saving}
              onPress={() => select(key)}
            />
          ))}
          <Txt>
            {by === "supervisor"
              ? "بتسجيل الحل أؤكد أن التواصل مع الزبون تمّ، مني أو عبر المسوّقة أو الكابتن، وأنه اتفق على تفاصيل الطلب."
              : "بتسجيل الحل أؤكد أنني تواصلت مع الزبون واتفقنا على تفاصيل الطلب."}
          </Txt>
          <Button
            title="تم حل الاعتراض"
            loading={saving}
            disabled={disabled || saving || !reason}
            onPress={() => void submit()}
          />
          <Button
            title="إلغاء"
            variant="ghost"
            disabled={saving}
            onPress={() => select(null)}
          />
        </>
      )}
      {!!message && <Txt accessibilityLiveRegion="polite">{message}</Txt>}
    </View>
  );
}
