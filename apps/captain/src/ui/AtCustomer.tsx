// «عند الزبون»: one step at a time, and its one act always under the thumb. What stops the order stands first, then the bag, then the money,
// and last the hand-over, which is held and not touched. When it is done the page becomes its receipt, and the next customer waits on it.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { useLanding, Chip, DayFlower, Facts, Ground, InPlace, L, LeafButton, LeafIcon, Name, Note, Row, Rows, Section, Squeeze, Stub, leaf, useLeaf, useLetters, useRoom } from "@naturecare/ui";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { objection } from "../domain/customerReply";
import { canChangePayment, canOpenPayment, cashDue, openStatuses, walletPaid, adminPayment } from "../domain/model";
import { tenderOptions } from "../domain/field-stop";
import { orderOfferLine, orderOfferWage } from "../domain/offers";
import { custodyOf, custodySay, payName } from "../domain/order-page";
import { canEditItems, freeItemsLabel } from "../domain/operations";
import { ago, HIDDEN, take, timeOf } from "../domain/stand";
import { cashAnswer, waitsForNet } from "../domain/stop";
import type { Order } from "../domain/types";
import { ChangeNote, Pieces } from "./OrderPage";
import { useStop, type Stop } from "./stop";
import { useShamAccount } from "./useShamAccount";

const STOP = { dispute: ["اعتراض الزبون", "لا تسلّم ولا تحصّل الآن. اتصل بالزبون واتفق معه، ثم سجّل كيف حُلّ."], unknown: ["قال إن الطلب لا يخصّه", "القرار للإدارة وحدها. لا تسلّم ولا تحصّل أي مبلغ."], review: ["الطلب قيد المراجعة", "تراجعه الإدارة. لا تسلّم ولا تحصّل قبل ردها."] } as const;
/** Why nothing is handed over now, and who undoes it. */
export function StopNote({ call }: { call?: boolean }) {
  const { order: o, known, go } = useStop(), r = known.reply, why = r?.review ? "review" : r?.approval === "unknown" ? "unknown" : "dispute", [title, text] = STOP[why];
  return (
    <Note icon="unavailable" tone="bad" testID="order-stopped" title={why === "dispute" && r?.issue ? objection(r) : title}
      action={call && why === "dispute" && !!o.customer_phone && <LeafButton kind="second" size="small" icon="phone" label="اتصل بالزبون" onPress={go.call} />}>{text}</Note>
  );
}

/** The answer was lost on the way: nobody knows yet whether the delivery stands. */
export const UnsureNote = () => <Note icon="replyWait" tone="warn" alert title="النتيجة غير مؤكدة" testID="delivery-unsure">انقطع الردّ بعد الإرسال. قد يكون التسليم سُجّل، فلا تكرّره.</Note>;

/** The body of the customer's side: the notes of the step he is at, what he takes, and what must be in the bag. */
export function CustomerFace({ onCash }: { onCash: () => void }) {
  const stop = useStop(), { order: o, known, gate, bag, go, readonly, hand, now, problem, money } = stop, c = useLeaf(), pieces = o.order_items.reduce((n, item) => n + Number(item.qty || 0), 0), seen = (hand.seen ?? []).filter((key) => o.order_items.some((i) => `${i.id}x${i.qty}` === key)).length, live = openStatuses.includes(o.status);
  const notes: React.ReactNode[] = [], add = (key: string, node: React.ReactNode) => notes.push(<React.Fragment key={key}>{node}</React.Fragment>), at = gate === "short" || gate === "out" || gate === "edit" || gate === "bag" || gate === "late" || gate === "pay" || waitsForNet(gate);
  if (gate === "unsure") add("unsure", <UnsureNote />);
  if (problem) add("problem", <Note icon="info" tone="bad" alert title="لم يُسجَّل شيء" testID="delivery-refused">{problem}</Note>);
  if (gate === "off") add("off", hand.memo
    ? <Note icon="info" tone="bad" title={`علّمت أنك سلّمته، ثم ${o.status === "returned" ? "أُعيد الطلب" : "أُلغي الطلب"}`}>لم يُسجَّل عليك منه شيء. أخبر الإدارة بما حدث.</Note>
    : <Note icon="xc" tone="bad" title={o.status === "returned" ? "هذا الطلب عاد إلى الإدارة" : "هذا الطلب ملغى"}>{`لا تسلّم الكيس ${o.order_no} ولا تحصّل شيئاً.${o.status === "returned" ? "" : " أعد منتجاته إلى حقيبتك، وترجع إلى رصيدك."}`}</Note>);
  if (["off", "stop"].includes(gate) && !!hand.took) add("back", <Note icon="cash" tone="warn" title={`أعد للزبون ${money(hand.took)}`}>كتبت أنه أعطاك هذا المبلغ، ولم يُسجَّل عليك منه شيء.</Note>);
  if (gate === "stop") add("stop", <StopNote call />);
  if (gate === "hold") add("hold", <Note icon="hourglass" tone="warn" title="لا تسلّم بعد">{known.wait?.length ? "منتجات هذا الطلب لم تصل إلى مستودعك." : "مستودعك لا يغطي هذا الطلب."}</Note>);
  if (gate === "start") add("start", <Note icon="info">{known.postpone ? "هذا الطلب مؤجل. استأنفه أولاً ثم سلّمه." : "لم تبدأ توصيل هذا الطلب بعد. ابدأه ثم سلّمه."}</Note>);
  if (gate === "late") add("late", <Note icon="flash" tone="warn" alert title="انتهت مهلة السريع" testID="fast-late">{readonly ? "قد يتغيّر المبلغ، ونعرفه حين يعود الاتصال. لا تحصّل قبلها." : "عادت أجرة التوصيل عادية، وقد يتغيّر المبلغ. لا تحصّل قبل أن يصل."}</Note>);
  if (gate === "edit") add("edit", <ChangeNote />);
  if (gate === "out") add("out", <Note icon="unpack" tone="warn" title={`أخرج ${list(bag.out)} من الكيس ${o.order_no}`}>حُذف من الطلب بعد التجهيز. المبلغ محسوب دون ما حُذف.</Note>);
  if (gate === "short") add("short", <Note icon="bag" tone="warn" title={`ينقص الكيس ${o.order_no}: ${list(bag.items.filter((i) => i.put < i.need).map((i) => ({ name: i.name, qty: i.need - i.put })))}`}>لم تكتمل قطعه عند التجهيز، والزبون ينتظرها كلها.</Note>);
  if (readonly && waitsForNet(gate)) add("net", hand.memo
    ? <Note icon="hourglass" tone="warn" title="سلّمته، ولم يُسجَّل بعد">لا يدخل المبلغ عهدتك حتى تسجّله. نذكّرك فور عودة الاتصال.</Note>
    : <Note icon="unavailable" tone="warn" title="بلا اتصال، فلا يُسجَّل التسليم الآن">{`المبلغ من نسخة ${stop.savedAt ? timeOf(new Date(stop.savedAt).toISOString(), now) : "محفوظة"}، وقد يكون وصل تعديل بعدها. إن سلّمت فعلّمه لنذكّرك بتسجيله.`}</Note>);
  else if (hand.memo && waitsForNet(gate)) add("memo", <Note icon="clock" tone="warn" title="سجّل التسليم الآن">{`علّمت أنك سلّمته ${ago(hand.memo, now)}، وعاد الاتصال.`}</Note>);
  if (gate === "pay") add("pay", <Note icon="wallet" tone="warn" title={adminPayment(o) ? "الزبون يدفع للإدارة" : "لا تسلّم قبل أن يصل المبلغ"}>{adminPayment(o) ? (o.tsa_review ? "حوالته قيد التحقق عند الإدارة." : "أكمل معه خطوات الدفع، ثم سلّم.") : "تأكّد من وصول التحويل إلى حسابك، ثم أكّده هنا."}</Note>);
  return (
    <View testID="customer-face">
      {notes.length > 0 && <View style={{ gap: 12 }}>{notes}</View>}
      {gate === "stop" && <Stopped />}
      {["code", "mine", "lack", "odd", "give"].includes(gate) && <Taking onCash={onCash} first={!notes.length} />}
      {live && at && <>
        <Section first={!notes.length && !(["code", "mine", "lack", "odd", "give"].includes(gate) && take(o, known.reply).kind === "cash" && !stop.hide)} title="يجب أن يكون في الكيس" end={<L size={14} color={c.muted}>{seen ? `طابقت ${seen} من ${o.order_items.length}` : countAr(pieces, PIECES)}</L>} />
        <Ground testID="customer-bag" style={{ paddingVertical: 5 }}><Pieces tick /></Ground>
        <Extras />
        <Rows style={{ marginTop: 14 }}>
          {canOpenPayment(o) || (!known.locked && canChangePayment(o)) ? <Row icon="cash" title={canChangePayment(o) ? "غيّر طريقة الدفع" : "طريقة الدفع"} note={payName(o)} chevron={false} disabled={readonly || !!stop.sending} onPress={() => go.payment(canChangePayment(o) ? "method" : "confirm")} testID="customer-payment" />
            : <Row icon="cash" title="طريقة الدفع" note={`${payName(o)}${o.payment_status === "paid" || walletPaid(o) ? "، ولا تتغيّر بعد الدفع" : ""}`} />}
          <Row icon="flag" title="لم يتم التسليم؟" note="سجّل ما حدث: لم يرد، العنوان مغلق، تأجيل" chevron={false} disabled={readonly || !!stop.sending} onPress={go.result} testID="door-visit" />
        </Rows>
      </>}
    </View>
  );
}
const list = (all: { name: string; qty: number }[]) => all.map((x) => `${x.name}${x.qty > 1 ? ` ×${x.qty}` : ""}`).join("، ");

/** What an offer of the shop leaves in his hands: a gift that goes with it, a fee that is his although the customer does not pay it. */
function Extras() {
  const { order: o } = useStop(), gifts = freeItemsLabel(o), offer = orderOfferLine(o, "ل.س"), wage = orderOfferWage(o, "ل.س");
  if (!gifts && !offer) return null;
  return <View style={{ marginTop: 12, gap: 10 }}>
    {!!gifts && <Note icon="gift" tone="good" title="سلّم الهدايا مع الطلب" testID="confirm-delivery-gifts">{gifts}</Note>}
    {!!offer && <Note icon="tag" title={offer} testID="confirm-delivery-offer">{wage || undefined}</Note>}
  </View>;
}

/** An order that is stopped: what it is worth, what may be changed, and the one he goes on to. */
function Stopped() {
  const { order: o, known, hide, money, go, readonly, next, nextLine } = useStop(), dispute = known.reply?.approval === "dispute" && !known.reply.review, asked = known.decision ? (known.decision.status === "open" ? "أُرسل، وبانتظار الرد" : "وصل رد الإدارة") : "";
  return <>
    <Ground style={{ marginTop: 12, paddingHorizontal: 18, paddingVertical: 9 }}><Facts items={[{ label: "قيمة الفاتورة", value: hide ? HIDDEN : money(Number(o.total)) }, { label: "تستلم منه الآن", value: "لا شيء", words: true }, !dispute && { label: "طلب القرار", value: asked || "لم يُرسل بعد", words: true }]} /></Ground>
    {dispute && <><Section title="إن احتجتما إلى تغيير" /><Rows>
      {known.reply?.can_correct && known.reply.issue !== "items" && <Row icon="tag" title={o.order_source === "marketer_app" ? "اطلب تخفيض الإجمالي" : "اطلب تعديل الإجمالي"} note="يبقى المبلغ كما هو حتى توافق الإدارة" chevron={false} disabled={readonly} onPress={() => go.price("request")} />}
      {canEditItems(o) && !known.locked && <Row icon="edit" title="عدّل المنتجات" chevron={false} disabled={readonly} onPress={go.edit} />}
      <Row icon="msg" title="اطلب قراراً من الإدارة" note={asked || "إن لم تتفقا"} chevron={false} disabled={readonly} onPress={go.decide} />
    </Rows></>}
    {next && <><Section title="تابع جولتك" />{nextLine(next)}</>}
  </>;
}

/** What the customer gave him. An amount below the bill stays an amount below the bill. */
function Taking({ onCash, first }: { onCash: () => void; first?: boolean }) {
  const { order: o, known, hand, onHand, hide, sending, money } = useStop(), c = useLeaf(), said = take(o, known.reply), locked = !!sending;
  if (said.kind !== "cash") return null;
  if (said.sham) return <Transfer first={first} />;
  if (hide) return null;
  const cash = cashAnswer(said.due, hand), choices = tenderOptions(said.due), other = cash.typed && !choices.includes(cash.got), pick = (took: number) => { if (!locked) onHand({ took: took === hand.took ? undefined : took, odd: undefined }); };
  return (
    <View testID="customer-cash">
      <Section first={first} title="كم أعطاك الزبون؟" />
      <View accessibilityRole="radiogroup" accessibilityLabel="المبلغ الذي أعطاه الزبون" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }}>
        {choices.map((n, i) => <Chip key={n} role="radio" label={i ? plain(n) : "المبلغ نفسه"} name={i ? money(n) : `المبلغ نفسه، ${money(n)}`} on={hand.took === n} disabled={locked && hand.took !== n} onPress={() => pick(n)} testID={"cash-" + i} tight />)}
        <Chip role="button" label={other ? plain(cash.got) : "غيره"} name={other ? `كتبت ${money(cash.got)}، غيّره` : "مبلغ آخر"} on={other} disabled={locked} onPress={onCash} testID="cash-other" tight />
      </View>
      <View accessibilityLiveRegion="polite" accessibilityRole="summary" testID="cash-answer" style={{ flexDirection: "row-reverse", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", columnGap: 12, minHeight: 34, paddingTop: 12, paddingHorizontal: 2 }}>
        {!cash.typed ? <L size={14} color={c.muted}>إن أعطاك مبلغاً آخر فاختره، ويظهر الباقي.</L>
          : cash.miss ? <><L color={c.red}>ناقص عن المطلوب</L><L size={20} weight={800} color={c.red} numberOfLines={1} style={{ flexShrink: 0 }}>{money(cash.miss)}</L></>
            : cash.back ? <><L>أعد للزبون</L><L size={20} weight={800} numberOfLines={1} style={{ flexShrink: 0 }}>{money(cash.back)}</L></> : <><L>المبلغ مطابق</L><L weight={700} color={c.green}>لا باقي</L></>}
      </View>
    </View>
  );
}
const plain = (n: number) => n.toLocaleString("en-US");

/** A transfer to his own account: whose it is, and that he saw it there. */
function Transfer({ first }: { first?: boolean }) {
  const { order: o, known, hand, onHand, hide, sending, go, money } = useStop(), { account, waiting } = useShamAccount(), narrow = useRoom().width <= 345, due = take(o, known.reply).due, before = hand.saw ?? 0, on = before === due, gap = before && !on ? due - before : 0;
  const says = gap > 0 ? `وصل الباقي${hide ? "" : ` ${money(gap)}`} أيضاً` : gap < 0 ? `أعدت له${hide ? " الزائد" : ` ${money(-gap)}`} من حسابي` : hide ? "رأيت مبلغه كاملاً في حسابي" : `رأيت ${money(due)} في حسابي`;
  return (
    <View testID="customer-sham">
      <Section first={first} title="هل وصل المبلغ؟" />
      <Rows ground>
        {account ? <Row icon="walletin" title={narrow ? "حسابك أنت" : `حسابك أنت: ${account.code}`} note={[narrow && account.code, account.account_name && `باسم ${account.account_name}`].filter(Boolean).join("\n") || undefined} chevron={false} onPress={() => go.copy(account.code, "رمز حسابك")} label={`حسابك أنت، ${account.code}. انسخ رمزه`} testID="captain-shamcash-code" />
          : !waiting && <Row icon="unavailable" tone="warn" title="لا رمز شام كاش لحسابك" note="تضيفه الإدارة من ملفك. حتى ذلك الوقت حصّل نقداً أو حوّل الدفع إلى الإدارة." />}
        <Row title={says} note={gap ? (hide ? "تغيّر المطلوب بعد أن رأيته في حسابك" : `رأيت قبلها ${plain(before)}، والمطلوب الآن ${plain(due)}`) : "افتح شام كاش وتأكّد قبل أن تسلّم"} mark="check" on={on} disabled={!!sending} onPress={() => onHand({ saw: on ? undefined : due })} testID="sham-seen" />
      </Rows>
    </View>
  );
}

/** The one act of the step, in reach of the thumb. */
/** At his foot stands one button: another one that follows it takes over its body. */
export const oneButton = ({ gate, readonly, hand, twin }: Stop) => !["done", "short", "odd", "lack"].includes(gate) && !(gate === "bag" && twin) && !(hand.memo && (gate === "off" || (readonly && waitsForNet(gate))));
export function CustomerFoot({ onCash }: { onCash: () => void }) {
  const stop = useStop(), { gate, readonly, hand, sending } = stop;
  const id = sending ? "sending" : readonly && waitsForNet(gate) ? `net${hand.memo ? "-memo" : ""}` : gate;
  // The three that end in a delivery are one button that only changes its words, so a finger that is on its way to it finds it there.
  return <InPlace id={["sending", "give"].includes(id) ? "give" : id} rise={8} atFoot button={oneButton(stop)}><Foot onCash={onCash} /></InPlace>;
}
function Two({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  const c = useLeaf();
  return <View style={{ gap: 2 }}><L weight={700}>{title}</L>{!!text && <L size={14} color={c.muted}>{text}</L>}<View style={{ flexDirection: "row-reverse", gap: 10, marginTop: 8 }}>{children}</View></View>;
}
const half = { flex: 1 } as const;
function Foot({ onCash }: { onCash: () => void }) {
  const stop = useStop(), { order: o, gate, known, go, hand, onHand, readonly, busy, sending, bag, money, next, hide, twin } = stop, said = take(o, known.reply), cash = cashAnswer(said.sham ? 0 : said.due, hand), pieces = (n: number, one: string, more: string) => (n === 1 ? one : more);
  // Two answers side by side on a narrow phone: words before icons.
  const slim = useRoom().width <= 345 ? { letters: 15 } : undefined;
  if (gate === "done") return next ? <><LeafButton kind="text" label="عد إلى مكاني في القائمة" onPress={go.close} testID="receipt-back" /><LeafButton icon="bag" label={`التالي: الكيس ${next.order_no}`} onPress={() => go.open(next)} testID="receipt-next" /></>
    : <LeafButton icon="wallet" label="إلى إغلاق الجولة" onPress={go.closing} testID="receipt-close" />;
  if (sending) return stop.hold;
  if (gate === "unsure") return <LeafButton icon="refresh" label="تحقّق من النتيجة" disabled={readonly} onPress={go.check} testID="delivery-check" />;
  if (gate === "off") return hand.memo ? <><LeafButton kind="text" label="لم أسلّمه، ألغِ التذكير" onPress={() => onHand({ memo: undefined })} /><LeafButton icon="msg" label="أخبر الإدارة" disabled={readonly} onPress={go.decide} /></> : <LeafButton kind="second" label="عد إلى جولتك" onPress={go.close} />;
  if (gate === "stop") {
    const r = known.reply, settle = r?.approval === "dispute" && !r.review && r.can_settle !== false;
    return settle ? <LeafButton icon="check" label="سجّل كيف حُلّ الاعتراض" disabled={readonly} onPress={() => go.reply("settle")} testID="order-settle" />
      : <LeafButton icon="msg" kind={known.decision ? "second" : "main"} label={known.decision ? "تابع طلب القرار" : "اطلب قراراً من الإدارة"} disabled={readonly} onPress={go.decide} testID="order-decide" />;
  }
  if (gate === "hold") return <LeafButton icon="hourglass" label="اعرض ما ينقص" onPress={known.wait?.length ? go.sources : go.stock} />;
  if (gate === "start") return <LeafButton icon="motorcycle" label={known.postpone ? "استأنف التوصيل الآن" : o.status === "assigned" ? "ابدأ التوصيل" : "أعد المحاولة"} busy={known.saving} disabled={readonly || busy} onPress={() => go.act({ key: known.postpone ? "resume" : "start", label: "", icon: "" })} testID="door-primary" />;
  if (gate === "bag" && twin) return <View testID="which-bag"><L weight={700} style={{ marginBottom: 8 }}>أي كيس في يدك؟</L><View style={{ flexDirection: "row-reverse", gap: 10 }}>{[o, twin].sort((a, b) => a.order_no - b.order_no).map((x) => <BagTag key={x.id} order={x} onPress={() => (x.id === o.id ? onHand({ bag: true }) : go.open(x, "customer"))} />)}</View></View>;
  if (gate === "late") return <LeafButton icon="refresh" label={stop.settling ? "نحدّث المبلغ" : "حدّث المبلغ قبل التحصيل"} busy={stop.settling} disabled={readonly} onPress={go.settle} testID="fast-refresh" />;
  if (gate === "edit") return <LeafButton icon="check" label={bag.out.length ? `اطّلعت وأخرجت ${pieces(bag.out.reduce((n, x) => n + x.qty, 0), "القطعة", "القطع")}` : "اطّلعت على التعديل"} disabled={readonly || busy} testID="order-seen"
    onPress={() => void go.read().then(() => { if (bag.out.length) go.takeOut(); }).catch(() => {})} />;
  if (gate === "out") return <LeafButton icon="check" label={`${pieces(bag.out.reduce((n, x) => n + x.qty, 0), "أخرجت القطعة", "أخرجت القطع")} من الكيس ${o.order_no}`} disabled={busy} onPress={go.takeOut} testID="bag-out" />;
  if (gate === "short") { const n = bag.all - bag.have; return <Two title={`هل ${pieces(n, "القطعة الناقصة", "القطع الناقصة")} معك الآن؟`}><LeafButton kind="second" size="medium" label={pieces(n, "وضعتها في الكيس", "وضعتها كلها")} disabled={busy} onPress={go.fill} style={half} testID="bag-full" /><LeafButton kind="second" size="medium" label={known.decision ? "تابع طلب القرار" : "ليست معي"} onPress={go.decide} style={half} testID="bag-missing" /></Two>; }
  if (gate === "pay") return <LeafButton icon={adminPayment(o) ? "shield" : "walletin"} label={adminPayment(o) ? "تابع دفع الزبون للإدارة" : "تابع التحويل إلى حسابك"} disabled={readonly} onPress={() => go.payment("confirm")} testID="door-payment" />;
  if (readonly) return hand.memo ? <><LeafButton kind="text" label="لم أسلّمه، ألغِ التذكير" onPress={() => onHand({ memo: undefined })} testID="memo-off" />{next ? <LeafButton icon="bag" label={`التالي: الكيس ${next.order_no}`} onPress={() => go.open(next)} /> : <LeafButton kind="second" label="عد إلى مكاني في القائمة" onPress={go.close} />}</>
    : <LeafButton icon="hourglass" label="سلّمته، ذكّرني بتسجيله" onPress={() => onHand({ memo: new Date().toISOString() })} testID="memo-on" />;
  if (gate === "code") return <LeafButton icon={known.reply?.door ? "lock" : "msg"} label={known.reply?.door ? "أدخل رمز الاستلام" : "وصلت، أرسل له الرمز"} disabled={busy} onPress={go.code} testID="order-code" />;
  if (gate === "mine") { const gap = hand.saw ? said.due - hand.saw : 0; return <LeafButton kind="second" soft label={hide ? "بعد أن تتأكد من المبلغ تسلّم" : gap > 0 ? `بعد أن ترى الباقي ${plain(gap)} في حسابك تسلّم` : gap < 0 ? `بعد أن تعيد له ${plain(-gap)} تسلّم` : `بعد أن ترى ${plain(said.due)} في حسابك تسلّم`} hint="علّم أنك رأيت المبلغ أولاً" onPress={() => {}} testID="sham-first" />; }
  if (gate === "odd") return <Two title={`هل أعطاك ${money(cash.got)} فعلاً؟`} text={`المطلوب ${money(said.due)}، والباقي ${money(cash.back)}.`}><LeafButton size="medium" label="صحّح المبلغ" onPress={onCash} style={half} testID="cash-fix" /><LeafButton kind="second" size="medium" label="نعم، وسأعيد الباقي" onPress={() => onHand({ odd: cash.got })} style={half} testID="cash-sure" /></Two>;
  if (gate === "lack") return <Two title={`ينقص ${money(cash.miss)}. لا يُسجَّل التسليم بمبلغ ناقص.`}><LeafButton size="medium" icon={slim ? undefined : "check"} label="أكمل لي المبلغ" {...slim} onPress={() => onHand({ took: said.due })} style={half} testID="cash-full" /><LeafButton kind="second" size="medium" label="لم يكمله" onPress={go.result} style={half} testID="cash-short" /></Two>;
  return stop.hold;
}

/** One of two bags that are easily taken for each other. */
function BagTag({ order, onPress }: { order: Order; onPress: () => void }) {
  const { names } = useStop(), c = useLeaf(), narrow = useRoom().width <= 345;
  return (
    <Squeeze accessibilityRole="button" accessibilityLabel={`الكيس ${order.order_no}، ${order.customer_name}`} onPress={onPress} style={half} testID={`which-${order.order_no}`} face={[{ flexGrow: 1, flexDirection: "row-reverse", alignItems: "center", gap: narrow ? 6 : 10, minHeight: 66, paddingHorizontal: narrow ? 6 : 10, paddingVertical: 8, backgroundColor: c.tint }, leaf("body")]}>
      <Stub no={order.order_no} tone="now" dense /><View style={{ flex: 1, minWidth: 0 }}><Name parts={names(order)} size={narrow ? 13.5 : 15} weight={700} lines={2} /></View>
    </Squeeze>
  );
}

/** It is done. What entered his custody and what is his, and the customer who comes next. */
export function DoneFace() {
  const { order: o, done, count, hide, money, now, next, nextLine, go, known } = useStop(), c = useLeaf(), { width, height } = useRoom(), letters = useLetters(), [early, setOpen] = useState(done ? count.done - 1 : count.done), landing = useLanding(), falls = landing?.waits ?? false, fell = (landing?.petal ?? -1) >= 0, open = falls ? count.done - 1 : fell ? count.done : early;
  // Its leaf falls into the flower of the day, or opens there when nothing falls: it has one more.
  useEffect(() => { if (!done || falls || fell) return; const t = setTimeout(() => setOpen(count.done), 260); return () => clearTimeout(t); }, [done, falls, fell, count.done]);
  const got = cashDue(o) || (o.payment_method === "shamcash_prepaid" ? Number(o.total) : 0), amount = (n: number) => (hide ? HIDDEN : money(n)), change = done?.change ?? custodyOf(o, o.owed_amount == null ? undefined : Number(o.owed_amount)), all = Math.max(count.all, count.done), whole = count.done >= all && all > 0;
  const how = o.payment_method === "shamcash_cod" ? "بشام كاش" : o.payment_method === "shamcash_prepaid" ? "دفعها مسبقاً إلى حسابك" : "نقداً", at = o.delivered_at ?? done?.at, lit = all ? Math.round((Math.max(0, open) / all) * 24) : 24, near = next && sameDoor(next, o), wage = orderOfferWage(o, "ل.س"), size = Math.min(190, width * 0.48, height * 0.24);
  return (
    <View testID="delivery-done">
      <View accessibilityLiveRegion="polite" style={{ alignItems: "center", paddingTop: 10 }}>
        <View ref={(node) => landing?.flower(node, whole ? 23 : Math.max(0, Math.round((count.done / Math.max(1, all)) * 24) - 1))} collapsable={false}><DayFlower lit={lit} size={size} landed={landing?.petal} /></View>
        <L accessibilityRole="header" size={Math.min(26, (width * 0.078) / letters)} weight={800} center style={{ marginTop: 6, lineHeight: undefined }}>{`سُلّم الطلب ${o.order_no}`}</L>
        <L center style={{ marginTop: 4 }}>{got ? <><L weight={700}>{amount(got)}</L>{` ${how}، `}</> : `${payName(o)}، `}{at ? timeOf(at, now) : ""}</L>
        {count.all > 1 && <L size={14} center color={c.muted}>{whole ? "تفتّحت زهرة يومك كاملة" : `${countAr(count.done, ORDERS)} من ${all} في جولتك`}</L>}
      </View>
      {!!done?.won && <Note icon="flash" tone="good" title={`سلّمته قبل موعده ${inMinutes(done.won.minutes)}`} testID="fast-won" style={{ marginTop: 16 }}>{hide || !done.won.extra ? "زادت أجرتك عن المعتاد" : `زادت أجرتك ${money(done.won.extra)}، فصارت ${money(done.won.fee)}`}</Note>}
      <Ground testID="delivery-custody" style={{ marginTop: 16, paddingHorizontal: 18, paddingVertical: 14, gap: 6 }}>
        {done && done.was != null ? <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
          <Side label="عهدتك كانت" value={hide ? HIDDEN : plain(done.was)} /><LeafIcon name="leftArrow" size={20} color={c.muted} /><Side label="صارت" value={hide ? HIDDEN : plain(done.was + change)} color={c.green} />
        </View> : <L weight={700} center>{change > 0 ? `دخل عهدتك ${amount(change)}` : "لم يدخل عهدتك شيء"}</L>}
        <L size={14} center color={c.muted}>{custodySay(o, change, amount)}</L>
        {!!wage && <L size={14} center color={c.muted} testID="receipt-order-offer">{wage}</L>}
      </Ground>
      {next ? <><Section title={near ? "الزبون التالي في البناء نفسه" : "الزبون التالي"} />{nextLine(next)}</> : count.all > 0 && <Note icon="checkc" tone="good" title="انتهت طلبات الجولة" style={{ marginTop: 16 }}>بقي أن تعدّ النقد وتغلق جولتك.</Note>}
      <Rows style={{ marginTop: 16 }}>
        <Row icon="receipt" title="شارك الإيصال" note={`فاتورة ${amount(Number(o.total))}`} chevron={false} onPress={go.share} testID="receipt-share" />
        <Row icon="flag" title="سجّلته بالخطأ؟" note={known.decision ? "أُرسل طلبك إلى الإدارة" : "لا تراجع من الهاتف. اطلب التصحيح من الإدارة"} chevron={false} onPress={go.decide} testID="receipt-wrong" />
      </Rows>
    </View>
  );
}
const inMinutes = (n: number) => (n === 1 ? "بدقيقة" : n === 2 ? "بدقيقتين" : `بـ ${n} ${n < 11 ? "دقائق" : "دقيقة"}`);
const sameDoor = (a: Order, b: Order) => !!a.door_address?.building && a.area_id === b.area_id && a.door_address.building === b.door_address?.building && (a.door_address.street ?? "") === (b.door_address?.street ?? "");
function Side({ label, value, color }: { label: string; value: string; color?: string }) {
  const c = useLeaf();
  return <View style={{ flex: 1, alignItems: "center" }}><L size={13} color={c.muted}>{label}</L><L size={20} weight={800} color={color} numberOfLines={1} adjustsFontSizeToFit>{value}</L></View>;
}
