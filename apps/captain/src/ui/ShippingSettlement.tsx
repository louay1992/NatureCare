// «حساب شركات الشحن»: the captain's own accounts with the shipping companies (server: 20261205150000, section 6).
// The owner's rule (5 December 2026): the price of a shipping order falls on him, owed to NatureCare, when the company delivers it, like a
// delivery order; that is his «رصيد الشحن», the one figure of the first page. What a company owes him is between them, and the administration
// does not step in: each company has its page with what it has not paid, what has not reached the customer, what is lost or disputed (marked by
// him, 20261205210000_carrier_order_flags) and what he received from it. From there he records a payment, and takes a statement as a file.
//
// The pages and windows open over one another here, and the app's one back listener asks the last of them first (`backRef`): the answer never
// depends on the order listeners were added in. While a payment, a void or a mark is on its way nothing leaves.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Chip, DewButton, L, LeafButton, LeafPage, Note, PageTool, Row, Rows, SearchField, Section, SkeletonBlock, SkeletonRegion, Strip, useGutter, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { countAr } from "../domain/arabic";
import { DAYS } from "../domain/shipping-desk";
import { accountSay, companyOwes, flaggedSays, paymentSays, shortCompany } from "../domain/carrier-desk";
import { carrierSearch, carrierTabsFor, morePayments, type CarrierCompany, type CarrierOrder, type CarrierOverview, type CarrierPayment, type CarrierTab } from "../domain/carrier-accounts";
import { AccountOrder, AccountRow, MoneyLead, MoreRows, said, usePages, useSay, type FlagDraft, type Say } from "./ShippingAccountParts";
import { ExportPage } from "./ShippingExport";
import { newDraft, PaymentPage, readDue, RecordPage, type PayDraft } from "./ShippingPayments";
import { BackSteps, ParcelsLoading, ShippingPage, ShippingWindow, useBackButton } from "./ShippingParts";
import { Empty } from "./primitives";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const RESULTS = { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" };

type Props = {
  currency: string; /** His name, on the statements he takes. */ captain?: string; hidden: boolean; readonly?: boolean;
  onOrder?: (id: string) => void; onNotice: (text: string, error?: boolean) => void;
  /** True while a payment, a void or a mark is on its way: the app keeps him here until the answer shows. */ onBusy?: (busy: boolean) => void;
  /** The company whose account he asked for from his parcels: it stands open over the others. */ start?: string | null; /** It has been opened, so the next visit starts at the companies. */ onStarted?: () => void;
  /** «سدّد للإدارة». */ onPay?: () => void; /** The movements of his balance. */ onLedger?: () => void; /** Days and fees of shipping. */ onSettings?: () => void;
};
/** `backRef` receives the answer to the phone's Back, which the app asks before its own: true when a page or a window here took it. */
export function ShippingSettlementScreen({ backRef, ...props }: Props & { backRef?: React.MutableRefObject<(() => boolean) | null> }) {
  return <BackSteps backRef={backRef}><Accounts {...props} /></BackSteps>;
}
function Accounts({ currency, captain = "", hidden, readonly, start = null, onStarted, onOrder, onNotice, onBusy, onPay, onLedger, onSettings }: Props) {
  const c = useLeaf(), s = useSay(currency, hidden), [now, setNow] = useState(() => Date.now());
  const [o, setO] = useState<CarrierOverview | null>(null), [error, setError] = useState(""), [reading, setReading] = useState(false), [version, setVersion] = useState(0);
  const [company, setCompany] = useState<string | null>(start), [flagged, setFlagged] = useState(false);
  const [order, setOrder] = useState<CarrierOrder | null>(null), [payment, setPayment] = useState<string | null>(null), [record, setRecord] = useState<string | null>(null), [exporting, setExporting] = useState<{ company: string | null } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, PayDraft>>({}), [marks, setMarks] = useState<Record<string, FlagDraft | null>>({}), next = useRef<(() => void) | null>(null), flaggedClose = useRef<(() => void) | null>(null);
  const late = useRef({ onBusy, onStarted });
  useEffect(() => { late.current = { onBusy, onStarted }; });
  useEffect(() => { late.current.onStarted?.(); return () => { late.current.onBusy?.(false); }; }, []);
  const keep = (id: string, draft: PayDraft) => setDrafts((was) => ({ ...was, [id]: draft }));
  const busy = useCallback((on: boolean) => late.current.onBusy?.(on), []);
  const wait = () => onNotice("انتظر لحظة حتى يصل ردّ الخادم على الدفعة");

  const load = useCallback(async () => {
    setReading(true);
    try { setO(await api.carrierOverview()); setError(""); setNow(Date.now()); } catch (e) { setError(said(e)); } finally { setReading(false); }
  }, []);
  // Loads start after the render that asked for them.
  useEffect(() => { let on = true; queueMicrotask(() => { if (on) void load(); }); return () => { on = false; }; }, [load]);
  /** The totals and every list on the screen again, after something changed or may have. */
  const reload = useCallback(() => { void load(); setVersion((n) => n + 1); }, [load]);
  const refresh = { refreshing: reading && !!o, onRefresh: reload };
  const remit = (r: CarrierOrder) => o?.companies.find((x) => x.id === r.company_id)?.remit_days ?? 0;
  const rowOf = (r: CarrierOrder, open: (r: CarrierOrder) => void = setOrder) => <AccountRow key={r.id} testID={"carrier-order-" + r.order_no} no={r.order_no} name={r.customer_name} money={s} say={accountSay(r, now, remit(r))} onPress={() => open(r)} />;

  const co = company ? o?.companies.find((x) => x.id === company) ?? null : null, troubles = o?.totals.flagged?.count ? flaggedSays(o.totals.flagged) : null;
  const { find, head } = useFinder("حساب شركات الشحن", undefined, null, version, rowOf);
  const root = find ?? (!o ? (
    error ? <Empty icon="unavailable" title="تعذّر جلب الحساب" detail={error}><LeafButton size="small" icon="refresh" label="أعد المحاولة" busy={reading} onPress={() => void load()} /></Empty> : <CompaniesLoading />
  ) : (
    <View>
      {!!error && <Note alert tone="bad" icon="unavailable" title="هذه الأرقام من آخر قراءة" action={<LeafButton kind="second" size="small" icon="refresh" ground={c.paper} label="أعد المحاولة" busy={reading} onPress={() => void load()} />}>{error}</Note>}
      <Section first={!error} title="ما تدفعه لك الشركات" />
      <L color={c.muted} style={{ paddingBottom: 6 }}>بينك وبينها. قبضه لا يغيّر ما عليك للإدارة.</L>
      <Rows testID="shipping-companies">
        {o.companies.map((x) => {
          const w = companyOwes(x.due);
          return <Row key={x.id} testID={"shipping-company-" + x.id} icon="store" tone={w.late ? "warn" : undefined} title={x.name} note={w.late ? undefined : w.say} end={x.due.count ? s.bare(x.due.net) : undefined}
            label={[x.name, w.say, w.late, x.due.count ? s.m(x.due.net) : ""].filter(Boolean).join("، ")} onPress={() => setCompany(x.id)}>
            {w.late && <L size={14} color={c.muted}>{w.say}، <L size={14} weight={700} color={c.warn}>{w.late}</L></L>}
          </Row>;
        })}
      </Rows>
      {!o.companies.length && <Empty icon="store" title="لا شركات شحن مفعّلة لك" detail="تظهر هنا كل شركة تسلّمها طرداً." />}
      {troubles && <Rows style={{ marginTop: 12 }}><Row testID="shipping-flagged" icon="flag" tone="bad" title={troubles.title} note={troubles.say} end={s.bare(o.totals.flagged!.total)} label={`${troubles.title}، ${troubles.say}، ${s.m(o.totals.flagged!.total)}`} onPress={() => setFlagged(true)} /></Rows>}
      <Rows style={{ marginTop: 12 }}>
        <Row testID="shipping-export" icon="note" title="كشف الشركات" note="PDF أو Excel، كل الطرود والدفعات" onPress={() => setExporting({ company: null })} />
        {!!onSettings && <Row testID="shipping-accounts-settings" icon="gear" title="مواعيد الشحن ورسومه" onPress={onSettings} />}
      </Rows>
      {!o.totals.due.count && o.companies.length > 0 && <L color={c.muted} style={{ marginTop: 12 }}>كل طرد يستلمه زبونه يظهر هنا حتى تسجّل قبض ثمنه.</L>}
    </View>
  ));

  return (
    <>
      <LeafPage testID="shipping-accounts-screen" refresh={find ? undefined : refresh} {...head}
        lead={find ? null : (
          <MoneyLead testID="shipping-summary" amountTestID="shipping-owed" label="عليك للإدارة من الشحن" value={o?.owed_to_company} word={o ? undefined : error ? "تعذّر جلبه" : " "} hidden={hidden} currency={currency}
            say="ثمن منتجات استلمها الزبائن. يزيد عند استلام كل طرد، ولا ينقص إلا عندما تسدّده للإدارة.">
            {(onPay || onLedger) && (
              <View style={[row, { gap: 10, marginTop: 16 }]}>
                {!!onPay && <View style={{ flex: 1 }}><LeafButton testID="shipping-pay" kind="ivory" size="large" icon="payout" label="سدّد للإدارة" onPress={onPay} /></View>}
                {!!onLedger && <DewButton testID="shipping-ledger" icon="replyHistory" label="حركات الرصيد" size={62} onPress={onLedger} />}
              </View>
            )}
          </MoneyLead>
        )}>
        {root}
      </LeafPage>

      {co && o && (
        <CompanyPage key={co.id} co={co} now={now} money={s} readonly={readonly} version={version} refresh={refresh} rowOf={rowOf} draft={drafts[co.id]} remit={co.remit_days}
          onClose={() => setCompany(null)} onRecord={() => { if (!drafts[co.id]) keep(co.id, newDraft()); setRecord(co.id); }} onExport={() => setExporting({ company: co.id })} onPayment={setPayment} />
      )}
      {exporting && o && <ExportPage overview={o} start={exporting.company} captain={captain} money={s} onClose={() => setExporting(null)} onNotice={onNotice} />}
      {record && o && drafts[record] && (
        <RecordPage overview={o} company={record} draft={drafts[record]} now={now} money={s} onBusy={busy} onWait={wait} onPay={onPay} onDraft={(draft) => keep(record, draft ?? newDraft())}
          onSaved={reload} onClose={(unsure) => { setRecord(null); if (unsure) reload(); }} />
      )}
      {flagged && (
        <ShippingWindow title="طرود عليها مشكلة" detail="خارج الحساب حتى تنتهي" testID="shipping-flagged-sheet" closeRef={flaggedClose} onClose={() => { setFlagged(false); const go = next.current; next.current = null; go?.(); }}>
          <OrderList state="flagged" company={null} version={version} rowOf={(r) => rowOf(r, (x) => { next.current = () => setOrder(x); flaggedClose.current?.(); })} empty={<Empty icon="flag" title="لا طرود معلّمة" detail="علّم الطرد الضائع أو المتنازع عليه من صفحته." />} />
        </ShippingWindow>
      )}
      {order && <AccountOrder key={order.id} r={order} now={now} remitDays={remit(order)} money={s} readonly={readonly} draft={marks[order.id] ?? undefined} onDraft={(mark) => setMarks((was) => ({ ...was, [order.id]: mark }))} onBusy={busy} onClose={() => setOrder(null)} onOpenOrder={onOrder} onOpenPayment={setPayment} onNotice={onNotice}
        onChanged={(r, notice) => { setOrder((was) => (was && was.id === r.id ? { ...was, ...r } : was)); onNotice(notice); reload(); }} />}
      {payment && <PaymentPage key={payment} id={payment} money={s} readonly={readonly} onBusy={busy} onWait={wait} onClose={(unsure) => { setPayment(null); if (unsure) reload(); }}
        onVoided={(p) => { onNotice(`أُلغيت الدفعة ${p.payment_no}. طلباتها «لم تُقبض» من جديد`); reload(); }} />}
    </>
  );
}

type RowOf = (r: CarrierOrder) => React.ReactNode;
/** The head of an account: its name, or a search box in its place that finds a parcel in every state. */
function useFinder(title: string, sub: string | undefined, company: string | null, version: number, rowOf: RowOf) {
  const [on, setOn] = useState(false), [typed, setTyped] = useState(""), [q, setQ] = useState("");
  // It waits for a short pause in typing, so each key does not call the server.
  useEffect(() => { const t = setTimeout(() => setQ(carrierSearch(typed)), 350); return () => clearTimeout(t); }, [typed]);
  const stop = () => { setOn(false); setTyped(""); setQ(""); };
  useBackButton(on, stop);
  return {
    head: on ? { back: stop, backLabel: "رجوع إلى الحساب", middle: <SearchField testID="shipping-search" label="ابحث في الطرود" placeholder="رقم الطلب، البوليصة، الاسم، الهاتف" value={typed} onChange={setTyped} autoFocus /> }
      : { title, sub, tools: <PageTool icon="search" label="ابحث في الطرود" onPress={() => setOn(true)} testID="shipping-search-open" /> },
    find: on ? <Found company={company} q={q} waits={carrierSearch(typed) !== q} version={version} rowOf={rowOf} onClear={() => setTyped("")} /> : null,
  };
}
function Found({ company, q, waits, version, rowOf, onClear }: { company: string | null; q: string; /** He is still typing. */ waits: boolean; version: number; rowOf: RowOf; onClear: () => void }) {
  const c = useLeaf();
  if (!q && !waits) return <L testID="shipping-search-note" color={c.muted}>{`يبحث في كل طرد ${company ? "وصل هذه الشركة" : "وصل أي شركة"}: رقم الطلب، البوليصة، الاسم، الهاتف.`}</L>;
  return <OrderList state="all" search={q} waits={waits || !q} company={company} version={version} rowOf={rowOf} count
    empty={<Empty icon="search" title="لا طلب يطابق البحث" detail="جرّب رقم الطلب أو البوليصة أو الهاتف."><LeafButton kind="second" size="small" label="امسح البحث" onPress={onClear} /></Empty>} />;
}

/** Parcels in one state, page after page. */
function OrderList({ state, company, search = "", waits, version, rowOf, empty, count }: { state: "due" | "in_flight" | "flagged" | "all"; company: string | null; search?: string; waits?: boolean; version: number; rowOf: RowOf; empty: React.ReactNode; count?: boolean }) {
  const c = useLeaf(), list = usePages<CarrierOrder>([state, company, search].join("|"), version, async (offset) => {
    // A search goes as he typed it: the server also reads a phone in any form and finds a waybill as it is.
    const page = await api.carrierOrders({ state, company, search, offset });
    return { rows: page.rows, total: page.total, more: (shown) => shown < page.total };
  }, !waits);
  if (list.error && !waits) return <ListBroken text={list.error} onRetry={list.retry} />;
  if (waits || !list.rows) return <ParcelsLoading label="جارٍ جلب الطرود" rows={3} />;
  if (!list.rows.length) return <>{empty}</>;
  return (
    <View>
      {count && <L testID="shipping-search-note" accessibilityLiveRegion="polite" size={14} color={c.muted} style={{ paddingTop: 4, paddingBottom: 6 }}>{countAr(list.total ?? list.rows.length, RESULTS)} في كل الحالات</L>}
      <Rows>{list.rows.map((r) => rowOf(r))}</Rows>
      <MoreRows list={list} testID="shipping-more" />
    </View>
  );
}
const ListBroken = ({ text, onRetry }: { text: string; onRetry: () => void }) => <Empty icon="unavailable" title="تعذّر جلب القائمة" detail={text}><LeafButton size="small" icon="refresh" label="أعد المحاولة" onPress={onRetry} /></Empty>;

/** The late ones alone: the server lists every unpaid parcel, newest first, so all of them are read to find the late. */
function LateOrders({ company, version, rowOf }: { company: string; version: number; rowOf: RowOf }) {
  const list = usePages<CarrierOrder>("late|" + company, version, async () => ({ rows: (await readDue(company)).filter((r) => r.overdue), total: null, more: () => false }));
  if (list.error) return <ListBroken text={list.error} onRetry={list.retry} />;
  if (!list.rows) return <ParcelsLoading label="جارٍ جلب المتأخرة" rows={2} />;
  return list.rows.length ? <Rows>{list.rows.map((r) => rowOf(r))}</Rows> : <Empty icon="checkc" title="لا طلبات متأخرة الآن" />;
}

function PaymentList({ company, version, money: s, onOpen }: { company: string; version: number; money: Say; onOpen: (id: string) => void }) {
  const list = usePages<CarrierPayment>("payments|" + company, version, async (offset) => {
    const page = await api.carrierPayments(company, offset);
    return { rows: page.rows, total: page.total ?? null, more: (shown) => morePayments(shown, page) };
  });
  if (list.error) return <ListBroken text={list.error} onRetry={list.retry} />;
  if (!list.rows) return <ParcelsLoading label="جارٍ جلب الدفعات" rows={2} />;
  if (!list.rows.length) return <Empty icon="receipt" title="لم تسجّل أي دفعة" detail="سجّل كل مبلغ تقبضه من الشركة لتعرف ما بقي لك عندها." />;
  return (
    <View>
      <Rows>
        {list.rows.map((p) => {
          const gone = !!p.voided_at, title = "الدفعة " + p.payment_no + (gone ? "، ملغاة" : ""), say = paymentSays(p, s.m);
          return <PaymentRow key={p.id} p={p} gone={gone} title={title} say={say} money={s} onOpen={() => onOpen(p.id)} />;
        })}
      </Rows>
      <MoreRows list={list} testID="shipping-payments-more" />
    </View>
  );
}
function PaymentRow({ p, gone, title, say, money: s, onOpen }: { p: CarrierPayment; gone: boolean; title: string; say: string; money: Say; onOpen: () => void }) {
  const c = useLeaf(), amount = Number(p.received_amount);
  return <Row testID={"carrier-payment-" + p.payment_no} icon={gone ? "xc" : "receipt"} tone={gone ? "plain" : undefined} title={title} titleColor={gone ? c.muted : undefined} note={say} label={`${title}، ${say}، ${s.m(amount)}`}
    end={gone ? <L color={c.muted} style={{ textDecorationLine: "line-through" }}>{s.bare(amount)}</L> : s.bare(amount)} onPress={onOpen} />;
}

/** One company: what it owes him, its parcels by where their money stands, and what he received from it. */
function CompanyPage({ co, now, remit, money: s, readonly, version, refresh, rowOf, draft, onClose, onRecord, onExport, onPayment }: {
  co: CarrierCompany; now: number; remit: number; money: Say; readonly?: boolean; version: number; refresh: { refreshing: boolean; onRefresh: () => void }; rowOf: RowOf; draft?: PayDraft;
  onClose: () => void; onRecord: () => void; onExport: () => void; onPayment: (id: string) => void;
}) {
  return (
    <ShippingPage title={co.name} testID="shipping-company-page" onClose={onClose} backLabel="رجوع إلى حساب الشركات">
      <CompanyBody co={co} now={now} remit={remit} money={s} readonly={readonly} version={version} refresh={refresh} rowOf={rowOf} draft={draft} onRecord={onRecord} onExport={onExport} onPayment={onPayment} />
    </ShippingPage>
  );
}
function CompanyBody({ co, remit, money: s, readonly, version, refresh, rowOf, draft, onRecord, onExport, onPayment }: Omit<Parameters<typeof CompanyPage>[0], "onClose">) {
  const c = useLeaf(), side = useGutter(), [tab, setTab] = useState<CarrierTab>("due"), [lateOnly, setLateOnly] = useState(false), { find, head } = useFinder(co.name, co.active ? undefined : "لا تستلم طروداً جديدة الآن", co.id, version, rowOf);
  const due = co.due, short = shortCompany(co.name), begun = !!draft && Object.keys(draft.picked).length > 0, counts: Partial<Record<CarrierTab, number>> = { due: due.count, in_flight: co.in_flight.count, flagged: co.flagged?.count }, late = lateOnly && due.overdue > 0;
  const why = readonly ? "التسجيل متوقف الآن" : !due.count && !draft?.sent ? "لا طلبات تنتظر القبض من هذه الشركة" : "";
  return (
    <LeafPage ground refresh={find ? undefined : refresh} tone={due.count ? "" : "done"} {...head}
      lead={find ? null : due.count ? <MoneyLead testID="shipping-company-lead" amountTestID="shipping-company-net" label={"تدفع لك " + short} value={due.net} hidden={s.hidden} currency={s.currency} say={due.fees ? `بعد رسوم تحصيلها المتوقعة ${s.m(due.fees)}.` : "لا رسوم تحصيل محددة لها، فقد تدفع أقل."} />
        : <MoneyLead testID="shipping-company-lead" word="قبضت كل ما عليها" say="كل طرد يستلمه زبونه يظهر هنا حتى تسجّل قبض ثمنه." hidden={s.hidden} currency={s.currency} />}
      foot={find ? undefined : (
        <View style={{ gap: 4 }}>
          <LeafButton testID="shipping-record" size="large" icon="payout" label={begun ? "أكمل تسجيل الدفعة" : "سجّل ما قبضته من " + short} disabled={!!why} hint={why || undefined} onPress={onRecord} />
          <LeafButton testID="shipping-company-export" kind="text" icon="note" label="كشف هذه الشركة" onPress={onExport} />
        </View>
      )}>
      {find ?? (
        <View>
          <Strip label="طرود الشركة ودفعاتها" inset={side} edge={c.bg} value={tab} onChange={setTab} items={carrierTabsFor(co.flagged, tab).map((t) => ({ ...t, count: counts[t.key] || undefined, testID: "shipping-tab-" + t.key }))} />
          <View key={tab} style={{ paddingTop: 12 }}>
            {tab === "due" ? (
              <View style={{ gap: 8 }}>
                {due.overdue > 0 && <View style={row}><Chip testID="shipping-overdue" icon="clock" label={remit > 0 ? `المتأخرة عن ${countAr(remit, DAYS)}` : "المتأخرة"} count={due.overdue} on={late} onPress={() => setLateOnly(!late)} /></View>}
                {late ? <LateOrders company={co.id} version={version} rowOf={rowOf} /> : <OrderList state="due" company={co.id} version={version} rowOf={rowOf} empty={<Empty icon="checkc" title="لا شيء عليها الآن" />} />}
              </View>
            ) : tab === "in_flight" ? (
              <View style={{ gap: 6 }}>
                {co.in_flight.count > 0 && <L color={c.muted}>تحصّل الشركة ثمنها عندما يستلمها الزبائن. لا تدفع لك عنها شيئاً الآن.</L>}
                <OrderList state="in_flight" company={co.id} version={version} rowOf={rowOf} empty={<Empty icon="truck" title="لا طرود في الطريق مع هذه الشركة" />} />
              </View>
            ) : tab === "flagged" ? (
              <View style={{ gap: 6 }}>
                {!!co.flagged?.count && <L color={c.muted}>خارج حساب «لم تُقبض» و«لم تصل» حتى تنتهي مشكلتها.</L>}
                <OrderList state="flagged" company={co.id} version={version} rowOf={rowOf} empty={<Empty icon="flag" title="لا طرود معلّمة" detail="علّم الطرد الضائع أو المتنازع عليه من صفحته." />} />
              </View>
            ) : <PaymentList company={co.id} version={version} money={s} onOpen={onPayment} />}
          </View>
        </View>
      )}
    </LeafPage>
  );
}

/** The companies while they are read. */
const CompaniesLoading = () => (
  <SkeletonRegion label="جارٍ جلب حساب الشركات" testID="shipping-accounts-loading">
    <View style={{ gap: 24, paddingTop: 10 }}>
      <SkeletonBlock width="48%" height={19} style={{ alignSelf: "flex-end" }} />
      {[0, 1, 2].map((i) => (
        <View key={i} style={[row, { gap: 14 }]}>
          <SkeletonBlock width={48} height={44} radius={16} />
          <View style={{ flex: 1, gap: 8, alignItems: "flex-end" }}><SkeletonBlock width={i % 2 ? "44%" : "36%"} height={16} /><SkeletonBlock width={i % 2 ? "52%" : "66%"} height={13} /></View>
          <SkeletonBlock width={62} height={16} />
        </View>
      ))}
    </View>
  </SkeletonRegion>
);
