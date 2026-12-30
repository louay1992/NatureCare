// The customer's answer to his order: what he said and what that means for the delivery, what he sees on his page, and what happened when. The
// page is read only. Over it, or alone from the order (`start`): the link that is sent to him, and how an objection was settled. No link and no
// session of his is kept: they live while the page is open.
import React, { useEffect, useRef, useState } from "react";
import { Image, Modal, ScrollView, View } from "react-native";
import { Bill, BillTotal, Field, Ground, L, LeafButton, LeafIcon, Note, PageScroll, PaperPage, Row, Rows, Section, SkeletonBlock, leaf, useLeaf } from "@naturecare/ui";
import { cooldown, readyText, resolutionReasons, type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { useOrderLink } from "@naturecare/ui/src/useOrderConfirmation";
import { checkWatch, draftText, replyClock, replySay, timeline, validReminder, whatsappBlock, type ReplySummary, type WatchedOrder } from "../domain/customerReply";
import { ascii, money } from "../domain/model";
import { HIDDEN } from "../domain/stand";
import type { Order } from "../domain/types";
import { api } from "../services/api";
import { liveBus } from "../services/liveBus";
import { Sheet } from "./Sheet";
import { Foot, ReadOnly, SaveButton, SaveError, afterDone, useSave, useShut, useSpots, who } from "./WindowParts";
import { useTick } from "./tick";

export type ReplyStart = "page" | "log" | "whats" | "settle";
type Told = { order: string; reply: OrderReply; info: ReplySummary; disabled?: boolean; hidden?: boolean };
const named = (info: ReplySummary) => who({ customer_name: info.order?.customer_name, order_no: info.number });
const amount = (n: number, it: Told) => (it.hidden ? HIDDEN : money(n, it.info.currency));

export function ReplyPage({ order, reply, info, disabled, hidden, start = "page", onClose, onDone }: Omit<Told, "order"> & {
  order: string | Pick<Order, "id">; start?: ReplyStart; onClose: () => void; /** Something was recorded: the words that say so. */ onDone?: (message: string) => void;
}) {
  const told: Told = { order: typeof order === "string" ? order : order.id, reply, info, disabled, hidden }, canSettle = reply.approval === "dispute" && !!reply.can_settle && !disabled, canSend = !disabled && !whatsappBlock(reply, info.order);
  // Another recipient or another revision: what he agreed to for the one before does not hold.
  const same = JSON.stringify([told.order, reply.revision, info.order?.customer_phone]), page = useShut(), [over, setOver] = useState<"" | "whats" | "settle">("");
  if (start === "whats") return <LinkSheet key={same} {...told} onClose={onClose} />;
  if (start === "settle") return <SettleSheet key={same} {...told} onClose={onClose} onDone={onDone} />;
  return <>
    <Sheet edge="leaf" testID="reply-page" title="رد الزبون" onClose={onClose} closeRef={page.ref}>
      <PaperPage title="رد الزبون" sub={named(info)} back={page.shut} foot={canSettle ? <LeafButton testID="reply-settle" icon="check" label="سجّل كيف حُلّ الاعتراض" onPress={() => setOver("settle")} />
        : canSend ? <LeafButton testID="reply-go-whats" icon="wa" label="أرسل له رابط الطلب" onPress={() => setOver("whats")} /> : undefined}>
        <Reading key={JSON.stringify([told.order, reply.revision, !!disabled])} {...told} toLog={start === "log"} />
      </PaperPage>
    </Sheet>
    {over === "whats" && <LinkSheet key={same} {...told} onClose={() => setOver("")} />}
    {over === "settle" && <SettleSheet key={same} {...told} onClose={() => setOver("")} onDone={onDone} />}
  </>;
}

/** The page's own reading of what the customer sees: asked for once, checked against this order and this revision, and gone after his half hour. */
function Reading({ toLog, ...told }: Told & { toLog: boolean }) {
  const { order, reply, info, disabled } = told, c = useLeaf(), scroll = useRef<React.ComponentRef<typeof ScrollView>>(null), high = useRef(0), led = useRef(!toLog);
  const [seen, setSeen] = useState<WatchedOrder>(), [error, setError] = useState(""), [again, setAgain] = useState(0), { open, problem, busy } = useOrderLink(order, reply.revision), revision = reply.revision, expected = info.number;
  useEffect(() => {
    if (disabled) return;
    let live = true, timeout: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        const link = await api.confirmationLink(order, revision, "captain");
        if (!live) return;
        if (!("ticket" in link) || !link.ticket) throw new Error();
        const result = checkWatch(await api.watchedOrder(link.ticket), revision, expected);
        if (!live) return;
        setSeen(result);
        timeout = setTimeout(() => { setSeen(undefined); setError("انتهت مدة عرض صفحته. افتحها من جديد."); }, Math.min(Math.max(0, Date.parse(result.until_at) - Date.now()), 1800000));
      } catch { if (live) setError("تعذّر التحقق من نسخة الطلب الحالية. حدّث الطلب وحاول ثانية."); }
    })();
    return () => { live = false; clearTimeout(timeout); };
  }, [order, revision, expected, disabled, again]);
  const say = replySay(reply, info.order), events = timeline(reply), ready = readyText(reply);
  // The customer's page carries no price per product. A price of the captain's own order stands beside a product only where the two can be nothing but the same line.
  const items = seen?.products ?? [], own = info.order, current = !!seen && !!own && +own.total === +seen.amount && own.order_items.length === items.length;
  const priceOf = (item: WatchedOrder["products"][number]) => {
    if (!current || items.filter((i) => i.name === item.name && i.qty === item.qty).length !== 1) return null;
    const mine = own!.order_items.filter((i) => i.products.name === item.name && Number(i.qty) === Number(item.qty));
    return mine.length === 1 ? +mine[0].unit_price * item.qty : null;
  };
  const split = current && +own!.items_total + +own!.delivery_fee === +seen!.amount;
  return (
    <PageScroll ref={scroll} onLayout={(e) => { high.current = e.nativeEvent.layout.height; }}>
      <Note testID="reply-says" icon={say.icon} tone={say.tone} title={say.title}>{say.text}</Note>
      <Section title="ما يراه الزبون" end="للقراءة فقط" />
      {disabled ? <Note icon="unavailable">صفحته تُقرأ من الخادم. افتحها عند عودة الاتصال.</Note>
        : error ? <Note icon="info" tone="bad" alert action={<LeafButton testID="reply-retry" size="small" kind="second" icon="refresh" label="حاول ثانية" onPress={() => { setError(""); setAgain((n) => n + 1); }} />}>{error}</Note>
          : !seen ? <View testID="reply-loading" accessibilityLabel="نفتح صفحة الزبون للقراءة" style={{ gap: 10 }}><SkeletonBlock height={64} /><SkeletonBlock height={64} /><SkeletonBlock height={52} /></View>
            : <>
              <Bill testID="reply-bill" facts={[split && { label: "التوصيل", value: told.hidden ? HIDDEN : money(own!.delivery_fee, "") }]} foot={<BillTotal label={seen.paid ? "المدفوع" : "الإجمالي"} value={amount(seen.amount, told)} />}>
                {items.map((item) => <Product key={item.line} item={item} price={priceOf(item)} told={told} />)}
              </Bill>
              <Row testID={"customer-watch-" + order} icon="external" title={busy ? "نفتحها…" : "افتحها كما يراها"} note="نسخة للقراءة. لا يُحسب فتحك زيارة منه، ولا ترد عنه" disabled={!!busy} onPress={() => void open("captain", () => api.confirmationLink(order, revision, "captain"))} style={{ marginTop: 8 }} />
              <SaveError>{problem}</SaveError>
            </>}
      <View testID="reply-log" onLayout={(e) => { const { y, height } = e.nativeEvent.layout; if (!led.current && (seen || error || disabled)) { led.current = true; if (y + Math.min(height, 160) > high.current) requestAnimationFrame(() => scroll.current?.scrollTo({ y: Math.max(0, y - 60), animated: false })); } }}>
        <Section title="النشاط" end={events.length ? "بتوقيت دمشق" : undefined} />
        {!!ready && <L color={c.muted} style={{ marginBottom: 8 }}>{`جاهزيته للاستلام: ${ready}`}</L>}
        {events.length ? events.map((e, i) => (
          <View key={i + e.at} accessible accessibilityLabel={[e.title, e.detail, replyClock(e.at, true)].filter(Boolean).join("، ")} style={{ flexDirection: "row-reverse", gap: 12, paddingBottom: 14 }}>
            <View style={[{ width: 13, height: 11, marginTop: 8, borderRadius: 6, borderBottomLeftRadius: 2, backgroundColor: e.icon === "lock" ? c.red : c.action }]} />
            <View style={{ flex: 1 }}><L weight={600}>{e.title}</L><L size={13} color={c.muted}>{[replyClock(e.at, true), e.detail].filter(Boolean).join("، ")}</L></View>
          </View>
        )) : <L color={c.muted}>لا شيء بعد. يظهر هنا متى فتح الصفحة ومتى رد.</L>}
      </View>
    </PageScroll>
  );
}
function Product({ item, price, told }: { item: WatchedOrder["products"][number]; price: number | null; told: Told }) {
  const c = useLeaf(), [failed, setFailed] = useState(false), url = item.thumb || item.image, valid = typeof url === "string" && /^https:\/\/[^\s?#]+$/.test(url) && !failed;
  return (
    <View accessible accessibilityLabel={[item.name, `العدد ${item.qty}`, item.gift && "هدية", price != null && amount(price, told)].filter(Boolean).join("، ")} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14, minHeight: 64, paddingHorizontal: 18, paddingVertical: 8 }}>
      <View style={[{ width: 48, height: 48, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: valid ? c.tint : c.paper }, leaf("tile")]}>
        {valid ? <Image source={{ uri: url }} resizeMode="contain" onError={() => setFailed(true)} style={{ width: 48, height: 48 }} /> : <LeafIcon name={item.gift ? "gift" : "box"} color={c.muted} />}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}><L weight={600}>{item.name}</L>{(item.gift || price != null) && <L size={13} weight={item.gift ? 400 : 600} color={c.muted}>{item.gift ? "هدية" : amount(price!, told)}</L>}</View>
      <L weight={700}>{`×${item.qty}`}</L>
    </View>
  );
}

/** «رابط الطلب للزبون»: the words that go with the link, whether he agreed to get it, and the reason of a second one. WhatsApp opens; sending is the captain's. */
function LinkSheet({ order, reply, info, disabled, hidden, onClose }: Told & { onClose: () => void }) {
  const c = useLeaf(), tick = useTick(), spots = useSpots(), { ref, shut } = useShut(), { busy, open, problem } = useOrderLink(order, reply.revision);
  const [agreed, setAgreed] = useState(false), [reason, setReason] = useState(""), [ready, setReady] = useState(false), [missed, setMissed] = useState<"" | "agree" | "reason">(""), [, again] = useState(0), recent = cooldown(reply, "whatsapp");
  useEffect(() => {
    if (!recent) return;
    const id = setTimeout(() => again((n) => n + 1), Math.max(1, Date.parse(reply.cool_until!) - Date.now() + 1));
    return () => clearTimeout(id);
  }, [recent, reply.cool_until]);
  const blocked = disabled ? "تجهيز الرابط ينتظر عودة الاتصال وتحديث الطلب." : whatsappBlock(reply, info.order), consent = !!reply.consent || agreed, missing = !consent ? "agree" : recent && !validReminder(reason) ? "reason" : "";
  const number = ascii(info.order?.customer_phone ?? ""), phone = number.replace(/\D/g, "").replace(/^(?:00)?963(?=9\d{8}$)/, "0"), masked = phone.length >= 6 || (phone.length === 4 && /[•*]/.test(number)) ? "\u200e" + phone.slice(0, 2) + "•• ••• •" + phone.slice(-2) + "\u200e" : "";
  const send = () => {
    if (blocked || busy) return;
    if (missing) { setMissed(missing); spots.lead(missing, missing === "agree" ? "اسأله أولاً إن كان يوافق على استلام الرابط" : "اكتب سبب التذكير"); return; }
    void open("whatsapp", async () => {
      const link = await api.confirmationLink(order, reply.revision, "whatsapp", consent, recent ? reason.trim() : undefined);
      setReady(true);
      return link;
    });
  };
  const done = ready && !busy && !problem;
  return (
    <Sheet title="رابط الطلب للزبون" detail={named(info)} testID="reply-whats" onClose={onClose} closeRef={ref} scrollRef={spots.scroll} footer={
      <Foot error={blocked ? "" : problem}>
        {blocked || done ? <LeafButton kind="second" label="حسناً" onPress={shut} /> : <LeafButton testID={"customer-wa-" + order} icon="wa" soft={!!missing} busy={!!busy} label={busy ? "نجهّز الرابط" : "جهّز الرابط وافتح واتساب"} onPress={send} />}
      </Foot>
    }>
      {blocked ? <Note icon="info" testID="reply-blocked">{blocked}</Note> : <>
        <Ground style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
          {/* The text is the server's own draft; only its total is dressed. */}
          <L>{draftText(info).split(/([0-9][0-9,.]* ل\.س)/).map((part, i) => (i % 2 ? <L key={i} weight={700}>{hidden ? HIDDEN : part}</L> : part))}</L>
        </Ground>
        <L size={14} color={c.muted}>{masked ? `يُرسل إلى ${masked}، ومعه رابط طلبه الخاص.` : "يُرسل ومعه رابط طلبه الخاص."}</L>
        {done ? <Note icon="checkc" tone="good" testID="reply-ready" title="جُهّزت الرسالة">اضغط إرسال داخل واتساب. فتح المحادثة لا يؤكد الطلب.</Note> : <>
          {recent && <View onLayout={spots.spot("reason")}>
            <Field testID={"customer-reason-" + order} label="سبب التذكير" value={reason} onChangeText={(v) => { setReason(v); setMissed(""); }} maxLength={160} placeholder="مثلاً: طلب الزبون الرابط مجدداً" editable={!busy}
              error={missed === "reason" ? "اكتب السبب في 4 أحرف على الأقل" : undefined} help={`تابعته قبل قليل. انتظر حتى ${replyClock(reply.cool_until, true)}، أو اكتب سبب التذكير`} />
          </View>}
          {!reply.consent && <View onLayout={spots.spot("agree")}>
            <Rows ground><Row testID={"customer-consent-" + order} title="وافق الزبون على استلام الرابط" note="اسأله قبل الإرسال" mark="check" on={agreed} disabled={!!busy} onPress={() => { tick(); setAgreed((v) => !v); setMissed(""); }} /></Rows>
            {missed === "agree" && <L size={14} color={c.red} accessibilityRole="alert" style={{ marginTop: 6 }}>اسأله أولاً، ثم علّم موافقته.</L>}
          </View>}
          <Note icon="info">إرسال الرابط لا يُحتسب تأكيداً. يظهر الرد هنا عندما يرد الزبون.</Note>
        </>}
      </>}
    </Sheet>
  );
}

/** «كيف حُلّ الاعتراض؟»: he spoke with the customer, they agreed, and the stop is lifted. The bill stays as it is. */
function SettleSheet({ order, reply, info, disabled, hidden, onClose, onDone }: Told & { onClose: () => void; onDone?: (message: string) => void }) {
  const tick = useTick(), spots = useSpots(), save = useSave(), { ref, shut } = useShut(), [reason, setReason] = useState(""), [missed, setMissed] = useState(false), c = useLeaf(), busy = !!(save.run || save.done), open = reply.approval === "dispute" && !!reply.can_settle;
  const act = async () => {
    try { await api.deliveryAction(order, reply.revision, "settle", { reason, contacted: true, total: info.total }); afterDone(() => (onDone ? onDone("سُجّل حل الاعتراض، والتسليم متاح") : shut())); }
    finally { liveBus.emit("express", order); }
  };
  // Once his answer has moved on there is nothing left to settle; while this window says «done» it stays as it is.
  if (!open && !busy) return <Sheet title="كيف حُلّ الاعتراض؟" detail={named(info)} testID="reply-settled" onClose={onClose} closeRef={ref} footer={<LeafButton kind="second" label="حسناً" onPress={shut} />}><Note icon="info">{`${replySay(reply, info.order).title}. لا اعتراض تسجّل حله الآن.`}</Note></Sheet>;
  return (
    <Sheet title="كيف حُلّ الاعتراض؟" detail={named(info)} testID="resolve-sheet" onClose={onClose} closeRef={ref} closeDisabled={!!save.run} scrollRef={spots.scroll} footer={
      <Foot error={save.error}><SaveButton save={save} id="settle" testID="resolve-commit" icon="check" label="سجّل الحل وارفع التوقف" doneLabel="ارتفع التوقف" soft={!reason} disabled={disabled} onMissing={() => { setMissed(true); spots.lead("how", "اختر كيف حُلّ الاعتراض"); }} act={act} /></Foot>
    }>
      {disabled && <ReadOnly>بلا اتصال: تسجيل الحل ينتظر عودته.</ReadOnly>}
      <L>بتسجيل الحل تؤكد أنك تواصلت مع الزبون واتفقتما على تفاصيل الطلب. لا يغيّر هذا الفاتورة، ومجموعها الآن <L weight={700}>{hidden ? HIDDEN : money(info.total, info.currency)}</L>.</L>
      <View onLayout={spots.spot("how")}>
        <Rows ground role="radiogroup" label="كيف حُلّ الاعتراض؟">
          {Object.entries(resolutionReasons).map(([key, label]) => <Row key={key} testID={"resolve-reason-" + key} title={label} mark="radio" on={key === reason} disabled={busy} onPress={() => { tick(); setReason(key); setMissed(false); save.clear(); }} />)}
        </Rows>
        {missed && <L size={14} color={c.red} accessibilityRole="alert" style={{ marginTop: 6 }}>اختر واحداً أولاً.</L>}
      </View>
      <L size={14} color={c.muted}>{info.locked ? "إن تغيّرت المنتجات أو السعر فاطلب التعديل من الإدارة قبل تسجيل الحل." : "إن تغيّرت المنتجات أو السعر فاحفظ التعديل قبل تسجيل الحل."}</L>
    </Sheet>
  );
}

/** The page over whatever list shows the line of the answer (`CustomerReply`), where no overlay of the shell carries it. */
export const ReplyOver = (props: React.ComponentProps<typeof ReplyPage>) => <Modal transparent visible animationType="none" onRequestClose={props.onClose}><ReplyPage {...props} /></Modal>;
