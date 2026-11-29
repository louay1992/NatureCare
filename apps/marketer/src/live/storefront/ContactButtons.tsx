import React from "react";
import { Linking, View } from "react-native";
import { MessageCircle, Phone } from "lucide-react-native";
import { IconButton, rtlRow } from "./controls";
import { callLink, orderMessage, whatsappLink } from "./contact";

// Call and WhatsApp for a customer, wherever her name appears (order, customer list, follow-ups).
export function ContactButtons({ name, phone, orderNo, dark }: { name: string; phone: string; orderNo?: number; dark?: boolean }) {
  const call = callLink(phone);
  const chat = whatsappLink(phone, orderMessage(name, orderNo));
  if (!call && !chat) return null;
  const open = (url: string) => () => { void Linking.openURL(url).catch(() => {}); };
  return (
    <View style={{ ...rtlRow, gap: 6 }}>
      {call && <IconButton icon={Phone} label={`اتصال بـ ${name}`} dark={dark} onPress={open(call)} />}
      {chat && <IconButton icon={MessageCircle} label={`واتساب ${name}`} dark={dark} onPress={open(chat)} />}
    </View>
  );
}
