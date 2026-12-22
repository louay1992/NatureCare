import React, { useState } from "react";
import { View, TextInput, Pressable } from "react-native";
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
import { Button, Icon, Text, useTheme } from "./primitives";

// The order list mounts only the summary. Link preparation, timeline and consent are opt-in.
export function CustomerReply(props: { order: string; reply: OrderReply; disabled?: boolean }) {
  const { colors, s } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const { reply } = props;
  const blocked = reply.approval === "unknown" || reply.approval === "dispute";
  const confirmed = reply.approval === "confirmed" || !!reply.decision_at;
  const title = blocked || reply.review ? replyLabel(reply) : confirmed
    ? reply.decision_at && reply.approval !== "confirmed" ? "تأكيد هاتفي موثّق" : "أكّد الزبون الطلب"
    : reply.first_opened ? "فتح الصفحة · بانتظار التأكيد" : "بانتظار التأكيد · لم يُسجَّل فتح";
  const ink = blocked ? colors.red : confirmed ? colors.green : colors.primary;
  return <View testID={"customer-reply-" + props.order}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={replyLabel(reply) + "، المتابعة والسجل"}
      onPress={() => setExpanded(v => !v)} style={({pressed})=>[s.row,{minHeight:48,gap:6,paddingHorizontal:9,borderRadius:12,
        backgroundColor:blocked ? colors.dangerFill : colors.soft,opacity:pressed ? 0.78 : 1}]}>
      <Icon name={blocked ? "flag" : confirmed ? "checkc" : "hourglass"} size={17} color={ink}/>
      <Text style={{flex:1,fontSize:13,lineHeight:20,fontWeight:"700",color:ink}}>{title}</Text>
      <Text style={{fontWeight:"700",fontSize:12,color:ink}}>{expanded ? "طيّ" : "متابعة"}</Text>
      <View style={{transform:[{rotate:expanded?"180deg":"0deg"}]}}><Icon name="chev" size={14} color={ink}/></View>
    </Pressable>
    {expanded && <ReplyActions {...props}/>}
  </View>;
}

function ReplyActions({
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
      testID={"customer-reply-actions-" + order}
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
            placeholderTextColor={colors.muted}
            placeholder="سبب التذكير"
            accessibilityLabel="سبب التذكير"
            maxLength={160}
            style={{
              backgroundColor: colors.card,
              color: colors.text,
              borderWidth: 1,
              borderColor: colors.field,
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
