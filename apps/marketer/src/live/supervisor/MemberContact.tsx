import React, { useState } from "react";
import { Linking, View } from "react-native";
import { MessageCircle, MessageSquareText, Phone } from "lucide-react-native";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { space } from "../../design/tokens";
import { callLink, whatsappLink } from "../storefront/contact";
import { rtlRow, Sheet } from "../storefront/controls";

export function MemberContact({ phone, name, chat, ready }: {
  phone: string; name: string; chat?: () => void; ready: boolean;
}) {
  const [preview, setPreview] = useState(false);
  const [body, setBody] = useState(() => `مرحباً ${name}، معكِ مشرفة فريقكِ في NatureCare.`);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const call = callLink(phone);
  const wa = chat && whatsappLink(phone, body.trim());
  const open = async (url: string) => {
    if (busy || !ready) return;
    setBusy(true);
    setProblem("");
    try {
      await Linking.openURL(url);
      setPreview(false);
    } catch {
      setProblem("تعذّر فتح التطبيق. يمكنكِ نسخ الرقم والمحاولة مجدداً.");
    } finally { setBusy(false); }
  };
  return <>
    <View style={[rtlRow, { flexWrap: "wrap", justifyContent: "space-between", gap: space.sm }]}>
      <Txt kind="body" numeric selectable>{phone}</Txt>
      {call && <Button small variant="ghost" title="اتصال" icon={Phone} disabled={!ready || busy} onPress={() => void open(call)} testID="member-call" />}
    </View>
    {chat && <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]}>
      <View style={{ flexGrow: 1, flexBasis: 126 }}>
        <Button title="محادثة" small icon={MessageSquareText} disabled={!ready} testID="member-chat" onPress={chat} />
      </View>
      {wa && <View style={{ flexGrow: 1, flexBasis: 126 }}>
        <Button small variant="secondary" title="واتساب" icon={MessageCircle} disabled={!ready} testID="member-whatsapp"
          onPress={() => { setProblem(""); setPreview(true); }} />
      </View>}
    </View>}
    {!!problem && !preview && <Banner tone="warning" message={problem} />}
    {preview && wa && <Sheet title="مراسلة عبر واتساب" busy={busy} onClose={() => { setPreview(false); setProblem(""); }}
      footer={<Button title="فتح واتساب" testID="member-whatsapp-open" icon={MessageCircle} loading={busy} disabled={!ready} onPress={() => void open(wa)} />}>
      <Txt kind="heading">{name}</Txt>
      <Txt numeric selectable>{phone}</Txt>
      <Field label="نص الرسالة" value={body} onChangeText={setBody} testID="member-whatsapp-text"
        maxLength={500} multiline editable={!busy} hint="راجعي النص هنا، ثم أرسليه بنفسكِ من واتساب." />
      {!!problem && <Banner tone="warning" message={problem} />}
    </Sheet>}
  </>;
}
