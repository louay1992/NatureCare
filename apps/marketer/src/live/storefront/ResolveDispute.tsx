import React, { useRef, useState } from "react";
import { View } from "react-native";
import { resolutionReasons } from "@naturecare/ui/src/orderConfirmation";
import { Button, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { rpc } from "../api";

export function ResolveDispute({
  order,
  revision,
  total,
  onRefresh,
  disabled,
}: {
  order: string;
  revision: number;
  total: number;
  onRefresh?: () => void;
  disabled?: boolean;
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
            تواصلي مع الزبون واحفظي أي تعديل مطلوب قبل تسجيل الحل. الإجمالي
            الحالي {formatMoney(total)}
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
            بتسجيل الحل أؤكد أنني تواصلت مع الزبون واتفقنا على تفاصيل الطلب.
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
