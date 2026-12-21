import React, { useState } from "react";
import { Platform, Clipboard } from "react-native";
import { objection } from "./followup";
import { Button, Card, Chip, Field, Txt } from "../../design/kit";
export const clarification =
  "يا هلا فيكي، فيكي تأكديلي نوع العبوة والعدد ومنطقة التوصيل لحتى أعطيكي السعر كامل؟";
export async function copyReply(text: string) {
  if (Platform.OS === "web") await navigator.clipboard.writeText(text);
  else Clipboard.setString(text);
}
export function Manual({
  openCart,
  openProducts,
  offline,
}: {
  offline?: boolean;
  openCart: () => void;
  openProducts: () => void;
}) {
  const [text, setText] = useState(clarification);
  const [note, setNote] = useState("");
  return (
    <Card style={{ gap: 10 }}>
      <Txt kind="heading">كمّلي يدوياً</Txt>
      {offline && (
        <>
          <Txt tone="soft">فيكي تحضّري رد بلا إنترنت. الأسعار والطلبات بدها اتصال.</Txt>
          <Chip
            title="قالت غالي"
            active={text === objection("expensive", "warm")}
            onPress={() => {
              setNote("");
              setText(objection("expensive", "warm"));
            }}
          />
          <Chip
            title="بدها تفكّر"
            active={text === objection("later", "warm")}
            onPress={() => {
              setNote("");
              setText(objection("later", "warm"));
            }}
          />
          <Chip
            title="تأكيد التفاصيل"
            active={text === clarification}
            onPress={() => {
              setNote("");
              setText(clarification);
            }}
          />
        </>
      )}
      <Field
        label={offline ? "ردّ للزبونة" : "ردّ استيضاح للزبونة"}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={700}
      />
      <Button
        title={offline ? "انسخي الرد" : "انسخي الاستيضاح"}
        variant="secondary"
        disabled={!text.trim()}
        onPress={() =>
          void copyReply(text)
            .then(() => setNote("نسخت الرد."))
            .catch(() => setNote("حددي النص وانسخيه يدوياً."))
        }
      />
      {!!note && <Txt accessibilityLiveRegion="polite">{note}</Txt>}
      <Button title="افتحي معرض المنتجات" onPress={openProducts} />
      <Button title="روحي للسلة" variant="ghost" onPress={openCart} />
    </Card>
  );
}
