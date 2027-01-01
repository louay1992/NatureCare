// «محادثات الزبائن»: the customers who wrote to her store, the last one first, with a search and the unread ones alone;
// then one conversation, answered in words or with a card of a product she publishes. The list stays where it was under an
// open conversation. Only the customer's name is here: her phone and orders are not part of the chat.
import { ImageWindow, ViewportImage as Image } from "@naturecare/ui/src/ImageWindow";
import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { FlatList, Keyboard, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { randomUUID } from "expo-crypto";
import { ArrowRight, MessageCircleMore, PackagePlus, Search } from "lucide-react-native";
import { ChatComposer, ChatThread, ConnectionStrip, ScreenTransition, emptyDraft, isEmptyDraft, type ChatDraft, type ChatWords } from "@naturecare/ui";
import { dayLabel, hourLabel, type ChatProduct } from "@naturecare/ui/src/chat/thread";
import { KeyboardRoom } from "@naturecare/ui/src/KeyboardRoom";
import { ActionPressable } from "../../design/ActionPressable";
import { Banner, Button, Chip, Empty, Field, Skeleton, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { rpc } from "../api";
import { searchKey } from "./inbox";
import { IconButton, SearchClear, Sheet, rtlRow, useSheetClose } from "../storefront/controls";
import { openShowcase } from "../showcase/api";
import { chatInbox } from "./api";
import { cardsOf, lastLine, waitingText, type Inbox, type InboxRoom, type OwnStore, type StoreCard } from "./inbox";
import type { CustomerChats } from "./useCustomerChats";

const words: ChatWords = { money: formatMoney, digits: (t) => t, her: true };
type Props = { chats: CustomerChats; room?: string; onBack: () => void; registerBack: (handler: (() => boolean) | null) => void; openShowcase: () => void;
  /** A conversation is open: the app's own bar gives its place to the field. */ talking: (on: boolean) => void };
/** The hour today, else the day, as in the conversation. */
const rowTime = (at: string, now = Date.now()) => { const day = dayLabel(at, now); return day === "اليوم" ? hourLabel(at) : day; };

export function ChatsScreen({ chats, room: asked, onBack, registerBack, openShowcase: toShowcase, talking }: Props) {
  const palette = usePalette();
  const [room, setRoom] = useState<string | null>(asked ?? null);
  const [name, setName] = useState("");
  const { show } = chats;
  const [drafts] = useState(() => new Map<string, ChatDraft>());
  const leave = useCallback(() => { Keyboard.dismiss(); setRoom(null); void show(null); }, [show]);
  useEffect(() => { registerBack(room ? () => { leave(); return true; } : null); return () => registerBack(null); }, [room, leave, registerBack]);
  useEffect(() => () => { void show(null); }, [show]);
  useEffect(() => { talking(!!room); return () => talking(false); }, [room, talking]);
  const row = chats.inbox?.rooms.find((r) => r.id === room);
  return (
    <View style={{ flex: 1, backgroundColor: palette.surface }} testID="customer-chats">
      <View style={{ flex: 1, display: room ? "none" : "flex" }}>
        <ChatList chats={chats} onBack={onBack} open={(r) => { setName(r.name); setRoom(r.id); }} toShowcase={toShowcase} />
      </View>
      {!!room && <ScreenTransition kind="forward" transitionKey={room} style={{ backgroundColor: palette.surface }}>
        <Room key={room} id={room} name={row?.name ?? name} chats={chats} back={leave} drafts={drafts} />
      </ScreenTransition>}
    </View>
  );
}

function Head({ title, detail, back, testID }: { title: string; detail?: string; back: () => void; testID?: string }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: palette.surface, borderBottomWidth: 1, borderBottomColor: palette.line }}>
      <View style={[rtlRow, { minHeight: 60, gap: space.sm, paddingHorizontal: space.sm }]}>
        <IconButton icon={ArrowRight} label="رجوع" onPress={back} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt kind="heading" numberOfLines={1} accessibilityRole="header" testID={testID}>{title}</Txt>
          {!!detail && <Txt kind="caption" tone="soft" numberOfLines={1} accessibilityLiveRegion="polite">{detail}</Txt>}
        </View>
      </View>
    </View>
  );
}

function ChatList({ chats, onBack, open, toShowcase }: { chats: CustomerChats; onBack: () => void; open: (room: InboxRoom) => void; toShowcase: () => void }) {
  const { inbox, phase, at } = chats;
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [unread, setUnread] = useState(false);
  const [found, setFound] = useState<{ key: string; inbox?: Inbox; failed?: boolean }>({ key: "" });
  const [paging, setPaging] = useState(false);
  const asking = !!query.trim() || unread, key = `${query.trim()}|${unread}`;
  // The search and the filter are the server's (they reach what this phone has not read); a new message asks again.
  useEffect(() => {
    if (!asking) return undefined;
    let alive = true;
    const wait = setTimeout(() => {
      void chatInbox({ query, unread, limit: 60 }).then((a) => { if (alive) setFound(a.ok ? { key, inbox: { rooms: a.rooms, unread: a.unread, more: false } } : { key, failed: true }); },
        () => { if (alive) setFound({ key, failed: true }); });
    }, 250);
    return () => { alive = false; clearTimeout(wait); };
  }, [asking, key, query, unread, at]);
  const shown = asking ? (found.inbox ?? null) : inbox, failed = asking ? found.key === key && found.failed : phase === "failed";
  const rows = shown?.rooms ?? [];
  const waiting = shown === null && !failed;
  return (
    <View style={{ flex: 1 }}>
      <Head title="محادثات الزبائن" detail={waitingText(chats.unread) || undefined} back={onBack} />
      <ConnectionStrip note={chats.live === "paused" ? "لا يوجد اتصال. تصل الرسائل عند عودته." : null} />
      <FlatList data={rows} keyExtractor={(r) => r.id} testID="customer-chats-list" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space.xl + insets.bottom, flexGrow: 1 }}
        ListHeaderComponent={(inbox?.rooms.length || asking) ? <View style={{ padding: space.md, gap: space.sm }}>
          <View><Field label="ابحثي باسم الزبونة" hideLabel placeholder="ابحثي باسم الزبونة" icon={Search} value={query} onChangeText={setQuery} returnKeyType="search" testID="customer-chats-search" /><SearchClear query={query} clear={() => setQuery("")} /></View>
          <View style={[rtlRow, { gap: space.sm }]}>
            <Chip title="الكل" active={!unread} onPress={() => setUnread(false)} />
            <Chip title="غير المقروءة" active={unread} onPress={() => setUnread(true)} />
          </View>
        </View> : undefined}
        ListEmptyComponent={failed ? <View style={{ padding: space.md }}><Banner tone="warning" message="تعذّر تحميل المحادثات. تحقّقي من الاتصال." action={{ title: "إعادة المحاولة", onPress: () => { if (asking) setFound({ key: "" }); chats.again(); } }} /></View>
          : waiting ? <View style={{ padding: space.md, gap: space.md }} accessibilityLabel="جارٍ تحميل المحادثات" testID="customer-chats-loading"><Skeleton height={68} /><Skeleton height={68} /><Skeleton height={68} /></View>
          : asking ? <Empty icon={<MessageCircleMore size={30} color={palette.brand} />} title={unread && !query.trim() ? "قرأتِ كل الرسائل" : "لا توجد محادثة بهذا الاسم"} body={unread && !query.trim() ? "تظهر هنا كل محادثة فيها رسالة جديدة." : "جرّبي جزءاً من الاسم."} action={{ title: "عرض كل المحادثات", onPress: () => { setQuery(""); setUnread(false); } }} />
          : <Empty icon={<MessageCircleMore size={30} color={palette.brand} />} title="لا توجد رسائل بعد" body="عندما تسألكِ زبونة عن منتج من معرضك، تظهر محادثتها هنا." action={{ title: "فتح معرض الزبائن", onPress: toShowcase }} />}
        ListFooterComponent={!asking && inbox?.more ? <Button title="محادثات أقدم" variant="ghost" loading={paging} onPress={() => { setPaging(true); void chats.more().catch(() => {}).finally(() => setPaging(false)); }} /> : undefined}
        renderItem={({ item }) => <RoomRow room={item} open={() => { Keyboard.dismiss(); open(item); }} />} />
    </View>
  );
}

function RoomRow({ room, open }: { room: InboxRoom; open: () => void }) {
  const palette = usePalette();
  const corners = useCorners();
  const fresh = room.unread > 0, said = lastLine(room);
  return (
    <ActionPressable onPress={open} accessibilityRole="button" testID={`chat-room-${room.id}`}
      accessibilityLabel={[room.name, fresh ? `${room.unread} رسائل جديدة` : null, said, room.at ? rowTime(room.at) : null].filter(Boolean).join("، ")}
      style={({ pressed }) => [rtlRow, { gap: space.md, minHeight: 76, paddingHorizontal: space.md, paddingVertical: space.sm, backgroundColor: pressed ? palette.brandSoft : "transparent" }]}>
      <View style={{ width: 48, height: 48, borderRadius: corners.lg, borderBottomLeftRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: palette.brandSoft }}>
        <Txt kind="heading" tone="brand">{[...room.name.trim()][0] ?? "؟"}</Txt>
      </View>
      <View style={{ flex: 1, minWidth: 0, borderBottomWidth: 1, borderBottomColor: palette.line, paddingBottom: space.sm }}>
        <View style={[rtlRow, { gap: space.sm }]}>
          <Txt numberOfLines={1} style={{ flex: 1, fontFamily: font.bold }}>{room.name}</Txt>
          {!!room.at && <Txt kind="caption" tone={fresh ? "brand" : "soft"}>{rowTime(room.at)}</Txt>}
        </View>
        <View style={[rtlRow, { gap: space.sm }]}>
          <Txt kind="small" tone={fresh ? "ink" : "soft"} numberOfLines={1} style={{ flex: 1, fontFamily: fresh ? font.bold : font.regular }}>{said}</Txt>
          {fresh && <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: "center", justifyContent: "center", backgroundColor: palette.brand }} testID="chat-room-unread">
            <Txt kind="caption" tone="onBrand" numeric style={{ fontFamily: font.bold }}>{room.unread > 99 ? "99+" : room.unread}</Txt></View>}
        </View>
      </View>
    </ActionPressable>
  );
}

function Room({ id, name, chats, back, drafts }: { id: string; name: string; chats: CustomerChats; back: () => void; drafts: Map<string, ChatDraft> }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { talk, show } = chats;
  const store = useMemo(() => talk(id), [talk, id]);
  const thread = useSyncExternalStore(store.listen, store.get, store.get);
  const [draft, setDraft] = useState<ChatDraft>(() => drafts.get(id) ?? emptyDraft);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const [focusOn, setFocusOn] = useState(0);
  const change = useCallback((next: ChatDraft) => { setDraft(next); if (isEmptyDraft(next) && !next.reply) drafts.delete(id); else drafts.set(id, next); }, [drafts, id]);
  const open = useCallback(() => { void show(id).then((ok) => setFailed(!ok), () => setFailed(true)); }, [show, id]);
  useEffect(() => { open(); }, [open]);
  const send = () => {
    if (isEmptyDraft(draft)) return;
    const { body, product, reply } = draft;
    change(emptyDraft);
    void store.send({ key: randomUUID(), body: body.trim(), product, reply, at: new Date().toISOString() });
  };
  const drop = (key: string) => {
    const w = store.get().waiting.find((x) => x.key === key);
    store.drop(key);
    if (w?.state === "refused" && isEmptyDraft(draft)) change({ body: w.body, product: w.product, reply: w.reply });
  };
  const peer = thread.room?.name || name || "الزبونة", closed = thread.ready && thread.room?.can_send === false;
  return (
    <KeyboardRoom style={{ flex: 1, backgroundColor: palette.surface }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Head title={peer} detail="زبونة معرضك" back={back} testID="customer-chat-peer" />
      <ConnectionStrip note={chats.live === "paused" ? "لا يوجد اتصال. تصل الرسائل عند عودته." : null} />
      {!thread.ready ? failed ? <View style={{ flex: 1, padding: space.md }}><Banner tone="warning" message="تعذّر فتح المحادثة. قد تكون الزبونة انتقلت إلى معرض آخر، أو انقطع الاتصال." action={{ title: "إعادة المحاولة", onPress: () => { setFailed(false); open(); } }} /></View>
        : <View style={{ flex: 1, justifyContent: "flex-end", padding: space.md, gap: space.sm }} accessibilityLabel="جارٍ فتح المحادثة"><Skeleton height={56} width="62%" /><Skeleton height={72} width="70%" /></View>
        : <ChatThread thread={thread} peer={peer} words={words} newFrom={thread.messages.find((m) => !m.mine && m.seq > (thread.room?.my_read ?? 0))?.seq ?? null}
            seen={(seq) => chats.read(id, seq)} older={() => chats.older(id)} retry={(key) => void store.retry(key)} drop={drop}
            reply={(quote) => { change({ ...draft, reply: quote }); setFocusOn((n) => n + 1); }}
            empty={<Txt tone="soft" style={{ textAlign: "center", padding: space.lg }}>لا توجد رسائل بعد.</Txt>} />}
      {closed ? <View style={{ padding: space.md, borderTopWidth: 1, borderTopColor: palette.line }}><Txt kind="small" tone="soft" style={{ textAlign: "center" }}>هذه المحادثة للقراءة فقط الآن.</Txt></View>
        : <ChatComposer draft={draft} change={change} send={send} peer={peer} words={words} focusOn={focusOn} disabled={!thread.ready}
            tools={<IconButton icon={PackagePlus} label="أضيفي منتجاً من معرضك" onPress={() => { Keyboard.dismiss(); setPicking(true); }} />} />}
      <View style={{ height: insets.bottom }} />
      {picking && <ProductPicker close={() => setPicking(false)} pick={(product) => { change({ ...draft, product }); setFocusOn((n) => n + 1); }} />}
    </KeyboardRoom>
  );
}

/** Her published store as her customers read it: the same names and prices, nothing of the company's or her margin. */
let own: { at: number; cards: Promise<StoreCard[]> } | null = null;
const ownCards = () => {
  if (!own || Date.now() - own.at > 60_000) {
    const cards = openShowcase().then((s) => rpc<OwnStore>("customer_store", { p_code: s.store.code })).then((s) => cardsOf(s));
    own = { at: Date.now(), cards };
    cards.catch(() => { own = null; });
  }
  return own.cards;
};

function ProductPicker({ close, pick }: { close: () => void; pick: (product: ChatProduct) => void }) {
  return <Sheet title="منتج من معرضك" expanded selfScrolling onClose={close}><Products pick={pick} /></Sheet>;
}
function Products({ pick }: { pick: (product: ChatProduct) => void }) {
  const palette = usePalette();
  const corners = useCorners();
  const leave = useSheetClose();
  const [cards, setCards] = useState<StoreCard[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<string | null>(null);
  const load = useCallback(() => { ownCards().then((own) => { setFailed(false); setCards(own); }, () => setFailed(true)); }, []);
  useEffect(() => { load(); }, [load]);
  const rows = useMemo(() => {
    const asked = searchKey(query).split(" ").filter(Boolean);
    return (cards ?? []).filter((c) => asked.every((w) => c.key.includes(w)));
  }, [cards, query]);
  const choose = (product: ChatProduct) => { pick(product); leave?.(); };
  return (
    <ImageWindow>{imageScroll => <FlatList onScroll={imageScroll} scrollEventThrottle={64} data={rows} keyExtractor={(c) => c.product.product_id} keyboardShouldPersistTaps="handled" style={{ flex: 1 }} initialNumToRender={10} testID="chat-products"
      ListHeaderComponent={<View style={{ padding: space.md }}><View><Field label="ابحثي في معرضك" hideLabel placeholder="ابحثي في معرضك" icon={Search} value={query} onChangeText={setQuery} testID="chat-products-search" /><SearchClear query={query} clear={() => setQuery("")} /></View></View>}
      ListEmptyComponent={<View style={{ padding: space.md, gap: space.sm }}>{failed ? <Banner tone="warning" message="تعذّر تحميل منتجات معرضك." action={{ title: "إعادة المحاولة", onPress: load }} />
        : !cards ? <><Skeleton height={72} /><Skeleton height={72} /><Skeleton height={72} /></>
        : <Empty title={query.trim() ? "لا يوجد منتج بهذا الاسم في معرضك" : "لا توجد منتجات منشورة"} body={query.trim() ? "تظهر هنا المنتجات المنشورة في معرضك فقط." : "انشري منتجاتك في «معرض الزبائن» أولاً."} />}</View>}
      renderItem={({ item: { product, options: choices, available } }) => <View style={{ paddingHorizontal: space.md, paddingBottom: space.sm }}>
        <ActionPressable accessibilityRole="button" testID={`chat-product-${product.product_id}`} accessibilityState={choices.length ? { expanded: options === product.product_id } : undefined}
          accessibilityLabel={[product.name, product.price != null ? `${product.from ? "من " : ""}${formatMoney(product.price)}` : null, available ? null : "نفد حالياً"].filter(Boolean).join("، ")}
          onPress={() => (choices.length ? setOptions((o) => (o === product.product_id ? null : product.product_id)) : choose(product))}
          style={({ pressed }) => [rtlRow, { gap: space.sm, minHeight: 72, padding: space.sm, borderRadius: corners.md, borderWidth: 1, borderColor: palette.line, backgroundColor: pressed ? palette.brandSoft : palette.surface }]}>
          <View style={{ width: 56, height: 56, borderRadius: corners.sm, overflow: "hidden", backgroundColor: palette.brandSoft }}>{!!product.image && <Image source={{ uri: product.image }} resizeMode="contain" style={{ width: "100%", height: "100%" }} />}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt numberOfLines={2}>{product.name}</Txt>
            <Txt kind="small" tone={available ? "brand" : "warning"}>{!available ? "نفد حالياً" : product.price != null ? `${product.from ? "من " : ""}${formatMoney(product.price)}` : ""}</Txt>
          </View>
        </ActionPressable>
        {options === product.product_id && <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm, paddingTop: space.sm }]}>
          <Chip title="المنتج كله" active={false} onPress={() => choose(product)} />
          {choices.map((o) => <Chip key={o.option_id} title={o.option ?? ""} active={false} onPress={() => choose(o)} />)}
        </View>}
      </View>} />}</ImageWindow>
  );
}
