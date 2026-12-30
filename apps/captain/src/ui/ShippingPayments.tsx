// What he received from a shipping company: recording it («سجّل ما قبضته»), and a payment as it stands («الدفعة 12») with its undoing.
// The company's debt to him is between them: recording a payment does not change what he owes the administration.
// A reply that never arrived is asked for again with the same request id and exactly what was sent: the server keeps one payment per request. The
// fields stay locked until it comes, and changing them is a new payment only when he asks for one.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, useWindowDimensions } from "react-native";
import { randomUUID } from "expo-crypto";
import { Bill, Chip, Facts, Field, Ground, L, LeafButton, LeafIcon, LeafPage, Note, PageScroll, PaperPage, Row, Section, useDew, useLeaf, useLetters, type PageRefresh } from "@naturecare/ui";
import { AccessError, api, NetworkError } from "../services/api";
import { money } from "../domain/model";
import { damascusDay, shiftDay } from "../domain/operations34";
import { countAr, ORDERS } from "../domain/arabic";
import { agoWords, dayWords, differenceReasons, draftLeft, noteWith, shortCompany, UNPAID, type DraftLeft } from "../domain/carrier-desk";
import { alreadyVoided, checkDraft, draftItems, validCarrierOrders, type CarrierOrder, type CarrierOverview, type CarrierPayment, type DraftLine } from "../domain/carrier-accounts";
import { AccountRow, MoneyLead, said, type Say } from "./ShippingAccountParts";
import { buzz } from "./ShippingKit";
import { MoneyField, ParcelsLoading, Said, ShippingPage, ShippingWindow } from "./ShippingParts";
import { Empty } from "./primitives";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
type Sent = Parameters<typeof api.recordCarrierPayment>[0];
/** What he has filled for one company: it waits for him while the account is open. */
export type PayDraft = {
  request: string; /** The fee typed for each order he chose, by id. */ picked: Record<string, string>; received: string; on: string; /** He writes the date himself. */ other: boolean; reason: string; note: string;
  /** Exactly what went without an answer, and the orders it was made of. */ sent: Sent | null; orders: CarrierOrder[] | null;
};
export const newDraft = (): PayDraft => ({ request: randomUUID(), picked: {}, received: "", on: damascusDay(), other: false, reason: "", note: "", sent: null, orders: null });

/** Every unpaid order of a company (up to 500, the most one payment takes). */
export async function readDue(company: string): Promise<CarrierOrder[]> {
  const all: CarrierOrder[] = [];
  while (all.length < 500) {
    const page = validCarrierOrders(await api.carrierOrders({ state: "due", company, offset: all.length }));
    if (!page) throw Error("تعذّر قراءة طلبات الشحن من الخادم");
    all.push(...page.rows);
    if (all.length >= page.total || !page.rows.length) break;
  }
  return all;
}

type Spot = "form" | "fee" | "sum" | "amount" | "reason" | "date";
/** Where the thing that is missing stands on the page: what it stands in, from the outside in. */
const wayTo: Record<DraftLeft["at"], Spot[]> = { orders: ["form"], fee: ["form", "fee"], amount: ["form", "sum", "amount"], reason: ["form", "sum", "amount", "reason"], date: ["form", "sum", "date"], note: ["form", "sum", "date"] };

export function RecordPage({ overview, company, draft: d, now, money: s, onDraft, onBusy, onSaved, onWait, onClose, onPay }: {
  overview: CarrierOverview; company: string; draft: PayDraft; now: number; money: Say;
  /** null: it is recorded, and nothing of it is left. */ onDraft: (next: PayDraft | null) => void; onBusy: (busy: boolean) => void; onSaved: () => void; onWait: () => void;
  /** `unsure`: closed while the answer to a payment he sent is still unknown (the server may have recorded it). */ onClose: (unsure: boolean) => void; onPay?: () => void;
}) {
  const c = useLeaf(), closeRef = useRef<(() => void) | null>(null), scroll = useRef<{ scrollTo: (to: { y: number; animated?: boolean }) => void } | null>(null), spots = useRef<Partial<Record<Spot, number>>>({}), amountRef = useRef<{ focus: () => void } | null>(null);
  const [read, setRead] = useState<{ company: string; rows: CarrierOrder[] | null; error: string } | null>(null), [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [asked, setAsked] = useState(false), [done, setDone] = useState<{ p: CarrierPayment; before: number } | null>(null);
  const today = damascusDay(now), co = overview.companies.find((x) => x.id === company) ?? null;
  const lost = !!d.sent, held = busy || lost, rows = d.orders ?? (read?.company === company ? read.rows : null), readError = read?.company === company && !d.orders ? read.error : "";
  useEffect(() => {
    // Locked as it was sent: nothing is read under him.
    if (lost || done) return;
    let on = true;
    readDue(company).then((list) => { if (on) setRead({ company, rows: list, error: "" }); }, (e) => { if (on) setRead({ company, rows: null, error: said(e) }); });
    return () => { on = false; };
  }, [company, lost, done, again]);

  const lines: DraftLine[] = (rows ?? []).filter((r) => r.id in d.picked).map((r) => ({ order: r, feeText: d.picked[r.id] })), all = !!rows?.length && lines.length === rows.length;
  const check = checkDraft({ company, receivedText: d.received, receivedOn: d.on, lines, note: d.note, today }), left = draftLeft(check, lines, d.reason, d.note), diff = lines.length ? check.difference ?? 0 : 0;
  const change = (patch: Partial<PayDraft>) => { setError(""); setAsked(false); onDraft({ ...d, ...patch }); };
  const toggle = (id: string) => { const picked = { ...d.picked }; if (id in picked) delete picked[id]; else picked[id] = ""; buzz("select"); change({ picked, reason: "" }); };

  const send = async (what: Sent, orders: CarrierOrder[]) => {
    setBusy(true); onBusy(true); setError("");
    try {
      const p = await api.recordCarrierPayment(what);
      buzz("success"); setDone({ p, before: overview.owed_to_company }); onDraft(null); onSaved();
    } catch (e) {
      buzz("error");
      // What happened is said over the form: he is taken to it.
      scroll.current?.scrollTo({ y: 0, animated: true });
      if (e instanceof NetworkError) onDraft({ ...d, sent: what, orders });
      else {
        // The server read the request and refused it, so nothing is kept under this id and the fields open again. A refused access says nothing
        // about the first send: a pending one stays pending.
        if (!(e instanceof AccessError) && d.sent) onDraft({ ...d, sent: null, orders: null });
        setError(said(e));
      }
    } finally { setBusy(false); onBusy(false); }
  };
  const save = () => {
    if (busy) return;
    if (d.sent) { void send(d.sent, d.orders ?? []); return; }
    if (left || check.received === null || !check.receivedOn) {
      setAsked(true); buzz("error");
      if (left) { AccessibilityInfo.announceForAccessibility?.("بقي: " + left.say); scroll.current?.scrollTo({ y: Math.max(0, wayTo[left.at].reduce((y, at) => y + (spots.current[at] ?? 0), 0) - 20), animated: true }); if (left.at === "amount") amountRef.current?.focus(); }
      return;
    }
    void send({ request: d.request, company, receivedOn: check.receivedOn, received: check.received, items: draftItems(lines), note: noteWith(diff ? d.reason : "", d.note) }, rows ?? []);
  };
  // He chose to change it: a new request, the fields open, and the company's unpaid orders read again (if the first payment was recorded after
  // all, its orders are gone from the list, and the server refuses them anyway).
  const reopen = () => { if (busy) return; setError(""); setAsked(false); onDraft({ ...d, request: randomUUID(), sent: null, orders: null }); setRead(null); setAgain((n) => n + 1); };
  const took = (r: CarrierOrder) => (r.delivered_at ? "استلمه " + agoWords(r.delivered_at, now) : "استلمه الزبون");
  const wrong = (at: DraftLeft["at"]) => (asked && left?.at === at ? left.say : undefined);

  if (done) return (
    <ShippingPage title={"الدفعة " + done.p.payment_no} testID="carrier-receipt" onClose={() => onClose(false)} closeRef={closeRef}>
      <PaymentBody p={done.p} money={s} fresh={{ before: done.before, after: overview.owed_to_company }} foot={(
        <View style={{ gap: 4 }}>
          <LeafButton size="large" icon="wallet" label={`عد إلى حساب ${shortCompany(done.p.company_name)}`} onPress={() => closeRef.current?.()} testID="carrier-record-done" />
          {onPay && <LeafButton kind="text" label="سدّد للإدارة من رصيد الشحن" onPress={onPay} />}
        </View>
      )} />
    </ShippingPage>
  );
  return (
    <ShippingPage title="سجّل ما قبضته" testID="carrier-record-sheet" onClose={() => onClose(lost)} closeRef={closeRef} closeDisabled={busy} onWait={onWait}>
      <PaperPage title="سجّل ما قبضته" sub={co ? "من " + co.name : undefined} foot={!rows?.length ? undefined : (
        <View style={{ gap: 6 }}>
          <LeafButton testID="carrier-record-save" size="large" icon={lost ? "refresh" : "payout"} busy={busy} soft={!lost && !!left} hint={!lost && left ? "بقي: " + left.say : undefined}
            label={busy ? (lost ? "نتحقّق من النتيجة" : "تُسجَّل الدفعة") : lost ? "تحقّق من النتيجة" : left ? "سجّل الدفعة" : s.hidden ? "سجّل المبلغ الذي قبضته" : `سجّل ${s.m(check.received ?? 0)} قبضتها`} onPress={save} />
          {!lost && <L center size={14} color={asked && left ? c.red : c.muted}>{left ? "بقي: " + left.say : "لا يتغيّر رصيد الشحن بهذا القبض"}</L>}
        </View>
      )}>
        <PageScroll ref={scroll as never} keyboardDismissMode="on-drag">
          {readError ? (
            <Empty icon="unavailable" title="تعذّر جلب الطلبات" detail={readError}><LeafButton size="small" icon="refresh" label="أعد المحاولة" onPress={() => { setRead(null); setAgain((n) => n + 1); }} /></Empty>
          ) : !rows ? <ParcelsLoading label="جارٍ جلب الطلبات" rows={3} /> : !rows.length ? (
            <Empty icon="checkc" title="لا طلبات تنتظر القبض" detail="قبضت كل ما على هذه الشركة."><LeafButton kind="second" size="small" label="ارجع إلى حسابها" onPress={() => closeRef.current?.()} /></Empty>
          ) : (
            <View>
              {lost && (
                <Note testID="carrier-record-resend" alert tone="warn" icon="replyWait" title="لم يصل ردّ الخادم" style={{ marginBottom: 14 }}
                  action={<LeafButton testID="carrier-record-new-draft" kind="second" size="small" ground={c.paper} label="عدّلها من جديد" hint="يفتح الحقول للتعديل ويسجّلها دفعة جديدة. إن كانت الأولى سُجّلت فلن تُقبل طلباتها مرة ثانية" disabled={busy} onPress={reopen} />}>
                  ربما سُجّلت الدفعة. اضغط «تحقّق من النتيجة»، ولن تُسجَّل مرتين. الحقول مقفلة حتى يصل الردّ.
                </Note>
              )}
              {!!error && <Note testID="carrier-record-error" alert tone="bad" icon="unavailable" style={{ marginBottom: 14 }}>{error}</Note>}
              <View style={{ opacity: lost ? 0.62 : 1 }} onLayout={(e) => { spots.current.form = e.nativeEvent.layout.y; }}>
                <View>
                  <Section first title="عن أي طلبات دفعت؟" end={<LeafButton kind="text" size="small" label={all ? "ألغِ التحديد" : "حدّد الكل"} disabled={held} onPress={() => change({ picked: all ? {} : Object.fromEntries(rows.map((r) => [r.id, d.picked[r.id] ?? ""])), reason: "" })} testID="carrier-record-all" />} />
                </View>
                <View onLayout={(e) => { spots.current.fee = e.nativeEvent.layout.y; }}>
                  <Ground style={{ paddingVertical: 5 }}>
                    {rows.map((r) => {
                      const on = r.id in d.picked, bad = check.feeErrors[r.id];
                      return (
                        <View key={r.id}>
                          <Row testID={"carrier-record-order-" + r.order_no} mark="check" on={on} disabled={held} title={`${r.order_no}، ${r.customer_name}`} end={s.bare(r.cod_amount)} label={`الطلب ${r.order_no}، ${r.customer_name}، ${r.overdue ? "متأخرة، " : ""}${took(r)}، ${s.m(r.cod_amount)}`} onPress={() => toggle(r.id)}>
                            <Said strong={r.overdue ? "متأخرة" : null} rest={took(r)} color={c.warn} />
                          </Row>
                          {on && <Fee r={r} text={d.picked[r.id]} hidden={s.hidden} held={held} bad={bad} onChange={(text) => change({ picked: { ...d.picked, [r.id]: text }, reason: "" })} />}
                        </View>
                      );
                    })}
                  </Ground>
                </View>
                {!lines.length ? <L color={c.muted} style={{ marginTop: 12 }}>حدّد الطلبات أولاً، فيظهر ما يجب أن تقبضه عنها.</L> : (
                  <View style={{ marginTop: 12 }} onLayout={(e) => { spots.current.sum = e.nativeEvent.layout.y; }}>
                    <Bill testID="carrier-draft-total" facts={[{ label: "حصّلته الشركة", value: s.bare(check.gross) }, check.fees ? { label: "رسومها", value: s.less(check.fees) } : { label: "رسومها", value: "لا رسوم", words: true }, { label: "تدفع لك", value: s.m(check.net), total: true }]} />
                    <View onLayout={(e) => { spots.current.amount = e.nativeEvent.layout.y; }}>
                      <Section title="كم قبضت فعلاً؟" />
                      <MoneyField ref={amountRef as never} testID="carrier-record-amount" label={s.currency === "ل.س" ? "المبلغ بالليرة" : `المبلغ بـ ${s.currency}`} name="المبلغ المقبوض من الشركة" value={d.received} onChangeText={(received) => change({ received, reason: "" })} editable={!held} placeholder="0" error={wrong("amount")} />
                      {/* Not while the amounts are hidden: it would write the hidden net in clear in the field. */}
                      {!s.hidden && !check.errors.fee && check.net > 0 && check.received !== check.net && <View style={{ marginTop: 8, alignItems: "flex-end" }}><LeafButton testID="carrier-record-match" kind="second" size="small" label={`قبضت المبلغ كاملاً ${s.bare(check.net)}`} disabled={held} onPress={() => change({ received: String(check.net), reason: "" })} /></View>}
                      {check.received !== null && !check.errors.fee && (diff === 0 ? <L weight={700} color={c.green} accessibilityLiveRegion="polite" style={{ marginTop: 8 }}>مطابق لما على الشركة</L> : (
                        <View style={{ marginTop: 12, gap: 10 }} testID="carrier-record-difference" onLayout={(e) => { spots.current.reason = e.nativeEvent.layout.y; }}>
                          <View accessible accessibilityLiveRegion="polite" style={[row, { gap: 10, justifyContent: "space-between", backgroundColor: diff < 0 ? c.warnFill : c.infoFill, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 12 }]}>
                            <L weight={700}>{diff < 0 ? "ناقص" : "زائد"}</L><L weight={800} size={20} color={diff < 0 ? c.warn : c.info}>{s.m(Math.abs(diff))}</L>
                          </View>
                          <L weight={700} color={wrong("reason") ? c.red : c.text}>{diff < 0 ? "لماذا نقص المبلغ؟" : "لماذا زاد المبلغ؟"}</L>
                          <View accessibilityRole="radiogroup" accessibilityLabel="سبب الفرق" style={[row, { gap: 8, flexWrap: "wrap" }]}>
                            {differenceReasons(diff).map((x) => <Chip key={x} role="radio" label={x} on={d.reason === x} disabled={held} onPress={() => { buzz("select"); change({ reason: d.reason === x ? "" : x }); }} />)}
                          </View>
                          <L color={c.muted}>{d.reason === UNPAID ? "ألغِ تحديد ذلك الطلب أعلاه، ليبقى «لم تُقبض»." : `${lines.length === 1 ? "يصير الطلب «مقبوضاً»" : lines.length === 2 ? "يصير الطلبان «مقبوضين»" : `تصير ${countAr(lines.length, ORDERS)} «مقبوضة» كلها`}، ويبقى الفرق مكتوباً في الدفعة.`}</L>
                        </View>
                      ))}
                    </View>
                    <View onLayout={(e) => { spots.current.date = e.nativeEvent.layout.y; }}>
                      <Section title="متى قبضت؟" />
                      <View accessibilityRole="radiogroup" accessibilityLabel="تاريخ القبض" style={[row, { gap: 8, flexWrap: "wrap" }]}>
                        {([["اليوم", today], ["أمس", shiftDay(today, -1)], ["قبل يومين", shiftDay(today, -2)]] as const).map(([label, day]) => <Chip key={day} role="radio" testID={"carrier-record-day-" + day} label={label} on={!d.other && d.on === day} disabled={held} onPress={() => change({ on: day, other: false })} />)}
                        <Chip role="radio" testID="carrier-record-day-other" label="تاريخ آخر" on={d.other} disabled={held} onPress={() => change({ other: true })} />
                      </View>
                      <View style={{ marginTop: 12, gap: 14 }}>
                        {d.other && <Field ltr testID="carrier-record-date" label="السنة والشهر واليوم" name="تاريخ القبض بصيغة سنة-شهر-يوم" value={d.on} onChangeText={(on) => change({ on })} editable={!held} maxLength={10} keyboardType="numbers-and-punctuation" placeholder="2026-12-05" error={check.errors.date} help={check.receivedOn ? dayWords(check.receivedOn) : undefined} />}
                        <Field testID="carrier-record-note" label="ملاحظة" optional name="ملاحظة على الدفعة" value={d.note} onChangeText={(note) => change({ note })} editable={!held} maxLength={500} multiline placeholder="مثلاً: حوالة عبر المكتب" error={wrong("note")} />
                      </View>
                    </View>
                  </View>
                )}
              </View>
            </View>
          )}
        </PageScroll>
      </PaperPage>
    </ShippingPage>
  );
}

/** Under an order he chose: what the company kept for it. Empty means its usual fee. */
function Fee({ r, text, hidden, held, bad, onChange }: { r: CarrierOrder; text: string; hidden: boolean; held: boolean; bad?: string; onChange: (text: string) => void }) {
  const c = useLeaf(), usual = r.expected_fee, big = useLetters() >= 1.45;
  return (
    <View style={{ paddingHorizontal: 14, paddingBottom: 12 }}>
      <View style={[big ? null : row, { gap: 12 }]}>
        <View style={{ flex: big ? undefined : 1, minWidth: 0 }}><L>رسوم الشركة</L><L size={13} color={c.muted}>{usual ? "فارغ يعني تعرفتها" : "لا تعرفة، فارغ يعني بلا رسوم"}</L></View>
        <View style={{ width: big ? "100%" : 132 }}><MoneyField testID={"carrier-record-fee-" + r.order_no} name={"رسوم الشركة عن الطلب " + r.order_no} value={text} onChangeText={onChange} editable={!held} maxLength={12} placeholder={usual != null && !hidden ? money(usual, "").trim() : undefined} /></View>
      </View>
      {!!bad && <L size={14} weight={700} color={c.red} accessibilityRole="alert" style={{ marginTop: 4 }}>{bad}</L>}
    </View>
  );
}

/** Who paid whom: the light side has the money now. */
function Paid({ company }: { company: string }) {
  const c = useLeaf(), dew = useDew(), letters = useLetters(), { width } = useWindowDimensions(), narrow = letters * 345 > width * 1.2;
  const side = (name: string, does: string, has: boolean) => (
    <View style={[{ flex: 1, minHeight: 60, alignItems: "center", justifyContent: "center", paddingVertical: 8, paddingHorizontal: 10, borderRadius: 26 }, has ? { backgroundColor: c.ivory, borderBottomLeftRadius: 9 } : [dew.face, { borderBottomRightRadius: 9 }]]}>
      <L center weight={700} color={has ? c.onIvory : "#FFFFFF"} style={{ lineHeight: undefined }}>{name}</L>
      <View style={[row, { gap: 5 }]}>{has && <LeafIcon name="cash" size={16} color={c.onIvory} />}<L size={13} color={has ? c.onIvory : dew.soft} style={{ lineHeight: undefined }}>{does}</L></View>
    </View>
  );
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${company} دفعت، وأنت قبضت`} style={[row, { gap: 8, alignItems: "stretch", maxWidth: 480, paddingBottom: 14 }]}>
      {side(company, "دفعت", false)}
      <View style={{ width: narrow ? 26 : 44, alignItems: "center", justifyContent: "center" }}><View style={{ transform: [{ scaleX: -1 }] }}><LeafIcon name="back" size={narrow ? 24 : 34} color={c.ivory} /></View></View>
      {side("أنت", "قبضت", true)}
    </View>
  );
}

/** A payment as it stands: who paid, how much, how it was reached, and the orders in it. */
function PaymentBody({ p, money: s, fresh, foot, refresh }: { p: CarrierPayment; money: Say; /** Just recorded: what he owes the administration from shipping, before it and after it. */ fresh?: { before: number; after: number }; foot?: React.ReactNode; refresh?: PageRefresh }) {
  const c = useLeaf(), voided = !!p.voided_at, diff = Number(p.difference), short = shortCompany(p.company_name), fees = Number(p.fees_total);
  return (
    <LeafPage ground tone={voided ? "off" : fresh ? "done" : ""} title={"الدفعة " + p.payment_no} sub={"قبضتها من " + p.company_name} foot={foot} refresh={refresh}
      lead={<MoneyLead testID="carrier-payment-lead" amountTestID="carrier-payment-received" top={voided ? undefined : <Paid company={short} />} label={voided ? "ألغيتها " + dayWords(p.voided_at!) : fresh ? "سُجّل أنك قبضت" : "قبضت من الشركة"} value={Number(p.received_amount)} hidden={s.hidden} currency={s.currency}
        say={voided ? `${(p.void_reason ?? "").trim().replace(/[.،]+$/, "") || "أُلغيت"}. عادت طلباتها «لم تُقبض».` : dayWords(p.received_on)} />}>
      <View>
        {fresh && (
          <Ground style={{ paddingVertical: 8, marginBottom: 6 }}>
            <Facts style={{ paddingHorizontal: 18 }} items={[{ label: "رصيد الشحن كان", value: s.bare(fresh.before) }, { label: "وبقي", value: s.m(fresh.after), total: true }]} />
            <L center size={13} color={c.muted} style={{ paddingHorizontal: 18, paddingBottom: 8 }}>دخله ثمن المنتجات حين استلمها الزبائن. ينقص عندما تسدّد للإدارة.</L>
          </Ground>
        )}
        <Section first={!fresh} title="الحساب" />
        <Bill facts={[{ label: "حصّلته الشركة", value: s.bare(Number(p.gross_amount)) }, fees ? { label: "رسومها", value: s.less(fees) } : { label: "رسومها", value: "لا رسوم", words: true }, { label: "كان يجب أن تدفع", value: s.bare(Number(p.expected_net)) },
          { label: voided ? "قبضت، وأُلغيت" : "قبضت", value: s.m(Number(p.received_amount)), total: true, color: voided ? c.muted : undefined }]} />
        {diff !== 0 && !voided ? <Note tone="warn" icon="info" style={{ marginTop: 8 }} title={`${diff < 0 ? "أقل" : "أكثر"} من المتوقع بـ ${s.m(Math.abs(diff))}`}>{p.note || undefined}</Note> : !!p.note && <L color={c.muted} style={{ marginTop: 8 }}>{p.note}</L>}
        <Section title={voided ? "الطلبات التي كانت فيها" : "الطلبات"} />
        {(p.items ?? []).map((i) => (
          <AccountRow key={i.order_id} no={i.order_no} name={i.customer_name} money={s} say={{ tone: "", amount: Number(i.net), rest: Number(i.fee) ? `${s.m(Number(i.cod_amount))} ناقص رسوم ${s.m(Number(i.fee))}` : "بلا رسوم" }}
            label={`الطلب ${i.order_no}، ${i.customer_name}، الصافي ${s.m(Number(i.net))}`} />
        ))}
      </View>
    </LeafPage>
  );
}

export function PaymentPage({ id, money: s, readonly, onBusy, onWait, onClose, onVoided }: {
  id: string; money: Say; readonly?: boolean; onBusy: (busy: boolean) => void; onWait: () => void;
  /** `unsure`: closed while the answer to a void he sent is still unknown (the server may have voided the payment). */ onClose: (unsure: boolean) => void; onVoided: (p: CarrierPayment) => void;
}) {
  const closeRef = useRef<(() => void) | null>(null), voidRef = useRef<(() => void) | null>(null);
  const [p, setP] = useState<CarrierPayment | null>(null), [error, setError] = useState(""), [again, setAgain] = useState(0), [asking, setAsking] = useState(false);
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [refused, setRefused] = useState(""), [lost, setLost] = useState(false), [asked, setAsked] = useState(false), [landed, setLanded] = useState(0);
  // A void whose reply never arrived may have gone through: leaving reads the account again.
  const unsure = useRef(false);
  useEffect(() => { let on = true; api.carrierPayment(id).then((x) => { if (on) setP(x); }, (e) => { if (on) setError(said(e)); }); return () => { on = false; }; }, [id, again]);
  useEffect(() => { if (landed) voidRef.current?.(); }, [landed]);
  const voided = (now: CarrierPayment) => { unsure.current = false; setP(now); setLanded((n) => n + 1); buzz("success"); onVoided(now); };
  const send = async () => {
    if (!reason.trim()) { setAsked(true); buzz("error"); return; }
    setBusy(true); onBusy(true); setRefused(""); setLost(false);
    try {
      // A newer server answers a void sent again with the voided payment: the same success.
      voided(await api.voidCarrierPayment(id, reason.trim()));
    } catch (e) {
      buzz("error");
      if (e instanceof NetworkError) { unsure.current = true; setLost(true); }
      else if (alreadyVoided(said(e))) {
        // An older server: the first void went through and its reply was lost. Show the payment as it is now.
        const now = await api.carrierPayment(id).catch(() => null);
        voided(now?.voided_at ? now : { ...(now ?? p!), voided_at: new Date().toISOString(), void_reason: reason.trim() });
      } else setRefused(said(e));
    } finally { setBusy(false); onBusy(false); }
  };
  const nos = (p?.items ?? []).map((i) => i.order_no);
  return (
    <ShippingPage title={p ? "الدفعة " + p.payment_no : "الدفعة"} testID="carrier-payment-sheet" onClose={() => onClose(unsure.current)} closeRef={closeRef} closeDisabled={busy} onWait={onWait}>
      {p ? <PaymentBody p={p} money={s} foot={!p.voided_at && !readonly ? <LeafButton testID="carrier-void" kind="dangerQuiet" size="large" label="سُجّلت بالخطأ، ألغِها" onPress={() => { setAsked(false); setRefused(""); setAsking(true); }} /> : undefined} />
        : (
          <PaperPage title="الدفعة"><PageScroll>
            {error ? <Empty icon="unavailable" title="تعذّر جلب الدفعة" detail={error}><LeafButton size="small" icon="refresh" label="أعد المحاولة" onPress={() => { setError(""); setAgain((n) => n + 1); }} /></Empty> : <ParcelsLoading label="جارٍ جلب الدفعة" rows={3} />}
          </PageScroll></PaperPage>
        )}
      {asking && p && (
        <ShippingWindow title={"إلغاء الدفعة " + p.payment_no} closeRef={voidRef} closeDisabled={busy} onClose={() => setAsking(false)}
          footer={(
            <View style={{ gap: 4 }}>
              <LeafButton testID="carrier-void-confirm" size="large" kind="danger" icon="xc" label={busy ? "تُلغى الدفعة" : "ألغِ الدفعة " + p.payment_no} busy={busy} soft={!reason.trim()} hint={reason.trim() ? undefined : "اكتب سبب الإلغاء أولاً"} onPress={() => void send()} />
              <LeafButton kind="text" label="أبقِها" disabled={busy} onPress={() => voidRef.current?.()} />
            </View>
          )}>
          <View style={{ gap: 14 }}>
            <L>{`${nos.length === 1 ? `يعود الطلب ${nos[0]} «لم يُقبض»` : nos.length ? `تعود الطلبات ${nos.slice(0, 8).join(" و")}${nos.length > 8 ? " وغيرها" : ""} «لم تُقبض»` : "تعود طلباتها «لم تُقبض»"}، وتبقى الدفعة في السجل ملغاة. لا يتغيّر رصيد الشحن.`}</L>
            <Field testID="carrier-void-reason" label="سبب الإلغاء، مطلوب" name="سبب إلغاء الدفعة" value={reason} onChangeText={(text) => { setReason(text); setRefused(""); }} editable={!busy} maxLength={300} multiline autoFocus placeholder="مثلاً: سُجّلت مرتين" error={asked && !reason.trim() ? "اكتب سبب الإلغاء أولاً" : undefined} />
            {lost && <Note testID="carrier-void-lost" alert tone="warn" icon="replyWait" title="لم يصل ردّ الخادم">{`ربما أُلغيت الدفعة. اضغط «ألغِ الدفعة ${p.payment_no}» مرة أخرى، ولن تُلغى مرتين.`}</Note>}
            {!!refused && <Note alert tone="bad" icon="unavailable">{refused}</Note>}
          </View>
        </ShippingWindow>
      )}
    </ShippingPage>
  );
}
