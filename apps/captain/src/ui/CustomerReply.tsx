import React, { useState } from "react";
import { View, TextInput } from "react-native";
import {
  replyLabel,
  replyTime,
  readyText,
  cooldown,
  historyLines,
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
  const [reason, setReason] = useState(""),
    [history, setHistory] = useState(false);
  const recent = cooldown(reply, "whatsapp");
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
        recent ? reason.trim() : undefined,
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
      {!!readyText(reply) && (
        <Text accessibilityLiveRegion="polite">{readyText(reply)}</Text>
      )}
      {!!reply.timeline?.length && (
        <Button
          outline
          label={history ? "إخفاء السجل" : "سجل المتابعة"}
          onPress={() => setHistory(!history)}
        />
      )}
      {history &&
        historyLines(reply).map((line, i) => <Text key={i}>{line}</Text>)}
      {recent && reply.can_share && (
        <View style={{ gap: 6 }}>
          <Text>
            سبقت متابعة الطلب. انتظر حتى{" "}
            {new Date(reply.cool_until!).toLocaleTimeString("ar-SY")} أو اذكر
            سبب التذكير. تجهيز واتساب لا يثبت الإرسال.
          </Text>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="سبب التذكير"
            accessibilityLabel="سبب التذكير"
            maxLength={160}
            style={{
              backgroundColor: "#fff",
              color: "#183e35",
              borderWidth: 1,
              borderColor: "#739689",
              borderRadius: 12,
              padding: 12,
              minHeight: 48,
              textAlign: "right",
            }}
          />
        </View>
      )}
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
            disabled={
              disabled || !!busy || (recent && reason.trim().length < 4)
            }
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
