import React, { useState } from "react";
import { View } from "react-native";
import {
  replyLabel,
  replyTime,
  type OrderReply,
} from "@naturecare/ui/src/orderConfirmation";
import { useOrderLink } from "@naturecare/ui/src/useOrderConfirmation";
import { api } from "../services/api";
import { Button, Text, useTheme } from "./primitives";

export function CustomerReply({
  order,
  reply,
  disabled = false,
}: {
  order: string;
  reply: OrderReply;
  disabled?: boolean;
}) {
  const { colors, s } = useTheme();
  const { open, busy, problem } = useOrderLink(order, reply.revision);
  const [ask, setAsk] = useState(false);
  const [prepared, setPrepared] = useState(false);
  const stopped = ["unknown", "dispute"].includes(reply.approval);
  function draft(consent: boolean) {
    if (!consent) {
      setAsk(true);
      return;
    }
    setAsk(false);
    void open("whatsapp", async () => {
      const result = await api.confirmationLink(
        order,
        reply.revision,
        "whatsapp",
        consent,
      );
      setPrepared(true);
      return result;
    });
  }
  return (
    <View
      style={{ gap: 8, paddingVertical: 8 }}
      testID={"customer-reply-" + order}
    >
      <Text
        accessibilityLiveRegion="polite"
        style={{
          fontWeight: "700",
          color: stopped
            ? colors.red
            : reply.approval === "confirmed"
              ? colors.green
              : colors.text,
        }}
      >
        {replyLabel(reply)}
      </Text>
      {!!replyTime(reply) && <Text style={s.muted}>{replyTime(reply)}</Text>}
      {reply.can_share && (
        <>
          {ask && (
            <Text style={s.muted}>
              لم تُسجّل موافقة على واتساب. هل وافق الزبون على استلام رابط الطلب
              عبر واتساب؟
            </Text>
          )}
          <Button
            testID={"customer-wa-" + order}
            label={
              busy === "whatsapp"
                ? "جارٍ تجهيز الرسالة…"
                : ask
                  ? "نعم، افتح واتساب"
                  : "تأكيد عبر واتساب"
            }
            icon="wa"
            disabled={disabled || !!busy}
            onPress={() => draft(reply.consent || ask)}
          />
          {ask ? (
            <Button outline label="تراجع" onPress={() => setAsk(false)} />
          ) : (
            <Text style={s.muted}>
              {prepared && !problem
                ? "تأكّد من إرسال الرسالة في واتساب. ننتظر ردّ الزبون من الرابط."
                : "تفتح رسالة جاهزة. اضغط إرسال داخل واتساب."}
            </Text>
          )}
        </>
      )}
      <Button
        testID={"customer-watch-" + order}
        label={busy === "captain" ? "جارٍ فتح المتابعة…" : "متابعة صفحة الزبون"}
        outline
        disabled={disabled || !!busy}
        onPress={() =>
          void open("captain", () =>
            api.confirmationLink(order, reply.revision, "captain"),
          )
        }
      />
      {!!problem && (
        <Text accessibilityRole="alert" style={{ color: colors.red }}>
          {problem}
        </Text>
      )}
    </View>
  );
}
