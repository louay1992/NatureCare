// Her conversation with the seller of this store: a person, not an assistant. The seller's name and reply hours are above
// it, never a guess at whether anyone is there. A guest writes first and signs in at the first send; what she wrote is
// then here, waiting for her press. The bottom of the screen is the field alone: no bar, no second action.
import React, { useCallback, useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronRight, MessageCircleOff, MessagesSquare } from "lucide-react-native";
import { ChatComposer, isEmptyDraft } from "@naturecare/ui/src/chat/ChatComposer";
import { ChatThread, type ChatWords } from "@naturecare/ui/src/chat/ChatThread";
import { ConnectionStrip } from "@naturecare/ui/src/chat/ConnectionStrip";
import { NatureCareFlower } from "@naturecare/ui/src/Flower";
import { KeyboardRoom } from "@naturecare/ui/src/KeyboardRoom";
import { SkeletonBlock } from "@naturecare/ui/src/Skeleton";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { useUITheme } from "@naturecare/ui/src/theme";
import { useWebKeyboard } from "@naturecare/ui/src/webKeyboard";
import { catalogOf, nameParts } from "../catalog";
import { questionCard, suggestionsFor } from "../chat";
import { arDigits, money, storeTitle } from "../format";
import { leaf } from "../identity";
import { replyHoursText, type OpenStore } from "../model";
import { Photo } from "../Photo";
import type { ChatApi } from "../useChat";
import { Chip, Column, IconButton, PrimaryButton, T, rtlRow, useStorePhoto } from "../ui";

const words: ChatWords = { money, digits: arDigits, name: (name) => arDigits(nameParts(name).short) };

export type ChatProps = {
  store: OpenStore; chat: ChatApi; /** The product she came with («اسأل عن المنتج»), and once it is in the field. */ ask?: { product: string; option?: string }; asked: () => void;
  back: () => void; openProduct: (id: string, option?: string) => void; signIn: () => void; openStore: (code: string) => void;
  openCart?: () => void; cartCount?: number;
};

export function ChatScreen({ store, chat, ask, asked, back, openProduct, signIn, openStore }: ChatProps) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const keyboard = useWebKeyboard();
  const photo = useStorePhoto(store.store.photo);
  const { display_name: peer } = store.store;
  const { phase, thread, draft, change } = chat;
  const { byId } = catalogOf(store.products);
  const [focusOn, setFocusOn] = useState(0);
  // The question's card goes in once; the words she was already writing stay.
  const entry = ask ? byId.get(ask.product) : undefined;
  useEffect(() => {
    if (!ask) return;
    if (entry) change({ ...draft, product: questionCard(store, entry, ask.option) });
    asked();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each question she came with
  }, [ask?.product, ask?.option]);
  const about = draft.product ? byId.get(draft.product.product_id) : undefined;
  const guest = phase === "guest";
  const send = useCallback(() => { if (guest) signIn(); else void chat.send(); }, [guest, signIn, chat]);
  const writes = phase === "guest" || phase === "reading" || (phase === "ready" && thread.room?.can_send !== false);
  const strip = phase !== "ready" || !thread.room ? null : chat.live === "paused" ? "لا يوجد اتصال. تصل الرسائل عند عودته." : chat.live === "fallback" ? "الاتصال بطيء. نحدّث المحادثة كل نصف دقيقة." : null;
  const hours = replyHoursText(store.store.reply_hours);
  return (
    <KeyboardRoom style={{ flex: 1, backgroundColor: theme.surface }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View testID="chat" style={{ borderBottomWidth: 1, borderBottomColor: theme.line, backgroundColor: theme.surface, paddingTop: Platform.OS === "web" ? 0 : insets.top }}>
        <Column style={{ height: 60, justifyContent: "center" }}>
          <View style={[rtlRow, { gap: 10 }]}>
            <IconButton label="رجوع" onPress={back} testID="chat-back"><ChevronRight size={24} color={theme.ink} /></IconButton>
            {photo ? <Photo uri={photo} fit="cover" style={{ width: 40, height: 40, ...leaf(14) }} first /> : <NatureCareFlower size={36} side={false} label="" />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={17} bold numberOfLines={1} accessibilityRole="header" testID="chat-peer" style={{ lineHeight: 23 }}>{peer}</T>
              <T size={12} color={theme.inkSoft} numberOfLines={1} style={{ lineHeight: 18 }}>{hours || "الرد من صاحب المعرض مباشرة"}</T>
            </View>
          </View>
        </Column>
      </View>
      <ConnectionStrip note={strip} testID="chat-connection" />
      {phase === "off" ? <Panel icon={<MessageCircleOff size={30} color={theme.brand} />} title="المحادثة غير متاحة الآن" body="يمكنك متابعة التسوّق والطلب كالمعتاد." action={{ label: "العودة إلى المعرض", onPress: back }} testID="chat-off" />
        : phase === "elsewhere" ? <Panel icon={<MessagesSquare size={30} color={theme.brand} />} title={chat.elsewhere ? `حسابك مع ${storeTitle(chat.elsewhere.display_name)}` : "حسابك مع معرض آخر"}
            body={`رسائلك تصل إلى صاحب المعرض الذي يتبعه حسابك. لم نرسل شيئاً إلى ${peer}.`} action={chat.elsewhere ? { label: `افتح ${storeTitle(chat.elsewhere.display_name)}`, onPress: () => openStore(chat.elsewhere!.code) } : { label: "العودة إلى المعرض", onPress: back }} testID="chat-elsewhere" />
        : phase === "failed" ? <Panel icon={<MessageCircleOff size={30} color={theme.brand} />} title="تعذّر فتح المحادثة" body="تحقّق من الإنترنت. ما كتبته محفوظ على هذا الجهاز." action={{ label: "أعد المحاولة", onPress: chat.again }} testID="chat-failed" />
        : phase === "reading" ? <Reading />
        : <ChatThread thread={thread} peer={peer} words={words} newFrom={thread.messages.find((m) => !m.mine && m.seq > (thread.room?.my_read ?? 0))?.seq ?? null}
            seen={chat.seen} older={chat.older} retry={(key) => void chat.retry(key)} drop={chat.drop}
            reply={(quote) => { change({ ...draft, reply: quote }); setFocusOn((n) => n + 1); }} openProduct={(p) => openProduct(p.product_id, p.option_id ?? undefined)}
            empty={<Hello peer={peer} />} />}
      {(writes || phase === "failed") && <ChatComposer draft={draft} change={change} send={send} peer={peer} words={words} focusOn={focusOn} suggestions={draft.product || !thread.messages.length ? suggestionsFor(draft.product, about?.product.option_name, !!about?.product.options.length) : undefined} disabled={phase === "failed" || phase === "reading"}
        sendLabel={guest ? "الدخول ثم الإرسال" : "إرسال"}
        notice={chat.restored ? `تم الدخول. راجع رسالتك إلى ${peer} ثم اضغط إرسال.` : guest && !isEmptyDraft(draft) ? "عند الإرسال نطلب رقم موبايلك مرة واحدة، ليصلك الرد." : undefined}
        under={about && about.product.options.length > 0 ? <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]} accessibilityRole="radiogroup" accessibilityLabel={about.product.option_name ?? "الخيار"} testID="draft-options">
          {about.product.options.map((o) => <Chip key={o.id} label={arDigits(o.value)} selected={draft.product?.option_id === o.id} testID={`ask-option-${o.id}`}
            onPress={() => change({ ...draft, product: questionCard(store, about, draft.product?.option_id === o.id ? null : o.id) })} />)}
        </View> : undefined} />}
      {phase === "ready" && thread.room?.can_send === false && <Column style={{ paddingVertical: 14, borderTopWidth: 1, borderTopColor: theme.line }}><T size={14} center color={theme.inkSoft} testID="chat-closed">هذه المحادثة للقراءة فقط الآن.</T></Column>}
      {!keyboard.open && <View style={{ height: insets.bottom, backgroundColor: theme.surface }} />}
    </KeyboardRoom>
  );
}

function Panel({ icon, title, body, action, testID }: { icon: React.ReactNode; title: string; body: string; action: { label: string; onPress: () => void }; testID: string }) {
  return <View style={{ flex: 1 }} testID={testID}><Column style={{ paddingTop: 40, maxWidth: 520 }}><StatePanel icon={icon} title={title} body={body} action={<PrimaryButton label={action.label} onPress={action.onPress} testID={`${testID}-action`} />} /></Column></View>;
}
/** Before the first word: who reads it. */
function Hello({ peer }: { peer: string }) {
  const theme = useUITheme();
  return (
    <View style={{ alignItems: "center", gap: 10, paddingVertical: 24, paddingHorizontal: 12 }} testID="chat-hello">
      <View style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft, ...leaf(22) }}><MessagesSquare size={28} color={theme.brand} /></View>
      <T size={17} bold center>اسأل {peer} مباشرة</T>
      <T size={14} center color={theme.inkSoft} style={{ maxWidth: 320, lineHeight: 22 }}>رسالتك تصل إلى صاحب المعرض وحده، ويصلك الرد هنا.</T>
    </View>
  );
}
function Reading() {
  return (
    <View style={{ flex: 1, justifyContent: "flex-end", padding: 16, gap: 12 }} testID="chat-reading" accessibilityLabel="جارٍ فتح المحادثة">
      <SkeletonBlock width="62%" height={56} radius={20} style={{ alignSelf: "flex-start" }} />
      <SkeletonBlock width="48%" height={44} radius={20} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock width="70%" height={72} radius={20} style={{ alignSelf: "flex-start" }} />
    </View>
  );
}
