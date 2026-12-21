import React, { useState } from "react";
import { Platform, Clipboard } from "react-native";
import { Button, Card, Field, Txt } from "../../design/kit";
export const clarification = "يا هلا فيكي، فيكي تأكديلي نوع العبوة والعدد ومنطقة التوصيل لحتى أعطيكي السعر كامل؟";
export async function copyReply(text: string) {
  if (Platform.OS === "web") await navigator.clipboard.writeText(text);
  else Clipboard.setString(text);
}
export function Manual({ openCart, openProducts }: { openCart: () => void; openProducts: () => void }) {
  const [text, setText] = useState(clarification);
  const [note, setNote] = useState("");
  return (
    <Card style={{ gap: 10 }}>
      <Txt kind="heading">كمّلي يدوياً</Txt>
      <Field label="ردّ استيضاح للزبونة" value={text} onChangeText={setText} multiline maxLength={700} />
      <Button
        title="انسخي الاستيضاح"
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
