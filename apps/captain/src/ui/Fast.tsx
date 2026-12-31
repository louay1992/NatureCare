// The fast delivery, from its line on the round's page to the offer he answers. One place on the page, always the same height: whether he takes
// offers, the offer that waits for his answer, or the fast order that is his now, with the time that is left.
import React, { useEffect, useEffectEvent, useState } from "react";
import { View } from "react-native";
import { Bill, BillTotal, Chip, Cut, L, LeafButton, LeafCard, LeafDial, LeafPage, LeadMoney, LeadTitle, LeadWho, LeafScreen, Mark, Note, Row, Rows, Section, Squeeze, Waiting, gutter, leaf, useDew, useLeaf, useLetters, useRoom, widthOf, useThumbRow, evenShare } from "@naturecare/ui";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { canAnswer, cardWords, deadlineOf, fastPay, leftOf, pressure, timer, type FastJob, type Piece } from "../domain/fast";
import { clock } from "../domain/operations34";
import { entry } from "../domain/ring";
import type { Order } from "../domain/types";
import { ring, useRingReady } from "../services/ring";
import { Sheet } from "./Sheet";
import type { FastDeliveries } from "./useExpress";

const say = (parts: string[], and = " و") => parts.join(and);
const MIN = { one: "دقيقة", two: "دقيقتان", few: "دقائق", many: "دقيقة" };
/** One clock for whoever shows a time that runs: it beats once a second, only while something runs. */
function useLeft(at: string | undefined, offset: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!at) return;
    const beat = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(beat);
  }, [at]);
  return at ? leftOf(at, now, offset) : 0;
}
/** All of the time he had, to draw what is left of it. */
const spanOf = (job: FastJob) => (job.phase === "accepted" ? Math.max(60, ((Date.parse(job.due) - Date.parse(job.start)) / 1000) * 0.5) : job.phase === "moving" ? Math.max(60, (job.travel ?? 60) * 60) : 300);

export function FastDial({ job, offset, size }: { job: FastJob; offset: number; size?: number }) {
  const end = deadlineOf(job), left = useLeft(end?.at, offset);
  if (!end) return null;
  const minutes = Math.ceil(left / 60), big = (size ?? 0) > 80;
  return <LeafDial size={size} value={left / spanOf(job)} tone={pressure(job, left) === "bad" ? "bad" : undefined} figure={big ? timer(left) : left < 60 ? String(left) : String(minutes)} word={big ? "لتقبله" : left < 60 ? "ثانية" : minutes > 2 && minutes < 11 ? "دقائق" : "دقيقة"}
    label={`${end.word} خلال ${minutes ? countAr(minutes, MIN) : "أقل من دقيقة"}`} />;
}

/** On the leaf of its order: until when, and what it pays. */
export function FastStrip({ job, offset, money, hidden }: { job: FastJob; offset: number; money: (n: number) => string; hidden: boolean }) {
  const dew = useDew(), end = deadlineOf(job), left = useLeft(end?.at, offset);
  if (!end || job.phase === "offered") return null;
  return (
    <View testID="fast-strip" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 13, paddingTop: 12 }}>
      <FastDial job={job} offset={offset} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <L size={17} weight={700} color="#FFFFFF">{left ? `${end.word} قبل ${clock(end.at)}` : `فات موعده ${clock(end.at)}`}</L>
        <L size={14} color={dew.soft}>{left ? fastPay(job, money, hidden) : "تعود أجرتك عادية"}</L>
      </View>
    </View>
  );
}

/** The one place of the fast delivery on the round's page. */
export function FastSlot({ fast, onStopped, orders, offline, hidden, money, leadId, quiet, onSettings, onOffer, onOrder, onCustomer, onStart }: {
  fast: FastDeliveries; onStopped: (was: Shift) => void; orders: Order[]; offline: boolean; hidden: boolean; money: (n: number) => string; /** The order that stands on the leaf already says its own time there. */ leadId?: string;
  /** Closing his round: nothing is said while he takes no offers. */ quiet?: boolean; onSettings: () => void; onOffer: (job: FastJob) => void; onOrder: (order: Order) => void; onCustomer: (order: Order) => void; onStart: (order: Order) => void;
}) {
  const offer = fast.offers[0], mine = fast.jobs.filter((job) => (job.phase === "accepted" || job.phase === "moving" || job.phase === "review") && orders.some((o) => o.id === job.id)).sort((a, b) => Date.parse(deadlineOf(a)?.at ?? a.due) - Date.parse(deadlineOf(b)?.at ?? b.due));
  const live = mine.find((job) => job.phase !== "review" && job.id !== leadId), stuck = mine.find((job) => job.phase === "review"), order = (job?: FastJob) => orders.find((o) => o.id === job?.id);
  if (offer) return <FastCard job={offer} offset={fast.offset} money={money} hidden={hidden} onPress={() => onOffer(offer)} more={fast.offers.length - 1} />;
  if (live) { const o = order(live)!; return <FastCard job={live} order={o} offset={fast.offset} money={money} hidden={hidden} onPress={() => onOrder(o)} act={live.phase === "accepted" ? { label: "انطلق", go: () => onStart(o) } : { label: "إلى الزبون", go: () => onCustomer(o) }} />; }
  if (stuck) return <Slot><Row testID="fast-review" icon="hourglass" tone="warn" title={`الطلب ${stuck.number} عند الإدارة`} note="انتظر قرارها قبل أن تنطلق به" onPress={() => onOrder(order(stuck)!)} chevron={false} style={{ flex: 1 }} /></Slot>;
  if (quiet && !fast.ready) return null;
  return <Reception fast={fast} onStopped={onStopped} offline={offline} onSettings={onSettings} />;
}
/** Its place on the page: the switch, an offer and a fast order stand in it one after the other, and nothing under them moves. */
const PLACE = { marginTop: -6, marginBottom: 8 };
function Slot({ children }: { children: React.ReactNode }) {
  return <View testID="express-captain" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 4, minHeight: 62, ...PLACE }}>{children}</View>;
}
export type Shift = { areas: string[]; minutes: number };
/** No new offers from now on; what he had chosen goes with the news, so that one press brings it back. */
async function stopNew(fast: FastDeliveries, said: (was: Shift) => void) {
  const shift = fast.snapshot?.shift, was = { areas: shift?.areas ?? [], minutes: shift ? Math.max(0, Math.round((Date.parse(shift.until_at) - Date.now() - fast.offset) / 60_000)) : 0 }, ok = await fast.run("shift", { areas: [], minutes: 1 });
  if (ok) said(was);
  return ok;
}
/** The switch turns new offers off at once; to turn them on he says where and for how long. */
function Reception({ fast, onStopped, offline, onSettings }: { fast: FastDeliveries; onStopped: (was: Shift) => void; offline: boolean; onSettings: () => void }) {
  const c = useLeaf(), { ready: phone } = useRingReady(), shift = fast.snapshot?.shift, names = (fast.snapshot?.areas ?? []).filter((a) => shift?.areas.includes(a.id)).map((a) => a.name), on = fast.ready;
  const where = names.length > 2 ? `${names.length} مناطق` : names.length === 2 && names.join("").length > 14 ? "منطقتان" : say(names);
  const [must, more = ""] = fast.disabled || offline ? [on || shift?.areas.length ? "لا عروض بلا اتصال" : "يلزم اتصال"] : !fast.snapshot ? [fast.error ? "تعذّر التحديث" : "نتحقّق منه"] : !on ? ["متوقف", "، ولا تصلك عروض"] : phone && entry(phone).state === "stop" ? ["هاتفك لن يرن"] : [where, `، ${untilWord(shift!.until_at)}`];
  return (
    <Slot>
      <Row testID="express-settings" icon="flash" title="التوصيل السريع" tone={on ? undefined : "plain"} label={`التوصيل السريع، ${must + more}. المناطق والمدة`} onPress={onSettings} chevron={false} style={{ flex: 1 }}><Cut size={13} color={c.muted} must={must} more={more} /></Row>
      <Squeeze testID="fast-switch" accessibilityRole="switch" accessibilityLabel="استقبال العروض السريعة" accessibilityState={{ checked: on, busy: fast.busy === "shift", disabled: fast.disabled || !fast.snapshot }} aria-checked={on} disabled={fast.disabled || !fast.snapshot || !!fast.busy}
        onPress={() => (on ? stopNew(fast, onStopped) : onSettings())} face={[{ width: 64, height: 56, alignItems: "center", justifyContent: "center" }]}>
        <Mark kind="switch" on={on} />
      </Squeeze>
    </Slot>
  );
}
const untilWord = (at: string) => (/^(12:00|11:59)/.test(clock(at)) ? "لآخر اليوم" : `حتى ${clock(at)}`);

/** An offer, or a fast order of his, cut from the green leaf: it takes the place of the switch while its time runs. */
function FastCard({ job, order, offset, money, hidden, onPress, act, more = 0 }: { job: FastJob; order?: Order; offset: number; money: (n: number) => string; hidden: boolean; onPress: () => void; act?: { label: string; go: () => void }; /** Others behind it. */ more?: number }) {
  const c = useLeaf(), dew = useDew(), left = useLeft(deadlineOf(job)?.at, offset), offered = job.phase === "offered", { title, note } = cardWords(job, left, { hidden, others: more, name: order?.customer_name });
  const whole = ({ must, more = "", before }: Piece) => (before ? more + must : must + more), letters = useLetters(), { width } = useRoom(), low = width <= 374, air = width <= 345 ? 9 : low ? 12 : 16, press = offered ? "راجعه" : act?.label;
  // The hour and the fee stand whole at every size: where the button would take their place it steps aside, and the card itself is pressed.
  const beside = width - gutter(width) * 2 - (low ? 93 : 100) - air * 2 - widthOf(press ?? "") * 15 * letters >= Math.max(widthOf(title.must) * 19, offered ? widthOf(note.must) * 14 : 0) * letters;
  return (
    <View style={PLACE}>
      <LeafCard testID={offered ? "fast-offer" : "fast-order"} size="body" style={{ paddingTop: 0, paddingBottom: 0, paddingHorizontal: 0 }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: low ? 8 : 10, minHeight: 62, paddingHorizontal: low ? 8 : 9 }}>
          <Squeeze testID={(offered ? "fast-offer-" : "fast-order-") + job.number} accessibilityRole="button" accessibilityLabel={`${whole(title)}، ${whole(note)}`} onPress={onPress} style={{ flex: 1 }} face={{ flexDirection: "row-reverse", alignItems: "center", gap: low ? 9 : 12, minHeight: 62 }}>
            <View style={[{ minWidth: low ? 54 : 60, height: 44, paddingHorizontal: low ? 6 : 8, alignItems: "center", justifyContent: "center" }, dew.well, leaf("tile")]}>
              <L selectable={false} allowFontScaling={false} weight={800} color={pressure(job, left) === "bad" ? c.gold : "#FFFFFF"} style={{ fontSize: offered ? 20 : 18, lineHeight: 26, writingDirection: "ltr" }}>{offered ? timer(left) : String(job.number)}</L>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Cut selectable={false} size={16} weight={700} color="#FFFFFF" {...title} />
              <Cut selectable={false} size={14} color={dew.soft} {...note} />
            </View>
          </Squeeze>
          {beside && !!press && <LeafButton kind="ivory" size="small" air={air} label={press} onPress={offered ? onPress : act!.go} testID={offered ? undefined : "fast-act"} />}
        </View>
      </LeafCard>
    </View>
  );
}

const LONG: [string, string][] = [["60", "ساعة"], ["120", "ساعتان"], ["240", "4 ساعات"], ["1440", "لآخر اليوم"]];
/** Where and for how long he takes new offers. What he carries is not touched by it. */
export function FastSheet({ fast, onStopped, hidden, money, onRing, onClose }: { fast: FastDeliveries; onStopped: (was: Shift) => void; hidden: boolean; money: (n: number) => string; onRing: () => void; onClose: () => void }) {
  const { snapshot, ready: on, busy } = fast, shift = snapshot?.shift, areas = snapshot?.areas ?? [], { ready: phone } = useRingReady(), way = phone && entry(phone), { offset } = fast;
  const [picked, setPicked] = useState<string[]>(), [minutes, setMinutes] = useState<string>(), [opened] = useState(() => Date.now());
  const chosen = picked ?? shift?.areas ?? [], long = minutes ?? "120", changed = !!picked || !!minutes, saving = busy === "shift";
  const ends = clock(new Date(opened + offset + Number(long) * 60_000).toISOString());
  const save = async (data: Record<string, unknown>) => { if (await fast.run("shift", data)) onClose(); };
  return (
    <Sheet testID="rapid-settings" title="التوصيل السريع" detail={on ? `يعمل، ويتوقف وحده ${untilWord(shift!.until_at).replace(/^حتى /, "الساعة ")}` : "متوقف، ولا تصلك عروض"} onClose={onClose} closeDisabled={saving}
      footer={!snapshot || fast.disabled ? <LeafButton kind="second" label="أغلق" onPress={onClose} /> : (
        <View style={{ gap: 10 }}>
          {(!on || changed) && <LeafButton testID="shift-save" icon="flash" label={on ? "احفظ المناطق والمدة" : "ابدأ استقبال العروض"} busy={saving && !!chosen.length} soft={!chosen.length} hint={chosen.length ? undefined : "اختر منطقة واحدة على الأقل"} disabled={!chosen.length} onPress={() => void save({ areas: chosen, minutes: Number(long) })} />}
          {on && <LeafButton testID="shift-stop" kind="second" label="أوقف العروض الجديدة" busy={saving && !changed} disabled={saving} onPress={() => void stopNew(fast, onStopped).then((ok) => { if (ok) onClose(); })} />}
        </View>
      )}>
      <View style={{ gap: 4 }}>
        {!!fast.error && <Note icon="info" tone="bad" alert action={<LeafButton size="small" kind="second" label="أعد المحاولة" onPress={() => void fast.run()} />}>{fast.error}</Note>}
        {fast.disabled ? <Note icon="unavailable" tone="warn" title="لا اتصال الآن">تعود المناطق والمدة عند عودة الاتصال.</Note> : !snapshot ? !fast.error && <L>نتحقّق من إعداداتك…</L> : <>
          {snapshot.earned > 0 && <Note icon="flash" tone="good" title={hidden ? "زادت أجرتك اليوم بالتوصيل السريع" : `زادت أجرتك اليوم ${money(snapshot.earned)}`}>من الطلبات التي وصلت قبل موعدها.</Note>}
          {!on && <L style={{ marginBottom: 4 }}>طلب عاجل بأجرة أعلى. تقبل كل عرض أو تعتذر عنه، ولا يبدأ شيء وحده.</L>}
          {areas.length ? <>
            <Section title="المناطق" first end={<LeafButton kind="text" size="small" label={chosen.length === areas.length ? "ألغِ التحديد" : "كل مناطقي"} disabled={saving} onPress={() => setPicked(chosen.length === areas.length ? [] : areas.map((a) => a.id))} />} />
            <View accessibilityLabel="المناطق" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>{areas.map((a) => { const yes = chosen.includes(a.id); return <Chip key={a.id} role="checkbox" testID={"shift-area-" + a.id} label={a.name} on={yes} disabled={saving} onPress={() => setPicked(yes ? chosen.filter((id) => id !== a.id) : [...chosen, a.id])} />; })}</View>
            {!chosen.length && <L size={14} style={{ marginTop: 6 }}>اختر منطقة واحدة على الأقل.</L>}
            <Section title="المدة" />
            <View accessibilityRole="radiogroup" accessibilityLabel="المدة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>{LONG.map(([key, label]) => <Chip key={key} role="radio" testID={"shift-for-" + key} label={label} on={on && !minutes ? false : long === key} disabled={saving} onPress={() => setMinutes(key)} />)}</View>
            <L size={14} style={{ marginTop: 8, opacity: 0.75 }}>{on && !changed ? "" : long === "1440" ? "يتوقف وحده عند منتصف الليل. " : `يتوقف وحده ${ends}. `}طلباتك الحالية لا تتأثر.</L>
          </> : <Note icon="pin" title="لا مناطق متاحة حالياً">تظهر هنا حين تفتح الإدارة منطقة للتوصيل السريع.</Note>}
          {way && <View style={{ marginTop: 14 }}><Row testID="ring-entry" icon={way.state === "stop" ? "unavailable" : "bell"} tone={way.state === "stop" ? "bad" : way.state === "warn" ? "warn" : undefined} title={way.title} note={way.detail} onPress={onRing} /></View>}
        </>}
      </View>
    </Sheet>
  );
}

/** One offer: where, how much, how long, and the three times it hangs on. */
export function FastOffer({ fast, id, order, near, hidden, money, onOrder, onSay, onClose }: {
  fast: FastDeliveries; id: string; /** It is his already. */ order?: Order; /** Orders he carries to the same area. */ near: Order[]; hidden: boolean; money: (n: number) => string; onOrder: (order: Order) => void; onSay: (text: string) => void; onClose: () => void;
}) {
  const [said, setSaid] = useState(false), openIt = useEffectEvent((o: Order) => onOrder(o));
  // What he has just accepted is his: the offer gives way to the page of the order.
  useEffect(() => { if (said && order) openIt(order); }, [said, order]);
  const [show, setShow] = useState(false), [last, setLast] = useState<FastJob>(), found = fast.job(id), job = found ?? last, dew = useDew(), { width, height } = useRoom(), c = useLeaf(), thumb = useThumbRow(), low = height < 480;
  if (found && found !== last) setLast(found);
  const open = !!found && canAnswer(found) && !order, held = found?.phase === "offered" && !canAnswer(found), left = useLeft(open ? found.reply : undefined, fast.offset);
  // It stands here with its own buttons, so no card rings over it.
  useEffect(() => (open ? ring.shows(id) : undefined), [open, id]);
  // The phone may ring for it before the reading that brings it here: until that reading is back, nobody says that it has ended.
  const [looked, setLooked] = useState(false), look = useEffectEvent(() => { void fast.run().finally(() => setLooked(true)); }), missing = !job;
  useEffect(() => { if (missing && !looked) look(); }, [missing, looked]);
  const phase = found?.phase, running = phase === "accepted" || phase === "moving", mine = running || (!!order && phase !== "review"), end = running ? deadlineOf(found!) : null;
  const hide = hidden && !show, amount = (n: number) => (hide ? "•••••" : money(n)), home = <LeafButton kind="dew" label="عد إلى جولتك" onPress={onClose} />;
  if (missing && fast.disabled) return <LeafScreen ground testID="fast-offline" foot={home}><LeadTitle title="لا اتصال الآن" text="تمضي مهلة العرض عند الإدارة. يظهر هنا حين يعود الاتصال، إن بقي لك." /></LeafScreen>;
  if (missing && !looked) return <LeafScreen ground testID="fast-reading"><LeadTitle title="نفتح العرض" text="لحظة واحدة." /><View style={{ marginTop: 18 }}><Waiting color="#FFFFFF" /></View></LeafScreen>;
  if (missing && fast.error) return <LeafScreen ground testID="fast-failed" foot={<LeafButton kind="ivory" label="أعد المحاولة" onPress={() => setLooked(false)} />}><LeadTitle title="لم نصل إلى العرض" text={fast.error} /></LeafScreen>;
  if (held) return <LeafScreen ground tone="off" testID="fast-held" foot={home}><LeadTitle title="توقف هذا العرض" text="اعترض الزبون عليه، ولا شيء عليك الآن." /></LeafScreen>;
  if (mine) return (
    <LeafScreen ground testID="fast-taken" tone="done" foot={order ? <LeafButton kind="ivory" label="افتح الطلب" onPress={() => onOrder(order)} /> : undefined}><LeadTitle title={`الطلب ${job?.number ?? order!.order_no} معك`} text={end ? `${end.word} قبل ${clock(end.at)}.` : "لم يعد سريعاً، وهو الآن بين طلباتك."} /></LeafScreen>
  );
  if (!job || !open) return <LeafScreen ground testID="fast-gone" foot={home}><LeadTitle title="انتهى هذا العرض" text={phase === "review" ? "ينتظر الطلب قرار الإدارة، ولا شيء عليك الآن." : "انتقل إلى كابتن آخر أو سُحب، ولم يتغيّر شيء في جولتك."} /></LeafScreen>;
  const steps = [["اقبله قبل " + clock(job.reply), "بعدها ينتقل إلى كابتن آخر"], ["انطلق به قبل " + clock(job.start), "بعدها يتوقف، والقرار للإدارة"], ["سلّمه قبل " + clock(job.due), hide ? "بعدها تعود أجرتك عادية" : `بعدها تعود أجرتك ${money(job.base)}`]];
  return (
    <LeafPage ground testID="fast-offer-page" title="عرض توصيل سريع"
      lead={<View>
        <LeadWho no={job.number} name={job.area} lines={[countAr(job.pieces, PIECES)]} />
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 16, paddingTop: 10 }}>
          <FastDial job={job} offset={fast.offset} size={Math.min(116, width * 0.3)} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <L size={16} color="#FFFFFF">أجرتك</L>
            <LeadMoney value={job.fee} hidden={hide} size={42} share={0.104} name="أجرتك" onShow={() => setShow(true)} />
            <L size={14} color={dew.soft}>{hide ? "أعلى من أجرة التوصيل العادي" : `بدل ${money(job.base)} في التوصيل العادي`}</L>
          </View>
        </View>
      </View>}
      foot={<View style={low ? { flexDirection: thumb, alignItems: "center", gap: 10 } : { gap: 4 }}>
        <LeafButton testID="fast-accept" style={low ? evenShare() : undefined} icon="flash" label="اقبل العرض" busy={fast.busy === "accept"} disabled={!!fast.busy || !left || fast.disabled} onPress={() => void fast.run("accept", { order: id, note: undefined }).then((ok) => { if (ok) { setSaid(true); onSay(`الطلب ${job.number} معك. انطلق به قبل ${clock(job.start)}`); } })} />
        <LeafButton testID="fast-decline" kind="text" label="أعتذر عنه" busy={fast.busy === "decline"} disabled={!!fast.busy || fast.disabled} onPress={() => void fast.run("decline", { order: id, note: undefined }).then((ok) => { if (ok) { onSay("اعتذرت عن العرض، وتبحث الإدارة عن كابتن آخر"); onClose(); } })} />
      </View>}>
      {fast.disabled && <Note icon="unavailable" tone="warn" title="بلا اتصال، فلا يصل قبولك الآن" style={{ marginBottom: 12 }}>المهلة تمضي عند الإدارة.</Note>}
      {!!fast.error && <Note icon="info" tone="bad" alert style={{ marginBottom: 12 }}>{fast.error}</Note>}
      <Section title="مواعيده" first />
      <View accessibilityRole="list" style={{ gap: 12 }}>{steps.map(([title, note], n) => (
        <View key={title} style={{ flexDirection: "row-reverse", gap: 13 }}>
          <View style={{ width: 22, alignItems: "center" }}>
            {n < 2 && <View style={{ position: "absolute", top: 16, bottom: -20, width: 2, backgroundColor: c.tint }} />}
            <View style={[{ width: 20, height: 18, marginTop: 4, backgroundColor: n ? c.tint : c.accent }, leaf("dot")]} />
          </View>
          <View style={{ flex: 1 }}><L size={16} weight={700}>{title}</L><L size={14} color={c.muted}>{note}</L></View>
        </View>
      ))}</View>
      {(near.length > 0 || job.response?.readiness === "now") && <View style={{ marginTop: 14 }}><Rows>
        {job.response?.readiness === "now" && <Row icon="checkc" title="الزبون جاهز لاستلامه الآن" note="أكّد من صفحة طلبه" />}
        {near.length > 0 && <Row icon="pin" title={`${near.length > 1 ? `معك ${countAr(near.length, ORDERS)}` : "معك طلب آخر"} في ${job.area}`} note={near.map((o) => o.order_no).join("، ")} />}
      </Rows></View>}
      <Section title="التحصيل" />
      <Bill facts={[{ label: "المنتجات والتوصيل", value: amount(job.total) }]} foot={<BillTotal label={job.paid ? "مدفوع مسبقاً، لا تحصّل" : job.prepaid ? "بانتظار دفع الزبون المسبق" : "تحصّل من الزبون"} value={job.paid || job.prepaid ? "لا مبلغ" : amount(job.total)} />} />
    </LeafPage>
  );
}
