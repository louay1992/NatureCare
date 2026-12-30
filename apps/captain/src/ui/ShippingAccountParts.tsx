// The parts of «حساب شركات الشحن» that its pages share: the one figure on the leaf, a parcel as one line of an account, a list read page by page,
// and the window of one parcel, where he also marks it lost or disputed. A mark moves no money.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Amount, Bill, Field, L, LeafButton, LeafIcon, Lit, Name, Note, Row, Rows, Stub, useDew, useGutter, useLeaf, useLetters } from "@naturecare/ui";
import { NetworkError, api } from "../services/api";
import { countAr } from "../domain/arabic";
import { DAYS } from "../domain/shipping-desk";
import { agoWords, accountSay, daysLate, dayWords, feeOf, netOf, type AccountSay } from "../domain/carrier-desk";
import { appendById, carrierAmount, carrierStateLook, checkFlag, flagKinds, flaggable, type CarrierOrder, type FlagKind } from "../domain/carrier-accounts";
import { buzz } from "./ShippingKit";
import { Said, ShippingWindow } from "./ShippingParts";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
export const said = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");

/** How he sees amounts now: with their currency, and without it where the head has said it. */
export type Say = { m: (n: number) => string; bare: (n: number) => string; /** What is taken away from a sum: its minus stands before the figure in a line of Arabic too. */ less: (n: number) => string; hidden: boolean; currency: string };
export function useSay(currency: string, hidden: boolean): Say {
  return useMemo(() => { const bare = carrierAmount(hidden, ""); return { m: carrierAmount(hidden, currency), bare, less: (n: number) => (hidden ? bare(n) : `\u2066−${bare(n)}\u2069`), hidden, currency }; }, [currency, hidden]);
}

/** The one figure a page is about, on its leaf: what it is, the amount, and one sentence. He may show it here alone while amounts are hidden. */
export function MoneyLead({ label, value, word, say, hidden, currency, top, children, testID, amountTestID }: {
  label?: string; value?: number; /** Where there is no figure. */ word?: string; say?: string; hidden: boolean; currency: string; /** Over it: who paid whom. */ top?: React.ReactNode; children?: React.ReactNode; testID?: string; amountTestID?: string;
}) {
  const dew = useDew(), gutter = useGutter(), { width } = useWindowDimensions(), [shown, setShown] = useState(false), room = Math.min(width, 760) - gutter * 2, long = String(Math.abs(Math.round(value ?? 0))).length > 6, letters = useLetters();
  return (
    <View testID={testID} style={{ paddingTop: 10 }}>
      {top}
      {!!label && (
        <View style={[row, { gap: 8, flexWrap: "wrap" }]}>
          <L size={17} color={dew.soft} style={{ flexShrink: 1 }}>{label}</L>
          {hidden && value !== undefined && (
            <Pressable testID="shipping-show-here" accessibilityRole="button" accessibilityLabel={shown ? "أخفِ المبلغ" : "أظهر المبلغ هنا فقط"} onPress={() => setShown(!shown)} style={({ pressed }) => [row, { gap: 6, minHeight: 48, marginRight: "auto", opacity: pressed ? 0.7 : 1 }]}>
              <LeafIcon name={shown ? "eyeoff" : "eye"} size={18} color={dew.gold} /><L weight={700} color={dew.gold}>{shown ? "أخفِ" : "أظهره هنا فقط"}</L>
            </Pressable>
          )}
        </View>
      )}
      {word !== undefined ? <L testID={amountTestID} size={Math.min(38 * Math.min(letters, 1.2), room * 0.096) / letters} weight={800} color="#FFFFFF" style={{ paddingTop: 4 }}>{word}</L>
        : value !== undefined && <Amount testID={amountTestID} value={value} hidden={hidden && !shown} currency={hidden && !shown ? "" : currency} size={long ? 47 : 56} room={room} color="#FFFFFF" name={label} />}
      {!!say && <L color={dew.soft} style={{ marginTop: 2 }}>{say}</L>}
      {children}
    </View>
  );
}

/** One parcel in an account: its number, whose it is, how it stands, and the figure that counts there. */
export function AccountRow({ no, name, say, money: s, onPress, label, testID }: { no: number; name: string; say: AccountSay; money: Say; onPress?: () => void; label?: string; testID?: string }) {
  const c = useLeaf(), { width } = useWindowDimensions(), letters = useLetters(), under = letters * 345 > width * 1.12;
  const ink = say.tone === "wait" ? c.warn : say.tone === "stop" ? c.red : c.text;
  const sum = say.amount != null && <L weight={700} style={{ flexShrink: 0 }} end={!under}>{s.bare(say.amount)}</L>;
  const inside = (
    <>
      <Stub no={no} tone={say.tone} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={[row, { alignItems: "flex-start", gap: 8 }]}><Name parts={name} size={17} color={c.text} style={{ flex: 1 }} />{!under && sum}</View>
        {under && sum}
        <Said strong={say.strong} rest={say.rest} color={ink} />
      </View>
    </>
  );
  const box = [row, { gap: width <= 345 ? 8 : 14, minHeight: 72, paddingVertical: 11, alignItems: "flex-start" as const }];
  if (!onPress) return <View testID={testID} accessible accessibilityLabel={label} style={box}>{inside}</View>;
  return <Lit testID={testID} accessibilityRole="button" accessibilityLabel={label ?? [`الطلب ${no}`, name, say.strong, say.rest, say.amount == null ? "" : s.m(say.amount)].filter(Boolean).join("، ")} onPress={onPress} past={8} shape="small" ground={c.wash} style={box}>{inside}</Lit>;
}

type Page<T> = { rows: T[]; /** null: the server does not count them. */ total: number | null; /** Whether more may follow after this many. */ more: (shown: number) => boolean };
/** A list read from the server, page after page. A new `key` is another list; `again` reads the same one anew and keeps what is shown until it comes. */
export function usePages<T extends { id: string }>(key: string, again: number, read: (offset: number) => Promise<Page<T>>, on = true) {
  const [got, setGot] = useState<{ key: string; rows: T[]; page: Page<T> } | null>(null), [bad, setBad] = useState<{ key: string; next: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  const latest = useRef(read), ticket = useRef(0);
  useEffect(() => { latest.current = read; });
  const load = useCallback(async (offset: number) => {
    const mine = ++ticket.current;
    setBad(null); setBusy(true);
    try {
      const page = await latest.current(offset);
      if (mine === ticket.current) setGot((was) => ({ key, page, rows: offset && was?.key === key ? appendById(was.rows, page.rows) : page.rows }));
    } catch (e) { if (mine === ticket.current) setBad({ key, next: offset > 0, text: said(e) }); }
    finally { if (mine === ticket.current) setBusy(false); }
  }, [key]);
  // Nothing is asked for while it waits (he is still typing). It starts after the render that asked for it.
  useEffect(() => { let here = on; queueMicrotask(() => { if (here) void load(0); }); return () => { here = false; }; }, [load, again, on]);
  const now = got?.key === key ? got : null, trouble = bad?.key === key ? bad : null;
  return {
    rows: now?.rows ?? null, total: now?.page.total ?? null, hasMore: !!now && now.page.more(now.rows.length), busy,
    /** Nothing to show, and why. */ error: trouble && !now ? trouble.text : "", moreError: trouble && now ? trouble.text : "",
    more: () => { if (now && !busy) void load(now.rows.length); }, retry: () => void load(0),
  };
}
/** The foot of a list that goes on. */
export function MoreRows({ list, testID }: { list: Pick<ReturnType<typeof usePages>, "hasMore" | "total" | "rows" | "busy" | "more" | "moreError">; testID: string }) {
  const left = list.total != null && list.rows ? list.total - list.rows.length : 0;
  return (
    <View style={{ gap: 8 }}>
      {!!list.moreError && <Note tone="bad" icon="unavailable" alert>{list.moreError}</Note>}
      {list.hasMore && <LeafButton kind="second" label={left > 0 ? `اعرض المزيد، بقي ${left}` : "اعرض المزيد"} busy={list.busy} onPress={list.more} testID={testID} />}
    </View>
  );
}

/** What he wrote about a parcel and did not save: it waits while the account is open. */
export type FlagDraft = { kind: FlagKind | null; note: string };

/** «الطلب 2196»: what the company collected and keeps for it, when it was handed over and received, and its mark. */
export function AccountOrder({ start = "order", r, now, remitDays, money: s, readonly, draft, onDraft, onBusy, onClose, onOpenOrder, onOpenPayment, onChanged, onNotice }: {
  /** `flag`: opened for the mark alone, from the page of the parcel: its first step is the mark, and it leaves when that is done. */ start?: "order" | "flag";
  r: CarrierOrder; now: number; remitDays: number; money: Say; readonly?: boolean; draft?: FlagDraft; onDraft: (draft: FlagDraft | null) => void; onBusy: (busy: boolean) => void; onClose: () => void;
  onOpenOrder?: (id: string) => void; onOpenPayment: (id: string) => void; /** The order after a mark was saved or cleared, with the word to say. */ onChanged: (r: CarrierOrder, notice: string) => void; onNotice: (text: string, error?: boolean) => void;
}) {
  const c = useLeaf(), closeRef = useRef<(() => void) | null>(null), after = useRef<(() => void) | null>(null);
  const alone = start === "flag", [mode, setMode] = useState<"order" | "flag" | "clear">(start), [kind, setKind] = useState<FlagKind | null>(alone ? (draft ? draft.kind : r.flag?.kind ?? null) : null), [note, setNote] = useState(alone ? (draft ? draft.note : r.flag?.note ?? "") : ""), [end, setEnd] = useState(""), [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [lost, setLost] = useState(false), [asked, setAsked] = useState(false), [copied, setCopied] = useState(false);
  const say = accountSay(r, now, remitDays), prepaid = r.payment_method === "shamcash_prepaid", delivered = !!r.delivered_at && r.status === "delivered", fee = feeOf(r), late = daysLate(r, now, remitDays), problem = checkFlag({ kind, note });
  const go = (run: () => void) => { after.current = run; closeRef.current?.(); };
  // The window does not close while it saves: opened for the mark alone, it leaves once the answer has been drawn.
  useEffect(() => { if (done && !busy) closeRef.current?.(); }, [done, busy]);
  const open = (next: "flag" | "clear") => {
    setKind(draft ? draft.kind : r.flag?.kind ?? null); setNote(draft ? draft.note : r.flag?.note ?? ""); setEnd(""); setError(""); setLost(false); setAsked(false); setMode(next);
  };
  const write = (next: FlagDraft) => { setKind(next.kind); setNote(next.note); setError(""); onDraft(next); };
  const send = async () => {
    if (mode === "flag" && problem) { setAsked(true); buzz("error"); return; }
    setBusy(true); onBusy(true); setError(""); setLost(false);
    try {
      const u = mode === "flag" ? await api.flagCarrierOrder(r.id, kind!, note.trim()) : await api.clearCarrierFlag(r.id, end.trim());
      onDraft(null); buzz("success"); if (alone) setDone(true); else setMode("order");
      onChanged(u, mode === "flag" ? `عُلّم الطلب ${r.order_no}. رصيدك لم يتغيّر` : `أُزيلت العلامة عن الطلب ${r.order_no}`);
    } catch (e) {
      // The same mark sent again changes nothing on the server, so the button can simply be pressed again.
      buzz("error"); if (e instanceof NetworkError) setLost(true); else setError(said(e));
    } finally { setBusy(false); onBusy(false); }
  };
  const where = [r.company_name, r.province, r.area].filter(Boolean).join("، ");
  const journey = [r.handed_at ? `سلّمته للشركة ${agoWords(r.handed_at, now)}` : "", delivered ? `استلمه الزبون ${agoWords(r.delivered_at!, now)}` : ""].filter(Boolean).join("، و");
  const trouble = lost ? <Note testID="carrier-flag-lost" alert tone="warn" icon="replyWait" title="لم يصل ردّ الخادم">اضغط الزر مرة أخرى. لن تتكرر العلامة.</Note> : error ? <Note alert tone="bad" icon="unavailable">{error}</Note> : null;
  return (
    <ShippingWindow testID="carrier-order-sheet" closeRef={closeRef} closeDisabled={busy} onClose={() => { onClose(); after.current?.(); }} back={() => { if (mode === start) return false; setMode(start); return true; }}
      title={mode === "clear" ? "كيف انتهى الأمر؟" : mode === "flag" ? (r.flag ? "علامة الطرد" : "ما مشكلة هذا الطرد؟") : "الطلب " + r.order_no}
      detail={mode === "order" ? `${r.customer_name}، ${where}` : `${r.customer_name}، الطلب ${r.order_no}`}
      footer={mode === "order" ? (onOpenOrder ? <LeafButton kind="second" size="large" icon="box" label="افتح الطلب" onPress={() => go(() => onOpenOrder(r.id))} testID="carrier-order-open" /> : undefined) : (
        <View style={{ gap: 10 }}>
          <LeafButton size="large" icon={mode === "clear" ? "check" : "flag"} label={busy ? (mode === "clear" ? "تُزال العلامة" : "تُسجَّل العلامة") : mode === "clear" ? "أزل العلامة" : r.flag ? "احفظ التعديل" : "علّم الطرد"} busy={busy} soft={mode === "flag" && !!problem} hint={mode === "flag" && problem ? problem : undefined} onPress={() => void send()} testID="carrier-flag-save" />
          {mode === "clear" ? <LeafButton kind="text" label="أبقِ العلامة" disabled={busy} onPress={() => setMode(start)} />
            : r.flag ? <LeafButton kind="second" label="انتهت المشكلة، أزل العلامة" disabled={busy} onPress={() => open("clear")} testID="carrier-flag-clear" /> : <LeafButton kind="text" label="عد إلى الطلب" disabled={busy} onPress={() => (alone ? closeRef.current?.() : setMode("order"))} />}
        </View>
      )}>
      {mode === "flag" ? (
        <View style={{ gap: 14 }}>
          <Rows role="radiogroup" label="نوع المشكلة">
            {flagKinds.map((k) => <Row key={k.key} testID={"carrier-flag-kind-" + k.key} mark="radio" on={kind === k.key} disabled={busy} icon={k.key === "lost" ? "search" : "flag"} title={k.label} note={k.hint} onPress={() => { buzz("select"); write({ kind: k.key, note }); }} />)}
          </Rows>
          {asked && !kind && <L weight={700} color={c.red} accessibilityRole="alert">اختر: ضائع أو متنازع عليه</L>}
          <Field testID="carrier-flag-note" label="ما الذي حدث؟" name="ما الذي حدث مع الطرد" value={note} onChangeText={(text) => write({ kind, note: text })} editable={!busy} maxLength={300} multiline placeholder="مثلاً: لا تجده الشركة في فرعها" error={asked && kind && problem ? problem : undefined} />
          <L color={c.muted}>علامة لك فقط. لا تغيّر رصيد الشحن، ويبقى الطرد ظاهراً حتى ينتهي أمره.</L>
          {trouble}
        </View>
      ) : mode === "clear" ? (
        <View style={{ gap: 14 }}>
          <L>{`يعود الطرد إلى «${carrierStateLook(r.flag?.base_state ?? "").label}»، وتبقى العلامة في السجل مع ما تكتبه.`}</L>
          <Field testID="carrier-flag-resolution" label="ماذا حدث؟" optional name="كيف انتهى أمر الطرد" value={end} onChangeText={setEnd} editable={!busy} maxLength={300} multiline placeholder="مثلاً: وجدته الشركة" />
          {trouble}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {r.flag ? <Note testID="carrier-order-flag" tone="bad" icon="flag" title={`${carrierStateLook(r.flag.kind).label} ${agoWords(r.flag.flagged_at, now)}`}>{r.flag.note}</Note>
            : r.overdue ? <Note tone="warn" icon="clock" title={"تجاوز مدة التحويل" + (late ? " " + countAr(late, DAYS) : "")}>{remitDays > 0 ? `المتفق عليه مع ${r.company_name} ${countAr(remitDays, DAYS)} بعد الاستلام.` : "راجع الشركة لتقبضه."}</Note> : null}
          <Bill facts={prepaid ? [{ label: "دفع الزبون", value: "للإدارة مسبقاً", words: true }, { label: "تدفع لك الشركة", value: "لا شيء", words: true }] : [
            { label: delivered ? "حصّلته الشركة من الزبون" : "تحصّله الشركة من الزبون", value: s.bare(r.cod_amount) },
            fee == null ? { label: "رسومها المتوقعة", value: "غير محددة", words: true } : { label: r.payment ? "رسوم الشركة" : "رسومها المتوقعة", value: fee ? s.less(fee) : s.bare(0) },
            { label: r.payment ? "الصافي لك" : "الصافي المتوقع لك", value: s.m(netOf(r)), total: true }]} />
          <L color={c.muted}>{delivered ? (r.owed_amount > 0 ? `دخل رصيد الشحن ثمن منتجاته ${s.m(r.owed_amount)}، وهو عليك للإدارة.` : "لا يدخل رصيد الشحن من هذا الطلب شيء.") : prepaid ? "لا يدخل رصيد الشحن من هذا الطلب شيء." : say.tone === "off" ? say.rest + "." : "عندما يستلمه الزبون يدخل رصيد الشحن ثمن منتجاته."}</L>
          <Rows>
            {!!r.payment && <Row testID="carrier-order-payment" icon="receipt" title={"ضمن الدفعة " + r.payment.payment_no} note={"قبضتها " + dayWords(r.payment.received_on)} onPress={() => go(() => onOpenPayment(r.payment!.id))} />}
            {!!r.waybill_no && <Row icon="copy" label={`رقم البوليصة ${r.waybill_no}، المس لنسخه`} title={"بوليصة ⁨" + r.waybill_no + "⁩"} note={copied ? "نُسخ رقم البوليصة" : journey || "المس لنسخه"}
              onPress={() => void Clipboard.setStringAsync(r.waybill_no!).then(() => { setCopied(true); buzz("select"); }).catch(() => onNotice("تعذّر نسخ رقم البوليصة", true))} />}
            {!!r.tracking_url && <Row icon="pin" title="تتبّع الطرد" note="في موقع الشركة" onPress={() => void Linking.openURL(r.tracking_url!).catch(() => onNotice("تعذّر فتح رابط التتبّع", true))} />}
            {!readonly && (r.flag ? <Row testID="carrier-flag-edit" icon="flag" title="عدّل العلامة أو أزلها" onPress={() => open("flag")} /> : flaggable(r) ? <Row testID="carrier-flag" icon="flag" title="ضائع أو عليه خلاف" onPress={() => open("flag")} /> : null)}
          </Rows>
        </View>
      )}
    </ShippingWindow>
  );
}
