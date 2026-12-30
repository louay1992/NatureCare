// «طلب شحن»: the page of one parcel. The green leaf says where it is, what to do now and why; the paper under it says who pays whom, the
// company's paper, the products and what else can be done. Every step is recorded from here (./ShippingSteps) and the page stays: after a
// hand-over it says so, offers the waybill to the customer, and leads to the next parcel at the same company.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Linking, View, type ScrollView } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Bill, L, LeafButton, LeafIcon, LeafPage, Note, PageTool, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { canChangePayment, money, phone as dialable } from "../domain/model";
import { api } from "../services/api";
import { clock } from "../domain/operations34";
import { PIECES, countAr } from "../domain/arabic";
import { canEditItems, canHandOff } from "../domain/operations";
import { atCompanyStages, collectionLine, companyStages, noOpsReason, shippingAmounts, shippingOps, trackingLink, whatsappNoticeLink, type ShippingCompany, type ShippingOp } from "../domain/shipping";
import { latestReceipt } from "../domain/shipping-flow";
import { matchesOf } from "../domain/shipping-match";
import { areaOf, leadWords, needOf, nextAt, nextStep, rowWords, stageWord, wasCancelled, type DeskContext, type StepAct } from "../domain/shipping-desk";
import { billOf, didWords, handOverBlock, messagesOf, saidOf, type ParcelMessage } from "../domain/shipping-parcel";
import type { ShippingReceipt } from "../domain/shipping-stock";
import { flaggable, type CarrierOrder } from "../domain/carrier-accounts";
import { agoWords, duesOf, feeOf, netOf } from "../domain/carrier-desk";
import type { Order } from "../domain/types";
import { waLink } from "../domain/whatsapp";
import { AccountOrder, useSay, type FlagDraft } from "./ShippingAccountParts";
import { ShippingJourney } from "./ShippingJourney";
import { buzz } from "./ShippingKit";
import { DewKeys, LeafSay, ParcelHead, ParcelRow, ProductRow, ShippingPage, ShippingWindow } from "./ShippingParts";
import { PaymentPage } from "./ShippingPayments";
import { ShippingReceiptCapture, type ConfirmedReceipt } from "./ShippingReceiptCapture";
import { MessageWindow, NoticeWindow, shareNoticeImage, useShareRun } from "./ShippingShare";
import { ConfirmWindow, EmployeePage, EventsWindow, HandOverPage, ReturnPage, StepNote, forgetDraft, useStep } from "./ShippingSteps";
import { ParcelMenu, RemindFlow, iconOfStep } from "./ShippingWindows";
import type { ShippingPayload } from "./shippingActions";

export type { ShippingPayload };

type Over = null | { kind: "events"; op?: ShippingOp; call?: boolean } | { kind: "confirm" | "hand" | "return" | "menu" | "notice" | "restore" } | { kind: "message"; first?: ParcelMessage["key"] } | { kind: "remind"; asked?: boolean } | { kind: "mark" } | { kind: "paid"; id: string };

export type ShippingSheetProps = {
  order: Order; /** His shipping orders: the next one at the same company, and who could take this parcel. */ orders: Order[];
  currency: string; /** He hides amounts. */ hidden: boolean; readonly: boolean; country: string; /** His reminder text, "" for the usual one. */ template: string;
  context: Omit<DeskContext, "now" | "companies" | "dues" | "orders">; companies: Record<string, ShippingCompany>; /** Pictures of products by their id. */ images: Record<string, string>;
  /** What he pressed on the list: its window stands open at once. */ start?: StepAct;
  /** Runs one step on the server (./shippingActions). Resolves when it is accepted, throws the reason. */ onRun: (op: ShippingOp, payload: ShippingPayload) => Promise<void>;
  /** The order as the server has it now. */ onCheck: () => Promise<Order | null>;
  onClose: () => void; onReassign: () => void; onReceiptUpdated: () => void | Promise<void>;
  /** «طريقة الدفع»: only until the hand-over, and only where the server allows it. */ onChangeMethod?: () => void;
  onRestore?: () => Promise<void>; onRemind: (o: Order) => void; onDetails: () => void; /** The products of an order that has not left him yet. */ onEdit?: () => void; onHandoff?: () => void; onDecision?: () => void; onPayment?: () => void; /** The company's account with him. */ onAccounts: (company?: string) => void;
  /** He marked this parcel with the company, or took the mark away: what the list says of it changed. */ onMarked: () => void;
  /** Its parcel has just come to it from another order. */ taken?: boolean;
  onOpen: (o: Order) => void; onSay: (message: string, bad?: boolean) => void;
};

/** The company by its id. When the app has none yet, the page asks for the list itself and says when it does not come. */
function useCompany(known: ShippingCompany | undefined, id: string | null | undefined) {
  const [state, setState] = useState<{ status: "loading" | "ok" | "error"; rows: ShippingCompany[] }>({ status: "loading", rows: [] }), [round, setRound] = useState(0), need = !known;
  useEffect(() => {
    if (!need) return;
    let live = true;
    api.shippingCompanies().then((rows) => live && setState({ status: "ok", rows: rows as ShippingCompany[] })).catch(() => live && setState({ status: "error", rows: [] }));
    return () => { live = false; };
  }, [need, round]);
  return { company: known ?? state.rows.find((x) => x.id === id), status: known ? "ok" as const : state.status, retry: () => { setState((s) => ({ ...s, status: "loading" })); setRound((n) => n + 1); } };
}
/** The parcel's own line in his account with the company: what it pays him for it, the payment it was in, and the mark he put on it. Without an
 *  answer the page says nothing of these. `remit`: how many days the company has to pay, asked for only when it is late. */
function useAccount(order: Order, enabled: boolean) {
  const [at, setAt] = useState<{ id: string; row: CarrierOrder; remit: number } | null>(null), [round, setRound] = useState(0), id = order.id, no = String(order.order_no), company = order.shipping_company_id, stage = order.shipping_stage;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void api.carrierOrders({ state: "all", company, search: no }).then(async (page) => {
      const row = page.rows.find((r) => r.id === id);
      const remit = row?.overdue ? await api.carrierOverview().then((x) => x.companies.find((k) => k.id === company)?.remit_days ?? 0).catch(() => 0) : 0;
      if (live) setAt(row ? { id, row, remit } : null);
    }).catch(() => {});
    return () => { live = false; };
  }, [enabled, id, no, company, stage, round]);
  const mine = enabled && at?.id === id ? at : null;
  return { row: mine?.row ?? null, remit: mine?.remit ?? 0, set: (row: CarrierOrder) => setAt((was) => ({ id, row: { ...(was?.row ?? row), ...row }, remit: was?.remit ?? 0 })), again: () => setRound((n) => n + 1) };
}

export function ShippingSheet({ order: o, orders, currency, hidden, readonly, country, template, context, companies, images, start, onRun, onCheck, onClose, onReassign, onReceiptUpdated, onChangeMethod, onRestore, onRemind, onDetails, onEdit, onHandoff, onDecision, onPayment, onAccounts, onMarked, taken = false, onOpen, onSay }: ShippingSheetProps) {
  const c = useLeaf(), pageClose = useRef<(() => void) | null>(null), stepClose = useRef<(() => void) | null>(null), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), camera = useRef<(() => void) | null>(null);
  const { company, status, retry } = useCompany(companies[o.shipping_company_id ?? ""], o.shipping_company_id), name = company?.name || "شركة الشحن";
  const ended = o.shipping_stage === "delivered_by_carrier", account = useAccount(o, (ended || companyStages.includes(o.shipping_stage!)) && !readonly), line = account.row, say = useSay(currency, hidden);
  const [now] = useState(() => Date.now());
  const ctx = useMemo<DeskContext>(() => ({ ...context, now, companies: { ...Object.fromEntries(Object.values(companies).map((x) => [x.id, x.name])), ...(company ? { [company.id]: company.name } : null) }, dues: line ? duesOf(null, [line], now) : undefined, orders: new Map(orders.map((x) => [x.id, x])) }), [context, companies, company, now, line, orders]);
  const full = (n: number) => money(n, currency), amount = (n: number) => (hidden ? "•••••" : full(n)), figure = (n: number) => (n < 0 ? say.less(-n) : hidden ? "•••••" : money(n, ""));
  const a = shippingAmounts(o), block = handOverBlock(o, amount), need = needOf(o, ctx), next = nextStep(o, ctx), cancelled = wasCancelled(o), { province, area } = areaOf(o, ctx), place = [province, area], before = ["awaiting_confirmation", "awaiting_handoff"].includes(o.shipping_stage!) && !cancelled;
  const can = shippingOps(o).length > 0 && !readonly, match = matchesOf(o, orders)[0], matched = can && shippingOps(o).includes("reassign") ? match : undefined;
  const dial = dialable(o.customer_phone || "", country || "963"), phone = o.customer_phone || "بلا رقم", track = trackingLink(company?.tracking_url, o.waybill_no), pieces = (o.order_items ?? []).reduce((n, i) => n + i.qty, 0);

  // ---- the company's paper ----
  const [receipts, setReceipts] = useState<ShippingReceipt[]>([]), [updated, setUpdated] = useState<ConfirmedReceipt | null>(null), [uploading, setUploading] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const loadReceipts = useCallback(() => { api.shippingReceiptList(o.id).then((rows) => { if (alive.current) setReceipts(rows); }).catch(() => {}); }, [o.id]);
  const mayHave = !!o.waybill_no;
  useEffect(() => { if (mayHave && !readonly) loadReceipts(); }, [mayHave, readonly, loadReceipts, o.receipt_update_pending]);
  const receipt = latestReceipt(receipts), share = useShareRun(), shareImage = receipt ? () => void share.run("image", () => shareNoticeImage(o, receipt)) : undefined;

  // ---- what stands over the page ----
  const opening = (act?: StepAct): Over => (act === "restore" && onRestore ? { kind: "restore" } : act === "events" && shippingOps(o).length ? { kind: "events" } : !can ? null : act === "confirm" ? { kind: "confirm" } : act === "handoff" ? { kind: "hand" } : act === "receive_return" ? { kind: "return" } : null);
  const [over, setOver] = useState<Over>(() => opening(start)), [show, setShow] = useState(false), [did, setDid] = useState<{ op: ShippingOp; clock: string; waybill?: string } | null>(taken ? { op: "reassign", clock: "" } : null), [copied, setCopied] = useState(false), [landed, setLanded] = useState(0);
  const shut = () => setOver(null);
  const startRef = useRef(start);
  useEffect(() => { if (startRef.current === "receipt") { startRef.current = undefined; const id = setTimeout(() => camera.current?.(), 420); return () => clearTimeout(id); } }, []);

  /** What he wrote about a mark and did not save waits while the page is open. */
  const [mark, setMark] = useState<FlagDraft | null>(null);
  const typed = useRef(""), askAfter = useRef(false), afterStep = useRef<"confirm" | null>(null);
  const step = useStep({
    order: o, readonly, onCheck,
    onRun: (op, payload) => { if (op === "handoff") typed.current = payload.waybill ?? ""; return onRun(op, payload); },
    onDone: (op) => {
      if (op === "handoff") { forgetDraft(o.id); loadReceipts(); }
      const said = didWords(op, o, { company: name, amount: "", clock: "" });
      setDid(said ? { op, clock: clock(Date.now()), waybill: typed.current } : null);
      if (!said) onSay(saidOf(op, o.order_no));
      scroll.current?.scrollTo({ y: 0, animated: false });
      setLanded((n) => n + 1);
    },
  });
  // The window of a step cannot be closed while it saves: it leaves once the answer has been drawn.
  useEffect(() => { if (landed) stepClose.current?.(); }, [landed]);
  // Only one of these stands at a time; the one that has gone no longer answers.
  useLayoutEffect(() => { if (!over) stepClose.current = null; });

  const open = (url: string, failed: string) => Linking.openURL(url).catch(() => onSay(failed, true));
  const call = () => {
    if (!dial) { onSay("لا رقم صالح لهذا الزبون", true); return; }
    void open("tel:" + dial, "تعذّر فتح الاتصال").then(() => { if (can && !step.held && !did) setOver({ kind: "events", call: true }); });
  };
  const act = (what: StepAct) => {
    if (what === "call") return call();
    if (step.held) return;
    setDid(null);
    if (what === "payment") return onPayment?.();
    if (what === "restore") return setOver({ kind: "restore" });
    if (what === "receipt") return camera.current?.();
    if (what === "remind") return setOver({ kind: "remind" });
    if (what === "account") return onAccounts(o.shipping_company_id ?? undefined);
    if (what === "paid") return line?.payment ? setOver({ kind: "paid", id: line.payment.id }) : undefined;
    if (what === "given") { const to = orders.find((x) => x.id === o.reassigned_to); return to ? onOpen(to) : undefined; }
    setOver(opening(what));
  };
  const onGo = (op: ShippingOp) => { if (op === "reassign") onReassign(); else setOver(op === "confirm" ? { kind: "confirm" } : op === "handoff" ? { kind: "hand" } : { kind: "return" }); };
  const updateDone = (value: ConfirmedReceipt | null) => { setUpdated(value); if (!value) return; setDid(null); loadReceipts(); onSay("وصل الإشعار بالاسم الجديد"); void Promise.resolve(onReceiptUpdated()).catch(() => {}); };

  const words = did && didWords(did.op, did.waybill && !o.waybill_no ? { ...o, waybill_no: did.waybill } : o, { company: name, amount: amount(a.total), clock: did.clock });
  const lead = words ? { ...words, tone: did.op === "confirm" ? "" as const : "done" as const } : leadWords(o, ctx, amount), bill = did?.op === "handoff" || !cancelled ? billOf(o, { company: company?.name ?? "الشركة", place: province, account: ended && line ? { fee: feeOf(line), net: netOf(line), owed: Number(line.owed_amount), paid: !!line.payment } : null }) : null;
  const rename = need === "rename" && !updated, collect = collectionLine(o), following = did && did.op !== "confirm" ? nextAt(o, orders, ctx) : null;
  const messages = () => messagesOf(o, { company: company?.name, trackingTemplate: company?.tracking_url, template, days: context.due[o.id]?.days, amount: hidden ? null : full(a.total), place: province });
  const reminder = whatsappNoticeLink(o, null, { purpose: "pickup_reminder", template, days: context.due[o.id]?.days, company: company?.name || null, trackingTemplate: company?.tracking_url ?? null, country: country || undefined });
  const closePage = () => pageClose.current?.();

  // A step that leaves something to do shows it at once; the others lead to the next parcel.
  const goes = did?.op === "confirm" || did?.op === "reassign";
  const main = did && !goes ? null : readonly && !["call", "account", "given"].includes(next?.act ?? "") ? null : next;
  const foot = did && !goes ? (
    <>
      {following && <LeafButton size="large" icon="store" label={following.label} onPress={() => onOpen(following.order)} testID="shipping-next-parcel" />}
      <LeafButton size={following ? "medium" : "large"} kind={following ? "text" : "second"} icon={following ? undefined : "truck"} label={following ? "عد إلى القائمة" : "عد إلى قائمة الشحن"} onPress={closePage} testID="shipping-back-list" />
    </>
  ) : main ? (
      <>
        <LeafButton size="large" kind={["restore", "events", "account", "paid", "given"].includes(main.act) ? "second" : "main"} icon={iconOfStep(main.act)} label={main.label} disabled={step.held || uploading || (main.act === "restore" && !onRestore)} onPress={() => act(main.act)} testID={ended ? "shipping-open-account" : "shipping-main"} />
        {!!main.second && !readonly && <LeafButton kind="text" label={main.second.label} disabled={step.held || uploading} onPress={() => act(main.second!.act)} testID="shipping-second" />}
      </>
    ) : undefined;

  return (
    <>
      <ShippingPage title={"طلب الشحن " + o.order_no} testID="shipping-sheet" onClose={onClose} closeRef={pageClose} closeDisabled={step.busy || uploading}>
        <LeafPage ground tone={lead.tone === "off" ? "off" : lead.tone} scrollRef={scroll} title="طلب شحن" sub={(company ? "مع " + company.name + "، " : "") + stageWord(o, line?.flag && !ended ? line.flag.kind : undefined)} testID="shipping-page"
          tools={<PageTool icon="more" label={"بقية ما تفعله بالطلب " + o.order_no} onPress={() => setOver({ kind: "menu" })} testID="shipping-more-open" />}
          lead={<>
            <ParcelHead no={o.order_no} name={o.customer_name} place={place} line={[company?.name, pieces ? countAr(pieces, PIECES) : ""].filter(Boolean).join("، ")} />
            <LeafSay icon={lead.icon} title={lead.title} say={lead.say} calm={lead.tone === "done"} testID={did?.op === "reassign" ? "reassign-success" : did ? "shipping-success" : "shipping-lead"} />
            {!cancelled && o.shipping_stage !== "reassigned" && <ShippingJourney order={o} />}
            {!did && !cancelled && !ended && o.shipping_stage !== "return_received" && o.shipping_stage !== "reassigned" && <DewKeys items={[
              !!dial && { icon: "phone", label: "اتصال", name: "اتصل بـ" + o.customer_name, onPress: call, testID: "shipping-call" },
              !!dial && { icon: "wa", label: "واتساب", name: "رسالة واتساب إلى " + o.customer_name, onPress: () => setOver({ kind: "message" }), testID: "shipping-whatsapp" },
              o.shipping_stage === "awaiting_handoff" || rename ? { icon: "eye", label: "للموظف", name: "بيانات الطرد بخط كبير لموظف الشركة", onPress: () => setShow(true), testID: "shipping-employee-open" } : !!track && { icon: "pin", label: "التتبّع", name: "تتبّع الشحنة على موقع الشركة", onPress: () => void open(track!, "تعذّر فتح موقع الشركة"), testID: "shipping-track" },
            ]} />}
          </>}
          foot={foot}>
          <View style={{ gap: 14 }}>
            {!over && <StepNote step={step} />}
            {readonly && <Note testID="shipping-readonly" icon="unavailable" tone="warn" title="لا اتصال الآن">تقرأ آخر نسخة على هاتفك. خطوات الشحن تعود مع الاتصال.</Note>}
            {status === "error" && !readonly && <Note testID="shipping-company-error" alert tone="warn" icon="unavailable" title="تعذّر جلب شركة الشحن" action={<LeafButton kind="second" size="small" icon="refresh" label="أعد المحاولة" onPress={retry} />}>رابط التتبّع ورسوم الشركة غير ظاهرة حتى تصل.</Note>}
            {did?.op === "handoff" && <Rows testID="shipping-share-offer">
              {!!dial && <Row testID="shipping-offer-whatsapp" icon="wa" title="أرسل للزبون البوليصة" note={company?.tracking_url ? "ومعها رابط التتبّع" : "هذه الشركة بلا رابط تتبّع"} onPress={() => setOver({ kind: "message", first: "notice" })} />}
              {shareImage && <Row testID="shipping-offer-image" icon="share" title="شارك صورة الإشعار" note={share.error || "واتساب لا يرفقها مع النص، فأرسلها وحدها"} noteColor={share.error ? c.red : undefined} onPress={shareImage} />}
            </Rows>}
            {!did && line?.flag && <Note testID="shipping-mark" tone="bad" icon="flag" title={(line.flag.kind === "lost" ? "علّمته ضائعاً " : "علّمته متنازعاً عليه ") + agoWords(line.flag.flagged_at, now)}
              action={readonly ? undefined : <LeafButton kind="second" size="small" icon="flag" label="عدّل العلامة أو أزلها" ground={c.paper} onPress={() => setOver({ kind: "mark" })} testID="shipping-mark-edit" />}>{line.flag.note}</Note>}
            {!did && need === "again" && <Note icon="edit" tone="warn" title="تغيّر المبلغ بعد موافقته">{`وافق على ${amount(Number(o.shipping_confirmed_total))} وصار ${amount(a.total)}. أكّده مع الزبون قبل أن تسلّم الطرد.`}</Note>}
            {!did && need === "wait" && <Note icon="shield" tone="warn" title="أبقِ الطرد معك">{`اختار الزبون شام كاش مسبقاً، ولم تؤكد الإدارة وصول ${amount(a.total)}. إن سلّمته الآن فقد يصل إليه دون ثمن.`}</Note>}
            {!did && need === "failed" && <Note icon="unavailable" tone="warn" title={"لم تسلّمه الشركة" + (o.captain_note?.trim() ? ": " + o.captain_note.trim() : "")}>الطرد ما زال عند الشركة. اتصل بالزبون، فإن لم يعد يريده اطلب إرجاعه.</Note>}
            {!did && (need === "recall" || need === "collect") && <Note icon="undo" tone="warn" title={need === "collect" ? "الشركة ترجعه إليك" : "مضت مهلة استلامه"}>{need === "collect" ? "استلمه من فرع الشركة وافحص قطعه، ثم سجّل رجوعه لتعود إلى مخزونك." : "اطلب من الشركة إرجاعه، أو سجّل رجوعه إن كان معك الآن."}</Note>}
            {(!did || did.op === "reassign") && (need === "rename" || updated) && (
              <View testID="shipping-update-banner" style={{ gap: 14 }}>
                {rename && <Note tone="warn" icon="tag" title="الطرد عند الشركة ما زال بالاسم القديم">
                  <View style={{ gap: 4 }}>
                    <L><L weight={700}>1. </L>اطلب من الشركة تغيير الاسم إلى <L weight={700}>{o.customer_name}</L>{a.prepaid ? "، وقل إنه مدفوع مسبقاً." : `، والمبلغ إلى ${amount(a.total)}.`}</L>
                    <L><L weight={700}>2. </L>صوّر الإشعار بعد التعديل.</L>
                  </View>
                </Note>}
                <ShippingReceiptCapture order={o} kind="updated" value={updated} onChange={updateDone} onBusy={setUploading} openRef={camera} readonly={readonly || step.held} title="صوّر الإشعار بالاسم الجديد" hint="بعد أن تعدّله الشركة" question="هل الاسم الجديد واضح على الإشعار؟" testID="shipping-receipt" />
              </View>
            )}
            {!did && matched && <Note testID="shipping-match" tone="good" icon="tag" title={before ? "طرد مطابق عند الشركة لم يستلمه أحد" : `الطلب ${matched.order_no} يريد المنتجات نفسها`}
              action={<LeafButton kind="second" size="small" icon="tag" label="استبدال المستلم" onPress={onReassign} testID="shipping-match-open" ground={c.paper} />}>
              {before ? `هو طرد الطلب ${matched.order_no}، بالمنتجات نفسها${areaOf(matched, ctx).province ? " وإلى " + areaOf(matched, ctx).province : ""}. يصل أسرع من طرد جديد.` : "أعطه هذا الطرد وهو عند الشركة، بدل أن يرجع إليك."}</Note>}
            {cancelled && <L color={c.muted}>قطعه بقيت في مخزونك. إن غيّر رأيه أعده إلى العمل، ويبدأ من تأكيد الزبون.</L>}
          </View>

          {!!bill && <View testID="shipping-amounts">
            <Section title={bill.title} />
            <Bill facts={[...bill.lines.map((x) => ({ label: x.label, value: x.words ?? figure(x.value ?? 0), words: !!x.words, testID: x.words && collect && !collect.amount ? "shipping-collection-note" : undefined })), { label: bill.total.label, value: amount(bill.total.value), total: true }, ...(bill.rest ?? []).map((x) => ({ label: x.label, value: figure(x.value ?? 0) }))]} />
            {ended && line?.payment ? <Row testID="shipping-paid-in" icon="receipt" title={"قبضته ضمن الدفعة " + line.payment.payment_no} note="قبضك من الشركة لا ينقص رصيد الشحن" onPress={() => setOver({ kind: "paid", id: line.payment!.id })} style={{ marginTop: 8 }} />
              : ended && bill.owed ? <Note testID="shipping-owed-note" icon="wallet" title={`دخل ثمن المنتجات ${amount(bill.owed)} رصيد الشحن`} style={{ marginTop: 10 }}>هو عليك للإدارة منذ استلم الزبون طرده، سواء قبضت من الشركة أم لا.</Note>
                : <L size={14} color={c.muted} style={{ marginTop: 10 }}>{bill.note}</L>}
          </View>}
          {!cancelled && o.shipping_stage === "return_started" && <View>
            <Section title="من يدفع ولمن" />
            <L color={c.muted}>{(a.prepaid ? "دفع الزبون للإدارة مسبقاً، وهي من تعيد له ماله." : "لم يستلمه الزبون، فلا تدفع لك الشركة عنه شيئاً.") + " لا يدخل رصيد الشحن شيء. إن طلبت الشركة أجرة إرجاع فسجّلها حين تستلمه."}</L>
          </View>}

          {!!o.waybill_no && o.shipping_stage !== "reassigned" && <View>
            <Section title="البوليصة والإشعار" />
            <Rows>
              <Row testID="shipping-waybill-copy" icon="receipt" title={o.waybill_no} label={`رقم البوليصة ${o.waybill_no}، المس لنسخه`} note={copied ? "نُسخ رقم البوليصة" : "المس لنسخ رقم البوليصة"} end={<LeafIcon name={copied ? "check" : "copy"} size={20} color={copied ? c.green : c.muted} />}
                onPress={() => void Clipboard.setStringAsync(o.waybill_no!).then(() => { setCopied(true); buzz("select"); }).catch(() => onSay("تعذّر نسخ رقم البوليصة", true))} />
              {!!track && <Row icon="pin" title="تتبّع الطرد" note={"يفتح موقع " + name} onPress={() => void open(track, "تعذّر فتح موقع الشركة")} />}
              {!!receipt && <Row testID="shipping-notice-open" icon="camera" title={rename ? "الإشعار القديم" : "صورة الإشعار"} note={rename ? "بالاسم القديم، صوّر الجديد" : "تراها المسوّقة أيضاً"} onPress={() => setOver({ kind: "notice" })} />}
            </Rows>
          </View>}

          <Section title={o.shipping_stage === "awaiting_handoff" ? "ضع في الطرد" : "المنتجات"} end={pieces ? countAr(pieces, PIECES) : undefined} />
          <Rows ground>{(o.order_items ?? []).map((i) => <ProductRow key={i.id} name={i.products?.name ?? "منتج"} note={hidden ? undefined : full(Number(i.unit_price) * i.qty)} image={images[i.product_id ?? ""]} qty={i.qty} />)}</Rows>
          <Rows style={{ marginTop: 12 }}>
            {before && !!onChangeMethod && canChangePayment(o) && !readonly && <Row testID="shipping-change-method" icon="cash" title="طريقة الدفع" label="تغيير طريقة الدفع" note={a.prepaid ? "شام كاش مسبقاً للإدارة" : "نقداً لشركة الشحن"} onPress={onChangeMethod} />}
            <Row testID="shipping-details" icon="replyHistory" title="تفاصيل الطلب وسجله" note="العنوان والملاحظات وكل ما جرى عليه" onPress={onDetails} />
          </Rows>

          {can && <View>
            <Section title="تصرّف آخر" />
            <Rows>
              <Row testID="shipping-events-open" icon="flag" title="سجّل ما حدث" note={before ? "لم يرد، ملاحظة، ألغى الزبون" : o.shipping_stage === "return_started" ? "استلمت الطرد الراجع" : "استلمه الزبون، تعذّر، بدأ رجوعه، رجع إليّ"} disabled={step.held} onPress={() => { setDid(null); setOver({ kind: "events" }); }} />
              {matched && <Row testID="shipping-op-reassign-open" icon="tag" title="استبدال المستلم" note="الطرد نفسه عند الشركة لزبون آخر" disabled={step.held} onPress={onReassign} />}
              {line && !line.flag && flaggable(line) && <Row testID="shipping-mark-open" icon="unavailable" title="ضائع أو عليه خلاف مع الشركة" note="علامة لك فقط، لا تغيّر رصيدك" disabled={step.held} onPress={() => setOver({ kind: "mark" })} />}
              {!!onEdit && before && canEditItems(o) && <Row testID="shipping-edit-items" icon="edit" title="عدّل المنتجات" note="بعد الاتفاق مع الزبون، ثم أكّد المبلغ" disabled={step.held} onPress={onEdit} />}
              {!!onHandoff && canHandOff(o) && <Row icon="user" title="أسند الطلب إلى كابتن آخر" note="يصير الطلب كله له بعد أن يقبله" disabled={step.held} onPress={onHandoff} />}
              {!!onDecision && <Row icon="msg" title="اطلب قراراً من الإدارة" onPress={onDecision} />}
            </Rows>
          </View>}
        </LeafPage>
      </ShippingPage>

      {over?.kind === "events" && <EventsWindow order={o} matchNo={matched?.order_no} call={over.call} chosen={over.op} step={step} amount={(n) => (hidden ? null : full(n))} figure={figure} readonly={readonly} none={noOpsReason(o)} closeRef={stepClose} onGo={onGo} onDecision={onDecision} onClose={shut} />}
      {over?.kind === "confirm" && <ConfirmWindow order={o} phone={phone} place={place.filter(Boolean).join("، ")} step={step} money={full} readonly={readonly} closeRef={stepClose} onCall={dial ? () => void open("tel:" + dial, "تعذّر فتح الاتصال") : undefined} onClose={shut} />}
      {over?.kind === "hand" && <HandOverPage order={o} all={orders} company={company} place={place} step={step} readonly={readonly} closeRef={stepClose} onClose={() => { setOver(afterStep.current ? { kind: afterStep.current } : null); afterStep.current = null; }} onShow={() => setShow(true)}
        says={a.prepaid ? "قل له: مدفوع مسبقاً، لا تحصيل." : `قل له: تحصّلون ${amount(a.total)} من الزبون.`} block={block} onBlock={block?.act === "confirm" ? () => { afterStep.current = "confirm"; stepClose.current?.(); } : onPayment} />}
      {over?.kind === "return" && <ReturnPage order={o} company={company} place={place} step={step} matchNo={matched?.order_no} readonly={readonly} closeRef={stepClose} onReassign={onReassign} onClose={shut} />}
      {show && <EmployeePage order={o} phone={phone} place={place} collects={a.prepaid ? null : a.total} currency={currency} onClose={() => setShow(false)} />}
      {over?.kind === "message" && <MessageWindow who={`${o.customer_name}، الطلب ${o.order_no}`} phone={phone} messages={messages()} first={over.first} amountHidden={hidden && !o.waybill_no} onShareImage={shareImage} sharing={share.busy === "image"} shareError={share.error}
        linkOf={(text) => (dial ? waLink(dial, text) : null)} onOpened={(key) => { askAfter.current = key === "remind" && context.due[o.id]?.state === "pickup" && !readonly; }} onClose={() => { setOver(askAfter.current ? { kind: "remind", asked: true } : null); askAfter.current = false; }} />}
      {over?.kind === "notice" && receipt && <NoticeWindow who={`${name}، الطلب ${o.order_no}`} receipt={receipt} old={rename} onShare={shareImage!} sharing={share.busy === "image"} shareError={share.error} onClose={shut} />}
      {over?.kind === "restore" && onRestore && <RestoreWindow order={o} amount={amount(a.total)} readonly={readonly} onRestore={onRestore} onClose={shut} onDone={() => onSay(`الطلب ${o.order_no} في «عليك»، يبدأ من تأكيد الزبون`)} />}
      {over?.kind === "remind" && <RemindFlow queue={[o]} asked={over.asked} textFor={() => decodeURIComponent(reminder?.split("?text=")[1] ?? "")} linkFor={() => reminder} onMark={(x) => { onRemind(x); }} onCall={() => void open("tel:" + dial, "تعذّر فتح الاتصال")} onClose={shut} onError={(m) => onSay(m, true)}
        row={(x) => { const all = rowWords(x, ctx, amount); return <ParcelRow no={x.order_no} name={x.customer_name} place={place} words={all.why ? { ...all, say: all.why, why: null } : all} label={`${x.customer_name}، الطلب ${x.order_no}`} onPress={() => {}} />; }} />}
      {over?.kind === "mark" && line && <AccountOrder start="flag" r={line} now={now} remitDays={account.remit} money={say} readonly={readonly} draft={mark ?? undefined} onDraft={setMark} onBusy={() => {}} onClose={shut} onOpenPayment={(id) => setOver({ kind: "paid", id })}
        onChanged={(r, notice) => { account.set(r); account.again(); scroll.current?.scrollTo({ y: 0, animated: false }); onSay(notice); onMarked(); }} onNotice={onSay} />}
      {over?.kind === "paid" && <PaymentPage id={over.id} money={say} readonly={readonly} onBusy={() => {}} onWait={() => onSay("انتظر لحظة حتى يصل ردّ الخادم على الدفعة")} onClose={(unsure) => { shut(); if (unsure) { account.again(); onMarked(); } }}
        onVoided={(p) => { onSay(`أُلغيت الدفعة ${p.payment_no}. طلباتها «لم تُقبض» من جديد`); account.again(); onMarked(); }} />}
      {over?.kind === "menu" && <ParcelMenu here order={o} step={null} phone={o.customer_phone ?? ""} waUrl={null} onMessage={dial ? () => setOver({ kind: "message" }) : undefined} trackUrl={track} address={o.customer_address ?? ""} readonly={readonly} amount={hidden || a.prepaid ? null : String(a.total)}
        onStep={() => {}} onCall={call} onEvents={can && !step.held ? () => setOver({ kind: "events" }) : undefined} onRemind={atCompanyStages.includes(o.shipping_stage!) && context.due[o.id]?.state === "pickup" && dial && !readonly ? () => setOver({ kind: "remind" }) : undefined}
        onReassign={matched ? onReassign : undefined} onDetails={onDetails} onHandoff={onHandoff && canHandOff(o) && !readonly ? onHandoff : undefined} onDecision={onDecision} onLink={(url) => void open(url, "تعذّر فتح الرابط")} onError={(m) => onSay(m, true)} onClose={shut} />}
    </>
  );
}

/** «تعيد الطلب إلى العمل؟»: it starts again from the customer's agreement, with a new waybill. */
function RestoreWindow({ order: o, amount, readonly, onRestore, onDone, onClose }: { order: Order; amount: string; readonly: boolean; onRestore: () => Promise<void>; onDone: () => void; onClose: () => void }) {
  const c = useLeaf(), closeRef = useRef<(() => void) | null>(null), [busy, setBusy] = useState(false), [done, setDone] = useState(false), [error, setError] = useState(""), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try { await onRestore(); if (alive.current) { onDone(); setDone(true); } } catch (e) { if (alive.current) setError((e as Error).message || "تعذّر إرجاع الطلب إلى العمل."); }
    if (alive.current) setBusy(false);
  };
  useEffect(() => { if (done && !busy) closeRef.current?.(); }, [done, busy]);
  return (
    <ShippingWindow title={`تعيد الطلب ${o.order_no} إلى العمل؟`} testID="shipping-restore" closeRef={closeRef} closeDisabled={busy} onClose={onClose} footer={
      <View style={{ gap: 4 }}>
        {!!error && <L accessibilityRole="alert" size={14} color={c.red} style={{ marginBottom: 6 }}>{error}</L>}
        <LeafButton size="large" icon="undo" label="أعده إلى «أكّد مع الزبون»" busy={busy} disabled={readonly} onPress={() => void run()} testID="shipping-restore-yes" />
        <LeafButton kind="text" label="أبقه ملغى" disabled={busy} onPress={() => closeRef.current?.()} />
      </View>}>
      <L>{`يبدأ من جديد: تؤكد مع ${o.customer_name} المعلومات والمبلغ ${amount}، ثم تسلّمه للشركة ببوليصة جديدة.`}</L>
    </ShippingWindow>
  );
}
