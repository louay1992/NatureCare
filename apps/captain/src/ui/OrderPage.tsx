// One order on one page with two faces. «الطلب»: what is in it, where it goes, and everything that can be done about it. «عند الزبون»: what he
// checks, what he takes, and the hand-over. The leaf at its top is the same for both, so turning from one to the other moves nothing he reads.
import React, { useEffect, useRef, useState } from "react";
import { View, type ScrollView } from "react-native";
import { Bill, BillTotal, InPlace, isCustomerChannel, isTrustedCustomer, Keys, L, LeadKeys, LeafFalls, LeadMoney, LeadRest, LeadSay, LeadWho, LeafButton, LeafPage, Note, OrderPlace, PageScroll, PageTool, PaperPage, Row, Rows, Section, StateWord, Strip, useDew, useLeaf } from "@naturecare/ui";
import { countAr, PIECES } from "../domain/arabic";
import { askOf, askWords } from "../domain/customerReply";
import { billOf, changeBox, decisionWord, payName, replyWord } from "../domain/order-page";
import { canEditItems, canHandOff, isPrivate, isRestored } from "../domain/operations";
import { adminPayment, awaitingPayment, canChangePayment, canOpenPayment, cashDue, fulfillmentNote, mapLink, openStatuses, phone as dialled, walletPaid } from "../domain/model";
import { isFreeItem, orderOfferLine } from "../domain/offers";
import { sachetLine } from "../domain/packs";
import { clock, customerReadsNote, isDue } from "../domain/operations34";
import { fullAddress } from "../domain/location";
import { isShipping } from "../domain/shipping";
import { actOf, ago, changeLine, etaWord, HIDDEN, take, timeOf } from "../domain/stand";
import { leafTone, mayShow, moneySay } from "../domain/stop";
import type { Item } from "../domain/types";
import { whereOf } from "../domain/where";
import { CustomerFace, CustomerFoot, oneButton, DoneFace, StopNote, UnsureNote } from "./AtCustomer";
import { CallDue } from "./CallReturn";
import { CustomerScreen } from "./CustomerScreen";
import { CashPad, HistorySheet, PictureSheet } from "./OrderPageWindows";
import { ItemPicture } from "./ItemPicture";
import { OfferLine } from "./OfferLine";
import { figures, Said } from "./OrderTag";
import { Sheet } from "./Sheet";
import { StopProvider, useStop, type Stop } from "./stop";
import { useTick } from "./tick";

type Inside = { kind: "picture"; at: number } | { kind: "history" } | { kind: "cash" } | { kind: "show" };

export function OrderPage({ stop, closeRef }: { stop: Stop; closeRef: React.MutableRefObject<(() => void) | null> }) {
  const { order: o, face, gate, known, go, sun } = stop, tick = useTick(), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), [inside, open] = useState<Inside | null>(null), inner = useRef<(() => void) | null>(null), page = useRef<(() => void) | null>(null);
  const live = openStatuses.includes(o.status), done = o.status === "delivered", ship = isShipping(o), two = (live && !ship) || (done && !ship), customer = face === "customer" && two, shut = () => open(null);
  // The phone's own way back leaves the window over the page first, then the page.
  useEffect(() => {
    closeRef.current = () => (inside ? inner.current ?? shut : page.current ?? go.close)();
    return () => { closeRef.current = null; };
  });
  // The other face begins at its top.
  useEffect(() => { scroll.current?.scrollTo({ y: 0, animated: false }); }, [face]);
  const faces = two ? <Strip fit inset={0} label="وجه الصفحة" testID="order-faces" onLeaf={!(done && customer)} value={customer ? "customer" : "order"} onChange={(key) => stop.onFace(key as Stop["face"])}
    items={[{ key: "order", label: "الطلب", testID: "face-order" }, { key: "customer", label: done ? "الإيصال" : "عند الزبون", testID: "face-customer" }]} /> : undefined;
  const tools = <>
    {customer && live && <PageTool icon="sun" label={sun ? "عد إلى مظهرك المعتاد" : "وضوح أعلى تحت الشمس لهذا الطلب"} on={sun} onPress={stop.onSun} testID="order-sun" />}
    <PageTool icon="more" label={`إجراءات الطلب ${o.order_no}`} onPress={go.menu} testID="order-actions" />
  </>;
  const head = { middle: faces, title: faces ? undefined : `الطلب ${o.order_no}`, tools, back: stop.settled ? null : undefined, backLabel: "رجوع إلى القائمة" };
  const foot = customer || (gate === "stop" && !known.unsure) ? <CustomerFoot onCash={() => open({ kind: "cash" })} /> : <OrderFoot />, place = customer ? "customer" : "order";
  return (
    <StopProvider value={stop}>
      <Sheet edge="leaf" listAnswers order={o.id} title={`الطلب ${o.order_no}`} testID="order-window" onClose={go.close} closeRef={page} closeDisabled={!!stop.sending}>
        <LeafFalls id={done && customer ? "receipt" : "page"} open={live} order={o.id} number={String(o.order_no)} tone={leafTone(o, known, gate, "customer")} onLand={() => tick("success")}><StopProvider value={stop}>{done && customer
          ? <PaperPage testID="delivery-receipt" {...head} foot={<CustomerFoot onCash={() => {}} />}><PageScroll><DoneFace /></PageScroll></PaperPage>
          : <LeafPage ground turn={place} testID="order-page" {...head} scrollRef={scroll} tone={leafTone(o, known, gate, customer ? "customer" : "order")} lead={<OrderPlace id={o.id} page><StopLead customer={customer} onShowCustomer={() => open({ kind: "show" })} /></OrderPlace>} foot={<InPlace atFoot button={customer ? oneButton(stop) : !!actOf(o, known)} id={place}>{foot}</InPlace>}>
              <InPlace id={place}>{customer ? <CustomerFace onCash={() => open({ kind: "cash" })} /> : <OrderFace onPicture={(at) => open({ kind: "picture", at })} onHistory={() => open({ kind: "history" })} />}</InPlace>
            </LeafPage>}</StopProvider></LeafFalls>
      </Sheet>
      {inside?.kind === "picture" && <PictureSheet at={inside.at} onAt={(at) => open({ kind: "picture", at })} closeRef={inner} onClose={shut} />}
      {inside?.kind === "history" && <HistorySheet closeRef={inner} onClose={shut} />}
      {inside?.kind === "cash" && <CashPad closeRef={inner} onClose={shut} />}
      {inside?.kind === "show" && <CustomerScreen closeRef={inner} onClose={shut} />}
    </StopProvider>
  );
}

const ENDED: Partial<Record<string, string>> = { cancelled: "ملغى", returned: "عاد إلى الإدارة" };
/** The facts of one order on its leaf, the same for both faces. */
function StopLead({ customer, onShowCustomer }: { customer: boolean; onShowCustomer: () => void }) {
  const stop = useStop(), { order: o, area, known, gate, hide, money, now, go, hand } = stop, dew = useDew(), said = take(o, known.reply), place = whereOf(o, area), live = openStatuses.includes(o.status), note = fulfillmentNote(o)?.trim();
  const street = [area === place.head ? "" : area, place.street, place.landmark].filter(Boolean).join("، "), up = [place.up, place.head === area ? "" : place.head].filter(Boolean).join("، "), change = changeLine(o, known, figures), eta = etaWord(o, now);
  const sum = (n: number) => (hide ? HIDDEN : figures(n)), unsure = gate === "unsure", quiet = (text: string) => <L size={15} color={dew.soft} style={{ marginTop: 2 }}>{text}</L>;
  const show = live && !isShipping(o) && mayShow(gate, o, hand) && <LeafButton kind="dew" size="small" icon="eye" label="اعرض للزبون" name="اعرض المبلغ للزبون" onPress={onShowCustomer} testID="customer-open" />;
  let amount: React.ReactNode, under: React.ReactNode = null;
  if (!live) {
    const got = o.status === "delivered" ? cashDue(o) || (o.payment_method === "shamcash_prepaid" ? Number(o.total) : 0) : 0;
    amount = o.status === "delivered" ? <LeadMoney testID="order-cash-due" word={got ? "حصّلت" : undefined} value={got} hidden={hide} onShow={() => stop.onShow(true)} instead={got ? undefined : "سُلّم"} name="حصّلت" /> : <LeadMoney instead={ENDED[o.status] ?? "انتهى"} />;
    under = o.status === "delivered" ? quiet([o.delivered_at ? timeOf(o.delivered_at, now) : "", payName(o)].filter(Boolean).join("، ")) : o.captain_note ? quiet(o.captain_note) : null;
  } else if (unsure) { amount = <LeadMoney instead={said.due ? "لا تحصّل الآن" : "لا تكرّر التسليم"} />; under = quiet("أرسلت التسليم ولم يصل الردّ."); }
  else if (gate === "late") { amount = <LeadMoney testID="order-cash-due" instead="لا تحصّل بعد" />; under = quiet(stop.settling ? "نحدّث المبلغ الآن" : "انتهت مهلة السريع، وقد يتغيّر المبلغ"); }
  else if (customer && gate === "short") { amount = <LeadMoney instead="أكمل الكيس أولاً" />; under = quiet(hide || !said.due ? "ثم سلّمه كاملاً" : `ثم حصّل ${money(said.due)}`); }
  else {
    amount = <LeadMoney testID="order-cash-due" word={said.sham ? "بشام كاش" : "حصّل"} value={said.due} hidden={hide} onShow={() => stop.onShow(true)} instead={said.kind === "cash" ? undefined : said.say} why={said.why} name="المطلوب من الزبون" />;
    under = change ? <LeadSay icon="edit" gold><Said line={change} /></LeadSay> : said.kind === "stop" || (hide && said.kind === "cash") ? null : isShipping(o) ? null : quiet(moneySay(o, sum));
  }
  return (
    <View testID="order-lead">
      <LeadWho no={o.order_no} name={stop.names(o)} lines={[up || street || (o.customer_address || o.map_url ? place.written : "بلا عنوان مفصّل"), up ? (customer && note ? "" : street) : ""]} />
      {!!stop.strip && <LeadRest>{stop.strip}</LeadRest>}
      {customer && !!note && <LeadSay icon="note">{note}</LeadSay>}
      {o.delivery_mode === "door" && <LeadSay icon="home">{`توصيل إلى المنزل${place.landmark && !street.includes(place.landmark) ? `، ${place.landmark}` : ""}`}</LeadSay>}
      {!!eta && live && <LeadSay icon="clock" gold>{eta}</LeadSay>}
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", columnGap: 12, rowGap: 10 }}>
        <View style={{ flexShrink: 1 }}>{amount}{!!under && <LeadRest>{under}</LeadRest>}</View>
        {stop.shown && !hide && live && said.due > 0 && <LeafButton kind="dew" size="small" label="أخفِ" name="أخفِ المبلغ" onPress={() => stop.onShow(false)} />}
        {!!show && <LeadRest>{show}</LeadRest>}
      </View>
      <InPlace id={customer || !live ? "" : "keys"}>{!customer && live && <LeadKeys items={[
        !!o.customer_phone && { icon: "phone", label: "اتصال", name: `اتصل بـ ${o.customer_name}`, onPress: go.call, testID: "order-call" },
        !!o.customer_phone && { icon: "wa", label: "واتساب", name: `واتساب ${o.customer_name}`, onPress: go.whatsapp, disabled: said.kind === "stop", testID: "order-whatsapp" },
        !!mapLink(o) && { icon: "pin", label: "الخريطة", onPress: go.map, testID: "order-map" },
        !!go.eta && { icon: "clock", label: known.reply?.eta ? clock(known.reply.eta) : "وصولي", name: known.reply?.eta ? `أخبرته أنك تصل قرابة ${clock(known.reply.eta)}. حدّث الموعد` : "أخبر الزبون متى تصل", on: !!known.reply?.eta, onPress: go.eta, testID: "order-eta" },
      ]} />}</InPlace>
    </View>
  );
}

/** What the page of an order says before anything else: what stops it, what changed, what he must know, what is still open about it. */
function Notices() {
  const stop = useStop(), { order: o, known, go, readonly, now, money, hide, bag, bagged } = stop, live = openStatuses.includes(o.status), ship = isShipping(o), c = useLeaf(), can = live && !readonly, note = fulfillmentNote(o)?.trim(), asked = decisionWord(known.decision, now);
  const amount = (n: number) => (hide ? HIDDEN : money(n)), change = live ? changeBox(known.revision, amount, now) : null, ask = live && !ship ? askOf(known.reply) : undefined, twin = stop.twins.length ? stop.twins[0] : undefined, twinOrder = twin === undefined ? undefined : stop.mine(twin);
  const out: React.ReactNode[] = [], add = (key: string, node: React.ReactNode) => out.push(<React.Fragment key={key}>{node}</React.Fragment>);
  if (known.unsure) add("unsure", <UnsureNote />);
  if (stop.problem) add("problem", <Note icon="info" tone="bad" alert title="لم يُسجَّل شيء">{stop.problem}</Note>);
  if (o.status === "cancelled") add("off", <Note icon="xc" tone="bad" title="هذا الطلب ملغى">{`لا تسلّم الكيس ${o.order_no} ولا تحصّل شيئاً.${bag.held ? " أعد منتجاته إلى حقيبتك، وترجع إلى رصيدك." : ""}`}</Note>);
  if (o.status === "returned") add("off", <Note icon="undo" title="هذا الطلب عاد إلى الإدارة">لا يُسلَّم مرة ثانية من هذه الصفحة.</Note>);
  if (live && take(o, known.reply).kind === "stop") add("stop", <StopNote />);
  if (change || stop.moved) add("change", <View style={{ gap: 8 }}><ChangeNote />{!!change && !bagged.out && !readonly && <LeafButton kind="second" size="small" icon="check" label="اطّلعت على التعديل" disabled={stop.busy} onPress={() => void go.read().catch(() => {})} testID="order-seen" />}</View>);
  if (live && known.wait?.length) add("wait", <Note icon="hourglass" tone="warn" title="بانتظار توفّر المنتجات" action={<LeafButton kind="second" size="small" label="من أين تصل؟" onPress={go.sources} testID="order-sources" />}>منتجات هذا الطلب لم تصل إلى مستودعك.</Note>);
  else if (live && known.hold) add("hold", <Note icon="hourglass" tone="warn" title="مستودعك لا يغطي هذا الطلب" action={<LeafButton kind="second" size="small" label="اعرض ما ينقص" onPress={go.stock} testID="order-stock" />} />);
  if (known.postpone && live) add("postpone", <Note icon="calendar" tone={isDue(known.postpone, now) ? "warn" : undefined} title={isDue(known.postpone, now) ? "حان موعده المؤجل" : "مؤجل لموعد متفق عليه"} testID="order-postpone"
    action={can && isDue(known.postpone, now) && <LeafButton kind="second" size="small" icon="calendar" label="غيّر موعده" disabled={stop.busy} onPress={go.postpone} />}>{timeOf(known.postpone.deliver_from ?? known.postpone.due_at, now)}</Note>);
  if (live && isDue(known.call, now)) add("call", <CallDue />);
  if (live && asked?.stands) add("decision", <Note icon="msg" tone="info" title={asked.title} testID="order-decision" action={<LeafButton kind="second" size="small" label={known.decision!.status === "open" ? "تابع طلب القرار" : "اقرأ الرد"} onPress={go.decide} />}>{asked.text}</Note>);
  if (note) add("note", <Note icon="note" title={note} testID="order-note" />);
  if (twin !== undefined && live) add("twin", <Note icon="copy" tone="warn" title={`طلب مكرر برقم ${stop.twins.join("، ")}`} testID="order-duplicates" action={twinOrder && <LeafButton kind="second" size="small" label={`افتح الطلب ${twin}`} onPress={() => go.open(twinOrder)} />}>الهاتف نفسه والمنتجات نفسها. تأكّد من الزبون قبل التوصيل.</Note>);
  if (ask && ask !== "issue" && known.reply) add("ask", <Note icon={ask === "call" ? "phone" : ask === "ready" ? "checkc" : "calendar"} tone={ask === "ready" ? "good" : "warn"} title={askWords(known.reply, now)} testID="order-ask" action={!readonly && <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
    {ask !== "ready" && <LeafButton kind="second" size="small" icon="phone" label="اتصل به" onPress={go.call} />}
    {!known.reply.ready_seen && ["call", "hour", "schedule"].includes(known.reply.readiness ?? "") && <LeafButton kind="second" size="small" label={ask === "call" ? "اتصلت به" : "وافقت على الموعد"} disabled={stop.busy} onPress={() => void go.ack()} testID="order-ack" />}
  </View>}>من صفحة طلبه.</Note>);
  if (live && !ship && !o.customer_address && !o.map_url && !o.door_address?.building) add("place", <Note icon="pin" tone="warn" title="العنوان غير مكتمل" action={!!o.customer_phone && <LeafButton kind="second" size="small" icon="wa" label="اطلب الموقع من الزبون" disabled={take(o, known.reply).kind === "stop"} testID="order-ask-place"
    onPress={() => go.ask(`https://wa.me/${dialled(o.customer_phone, "963")}?text=${encodeURIComponent(`مرحباً، ممكن ترسل موقع التسليم للطلب رقم ${o.order_no}؟`)}`)} />}>ولا موقع له على الخريطة.</Note>);
  if (isCustomerChannel(o) && live) add("channel", <Note icon="cart" tone="info" title="طلبه الزبون من تطبيقه" testID="order-channel">يتابع حالته هناك، ويقرأ ملاحظتك له.</Note>);
  if (stop.give) add("give", <Note icon="user" tone="warn" title={`بانتظار قبول ${stop.give.to}`} testID="handoff-pending" action={can && <LeafButton kind="second" size="small" icon="undo" label="اسحب العرض" disabled={stop.busy} onPress={() => go.withdrawGive(stop.give!.id)} />}>{["الطلب معك حتى يقبله.", stop.give.note].filter(Boolean).join(" ")}</Note>);
  if (stop.pendingEdit) add("pricing", <Note icon="tag" tone="warn" title="بانتظار تسعير المسوّقة" testID="edit-pending" action={can && <LeafButton kind="second" size="small" icon="undo" label="اسحب الطلب" disabled={stop.busy} onPress={() => go.withdrawEdit(stop.pendingEdit!.id)} />}>{`${stop.pendingEdit.items.map((i) => `${i.name} ×${i.qty}`).join("، ")}. يبقى المبلغ الحالي هو المطلوب حتى تقرر.`}</Note>);
  if (stop.price) {
    const p = stop.price, words = { pending: ["hourglass", "warn", "طلبك بانتظار الإدارة"], approved: ["checkc", "good", "وافقت الإدارة على الإجمالي الجديد"], rejected: ["xc", "bad", "لم توافق الإدارة على طلبك"] } as const, [icon, tone, title] = words[p.status];
    if (live || p.status === "pending") add("price", <Note icon={icon} tone={tone} title={title} testID="price-answer"><L>{`من ${amount(Number(p.old_total))} إلى ${amount(Number(p.new_total))}`}</L><L color={c.muted}>{p.reason}</L>{!!p.admin_note && <L weight={600}>{p.admin_note}</L>}</Note>);
  }
  const facts = ([isTrustedCustomer(o) && ["checkc", "زبون موثوق", "order-trusted"], isRestored(o) && ["undo", "أُعيد من الملغاة", "order-restored"], isPrivate(o) && ["cart", "بيع خاص من حقيبتك", "order-private"]].filter(Boolean)) as [string, string, string][];
  if (facts.length) add("facts", <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", columnGap: 18, rowGap: 4, paddingHorizontal: 2 }}>{facts.map(([icon, words, id]) => <StateWord key={id} icon={icon} label={words} testID={id} />)}</View>);
  return out.length ? <View style={{ gap: 12, marginBottom: 24 }}>{out}</View> : null;
}

/** What changed, piece by piece, and what it leaves for him to do with the bag. */
export function ChangeNote() {
  const stop = useStop(), { order: o, known, money, hide, now, bag, bagged, moved } = stop, c = useLeaf(), amount = (n: number) => (hide ? HIDDEN : money(n)), box = changeBox(known.revision, amount, now);
  const facts = box?.facts ?? [moved && moved.was !== Number(o.total) && { label: "المبلغ", was: amount(moved.was), is: amount(Number(o.total)) }, !!moved?.pay && { label: "الدفع", was: moved.pay, is: payName(o) }].filter((f) => !!f);
  return (
    <Note icon="edit" tone="warn" title={box?.title ?? (known.fast && stop.slow ? "انتهت مهلة التوصيل السريع" : "تغيّر الطلب وأنت تراجعه")} testID="order-change">
      <View style={{ gap: 5, marginTop: 6 }}>
        {facts.map((f) => (
          <View key={f.label} accessible accessibilityLabel={`${f.label}: ${f.is}${f.was ? `، وكان ${f.was}` : ""}`} style={{ flexDirection: "row-reverse", gap: 12, alignItems: "baseline" }}>
            <L color={c.muted}>{f.label}</L>
            <L weight={600} style={{ flex: 1 }}>{!!f.was && <L color={c.muted} weight={400} style={{ textDecorationLine: "line-through" }}>{f.was}</L>}{f.was ? "  " : ""}{f.is}</L>
          </View>
        ))}
        {!facts.length && <L>تأكّد من المنتجات والعنوان والدفع قبل أن تتابع.</L>}
        {bagged.out > 0 ? <L weight={700} style={{ marginTop: 4 }}>{`أخرج ${bag.out.map((x) => `${x.name}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join("، ")} من الكيس ${o.order_no} قبل التسليم.`}</L> : bag.have > 0 && !bagged.short && facts.some((f) => f.label === "حُذف" || f.label === "أُضيف") && <L weight={700} style={{ marginTop: 4 }}>{`الكيس ${o.order_no} مطابق للطلب الجديد.`}</L>}
      </View>
    </Note>
  );
}

/** The pieces of the order. At the customer each has its box to tick. */
export function Pieces({ tick, onPicture }: { tick?: boolean; onPicture?: (at: number) => void }) {
  const { order: o, picture, money, hide, bag, hand, onHand } = useStop(), c = useLeaf(), seen = hand.seen ?? [];
  const line = (item: Item, n: number) => {
    const found = picture(item), image = found && !found.mismatch ? found : null, free = isFreeItem(item), in_ = bag.items.find((x) => x.id === item.id), lacks = tick && bag.have > 0 && in_ ? in_.need - in_.put : 0, key = `${item.id}x${item.qty}`, sachet = sachetLine(item.products);
    const price = tick ? undefined : free ? "بلا مقابل" : hide ? HIDDEN : money(Number(item.unit_price));
    return (
      <Row key={item.id} art={<ItemPicture photo={image} />} title={item.products.name} note={price} end={`×${item.qty}`} mark={tick ? "check" : undefined} on={tick ? seen.includes(key) : undefined} chevron={false} testID={tick ? `check-${n}` : `piece-${n}`}
        label={[item.products.name, countAr(Number(item.qty), PIECES), price, lacks ? "ينقص الكيس" : ""].filter(Boolean).join("، ")} hint={tick ? undefined : "صورته وتفاصيله"} onPress={tick ? () => onHand({ seen: seen.includes(key) ? seen.filter((k) => k !== key) : [...seen, key] }) : () => onPicture?.(n)}>
        {found?.mismatch && <L size={13} color={c.warn}>الصورة قيد المراجعة</L>}
        {!!lacks && <L size={13} weight={700} color={c.warn}>{lacks === Number(item.qty) ? "ليس في الكيس" : `ينقص منه ${lacks}`}</L>}
        {!!sachet && <L size={13} color={c.muted}>{sachet}</L>}
        <OfferLine item={item} currency="ل.س" order={o} />
      </Row>
    );
  };
  return <>{o.order_items.map(line)}</>;
}
function OrderFace({ onPicture, onHistory }: { onPicture: (at: number) => void; onHistory: () => void }) {
  const stop = useStop(), { order: o, known, go, money, hide, now, readonly, busy, bag } = stop, c = useLeaf(), live = openStatuses.includes(o.status), ship = isShipping(o), said = take(o, known.reply), bill = billOf(o), amount = (n: number) => (hide ? HIDDEN : money(n)), plain = (n: number) => (hide ? HIDDEN : figures(n)), reply = ship ? null : replyWord(known.reply);
  const total = Number(o.total) || 0, pieces = o.order_items.reduce((n, item) => n + Number(item.qty || 0), 0), can = live && !readonly && !known.saving && !known.unsure, marketer = o.order_source === "marketer_app", offer = orderOfferLine(o, "ل.س"), eta = o.captain_eta ? clock(o.captain_eta) : "";
  const pays = said.kind !== "stop" && can && (canOpenPayment(o) || (!known.locked && canChangePayment(o))), fresh = bag.have < bag.all && !bag.out.length && !ship;
  // A marketer's price moves only when the customer objects to it, and then only down, by the administration.
  const canLower = marketer && known.reply?.can_correct && (known.reply.issue === "price" || known.reply.issue === "both") && o.payment_status !== "paid", canAsk = !marketer && !walletPaid(o) && stop.price?.status !== "pending";
  const address = fullAddress(o, stop.area, stop.province);
  return (
    <View testID="order-face">
      <Notices />
      <Section first title="المنتجات" end={<L size={14} color={c.muted}>{countAr(pieces, PIECES)}</L>} testID="order-products" />
      <Bill testID="order-bill" facts={[{ label: "المنتجات", value: plain(bill.goods) }, { label: "التوصيل", value: plain(bill.fee) }, bill.door > 0 && { label: "منها إلى المنزل", value: plain(bill.door), part: true }, bill.collection > 0 && { label: "أجرة التحصيل", value: plain(bill.collection) }, bill.off !== 0 && { label: bill.off > 0 ? "الحسم" : "زيادة على الإجمالي", value: hide ? HIDDEN : `${bill.off > 0 ? "−" : "+"}${figures(Math.abs(bill.off))}` }]}
        foot={<View style={{ gap: 6 }}>
          <BillTotal label="قيمة الفاتورة" value={amount(total)} />
          {!!offer && <L weight={700} color={c.green} testID="order-offer-line">{offer}</L>}
          {(!live || said.kind !== "cash" || said.due !== total) && <Owed />}
        </View>}>
        <Pieces onPicture={onPicture} />
      </Bill>
      {can && !ship && <Keys style={{ marginTop: 12 }} label="أفعال على الطلب" items={[
        { icon: "flag", label: "سجّل نتيجة", name: "سجّل نتيجة أو غيّر الحالة", onPress: go.result, testID: "order-result" },
        fresh && bag.have === 0 && o.status === "assigned" ? { icon: "pack", label: "جهّز كيسه", onPress: go.fill, testID: "order-pack" } : { icon: "calendar", label: known.postpone ? "عدّل التأجيل" : "أجّل لموعد", name: known.postpone ? "عدّل التأجيل" : "أجّل لموعد متفق عليه", onPress: go.postpone, testID: "order-postpone" },
        canEditItems(o) && !known.locked ? { icon: "edit", label: "عدّل المنتجات", onPress: go.edit, testID: "edit-items" } : { icon: "msg", label: "اسأل الإدارة", name: "اطلب قراراً من الإدارة", onPress: go.decide, testID: "order-decide" },
      ]} />}
      <Section title="تفاصيل أخرى" />
      <Rows>
        <Row icon="cash" title="طريقة الدفع" note={payName(o)} chevron={false} onPress={pays ? () => go.payment(canOpenPayment(o) ? "confirm" : "method") : undefined} testID="order-payment" />
        {!!o.customer_phone && <Row icon="phone" title={o.customer_phone} note="انسخ رقم الزبون" chevron={false} onPress={() => go.copy(o.customer_phone, "رقم الزبون")} testID="order-phone" />}
        {!!stop.point && <Row icon="pin" title={stop.point} note="موقع أرسله الزبون. افتحه على الخريطة" chevron={false} onPress={go.map} testID="order-point" />}
        {!!address && <Row icon="pin" title={address} note="انسخ العنوان" chevron={false} onPress={() => go.copy(address, "العنوان")} testID="order-address" />}
        {!!reply && <Row icon="replyPage" title={reply.title} note={reply.note} chevron={false} onPress={() => go.reply()} testID="order-reply" />}
        <Row icon="clock" title="ملاحظتي ووقتي" note={[eta, o.captain_note].filter(Boolean).join("، ") || "لم تكتب شيئاً. تراها أنت والإدارة"} chevron={false} onPress={can && o.status === "in_delivery" ? go.plan : undefined} testID="order-plan" />
        {live && customerReadsNote(o) && <Row icon="note" title="ملاحظة يراها الزبون" note={o.public_note || "لم تكتب له شيئاً"} chevron={false} onPress={can ? go.publicNote : undefined} testID="public-note" />}
        <Row icon="replyHistory" title="سجل الطلب" note={`وصلك ${ago(o.created_at, now)}${o.status_at ? `، وآخر حركة ${ago(o.status_at, now)}` : ""}`} chevron={false} onPress={onHistory} testID="order-history" />
      </Rows>
      {live && !ship ? <>
        <Section title="تصرّف آخر" />
        <Rows>
          {known.locked ? <Row icon="lock" title="طلب سريع، فلا يتغيّر من هنا" note="لتعديله توقف الإدارة الاستعجال أولاً، فتعود أجرتك عادية" testID="order-locked" />
            : marketer && !canLower ? <Row icon="lock" title="السعر ثابت من المسوّقة" note="يُطلب تخفيضه إذا اعترض الزبون على المبلغ" />
            : walletPaid(o) || adminPayment(o) && o.payment_status === "paid" ? <Row icon="lock" title="السعر ثابت بعد الدفع" note="المبلغ مدفوع ومحفوظ. للتصحيح تلغيه الإدارة" />
              : <Row icon="tag" title={marketer ? "اطلب تخفيض الإجمالي" : "اطلب تعديل الإجمالي"} note={stop.price?.status === "pending" ? "طلبك بانتظار الإدارة" : "يبقى المبلغ كما هو حتى توافق الإدارة"} chevron={false} disabled={!can} onPress={canAsk || canLower ? () => go.price("request") : undefined} testID="order-price" />}
          {stop.canPrice && !known.locked && !marketer && !walletPaid(o) && <Row icon="cash" title="عدّل أسعار المنتجات" note="تعديل مباشر، ويصل إلى الإدارة" chevron={false} disabled={!can} onPress={() => go.price("direct")} testID="order-price-direct" />}
          {canHandOff(o) && !known.locked && !stop.give && <Row icon="user" title="أسنده إلى كابتن آخر" chevron={false} disabled={!can} onPress={go.give} testID="handoff" />}
          <Row icon="msg" title="اطلب قراراً من الإدارة" note={known.decision ? (known.decision.status === "open" ? "أُرسل، وبانتظار الرد" : "وصل رد الإدارة") : undefined} chevron={false} disabled={!can || busy} onPress={go.decide} testID="order-ask-office" />
          <Row icon="share" title="شارك ملخص الطلب" chevron={false} onPress={go.share} testID="order-share" />
        </Rows>
      </> : <LeafButton kind="text" icon="share" label="شارك ملخص الطلب" onPress={go.share} testID="order-share" style={{ marginTop: 12 }} />}
    </View>
  );
}

/** Under the bill, when what he takes is not the bill itself. */
function Owed() {
  const { order: o, known, hide, money } = useStop(), c = useLeaf(), said = take(o, known.reply), live = openStatuses.includes(o.status), got = o.status === "delivered" ? cashDue(o) : 0;
  const value = !live ? (got ? (hide ? HIDDEN : money(got)) : o.status === "delivered" ? "لا شيء" : `لا شيء، ${o.status === "cancelled" ? "الطلب ملغى" : "عاد إلى الإدارة"}`) : said.kind === "cash" ? (hide ? HIDDEN : money(said.due)) : `لا شيء${awaitingPayment(o) ? " الآن" : ""}، ${said.why}`;
  return (
    <View accessible accessibilityLabel={`${live ? "المطلوب منه" : "ما حصّلته"}: ${value}`} style={{ flexDirection: "row-reverse", alignItems: "baseline", justifyContent: "space-between", gap: 16 }}>
      <L color={c.muted}>{o.status === "delivered" ? "ما حصّلته" : "المطلوب منه"}</L>
      <L weight={600} color={got || (live && said.kind === "cash") ? c.text : said.kind === "stop" && live ? c.red : c.info} end style={{ flexShrink: 1 }}>{value}</L>
    </View>
  );
}

/** The one act that comes next. */
function OrderFoot() {
  const { order: o, known, go, readonly, busy, sending } = useStop(), act = actOf(o, known);
  if (!act || (act.key === "receipt" && isShipping(o))) return null;
  if (act.key === "check") return <LeafButton icon={act.icon} label={sending ? "نتحقّق من النتيجة" : act.label} busy={!!sending} onPress={go.check} testID="order-act" />;
  return <LeafButton icon={act.key === "review" ? "user" : act.icon} label={act.key === "review" ? "أنا عند الزبون" : act.label} busy={known.saving} disabled={busy || (readonly && !["customer", "receipt", "stopped", "call"].includes(act.key))} onPress={() => go.act(act)} testID="order-act" />;
}

/** An order that left his hands while he read it: what to do with its bag, and what he may have to give back. */
export function GonePage({ stop, closeRef }: { stop: Stop; closeRef: React.MutableRefObject<(() => void) | null> }) {
  const { order: o, go, hand, money } = stop, to = stop.give?.to;
  return (
    <Sheet edge="leaf" listAnswers title={`الطلب ${o.order_no}`} testID="order-gone" onClose={go.close} closeRef={closeRef}>
      <LeafPage ground tone="off" title={`الطلب ${o.order_no}`} testID="order-gone-page"
        lead={<LeadWho no={o.order_no} name={to ? "صار مع زميلك" : "لم يعد معك"} lines={[o.customer_name, to]} />} foot={<LeafButton icon="motorcycle" label="تابع جولتك" onPress={go.close} testID="order-gone-close" />}>
        <View style={{ gap: 12 }}>
          {to ? <Note icon="bag" tone="good" title={`سلّم الكيس ${o.order_no} إلى ${to}`}>هو من يوصله ويحصّل ثمنه الآن.</Note> : <Note icon="bag" tone="warn" title={`أبقِ الكيس ${o.order_no} معك ولا تسلّمه`}>تعيده إلى الإدارة، أو إلى زميلك إن طلبت منك ذلك.</Note>}
          {!!hand.took && <Note icon="cash" tone="bad" title={`أعد للزبون ${money(hand.took)}`}>كتبت أنه أعطاك هذا المبلغ، ولم يُسجَّل عليك منه شيء.</Note>}
          <L>لم يتغيّر شيء في بقية جولتك.</L>
        </View>
      </LeafPage>
    </Sheet>
  );
}
