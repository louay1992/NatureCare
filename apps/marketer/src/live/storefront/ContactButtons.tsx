import React, { useState } from "react";
import { Linking, View } from "react-native";
import { MessageCircle, Phone } from "lucide-react-native";
import { IconButton, rtlRow, Sheet } from "./controls";
import { Txt } from "../../design/kit";
import { callLink, orderMessage, whatsappLink } from "./contact";
import { SyrianMobileText } from "../SyrianMobileText";

export function ContactButtons({ name, phone, orderNo, dark }: { name: string; phone: string; orderNo?: number; dark?: boolean }) {
  const [failed, setFailed] = useState(false);
  const call = callLink(phone);
  const chat = whatsappLink(phone, orderMessage(name, orderNo));
  if (!call && !chat) return null;
  const open = (url: string) => () => { void Linking.openURL(url).catch(() => setFailed(true)); };
  return <>
    <View style={{ ...rtlRow, gap: 8 }}>
      {call && <IconButton icon={Phone} label={`اتصال بـ ${name}`} dark={dark} onPress={open(call)} />}
      {chat && <IconButton icon={MessageCircle} label={`واتساب ${name}`} dark={dark} onPress={open(chat)} />}
    </View>
    {failed && <Sheet title="تعذّر فتح وسيلة التواصل" onClose={() => setFailed(false)}>
      <Txt>يمكنك نسخ الرقم والتواصل مع {name} من التطبيق المتاح على هاتفك.</Txt>
      <SyrianMobileText kind="title" value={phone} style={{ alignSelf: "flex-end" }} />
      <Txt kind="small" tone="soft">اضغطي مطولاً على الرقم ثم اختاري «نسخ».</Txt>
    </Sheet>}
  </>;
}
