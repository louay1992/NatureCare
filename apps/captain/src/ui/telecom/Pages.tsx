// «خدمات الاتصالات» on the captain's own pages: he takes the cash of who asks and pays for them. What an operation goes through (one request,
// sent once, looked up by the same reference) is the kit's `useTelecom`; here is only how it looks.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, ScrollView, Share, TextInput, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Bill, Chip, Facts, Field, L, LeafButton, LeafIcon, LeafPage, Note, PageList, PageScroll, PageTool, PaperPage, Row, Rows, SearchField, Segments, SkeletonBlock, Squeeze, Strip, leaf, useGutter, useLeaf, useLetters, usePageList } from "@naturecare/ui";
import type { useTelecom } from "@naturecare/ui/src/telecom/Flow";
import { initialFilter, useJournal, useReceipt, type RPC } from "@naturecare/ui/src/telecom/Journal";
import type { Home, Quote, Status, Transfer } from "@naturecare/ui/src/telecom/model";
import type { SoundId } from "@naturecare/ui";
import { validateSyrianMobile } from "../../../../../supabase/functions/_shared/syrian-mobile.ts";
import { money } from "../../domain/model";
import { clock, damascusDay } from "../../domain/operations34";
import type { Preferences } from "../../domain/preferences";
import { dayWords } from "../../domain/sales";
import { KINDS, NETS, amountsOf, choose, kindOf, netOf, networkOf, ownWords, returned, serviceOf, telecomFace, telecomMissing, telecomRow, telecomShare, type TelecomDraft, type TelecomKind, type TelecomNet } from "../../domain/telecom";
import { HoldToConfirm } from "../DeliveryConfirm";
import { Nothing } from "../sale/Gallery";
import { Lead, OverPage, Window } from "../sale/parts";
import { CustodyFlow, Hands } from "./parts";
import { quoteFor } from "@naturecare/ui/src/telecom/model";

const TITLE = "خدمات الاتصالات", SUB = "تحصّل المبلغ نقداً، ويزيد عهدتك";
const spoken = (phone: string) => phone.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3");
const when = (at: string) => `${dayWords(damascusDay(at))}، ${clock(at).replace(" ", "\u00a0")}`;
type Say = (text: string, icon?: string, room?: number) => void;
type Shared = { flow: ReturnType<typeof useTelecom>; rpc: RPC; prefs: Preferences; currency: string; sound: (id: SoundId) => void; say: Say; onStatement: () => void };

/** The service pays from his custody: his own account is open first. */
export function TelecomGate() {
  return <PaperPage title={TITLE} sub={SUB}><PageScroll><Nothing icon="lock" title="حسابك مقفل" note="افتح حسابك أولاً، ثم عد إلى الخدمة." /></PageScroll></PaperPage>;
}

export function TelecomPages({ registerBack, offline, ...props }: Shared & { /** Nothing new is sent now. An operation whose result is not known stays, to be asked about. */ offline: boolean; /** Android's back key and the head's arrow, before the page is left. */ registerBack: (back: (() => boolean) | null) => void }) {
  const { flow, sound } = props, { page, home } = flow, side = useGutter(), c = useLeaf();
  // The amount he touched, and that he chose the network himself: both are his until the operation is done.
  const [wish, setWish] = useState<number | null>(null), [fixed, setFixed] = useState(false), [asked, setAsked] = useState(false);
  const receipt = useRef<(() => void) | null>(null), after = useRef<(() => void) | null>(null), number = useRef<React.ElementRef<typeof TextInput>>(null);
  const clear = () => { setWish(null); setFixed(false); setAsked(false); };
  const step = () => {
    if (page.key === "receipt") { receipt.current?.(); return true; }
    return page.key === "sending" || page.key === "checking";
  };
  const latest = useRef(step);
  useEffect(() => { latest.current = step; });
  // The connection is back: the prices are read again, and what he had written stands.
  const back = useRef(() => {}), was = useRef(offline);
  useEffect(() => { back.current = () => { if (page.key === "offline" || page.key === "form") flow.refresh(); }; });
  useEffect(() => { if (was.current && !offline) back.current(); was.current = offline; }, [offline]);
  useEffect(() => { registerBack(() => latest.current()); return () => registerBack(null); }, [registerBack]);
  const log = page.key === "journal" || (page.key === "receipt" && page.journal), lost = page.key === "unknown" || page.key === "checking", reading = page.key === "loading" || page.key === "checking" || page.key === "sending";
  const draft: TelecomDraft = { ...flow.draft, kind: flow.draft.kind ?? "" }, missing = home ? telecomMissing(home, draft, wish) : null, service = serviceOf(draft.net, draft.kind);
  const tariff = home?.tariffs.find((t) => t.service === service && t.version === draft.version);
  const change = (next: Partial<Omit<TelecomDraft, "version">>, amount = wish, own = fixed) => { if (home) flow.setDraft(choose(home, draft, next, amount, own)); };
  const review = () => {
    if (!home || reading) return;
    if (missing || !service) { setAsked(true); if (missing === "phone") number.current?.focus(); return; }
    const quote = quoteFor(home, service, draft.version, draft.phone);
    if (quote) flow.review(quote); else flow.refresh();
  };
  const foot = log || (offline && !lost && page.key !== "sending") || page.key === "offline" || !home || !home.tariffs.length ? undefined
    : lost ? <LeafButton testID="telecom-check" kind="gold" icon="replyWait" label={page.key === "checking" ? "جارٍ التحقق" : "تحقّق من النتيجة"} busy={page.key === "checking"} onPress={flow.refresh} />
    : (
      <View style={{ gap: 10 }}>
        {tariff && <View testID="telecom-total" style={{ flexDirection: "row-reverse", alignItems: "baseline", flexWrap: "wrap", justifyContent: "space-between", columnGap: 12, paddingHorizontal: 2 }}><L>تحصّل من صاحب الخط</L><L size={20} weight={700}>{flow.mask ? "••••" : money(tariff.price, props.currency)}</L></View>}
        <LeafButton testID="telecom-review" label="راجع العملية" soft={!!missing} busy={page.key === "loading"} onPress={review} />
      </View>
    );
  // Nothing was read yet: what stands is the place of what comes, or why it did not come.
  const early = lost || page.key === "sending" ? null : offline ? <Nothing icon="unavailable" title="الخدمة تحتاج اتصالاً" note="لا تحصّل مبلغاً قبل أن يعود الاتصال. ما أرسلته من قبل في السجل." /> : page.key === "offline" ? <Nothing alert icon="unavailable" title="لم تصل الأسعار" note="لا تحصّل مبلغاً قبل أن يعود الاتصال." action={<LeafButton icon="refresh" label="أعد المحاولة" onPress={flow.refresh} />} />
    : !home ? <FormLoading /> : !home.tariffs.length ? <Nothing icon="phone" title="الخدمة متوقفة الآن" note="لا تحصّل مبلغاً لها. عملياتك السابقة في السجل." action={<LeafButton kind="second" icon="refresh" label="تحقّق مرة ثانية" busy={page.key === "loading"} onPress={flow.refresh} />} /> : null;
  return (
    <View style={{ flex: 1 }}>
      <PaperPage title={TITLE} sub={SUB} foot={foot} testID="telecom-page" refresh={offline ? undefined : log ? { refreshing: false, onRefresh: () => flow.retry((n) => n + 1) } : lost ? undefined : { refreshing: page.key === "loading" && !!home, onRefresh: flow.refresh }}
        strip={<Strip inset={side} label="خدمات الاتصالات" value={log ? "log" : "new"} onChange={(next) => { if (reading) return; if (next === "log") flow.list(); else { sound("step_back"); flow.leave(); } }}
          items={[{ key: "new", label: "عملية جديدة", testID: "telecom-new" }, { key: "log", label: "السجل", testID: "telecom-log" }]} />}>
        {log ? <Log {...props} /> : (
          <PageScroll keyboardDismissMode="on-drag" gap={16}>
            {lost && <Note testID="telecom-lost" alert icon="replyWait" tone="warn" title="النتيجة غير مؤكدة">لم يتأكد وصول الطلب، فلا ترسله مرة ثانية. نتحقق بالرقم المرجعي نفسه، فلا يُشحن الخط مرتين.</Note>}
            {!lost && !!flow.notice && !offline && page.key === "form" && <Note testID="telecom-notice" alert icon="info" tone="warn">{ownWords(flow.notice)}</Note>}
            {early ?? (home && (
              <View pointerEvents={reading || lost ? "none" : "auto"} style={{ gap: 18, opacity: lost ? 0.5 : 1 }}>
                {home.held > 0 && !lost && (
                  <Rows style={{ marginBottom: -8 }}><Row testID="telecom-held" icon="hourglass" tone="warn" title="بانتظار تأكيد الشركة" note="افتح ما ينتظر في السجل" end={<L weight={700}>{flow.mask ? "••••" : money(home.held, "")}</L>} onPress={() => { flow.setFilter({ ...initialFilter, status: "wait" }); flow.list(); }} /></Rows>
                )}
                <View>
                  <Segments<TelecomKind | "credit"> role="radio" label="نوع الخدمة" value={draft.kind || "credit"} onChange={(key) => { sound("step_next"); change({ kind: key === "credit" ? "" : key }); }}
                    items={(Object.keys(KINDS) as TelecomKind[]).map((key) => ({ key: key || "credit", label: KINDS[key].name, testID: "telecom-kind_" + KINDS[key].id }))} />
                  <L size={13} color={c.muted} style={{ marginTop: 4 }}>{KINDS[draft.kind ?? ""].line}</L>
                </View>
                <Phone field={number} draft={draft} asked={asked} fixed={fixed} home={home} onPhone={(phone) => change({ phone })} onNet={(net) => { sound("step_next"); setFixed(true); change({ net }, wish, true); }} />
                <Amounts home={home} draft={draft} chosen={tariff?.amount ?? (service ? null : wish)} asked={asked && missing === "amount"} onChoose={(amount) => { sound("tap"); setWish(amount); change({}, amount); }} />
              </View>
            ))}
          </PageScroll>
        )}
      </PaperPage>
      {((page.key === "review" && !offline) || page.key === "sending") && <Review {...props} quote={page.quote} before={page.key === "review" ? page.previousPrice : undefined} sending={page.key === "sending"} />}
      {page.key === "receipt" && (
        <Receipt key={page.row.request_id} {...props} original={page.row} closeRef={receipt} onClosed={() => { if (!page.journal) clear(); const next = after.current; after.current = null; (next ?? flow.leave)(); }}
          onNew={(row) => {
            after.current = () => {
              clear();
              if (!row) { flow.reset(); return; }
              // What he chose stands again, but the number is written anew: the line itself may be what was wrong.
              setWish(row.amount); setFixed(true);
              flow.again({ net: netOf(row.service), kind: kindOf(row.service), phone: "", version: home?.tariffs.find((t) => t.service === row.service && t.amount === row.amount)?.version ?? "" });
            };
            receipt.current?.();
          }} />
      )}
    </View>
  );
}

/** The line he pays for, and its network, which the number tells by itself. */
function Phone({ field, home, draft, asked, fixed, onPhone, onNet }: { field: React.RefObject<React.ElementRef<typeof TextInput> | null>; home: Home; draft: TelecomDraft; asked: boolean; fixed: boolean; onPhone: (phone: string) => void; onNet: (net: TelecomNet) => void }) {
  const c = useLeaf(), [on, setOn] = useState(false), kind = KINDS[draft.kind ?? ""], check = validateSyrianMobile(draft.phone), guess = networkOf(draft.phone), service = serviceOf(draft.net, draft.kind);
  const wrong = !!draft.phone && (["characters", "direction", "too_long"].includes(check.error ?? "") || (check.error === "prefix" && draft.phone.length >= 3));
  const error = wrong ? "رقم موبايل سوري يبدأ بـ 09 من عشرة أرقام" : asked && !check.valid ? "اكتب الرقم كاملاً" : undefined;
  const other = fixed && guess && draft.net && guess !== draft.net ? guess : null, off = draft.net && !home.tariffs.some((t) => t.service === service);
  return (
    <View style={{ gap: 10 }}>
      <Field ref={field} testID="telecom-phone" ltr label={kind.phone} placeholder="09" keyboardType="phone-pad" autoComplete="off" maxLength={32} value={on ? draft.phone : spoken(draft.phone)} onFocus={() => setOn(true)} onBlur={() => setOn(false)} onChangeText={onPhone} error={error} />
      <View accessibilityRole="radiogroup" accessibilityLabel="الشبكة" style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        {(Object.keys(NETS) as TelecomNet[]).map((net) => {
          const picked = draft.net === net;
          return (
            <Squeeze key={net} testID={"telecom-net-" + net} accessibilityRole="radio" accessibilityLabel={NETS[net]} aria-checked={picked} accessibilityState={{ checked: picked }} hitSlop={5} onPress={() => { if (!picked || !fixed) onNet(net); }}
              face={[{ flexDirection: "row-reverse", alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 14, backgroundColor: picked ? c.tint : c.wash }, leaf("chip"), { borderRadius: 14, borderBottomLeftRadius: 5 }]}>
              {picked && <LeafIcon name="check" size={16} color={c.primary} />}<L weight={picked ? 700 : 400} color={picked ? c.primary : c.muted}>{NETS[net]}</L>
            </Squeeze>
          );
        })}
        <L size={13} color={asked && check.valid && !draft.net ? c.red : c.muted}>{fixed && draft.net ? "اخترتها أنت" : guess && check.valid ? "عُرفت من الرقم" : check.valid ? "اختر شبكة هذا الرقم" : "تُعرف من الرقم"}</L>
      </View>
      {other && !off && <Note icon="info" tone="warn">{`هذا من أرقام ${NETS[other]}. تأكد من الشبكة مع صاحب الخط.`}</Note>}
      {off && draft.net && <Note testID="telecom-off" icon="unavailable" tone="warn" title={`«${kind.name}» متوقفة على ${NETS[draft.net]} الآن`}>اختر خدمة أخرى، أو جرّب لاحقاً. لا تحصّل مبلغاً لها.</Note>}
    </View>
  );
}

function Amounts({ home, draft, chosen, asked, onChoose }: { home: Home; draft: TelecomDraft; chosen: number | null; asked: boolean; onChoose: (amount: number) => void }) {
  const c = useLeaf(), letters = useLetters(), side = useGutter(), { width } = useWindowDimensions(), all = amountsOf(home, draft.net, draft.kind), room = Math.min(width, 760) - side * 2, columns = Math.max(2, Math.floor((room + 8) / (84 * letters + 8)));
  const per = Math.min(columns, 3), kind = KINDS[draft.kind ?? ""];
  if (!all.length) return null;
  return (
    <View>
      <L weight={700}>{kind.ask}</L>
      <View accessibilityRole="radiogroup" accessibilityLabel="المبلغ" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
        {all.map((a) => <Chip key={a.amount} role="radio" testID={"telecom-amount-" + a.amount} label={money(a.amount, "").trim()} name={money(a.amount, "ل.س") + (a.version === null ? "، غير متوفر الآن" : "")} on={chosen === a.amount} disabled={a.version === null} onPress={() => onChoose(a.amount)} style={{ width: (room - 8 * (per - 1)) / per - 0.5 }} />)}
      </View>
      {asked ? <L accessibilityRole="alert" size={13} weight={700} color={c.red} style={{ marginTop: 8 }}>اختر المبلغ</L> : all.some((a) => a.version === null) && <L size={13} color={c.muted} style={{ marginTop: 8 }}>الباهت منها غير متوفر الآن.</L>}
    </View>
  );
}

/** The last look before it is sent: the number large enough to be read aloud, what he takes, and what he will owe. */
function Review({ flow, prefs, currency, quote: q, before, sending }: Shared & { quote: Quote; before?: number; sending: boolean }) {
  const c = useLeaf(), { width } = useWindowDimensions(), letters = useLetters(), close = useRef<(() => void) | null>(null), hidden = flow.mask, kind = KINDS[kindOf(q.service)], cash = (n: number) => (hidden ? "••••" : money(n, currency)), plain = (n: number) => (hidden ? "••••" : money(n, "").trim());
  const send = () => flow.confirm({ quote: q, previousPrice: before }), said = `حصّلت ${cash(q.price)}، أرسل ${kind.send}`;
  const main = before !== undefined ? <LeafButton testID="telecom-reprice" label="راجعت السعر الجديد" icon="check" onPress={send} />
    : hidden && !sending ? <LeafButton testID="telecom-reveal" icon="eye" label="أظهر المبلغ قبل التأكيد" onPress={flow.toggle} />
    : prefs.deliveryHold === "tap" ? <LeafButton testID="telecom-confirm" label={sending ? "تُرسَل العملية" : said} busy={sending} onPress={send} />
    : <HoldToConfirm testID="telecom-confirm" icon="" prefs={prefs} pending={sending} pendingLabel="تُرسَل العملية" action={"تأكيد " + kind.name} label={said} onConfirm={send} />;
  return (
    <Window testID="telecom-review-window" title="راجع قبل الإرسال" closeRef={close} closeDisabled={sending} onClose={() => { if (!sending) flow.leave(); }}
      footer={<View style={{ gap: 4 }}>{main}<LeafButton testID="telecom-edit" kind="text" label="عدّل" disabled={sending} onPress={() => close.current?.()} /></View>}>
      <View style={{ gap: 14 }}>
        {before !== undefined && <Note testID="telecom-moved" alert icon="refresh" tone="warn" title="تغيّر السعر قبل الإرسال">{`كان المجموع ${cash(before)} وصار ${cash(q.price)}. لم يُرسل شيء.`}</Note>}
        <View>
          <L color={c.muted}>اقرأ الرقم لصاحبه. لا تستطيع استرجاع شحن وصل إلى رقم آخر.</L>
          <L accessibilityLabel={"الرقم " + q.phone.split("").join(" ")} size={Math.min(30, (Math.min(width, 600) * 0.108) / letters)} weight={800} style={{ lineHeight: undefined, marginTop: 2 }}>{"\u2066" + spoken(q.phone) + "\u2069"}</L>
          <L weight={700}>{`${kind.name} ${cash(q.amount)}، ${NETS[netOf(q.service)]}`}</L>
        </View>
        <Hands way="in" />
        <Bill facts={[{ label: "المبلغ", value: plain(q.amount) }, { label: "فرق السعر", value: plain(q.price - q.amount) }, { label: "تحصّل منه الآن", value: cash(q.price), total: true }]} />
        <CustodyFlow before={q.available} after={q.available + q.price} hidden={hidden} say="تزيد مرة واحدة، وتعود كما كانت إن رُفضت العملية" />
      </View>
    </Window>
  );
}

const STATES: [Status | null, string][] = [[null, "الكل"], ["wait", "تنتظر"], ["accept", "تمّت"], ["reject", "مرفوضة"], ["refunded", "مستردّة"]];
/** Every operation he made, the newest first, one page of the server's journal at a time. */
function Log({ flow, rpc }: Shared) {
  const c = useLeaf(), side = useGutter(), { contentContainerStyle } = usePageList(), { filter, setFilter } = flow;
  const { page, results, failed, newer, older, cursor } = useJournal({ filter, change: setFilter, c: true, rpc, changed: flow.changed, attempt: flow.attempt });
  const paged = !!cursor || !!older, seeking = !!filter.query || !!filter.status;
  const head = (
    <View style={{ gap: 12, paddingBottom: 6 }}>
      <SearchField testID="telecom-search" label="ابحث في السجل" placeholder="الرقم أو الخدمة أو رقم العملية" value={filter.query} onChange={(query) => setFilter({ ...filter, query })} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup" accessibilityLabel="الحالة" style={{ marginHorizontal: -side, transform: [{ scaleX: -1 }] }} contentContainerStyle={{ paddingHorizontal: side, gap: 8 }}>
        {STATES.map(([key, label]) => <View key={label} style={{ transform: [{ scaleX: -1 }] }}><Chip role="radio" testID={"telecom-state-" + (key ?? "all")} label={label} on={filter.status === key} onPress={() => setFilter({ ...filter, status: key })} /></View>)}
      </ScrollView>
      {seeking && paged && <L size={13} color={c.muted}>البحث في هذه الصفحة من السجل فقط.</L>}
      {failed && <Note alert icon="info" tone="bad" title="لم يتحدّث السجل" action={<LeafButton size="small" kind="second" icon="refresh" label="أعد المحاولة" onPress={() => flow.retry((n) => n + 1)} />}>{page ? "ما تراه آخر ما وصل." : "تحقّق من الاتصال، ثم أعد المحاولة."}</Note>}
      {!page && !failed && <RowsLoading />}
    </View>
  );
  return (
    <PageList>
      <FlatList data={results ?? []} keyExtractor={(r) => r.request_id} contentContainerStyle={contentContainerStyle} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" ListHeaderComponent={head}
        renderItem={({ item: r }) => {
          const line = telecomRow(r), price = flow.mask ? "••••" : money(r.price, "").trim();
          return <Row testID={"telecom-row-" + r.transfer_no} icon={line.icon} tone={line.tone} title={line.title} note={`\u2066${r.phone}\u2069، ${line.state}.\n${when(r.created_at)}`} end={<L weight={700}>{price}</L>} chevron={false} label={`العملية ${r.transfer_no}، ${line.title}، ${line.state}، ${flow.mask ? "المبلغ مخفي" : price}، ${when(r.created_at)}`} onPress={() => flow.open(r)} />;
        }}
        ListEmptyComponent={page ? <Nothing icon={seeking ? "search" : "phone"} title={seeking || cursor ? "لا عملية مطابقة هنا" : "لا عمليات بعد"} note={!seeking ? "تظهر كل عملية هنا فور إرسالها." : paged ? "انتقل إلى صفحة أخرى من السجل، أو اختر «الكل»." : filter.query ? "جرّب كلمة أقصر، أو اختر «الكل»." : "اختر «الكل» لترى بقية عملياتك."} /> : undefined}
        ListFooterComponent={newer || older ? <View style={{ flexDirection: "row-reverse", gap: 10, paddingTop: 14 }}>{newer && <LeafButton kind="quiet" label="الأحدث" onPress={newer} style={{ flex: 1 }} />}{older && <LeafButton kind="quiet" label="الأقدم" onPress={older} style={{ flex: 1 }} />}</View> : undefined} />
    </PageList>
  );
}

/** One operation, followed until its result comes: who holds the cash, what it did to what he owes, and what to do next. */
function Receipt({ flow, rpc, currency, say, original, closeRef, onClosed, onNew, onStatement }: Shared & { original: Transfer; closeRef: React.MutableRefObject<(() => void) | null>; onClosed: () => void; /** With the refused one, its choices stand again. */ onNew: (row?: Transfer) => void }) {
  const c = useLeaf(), { r, error, update } = useReceipt({ original, c: true, rpc, changed: flow.changed, outcome: flow.outcome });
  const face = telecomFace(r), back = returned(r), hidden = flow.mask, cash = (n: number) => (hidden ? "••••" : money(n, currency)), plain = (n: number) => (hidden ? "••••" : money(n, "").trim()), reference = r.transfer_ref ?? r.provider_order_id;
  const line = useMemo(() => telecomRow(r), [r]);
  const lead = (
    <View testID="telecom-lead" accessibilityLiveRegion="polite">
      <Lead over={<View style={{ paddingBottom: 14 }}><Hands way={back ? "out" : "in"} done={!back} /></View>} label={face.title} value={face.amount} hidden={hidden} currency={currency}>
        <L weight={700} color="#FFFFFF" style={{ marginTop: 6 }}>{`${line.title}، \u2066${r.phone}\u2069`}</L>
        <L color="#FFFFFF">{face.text || when(r.updated_at)}</L>
      </Lead>
    </View>
  );
  const foot = r.status === "reject" ? <LeafButton testID="telecom-again" icon="edit" label="راجع نوع الخدمة والرقم" onPress={() => onNew(r)} />
    : r.status === "wait" ? <LeafButton testID="telecom-update" kind="second" icon="refresh" label="حدّث الحالة" onPress={update} />
    : <LeafButton testID="telecom-another" kind="second" icon="plus" label="عملية جديدة" onPress={() => onNew()} />;
  return (
    <OverPage testID="telecom-receipt" onLeaf closeRef={closeRef} onClose={onClosed}>
      <LeafPage ground tone={face.tone} title={`عملية الاتصالات ${r.transfer_no}`} lead={lead} foot={foot} tools={[<PageTool key="eye" icon={hidden ? "eye" : "eyeoff"} label={hidden ? "أظهر المبالغ" : "أخفِ المبالغ"} onPress={flow.toggle} />]}>
        <View style={{ gap: 12 }}>
          {error && <Note alert icon="info" tone="warn" title="لم تتحدّث الحالة">ما تراه آخر حالة مؤكدة. لا تُعد الإرسال.</Note>}
          <Bill><Facts style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 }} items={[{ label: "المبلغ", value: plain(r.amount) }, { label: "فرق السعر", value: plain(r.price - r.amount) }, { label: back ? "تعيده له" : "حصّلته منه", value: cash(r.price), total: true }]} /></Bill>
          <CustodyFlow done before={r.balance_before} after={back ? r.balance_before : r.balance_after} hidden={hidden} say={back ? "زادت ثم عادت كما كانت" : r.status === "wait" ? `زادت ${cash(r.price)} مؤقتاً` : `زادت ${cash(r.price)}`} />
          <Rows>
            <Row testID="telecom-share" icon="share" chevron={false} title="شارك الإيصال مع صاحب الخط" note="الرقم والمبلغ والحالة، دون عهدتك" onPress={() => void Share.share({ message: telecomShare(r, currency) }).catch(() => {})} />
            {!!reference && <Row icon="copy" chevron={false} title="انسخ مرجع الشركة" note={"\u2066" + reference + "\u2069"} onPress={() => void Clipboard.setStringAsync(reference).then(() => say("نُسخ مرجع الشركة", "copy", 88)).catch(() => {})} />}
            <Row testID="telecom-statement" icon="receipt" title="حركاتها في العهدة" onPress={onStatement} />
          </Rows>
          <L size={14} color={c.muted}>{`أُرسلت ${when(r.created_at)}`}</L>
        </View>
      </LeafPage>
    </OverPage>
  );
}

function FormLoading() {
  const block = (width: number | `${number}%`, height: number) => <View style={[{ overflow: "hidden", width }, leaf("chip")]}><SkeletonBlock width="100%" height={height} /></View>;
  return (
    <View testID="telecom-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ قراءة الأسعار" accessibilityState={{ busy: true }} accessibilityLiveRegion="polite" style={{ alignItems: "flex-end", gap: 14 }}>
      {block("100%", 56)}<SkeletonBlock width="26%" height={13} />{block("100%", 54)}
      <View style={{ flexDirection: "row-reverse", gap: 8 }}>{block(84, 38)}{block(62, 38)}</View>
      <SkeletonBlock width="22%" height={13} />
      {[0, 1].map((n) => <View key={n} style={{ flexDirection: "row-reverse", gap: 8, width: "100%" }}>{[0, 1, 2].map((i) => <View key={i} style={[{ flex: 1, overflow: "hidden" }, leaf("chip")]}><SkeletonBlock width="100%" height={48} /></View>)}</View>)}
    </View>
  );
}
function RowsLoading() {
  return (
    <View testID="list-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ قراءة السجل" accessibilityState={{ busy: true }}>
      {[0, 1, 2, 3].map((n) => <View key={n} style={{ flexDirection: "row-reverse", gap: 14, paddingVertical: 11, alignItems: "center" }}><View style={[{ overflow: "hidden" }, leaf("tile")]}><SkeletonBlock width={48} height={44} /></View><View style={{ flex: 1, alignItems: "flex-end", gap: 9 }}><SkeletonBlock width={n % 2 ? "44%" : "56%"} height={14} /><SkeletonBlock width="68%" height={11} /></View><SkeletonBlock width={56} height={14} /></View>)}
    </View>
  );
}
