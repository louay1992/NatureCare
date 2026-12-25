// Deposits into the investment wallet: a new request (cash through the area's captain, or Sham Cash when the server
// enables it), the list of requests, and one request with its steps, its next action and its events.
//
// Sending a request never adds balance: every screen says so, and the wallet changes only when the server confirms.
// Waiting for a captain or for verification is a calm, still state with the time of the request and a way to refresh:
// never a spinner without an end, never a promised time. The app never asks for a Sham Cash password or login code.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSound } from "../../sound/SoundProvider";
import { Keyboard, Linking, Platform, Pressable, Share, TextInput, View } from "react-native";
import { fold } from "../storefront/catalogue";
import { Buffer } from "buffer";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { Banknote, CircleX, FileCheck2, Hourglass, ImagePlus, MapPin, PhoneCall, RefreshCw, Search, ShieldCheck, Smartphone, Trash2, TriangleAlert } from "lucide-react-native";
import { ChoiceCards, CopyCode, Segmented, StateGlyph, StatePanel, EventTimeline, useToast } from "@naturecare/ui";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { themedStyles, usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { ServerError } from "../api";
import { localPhone } from "../model";
import { safeUrl, StateBadge } from "../parts";
import { Sheet, useSheetClose } from "../storefront/controls";
import { investApi, signedProofUrl, uploadProof } from "./api";
import { imageProblem } from "../media/imagePrep";
import { compressPhoto, PhotoError } from "../media/webImage";
import { actorName, channelName, depositCorrected, depositOpen, depositShownLabel, depositShownMeaning, eventMeaning, requestsCount } from "./labels";
import { AmountInput, BusyBar, DetailSkeleton, Divider, Line, ListPage, LoadProblem, money, Page, Panel, PendingPanel, PressCard, ReceiptPaper, RowsSkeleton, rtl, StaleNote, tabular, TermLine, when, useSize } from "./parts";
import { amountProblem, cashProblems, cleanReference, draftKey, parseAmount, proofPath, proofProblem, rangeHint, referenceProblem, writeOutcome } from "./rules";
import { confirmationIsNews, markConfirmationSeen, useBackGuard, useInvest, useLoaded } from "./session";
import { financialDeposit, limitedHome } from "./gate";
import type { Deposit, DepositArea, DepositOptions } from "./types";
import { depositNext, depositSteps, mergeRows, type Step } from "./view";
import { useCloseWhenFree } from "./Picker";
import { usePendingWrite } from "./write";

// Deposits the server has just returned in this visit: their screen opens on them at once.
const justRead = new Map<string, Deposit>();
const remember = (deposit: Deposit) => { justRead.set(deposit.id, deposit); return deposit; };
const noBalanceYet = "إرسال الطلب لا يضيف رصيداً. يُضاف المبلغ إلى محفظتكِ بعد تأكيد استلامه فقط.";

type CashDraft = { amount: number; area: string; name: string; phone: string; note: string };

// The cash form she has not sent yet, per account (in memory only, like justRead): Back from the form no longer loses
// the amount and the note. Forgotten once the request is sent or she drops a pending one («لا أريدها»).
type CashFields = { raw: string; area: string; name: string; phone: string; note: string };
const cashDrafts = new Map<string, CashFields>();
const cashOrder = ["amount", "area", "name", "phone", "note"] as const;
/** The first field that still needs her, in the order the form shows them. */
function firstCashProblem(problems: Partial<Record<(typeof cashOrder)[number], string>>) {
  return cashOrder.find((key) => !!problems[key]) ?? null;
}
type ShamDraft = { amount: number };
const validCash = (v: Record<string, unknown>) => typeof v.amount === "number" && typeof v.area === "string" && typeof v.name === "string" && typeof v.phone === "string";
const validSham = (v: Record<string, unknown>) => typeof v.amount === "number" && v.amount > 0;

// ---- A new deposit ------------------------------------------------------------------------------------------------
export function DepositNewScreen({ channel: asked }: { channel?: "cash" | "shamcash" }) {
  const { home } = useInvest();
  return financialDeposit(home) ? <FinancialDeposit initial={asked} /> : <InvestmentDeposit asked={asked} />;
}

// Keep the wallet composer and QR module out of initial web startup. Retry a failed chunk in place.
function FinancialDeposit({ initial }: { initial?: "cash" | "shamcash" }) {
  const [loaded, setLoaded] = useState<typeof import("./FinancialDeposit") | false | null>(null);
  useEffect(() => {
    if (loaded !== null) return;
    let active = true;
    import("./FinancialDeposit").then(m => { if (active) setLoaded(m); }, () => { if (active) setLoaded(false); });
    return () => { active = false; };
  }, [loaded]);
  if (loaded) return <loaded.FinancialDeposit initial={initial} />;
  return <Page>{loaded === false ? <Banner tone="warning" message="تعذّر تحميل الإيداع." action={{
    title: "إعادة المحاولة", onPress: () => setLoaded(null),
  }} /> : <DetailSkeleton rows={3} />}</Page>;
}

function InvestmentDeposit({ asked }: { asked?: "cash" | "shamcash" }) {
  const { home, nav } = useInvest();
  const color = usePalette();
  const options = useLoaded(() => investApi.depositOptions(), []);
  const [chosen, setChosen] = useState<"cash" | "shamcash" | null>(asked ?? null);
  const data = options.data;
  const both = !!data && data.cash.enabled && data.shamcash.enabled;
  const only = data && !both ? (data.cash.enabled ? "cash" : data.shamcash.enabled ? "shamcash" : null) : null;
  const channel = (chosen && data?.[chosen].enabled ? chosen : null) ?? only;
  useBackGuard(() => {
    if (both && chosen) { setChosen(null); return true; }
    return false;
  });
  if (options.loading) return <Page><DetailSkeleton rows={4} /></Page>;
  if (!data) return <Page><LoadProblem connection={options.connection} message={options.error} onRetry={() => void options.reload()} /></Page>;
  if (!data.cash.enabled && !data.shamcash.enabled) return (
    <Page><StatePanel testID="invest-deposit-off" icon={<CircleX size={28} color={color.brand} strokeWidth={1.8} />} title="الإيداع غير متاح الآن"
      body="أوقفت الإدارة قنوات الإيداع مؤقتاً. يمكنكِ التحويل من رصيدكِ المالي إن كان التحويل متاحاً."
      action={home.features.transfers ? <Button small variant="secondary" title="تحويل من الرصيد المالي" onPress={() => nav.replace({ k: "transfer", direction: "to_invest" })} /> : undefined} /></Page>
  );
  if (!channel) return (
    <Page testID="invest-deposit-channel">
      <Txt kind="heading" accessibilityRole="header">كيف تودعين؟</Txt>
      <ChoiceCards testID="invest-deposit-channels" label="قناة الإيداع" value={null} onChange={setChosen} options={[
        { key: "cash", title: "نقداً عبر الكابتن", detail: "يستلم كابتن منطقتكِ المبلغ منكِ ويؤكد الاستلام", testID: "invest-channel-cash",
          icon: <Banknote size={22} color={color.brand} strokeWidth={1.8} /> },
        { key: "shamcash", title: "شام كاش", detail: "تحوّلين من تطبيق شام كاش ثم تدخلين رقم العملية هنا", testID: "invest-channel-shamcash",
          icon: <Smartphone size={22} color={color.brand} strokeWidth={1.8} /> },
      ]} />
      <Panel tone="soft" style={{ padding: space.md }}><TermLine text={noBalanceYet} /></Panel>
    </Page>
  );
  return channel === "cash" ? <CashForm options={data} /> : <ShamStart options={data} />;
}

function CashForm({ options }: { options: DepositOptions }) {
  const { owner, home, hidden, changed, nav } = useInvest();
  const color = usePalette();
  const notify = useNotify();
  const currency = options.currency || home.currency;
  const cash = options.cash;
  const [kept] = useState(() => cashDrafts.get(owner));
  const defaults = { area: cash.last_area_id && cash.areas.some((item) => item.id === cash.last_area_id) ? cash.last_area_id : "", name: cash.contact?.name ?? "", phone: cash.contact?.phone ?? "" };
  const [raw, setRaw] = useState(kept?.raw ?? "");
  const [area, setArea] = useState<string>(kept?.area && cash.areas.some((item) => item.id === kept.area) ? kept.area : defaults.area);
  const [name, setName] = useState(kept?.name ?? defaults.name);
  const [phone, setPhone] = useState(kept?.phone ?? defaults.phone);
  const [note, setNote] = useState(kept?.note ?? "");
  // Each field says what is wrong once she has left it (or asked for the review), not while she is still typing it.
  const [shown, setShown] = useState(false);
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const touch = (key: (typeof cashOrder)[number]) => setTouched((current) => (current.has(key) ? current : new Set(current).add(key)));
  const told = (key: (typeof cashOrder)[number]) => shown || touched.has(key);
  const amountInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const nameInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const noteInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  useEffect(() => {
    const wrote = !!raw || !!note.trim() || area !== defaults.area || name !== defaults.name || phone !== defaults.phone;
    if (wrote) cashDrafts.set(owner, { raw, area, name, phone, note });
    else cashDrafts.delete(owner);
  }, [owner, raw, area, name, phone, note, defaults.area, defaults.name, defaults.phone]);
  const [reviewing, setReviewing] = useState(false);
  const [picking, setPicking] = useState(false);
  const write = usePendingWrite<CashDraft, Deposit>({ storageKey: draftKey(owner, "cash"), valid: validCash,
    call: (draft) => investApi.cashDeposit(draft.id, draft.amount, draft.area, draft.name, draft.phone, draft.note || null),
    // The request carries its own id: reading it answers whether it arrived.
    check: (draft) => investApi.deposit(draft.id) });
  const amount = parseAmount(raw);
  const form = { amount, area, name, phone, note };
  const problems = cashProblems(form, cash, currency);
  const ready = !Object.keys(problems).length;
  const place = cash.areas.find((item) => item.id === area);
  useBackGuard(() => {
    if (write.busy) return true;
    if (reviewing) { setReviewing(false); write.setError(""); return true; }
    return false;
  });
  // `retry`: the pending request is sent again (her explicit choice). `check`: only the read-only check by its id.
  async function send(retry: boolean, check = false) {
    Keyboard.dismiss();
    const result = check ? await write.resolve() : await write.send(retry ? null : { amount: amount!, area, name: name.trim().replace(/\s+/g, " "), phone: localPhone(phone), note: note.trim() });
    if (result.ok) {
      cashDrafts.delete(owner);
      notify(true); changed();
      nav.replace({ k: "deposit", id: remember(result.result).id, fresh: !check });
    } else if (result.outcome === "refused" || result.outcome === "moved" || result.outcome === "off") {
      // A lost reply is not a failure: nothing is known yet, so nothing is signalled.
      notify(false);
      if (result.outcome !== "refused") { setReviewing(false); changed(); }
    }
  }
  if (write.pending === undefined) return <Page><DetailSkeleton rows={4} /></Page>;
  if (write.pending) return (
    <Page testID="invest-cash-pending">
      <PendingPanel title="طلب إيداع لم يصلنا تأكيده" state={write} onCheck={() => void send(true, true)} onRun={() => void send(true)} onDrop={() => { cashDrafts.delete(owner); void write.drop(); }}>
        <Line label="المبلغ" value={money(write.pending.amount, currency, hidden)} strong />
        <Line label="القناة" value={channelName("captain_cash")} />
        <Line label="وقت المحاولة" value={when(new Date(write.pending.at).toISOString())} ltr />
      </PendingPanel>
    </Page>
  );
  if (options.open.cash > 0) return (
    <Page testID="invest-cash-open">
      <StatePanel icon={<Hourglass size={28} color={color.goldInk} strokeWidth={1.8} />} tone="gold" title="لديكِ طلب إيداع نقدي مفتوح"
        body="يمكن فتح طلب نقدي واحد في كل مرة. تابعي الطلب الحالي أو ألغيه قبل إرسال طلب جديد."
        action={<Button small variant="secondary" title="متابعة الطلب الحالي" onPress={() => nav.replace({ k: "deposits" })} />} />
    </Page>
  );
  return (
    <Page testID="invest-cash-form" footer={reviewing
      ? <Button send title="إرسال طلب الإيداع" loading={write.busy} onPress={() => void send(false)} />
      : <Button title="مراجعة الطلب" onPress={() => {
        setShown(true);
        if (ready) { Keyboard.dismiss(); setReviewing(true); return; }
        // Straight to the first problem: its field takes the focus (inside the tap, so Safari raises the keyboard), or
        // the area list opens.
        const first = firstCashProblem(problems);
        if (first === "area") { Keyboard.dismiss(); setPicking(true); return; }
        ({ amount: amountInput, name: nameInput, phone: phoneInput, note: noteInput } as const)[first ?? "amount"].current?.focus();
      }} />}>
      {!reviewing ? (
        <>
          <View style={[rtl, { gap: space.sm }]}><Banknote size={20} color={color.brand} strokeWidth={1.8} aria-hidden /><Txt kind="heading" accessibilityRole="header" style={{ flex: 1 }}>إيداع نقدي عبر الكابتن</Txt></View>
          <AmountInput testID="invest-cash-amount" label="مبلغ الإيداع" currency={currency} raw={raw} onRaw={setRaw} error={shown || raw ? problems.amount : undefined}
            hint={rangeHint(cash, currency) || undefined} inputRef={amountInput} />
          <View style={{ gap: space.xs }}>
            <Txt kind="small" tone="soft">منطقة التسليم</Txt>
            <PressCard testID="invest-cash-area" onPress={() => setPicking(true)} label={place ? `منطقة التسليم: ${place.name}، ${place.province}` : "اختيار منطقة التسليم"} hint="يفتح قائمة المناطق" style={{ padding: space.md }}>
              <View style={[rtl, { gap: space.sm }]}>
                <MapPin size={20} color={color.brand} strokeWidth={1.8} aria-hidden />
                <Txt style={{ flex: 1 }} tone={place ? "ink" : "soft"}>{place ? `${place.name} · ${place.province}` : "اختاري المنطقة"}</Txt>
                <Txt kind="small" tone="brand">{place ? "تغيير" : "اختيار"}</Txt>
              </View>
            </PressCard>
            {told("area") && !!problems.area && <Txt kind="caption" tone="danger" selectable accessibilityLiveRegion="polite">{problems.area}</Txt>}
          </View>
          <Field label="اسم من يسلّم المبلغ" value={name} onChangeText={setName} onBlur={() => touch("name")} error={told("name") ? problems.name : undefined} maxLength={80}
            inputRef={nameInput} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => phoneInput.current?.focus()} />
          <Field label="رقم الموبايل للتواصل" value={phone} onChangeText={setPhone} onBlur={() => touch("phone")} ltr keyboardType="phone-pad" inputMode="tel" error={told("phone") ? problems.phone : undefined} maxLength={20}
            inputRef={phoneInput} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => noteInput.current?.focus()} />
          <Field label="ملاحظة للكابتن (اختيارية)" value={note} onChangeText={setNote} onBlur={() => touch("note")} multiline maxLength={300} error={told("note") ? problems.note : undefined} hint="مثلاً: الوقت المناسب للاستلام."
            inputRef={noteInput} />
          <Panel tone="soft" style={{ padding: space.md }}><TermLine text={noBalanceYet} /></Panel>
        </>
      ) : (
        <>
          <Panel testID="invest-cash-review">
            <Txt kind="heading" accessibilityRole="header">راجعي طلب الإيداع</Txt>
            <Line label="المبلغ" value={money(amount, currency)} strong />
            <Line label="القناة" value={channelName("captain_cash")} />
            <Line label="المنطقة" value={place ? `${place.name} · ${place.province}` : "—"} />
            <Line label="المسلِّم" value={name.trim()} />
            <Line label="الموبايل" value={localPhone(phone)} ltr />
            {!!note.trim() && <Line label="ملاحظة" value={note.trim()} />}
            <Divider dashed />
            <TermLine text="يُسند الطلب إلى كابتن منطقتكِ، ويتواصل معكِ لاستلام المبلغ نقداً." />
            <TermLine text={noBalanceYet} />
          </Panel>
          {!!write.error && <Banner tone="danger" message={write.error} />}
          <Button variant="ghost" title="تعديل البيانات" disabled={write.busy} onPress={() => { setReviewing(false); write.setError(""); }} />
        </>
      )}
      {picking && <AreaSheet areas={cash.areas} value={area} onPick={setArea} onClose={() => { setPicking(false); touch("area"); }} />}
    </Page>
  );
}

// The sheet's body is already a scroll view, so a long list of areas is drawn a page at a time instead of nesting a
// virtualised list in it: the search narrows it first, and «عرض المزيد» draws the next page.
const AREA_PAGE = 60;

function AreaSheet({ areas, value, onPick, onClose }: { areas: DepositArea[]; value: string; onPick: (id: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(AREA_PAGE);
  // The wallet's search rules: «أ/إ/آ» find «ا», «ة» finds «ه», «ى» finds «ي», diacritics and Arabic digits ignored.
  const matches = useMemo(() => {
    const text = fold(query);
    return text ? areas.filter((area) => fold(area.name).includes(text) || fold(area.province).includes(text)) : areas;
  }, [areas, query]);
  // The chosen area is always drawn, even past the page.
  const shown = useMemo(() => {
    const page = matches.slice(0, limit);
    const chosen = matches.find((area) => area.id === value);
    return chosen && !page.includes(chosen) ? [chosen, ...page] : page;
  }, [matches, limit, value]);
  return (
    <Sheet title="منطقة التسليم" expanded onClose={onClose}>
      <Field label="بحث عن منطقة" hideLabel placeholder="اكتبي اسم المنطقة أو المحافظة" icon={Search} value={query} onChangeText={(text) => { setQuery(text); setLimit(AREA_PAGE); }} />
      {!matches.length && <Txt tone="soft" style={{ textAlign: "center", paddingVertical: space.lg }}>لا توجد منطقة بهذا الاسم.</Txt>}
      <View accessibilityRole="radiogroup" accessibilityLabel="المناطق" style={{ gap: space.xs }}>
        {shown.map((area) => <AreaRow key={area.id} area={area} active={area.id === value} onPick={onPick} />)}
      </View>
      {matches.length > limit && <Button variant="ghost" small title={`عرض المزيد من المناطق (${matches.length - limit})`} onPress={() => setLimit((current) => current + AREA_PAGE)} />}
    </Sheet>
  );
}
function AreaRow({ area, active, onPick }: { area: DepositArea; active: boolean; onPick: (id: string) => void }) {
  const color = usePalette();
  const close = useSheetClose();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected: active, checked: active }} accessibilityLabel={`${area.name}، ${area.province}`}
      onPress={() => { onPick(area.id); close(); }}
      style={({ pressed }) => [rtl, { gap: space.sm, minHeight: touch, paddingHorizontal: space.md, borderRadius: 12, backgroundColor: active ? color.brandSoft : pressed ? color.surfaceAlt : "transparent" }]}>
      <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: active ? color.brand : color.lineStrong, alignItems: "center", justifyContent: "center" }}>
        {active && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color.brand }} />}
      </View>
      <Txt style={{ flex: 1 }}>{area.name}</Txt>
      <Txt kind="caption" tone="soft">{area.province}</Txt>
    </Pressable>
  );
}

function ShamStart({ options }: { options: DepositOptions }) {
  const { owner, home, hidden, changed, nav } = useInvest();
  const color = usePalette();
  const notify = useNotify();
  const currency = options.currency || home.currency;
  const [raw, setRaw] = useState("");
  const [shown, setShown] = useState(false);
  const write = usePendingWrite<ShamDraft, Deposit>({ storageKey: draftKey(owner, "shamcash"), valid: validSham, call: (draft) => investApi.shamcashStart(draft.id, draft.amount),
    check: (draft) => investApi.deposit(draft.id) });
  const amount = parseAmount(raw);
  const problem = amountProblem(amount, options.shamcash, currency);
  useBackGuard(() => write.busy);
  async function send(retry: boolean, check = false) {
    Keyboard.dismiss();
    setShown(true);
    if (!retry && problem) return;
    const result = check ? await write.resolve() : await write.send(retry ? null : { amount: amount! });
    if (result.ok) { notify(true); changed(); nav.replace({ k: "deposit", id: remember(result.result).id, fresh: !check }); }
    else if (result.outcome === "refused" || result.outcome === "moved" || result.outcome === "off") { notify(false); if (result.outcome !== "refused") changed(); }
  }
  if (write.pending === undefined) return <Page><DetailSkeleton rows={3} /></Page>;
  if (write.pending) return (
    <Page testID="invest-shamcash-pending">
      <PendingPanel title="طلب شام كاش لم يصلنا تأكيده" state={write} onCheck={() => void send(true, true)} onRun={() => void send(true)} onDrop={() => void write.drop()}>
        <Line label="المبلغ" value={money(write.pending.amount, currency, hidden)} strong />
        <Line label="القناة" value={channelName("shamcash")} />
      </PendingPanel>
    </Page>
  );
  return (
    <Page testID="invest-shamcash-start" footer={<Button send title="إنشاء رقم الطلب" loading={write.busy} onPress={() => void send(false)} />}>
      <View style={[rtl, { gap: space.sm }]}><Smartphone size={20} color={color.brand} strokeWidth={1.8} aria-hidden /><Txt kind="heading" accessibilityRole="header" style={{ flex: 1 }}>إيداع عبر شام كاش</Txt></View>
      <AmountInput testID="invest-shamcash-amount" label="المبلغ الذي ستحوّلينه" currency={currency} raw={raw} onRaw={setRaw} error={shown || raw ? problem || undefined : undefined}
        hint={rangeHint(options.shamcash, currency) || undefined} onSubmit={() => void send(false)} />
      <Panel style={{ gap: space.sm }}>
        <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>الخطوات</Txt>
        <TermLine text="ننشئ لطلبكِ رقماً ونعرض حساب الاستلام المعتمد لهذه اللحظة." />
        <TermLine text="تحوّلين المبلغ من تطبيق شام كاش بنفسكِ، ثم تدخلين رقم العملية هنا." />
        <TermLine text="تتحقق الإدارة من التحويل، ثم يُضاف المبلغ إلى محفظتكِ." />
      </Panel>
      <Panel tone="soft" style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: space.sm, padding: space.md }}>
        <ShieldCheck size={18} color={color.inkSoft} strokeWidth={2} aria-hidden style={{ marginTop: 3 }} />
        <Txt kind="small" tone="soft" style={{ flex: 1 }}>لن نطلب منكِ كلمة مرور شام كاش أو رمز الدخول أبداً. لا تشاركيهما مع أحد.</Txt>
      </Panel>
      {!!write.error && <Banner tone="danger" message={write.error} />}
    </Page>
  );
}

// ---- The list of requests -------------------------------------------------------------------------------------------
export function DepositsScreen() {
  const size = useSize();
  const { home, hidden, nav } = useInvest();
  const color = usePalette();
  const [state, setState] = useState<"open" | "done">("open");
  const first = useLoaded(() => investApi.deposits(state, 0), [state]);
  const [more, setMore] = useState<{ rows: Deposit[]; loading: boolean; error: string }>({ rows: [], loading: false, error: "" });
  useEffect(() => { setMore({ rows: [], loading: false, error: "" }); }, [first.data]);
  const rows = useMemo(() => mergeRows(first.data?.rows ?? [], more.rows, first.data?.rows.length ?? 0), [first.data, more.rows]);
  const counts = first.data?.counts;
  const canDeposit = !limitedHome(home) && (financialDeposit(home) || home.features.cash_deposit || home.features.shamcash);
  const fetching = useRef(false);
  async function loadMore() {
    if (fetching.current) return;
    fetching.current = true;
    setMore((current) => ({ ...current, loading: true, error: "" }));
    try {
      const page = await investApi.deposits(state, rows.length);
      setMore((current) => ({ rows: mergeRows(current.rows, page.rows, 1), loading: false, error: "" }));
    } catch (problem) { setMore((current) => ({ ...current, loading: false, error: (problem as Error).message || "تعذّر تحميل المزيد." })); }
    finally { fetching.current = false; }
  }
  const hasMore = !!first.data && rows.length < (first.data.total ?? 0);
  const openHeld = !!counts && state === "open" && counts.open > 0;
  return (
    <ListPage testID="invest-deposits" refreshing={first.refreshing} onRefresh={() => void first.reload()}
      footer={canDeposit ? <Button title="إيداع جديد" onPress={() => nav.push({ k: "depositNew" })} /> : undefined}
      data={rows} keyExtractor={(deposit) => deposit.id} extraData={hidden}
      onEndReached={() => { if (hasMore && !more.loading && !more.error) void loadMore(); }}
      renderItem={(deposit) => (
        <View style={{ paddingTop: space.md }}>
        <PressCard testID={`invest-deposit-row-${deposit.deposit_no}`} onPress={() => { remember(deposit); nav.push({ k: "deposit", id: deposit.id }); }} style={{ padding: space.md, gap: space.sm }}
          label={`طلب ${deposit.reference}، ${channelName(deposit.channel)}، ${hidden ? "المبلغ مخفي" : money(deposit.amount, deposit.currency)}، ${depositShownLabel(deposit)}`} hint="يفتح الطلب">
          <View style={[rtl, { gap: space.sm, justifyContent: "space-between" }]}>
            <Txt selectable={false} style={{ fontFamily: "ArabicBold", writingDirection: "ltr" }}>{deposit.reference}</Txt>
            <StateBadge label={depositShownLabel(deposit)} meaning={depositShownMeaning(deposit)} align="auto" />
          </View>
          <View style={[rtl, { gap: space.sm, justifyContent: "space-between", alignItems: "flex-end" }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt kind="caption" tone="soft">{channelName(deposit.channel)}</Txt>
              <Txt kind="caption" tone="faint">{when(deposit.created_at)}</Txt>
            </View>
            <Txt style={[{ fontFamily: "ArabicBold", fontSize: size(17) }, tabular]}>{money(deposit.confirmed_amount ?? deposit.amount, deposit.currency, hidden)}</Txt>
          </View>
        </PressCard>
        </View>
      )}
      more={hasMore || openHeld ? <>
        {hasMore && <>
          {!!more.error && <Banner tone="warning" message={more.error} />}
          <Button variant="ghost" title="عرض المزيد" loading={more.loading} onPress={() => void loadMore()} />
        </>}
        {openHeld && <Txt kind="caption" tone="faint" style={{ textAlign: "center" }}>{requestsCount(counts?.open ?? 0)} خارج الرصيد المتاح حتى التأكيد.</Txt>}
      </> : null}
      header={<>
      <Segmented testID="invest-deposits-tabs" label="حالة الطلبات" value={state} onChange={setState} options={[
        { key: "open", label: counts ? `مفتوحة (${counts.open})` : "مفتوحة", testID: "invest-deposits-open" },
        { key: "done", label: counts ? `منتهية (${counts.done})` : "منتهية", testID: "invest-deposits-done" },
      ]} />
      {first.loading && <RowsSkeleton count={3} />}
      {!first.loading && !first.data && <LoadProblem connection={first.connection} message={first.error} onRetry={() => void first.reload()} />}
      {!!first.data && !!first.error && <StaleNote message={first.error} onRetry={() => void first.reload()} />}
      {!!first.data && !rows.length && (
        <StatePanel testID="invest-deposits-empty" icon={<Banknote size={28} color={color.brand} strokeWidth={1.8} />}
          title={state === "open" ? "لا طلبات إيداع مفتوحة" : "لا طلبات منتهية بعد"}
          body={state === "open" ? "طلب الإيداع الجديد يظهر هنا برقمه حتى يُؤكَّد أو يُلغى." : "الطلبات المؤكدة والملغاة والمرفوضة تُحفظ هنا."} />
      )}
      </>} />
  );
}

/** The server's reason as a sentence of its own: it ends with a full stop before the app's words follow it. */
const sentence = (text: string) => { const clean = text.trim(); return /[.!؟?…:]$/.test(clean) ? clean : clean + "."; };

/** Whether a deposit's confirmation is news on this phone (never for a corrected one: what it added was taken back). */
const newsOf = (owner: string, deposit: Deposit, now: number) =>
  deposit.status === "confirmed" && !depositCorrected(deposit) && confirmationIsNews(owner, deposit.id, deposit.cash?.confirmed_at ?? deposit.shamcash?.reviewed_at ?? deposit.updated_at, now);

// ---- One request ----------------------------------------------------------------------------------------------------
export function DepositScreen({ id, fresh }: { id: string; fresh: boolean }) {
  const size = useSize();
  const { owner, home, hidden, homeTitle, changed, nav } = useInvest();
  const color = usePalette();
  const toast = useToast();
  const notify = useNotify();
  const [deposit, setDeposit] = useState<Deposit | undefined>(() => justRead.get(id));
  const [failure, setFailure] = useState<{ message: string; connection: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // A confirmation is marked once per phone and only while it is news (confirmed within the hour): decided when the
  // answer is taken, never after the receipt is already on screen. An old deposit on a new phone is simply a receipt.
  const [firstConfirmed, setFirstConfirmed] = useState(() => { const held = justRead.get(id); return !!held && newsOf(owner, held, Date.now()); });
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const read = useCallback((): Promise<Deposit | null> => investApi.deposit(id).then(
    (answer) => {
      const next = remember(answer);
      if (alive.current) { if (newsOf(owner, next, Date.now())) setFirstConfirmed(true); setDeposit(next); setFailure(null); setLoading(false); }
      return next;
    },
    (problem: ServerError) => {
      if (alive.current) { setFailure({ message: problem?.message || "تعذّر فتح الطلب.", connection: !!problem?.connection }); setLoading(false); }
      return null;
    },
  ), [id, owner]);
  const load = (quiet = false) => { if (!quiet) setLoading(true); setFailure(null); return read(); };
  // A request opened from a list is read again quietly; one just created is already the server's answer.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!fresh || !justRead.has(id)) void read(); }, [id]);
  const status = deposit?.status;
  const corrected = !!deposit && depositCorrected(deposit);
  // Once shown as confirmed, this phone remembers it: reopening the request shows its receipt still.
  useEffect(() => { if (status === "confirmed") markConfirmationSeen(owner, id); }, [status, owner, id]);

  if (!deposit) return <Page>{failure && !loading ? <LoadProblem connection={failure.connection} message={failure.message} onRetry={() => void load()} /> : <DetailSkeleton rows={6} />}</Page>;
  const currency = deposit.currency || home.currency;
  const label = depositShownLabel(deposit);
  const next = depositNext(deposit);
  const refresh = async () => { const before = deposit.status; const read = await load(); if (read && read.status !== before) changed(); };
  const onChanged = (updated: Deposit) => { setDeposit(remember(updated)); changed(); };
  const limited = limitedHome(home);
  const canDeposit = !limited && (financialDeposit(home) || home.features.cash_deposit || home.features.shamcash);
  const events = [...(deposit.events ?? [])].reverse();
  const confirmed = deposit.status === "confirmed";
  return (
    <Page testID="invest-deposit" refreshing={loading} onRefresh={() => void refresh()}>
      {!!failure && <StaleNote message={failure.connection ? "تعذّر الاتصال." : failure.message} onRetry={() => void load()} />}
      {corrected ? (
        <ReceiptPaper testID="invest-deposit-corrected" fresh={false} mark="attention" title="صُحِّح هذا الإيداع" reference={deposit.reference}>
          <Line label="أُضيف عند التأكيد" value={money(deposit.confirmed_amount ?? deposit.amount, currency, hidden)} />
          <Line label="تاريخ التصحيح" value={when(deposit.reversed?.at)} ltr />
          <Line label="سبب التصحيح" value={deposit.reversed?.reason?.trim() || "لم يُذكر سبب."} />
          <Line label="القناة" value={channelName(deposit.channel)} />
          <Divider dashed />
          <TermLine text={deposit.financial ? "صحّحت الإدارة هذا الإيداع في كشف الرصيد المالي." : "صحّحت الإدارة هذا الإيداع بعد تأكيده: قيد «تصحيح إيداع» في سجل المحفظة يبيّن ما خُصم ورصيدكِ بعده."} />
        </ReceiptPaper>
      ) : confirmed ? (
        <ReceiptPaper testID="invest-deposit-receipt" fresh={firstConfirmed && !corrected} title={label} reference={deposit.reference}>
          <Line label={deposit.financial ? "المبلغ المضاف إلى الرصيد المالي" : "المبلغ المضاف إلى المحفظة"} value={money(deposit.confirmed_amount ?? deposit.amount, currency, hidden)} strong tone="success" />
          {deposit.confirmed_amount != null && deposit.confirmed_amount !== deposit.amount && (
            <Line label="المبلغ المطلوب" value={money(deposit.amount, currency, hidden)} note={deposit.cash?.difference_reason ? `سبب الفرق: ${deposit.cash.difference_reason}` : "اعتُمد المبلغ المستلم فعلاً."} />
          )}
          <Line label="القناة" value={channelName(deposit.channel)} />
          <Line label="تاريخ التأكيد" value={when(deposit.cash?.confirmed_at ?? deposit.shamcash?.reviewed_at ?? deposit.updated_at)} ltr />
          {!!deposit.shamcash?.reference && <Line label="رقم عملية شام كاش" value={deposit.shamcash.reference} ltr />}
        </ReceiptPaper>
      ) : (
        <Panel testID="invest-deposit-card" style={{ gap: space.md }}>
          <View style={[rtl, { justifyContent: "space-between", gap: space.sm }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt kind="caption" tone="soft">{channelName(deposit.channel)}</Txt>
              <Txt selectable testID="invest-deposit-reference" style={{ fontFamily: "ArabicBold", fontSize: size(19), writingDirection: "ltr", textAlign: "right" }} accessibilityLabel={`رقم الطلب ${deposit.reference}`}>{deposit.reference}</Txt>
            </View>
            <StateBadge label={label} meaning={depositShownMeaning(deposit)} align="auto" />
          </View>
          <Txt kind="title" tone="brand" style={tabular} accessibilityLabel={`المبلغ ${hidden ? "مخفي" : money(deposit.amount, currency)}`}>{money(deposit.amount, currency, hidden)}</Txt>
          <StepsRail steps={depositSteps(deposit)} />
          {depositOpen(deposit.status) && <TermLine text="لم يُضف شيء إلى رصيدكِ بعد. يُضاف المبلغ عند التأكيد فقط." />}
        </Panel>
      )}

      {deposit.channel === "captain_cash" && deposit.status === "pending" && deposit.cash && (
        <Panel testID="invest-deposit-waiting" style={{ gap: space.sm }}>
          <View style={[rtl, { gap: space.sm }]}><StillHourglass /><Txt style={{ flex: 1, fontFamily: "ArabicBold" }}>بانتظار استلام الكابتن</Txt></View>
          <Line label="أُرسل الطلب" value={when(deposit.created_at)} ltr />
          <Line label="المنطقة" value={`${deposit.cash.area} · ${deposit.cash.province}`} />
          {!!deposit.cash.captain_name && <Line label="الكابتن" value={deposit.cash.captain_name} />}
          <Txt kind="small" tone="soft">يتواصل معكِ الكابتن لاستلام المبلغ نقداً، ثم يؤكد الاستلام من تطبيقه. لا وقت محدداً نعد به.</Txt>
          <View style={[rtl, { gap: space.sm, flexWrap: "wrap" }]}>
            {!!deposit.cash.captain_phone && <View style={{ flexGrow: 1 }}><Button small variant="secondary" icon={PhoneCall} title="اتصال بالكابتن"
              onPress={() => void Linking.openURL(`tel:${deposit.cash!.captain_phone}`).catch(() => toast.show({ title: "تعذّر فتح الاتصال", meaning: "problem" }))} /></View>}
            <View style={{ flexGrow: 1 }}><Button small variant="ghost" icon={RefreshCw} title="تحديث الحالة" loading={loading} onPress={() => void refresh()} /></View>
          </View>
        </Panel>
      )}

      {deposit.channel === "shamcash" && deposit.shamcash && (next === "submit" || next === "answer") && limited && (
        <Panel tone="gold" testID="invest-deposit-stopped" style={{ gap: space.xs, padding: space.md }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>لا يمكن إرسال بيانات التحويل الآن</Txt>
          <Txt kind="small" tone="soft">الإيداعات الجديدة متوقفة. يمكنكِ إلغاء هذا الطلب. إن كنتِ حوّلتِ المبلغ فعلاً فلا تلغيه، وتواصلي مع الإدارة.</Txt>
        </Panel>
      )}
      {deposit.channel === "shamcash" && deposit.shamcash && (next === "submit" || next === "answer") && !limited && (
        <ShamSubmit deposit={deposit} answering={next === "answer"} onDone={(updated) => { notify(true); onChanged(updated); }} reload={() => load(true)} />
      )}

      {deposit.channel === "shamcash" && deposit.status === "pending_review" && deposit.shamcash && (
        <Panel testID="invest-deposit-review" style={{ gap: space.sm }}>
          <View style={[rtl, { gap: space.sm }]}><StillHourglass /><Txt style={{ flex: 1, fontFamily: "ArabicBold" }}>بانتظار التحقق</Txt></View>
          <Line label="أُرسل للتحقق" value={when(deposit.shamcash.submitted_at ?? deposit.updated_at)} ltr />
          <Line label="رقم العملية" value={deposit.shamcash.reference ?? "—"} ltr />
          <Line label="المبلغ المصرّح به" value={money(deposit.shamcash.declared_amount ?? deposit.amount, currency, hidden)} />
          <Line label="إشعار التحويل" value={deposit.shamcash.proof_path ? "مرفق" : "غير مرفق"} />
          <Txt kind="small" tone="soft">تراجع الإدارة تحويلكِ. لا نعد بوقت محدد للاعتماد؛ يصلكِ إشعار عند تغيّر الحالة، ويمكنكِ تحديثها من هنا.</Txt>
          <Button small variant="ghost" icon={RefreshCw} title="تحديث الحالة" loading={loading} onPress={() => void refresh()} />
        </Panel>
      )}

      {(deposit.status === "rejected" || deposit.status === "declined") && (
        <StatePanel testID="invest-deposit-refused" tone="problem" icon={<TriangleAlert size={28} color={color.danger} strokeWidth={1.8} />}
          title={deposit.status === "rejected" ? "رُفض طلب الإيداع" : "تعذّر استلام المبلغ"}
          body={[sentence((deposit.status === "rejected" ? deposit.shamcash?.reject_reason : deposit.cash?.decline_reason) || "لم يُذكر سبب."),
            "لم يُضف أي مبلغ إلى محفظتكِ.", deposit.status === "rejected" ? "هذا الرفض لا يعني استرداداً تلقائياً خارج التطبيق؛ راجعي الإدارة إن كنتِ حوّلتِ المبلغ فعلاً." : ""].filter(Boolean).join(" ")}
          action={canDeposit ? <Button small variant="secondary" title="طلب إيداع جديد" onPress={() => nav.replace({ k: "depositNew" })} /> : undefined} />
      )}
      {deposit.status === "cancelled" && (
        <Panel tone="soft" testID="invest-deposit-cancelled" style={{ padding: space.md }}><Txt kind="small" tone="soft">أُلغي هذا الطلب، ولم يتغيّر رصيدكِ.</Txt></Panel>
      )}
      {deposit.financial && <Banner tone="info" message="هذا الطلب لإيداع الرصيد المالي. تجدين قيده في كشف الرصيد بعد الاستلام." />}
      {deposit.financial && deposit.status === "pending" && <Button title="متابعة وتعديل الطلب" onPress={() => nav.push({ k: "depositNew", channel: "cash" })} />}
      {confirmed && !deposit.financial && (
        <View style={{ gap: space.sm }}>
          {corrected ? <Button title="عرض قيد التصحيح في السجل" onPress={() => nav.returnTo({ k: "statement" })} /> : <Button title={homeTitle} onPress={nav.exit} />}
          {corrected ? <Button variant="ghost" title={homeTitle} onPress={nav.exit} /> : <Button variant="ghost" title="سجل المحفظة" onPress={() => nav.returnTo({ k: "statement" })} />}
        </View>
      )}

      {!!events.length && (
        <Panel testID="invest-deposit-events" style={{ gap: space.md }}>
          <Txt kind="small" tone="soft">سجل الطلب</Txt>
          <EventTimeline items={events.map((event, index) => ({ key: `${event.at}-${index}`, title: event.label, meta: `${actorName(event.actor)} · ${when(event.at)}`, note: event.note, meaning: eventMeaning(event.kind) }))} />
        </Panel>
      )}
      {deposit.can?.cancel && <Button variant="ghost" title="إلغاء الطلب" onPress={() => setCancelling(true)} />}
      {cancelling && <CancelSheet deposit={deposit} onClose={() => setCancelling(false)} onDone={onChanged} reload={() => load(true)} />}
    </Page>
  );
}

/** A still mark for waiting on someone else: no rotation, no pulse (the wait has no known end). */
function StillHourglass() {
  const color = usePalette();
  return <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: color.goldSoft, alignItems: "center", justifyContent: "center" }}><Hourglass size={18} color={color.goldInk} strokeWidth={2} aria-hidden /></View>;
}

function StepsRail({ steps }: { steps: Step[] }) {
  const color = usePalette();
  const current = steps.findIndex((step) => step.state === "current" || step.state === "problem");
  const said = steps.map((step) => `${step.label}: ${step.state === "done" ? "تمت" : step.state === "current" ? "الحالية" : step.state === "problem" ? "توقفت" : "لاحقاً"}`).join("، ");
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={`مراحل الطلب. ${said}`} accessibilityValue={{ min: 0, max: steps.length, now: current < 0 ? steps.length : current }}
      style={{ flexDirection: "row-reverse", alignItems: "flex-start" }}>
      {steps.map((step, index) => {
        const ink = step.state === "done" ? color.success : step.state === "current" ? color.brand : step.state === "problem" ? color.danger : color.lineStrong;
        return (
          <View key={step.label} style={{ flex: 1, alignItems: "center", gap: 4 }}>
            <View style={{ alignSelf: "stretch", flexDirection: "row-reverse", alignItems: "center" }}>
              <View style={{ flex: 1, height: 2, backgroundColor: index === 0 ? "transparent" : step.state === "todo" ? color.line : color.success }} />
              {step.state === "done" ? <StateGlyph meaning="done" size={22} play={false} />
                : step.state === "problem" ? <StateGlyph meaning="problem" size={22} play={false} />
                : <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: step.state === "current" ? 5 : 2, borderColor: ink, backgroundColor: color.surface }} />}
              <View style={{ flex: 1, height: 2, backgroundColor: index === steps.length - 1 ? "transparent" : steps[index + 1].state === "todo" ? color.line : color.success }} />
            </View>
            <Txt kind="caption" tone={step.state === "todo" ? "faint" : "ink"} style={{ textAlign: "center", fontFamily: step.state === "current" ? "ArabicBold" : "Arabic" }} numberOfLines={2}>{step.label}</Txt>
          </View>
        );
      })}
    </View>
  );
}

type Proof = { state: "none" } | { state: "uploading"; uri: string } | { state: "ready"; uri: string; path: string } | { state: "failed"; message: string; retry?: { bytes: ArrayBuffer; mime: string; uri: string } };

/** Her transfer's details for a Sham Cash request: the destination to copy, then the reference, the amount and an optional proof. */
function ShamSubmit({ deposit, answering, onDone, reload }: { deposit: Deposit; answering: boolean; onDone: (deposit: Deposit) => void; reload: () => Promise<Deposit | null> }) {
  const { owner, hidden } = useInvest();
  const color = usePalette();
  const styles = useStyles();
  const sham = deposit.shamcash!;
  const currency = deposit.currency;
  const [reference, setReference] = useState(sham.reference ?? "");
  const [raw, setRaw] = useState(String(sham.declared_amount ?? deposit.amount));
  const [proof, setProof] = useState<Proof>(sham.proof_path ? { state: "ready", uri: "", path: sham.proof_path } : { state: "none" });
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lost, setLost] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const amount = parseAmount(raw);
  const referenceIssue = referenceProblem(reference);
  const amountIssue = amountProblem(amount, {}, currency);
  useBackGuard(() => busy);

  // No clipboard module ships in this build (adding one needs a new APK). On the phone the action is called what it is,
  // «مشاركة»: it opens the system sheet and never claims a copy. The code itself stays selectable. Only the web build,
  // which has a real clipboard, copies and says so.
  const sound = useSound();
  const clip = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  async function copy(code: string) {
    sound("share");
    if (clip) { await clip.writeText(code); return true; }
    await Share.share({ message: code });
    return true;
  }
  async function upload(bytes: ArrayBuffer, mime: string, uri: string) {
    setProof({ state: "uploading", uri });
    try {
      const path = await uploadProof(proofPath(owner, deposit.id, mime, Date.now()), bytes, mime);
      if (alive.current) setProof({ state: "ready", uri, path });
    } catch (problem) {
      if (alive.current) setProof({ state: "failed", message: (problem as Error).message, retry: { bytes, mime, uri } });
    }
  }
  // Web: the browser hands over the original photo (a phone camera's is often over the 5 MB limit), so it is scaled to
  // 1600 px on its longest side and re-encoded as JPEG on a canvas first, while the proof row shows its uploading state.
  async function chooseOnWeb() {
    const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: false });
    if (picked.canceled) return;
    const asset = picked.assets[0];
    if (!asset?.file) { setProof({ state: "failed", message: "تعذّرت قراءة الصورة. اختاري صورة أخرى." }); return; }
    const source = imageProblem(asset.file);
    if (source) { setProof({ state: "failed", message: source }); return; }
    setProof({ state: "uploading", uri: asset.uri });
    let bytes: Uint8Array;
    try { bytes = await compressPhoto(asset.file, 1600, 0.82); }
    catch (problem) { setProof({ state: "failed", message: problem instanceof PhotoError ? problem.message : "تعذّر تجهيز الصورة. اختاري صورة أخرى." }); return; }
    const issue = proofProblem({ mime: "image/jpeg", size: bytes.length });
    if (issue) { setProof({ state: "failed", message: issue }); return; }
    await upload(bytes.buffer as ArrayBuffer, "image/jpeg", asset.uri);
  }
  async function choose() {
    setError("");
    try {
      if (Platform.OS === "web") { await chooseOnWeb(); return; }
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.7, base64: true });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      const mime = asset?.mimeType || "image/jpeg";
      if (!asset?.base64) { setProof({ state: "failed", message: "تعذّرت قراءة الصورة. اختاري صورة أخرى." }); return; }
      const bytes = Uint8Array.from(Buffer.from(asset.base64, "base64"));
      const issue = proofProblem({ mime, size: bytes.length });
      if (issue) { setProof({ state: "failed", message: issue }); return; }
      await upload(bytes.buffer, mime, asset.uri);
    } catch { setProof({ state: "failed", message: "تعذّر فتح الصور. تحققي من إذن الوصول إلى الصور." }); }
  }
  async function submit() {
    Keyboard.dismiss();
    setShown(true); setError("");
    if (referenceIssue || amountIssue || proof.state === "uploading") return;
    setBusy(true);
    try {
      // After a lost reply the request is read again first: this call has no request id of its own, so the app never
      // repeats it blindly over a request that already moved on.
      if (lost) {
        const current = await reload();
        if (current && current.status !== deposit.status) { setLost(false); onDone(current); return; }
      }
      const updated = await investApi.shamcashSubmit(deposit.id, deposit.revision, cleanReference(reference), amount!, proof.state === "ready" ? proof.path : null);
      setLost(false);
      onDone(updated);
    } catch (failure) {
      const known = failure instanceof ServerError ? failure : new ServerError("", false, true);
      const outcome = writeOutcome(known);
      if (!alive.current) return;
      if (outcome === "lost") { setLost(true); setError(""); }
      else if (outcome === "moved") { setError("تغيّر الطلب منذ عرضه. حدّثناه؛ راجعيه ثم أرسلي من جديد إن لزم."); void reload(); }
      else setError(known.message || "تعذّر إرسال بيانات التحويل.");
    } finally { if (alive.current) setBusy(false); }
  }
  // The channel's QR image lives in the private bucket: it is shown through a short-lived signed address, and simply
  // left out when that cannot be made (the code above stays the way to pay).
  const qrPath = sham.destination.qr_path;
  const [signed, setSigned] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    let current = true;
    if (qrPath) void signedProofUrl(qrPath).then((url) => { if (current && safeUrl(url)) setSigned({ path: qrPath, url }); });
    return () => { current = false; };
  }, [qrPath]);
  const qr = signed && signed.path === qrPath ? signed.url : null;
  return (
    <>
      {answering && <Banner tone="warning" animate={false} message={`مطلوب توضيح من الإدارة: ${sham.info_request || "راجعي بيانات التحويل وأعيدي إرسالها."}`} />}
      <Panel testID="invest-shamcash-destination" style={{ gap: space.md }}>
        <Txt style={{ fontFamily: "ArabicBold" }}>١. حوّلي المبلغ من تطبيق شام كاش</Txt>
        <CopyCode testID="invest-shamcash-code" label="رمز حساب الاستلام" code={sham.destination.code} onCopy={copy} mode={clip ? "copy" : "share"}
          hint={clip ? "انسخيه والصقيه في تطبيق شام كاش، وتحققي من الاسم قبل التحويل." : "اضغطي مطوّلاً على الرمز لتحديده ونسخه، أو شاركيه. تحققي من الاسم قبل التحويل."} />
        {!!sham.destination.name && <Line label="اسم الحساب" value={sham.destination.name} />}
        <Line label="المبلغ" value={money(deposit.amount, currency, hidden)} strong />
        {!!sham.destination.instructions && <Txt kind="small" tone="soft" selectable>{sham.destination.instructions}</Txt>}
        {!!qr && (
          <View style={{ alignItems: "center", gap: space.xs }}>
            <Image source={{ uri: qr }} accessibilityLabel="رمز QR لحساب الاستلام" contentFit="contain" style={styles.qr} />
            <Txt kind="caption" tone="soft">امسحيه من تطبيق شام كاش إن كان ذلك أسهل.</Txt>
          </View>
        )}
        <TermLine text="لن نطلب منكِ كلمة مرور شام كاش أو رمز الدخول أبداً." />
      </Panel>
      <Panel testID="invest-shamcash-form" style={{ gap: space.md }}>
        <Txt style={{ fontFamily: "ArabicBold" }}>٢. {answering ? "صحّحي بيانات التحويل" : "أدخلي بيانات التحويل"}</Txt>
        <Field label="رقم عملية التحويل" value={reference} onChangeText={(text) => { setReference(text); setError(""); }} ltr autoCapitalize="characters" autoCorrect={false}
          error={shown ? referenceIssue || undefined : undefined} hint="كما يظهر في إشعار شام كاش بعد التحويل." maxLength={80} />
        <AmountInput testID="invest-shamcash-declared" label="المبلغ الذي حوّلتِه" currency={currency} raw={raw} onRaw={setRaw} error={shown ? amountIssue || undefined : undefined} />
        <View style={{ gap: space.xs }}>
          <Txt kind="small" tone="soft">صورة إشعار التحويل (اختيارية)</Txt>
          {proof.state === "none" && <Button small variant="secondary" icon={ImagePlus} title="إرفاق صورة الإشعار" onPress={() => void choose()} />}
          {proof.state === "uploading" && (
            <View testID="invest-proof-uploading" accessible accessibilityLabel="جارٍ رفع الصورة" accessibilityState={{ busy: true }} style={[styles.proof, rtl]}>
              {!!proof.uri && <Image source={{ uri: proof.uri }} style={styles.proofThumb} contentFit="cover" />}
              <View style={{ flex: 1 }}><Txt kind="small">جارٍ رفع الصورة…</Txt><Txt kind="caption" tone="faint">تبقى الصورة خاصة: لا يراها إلا أنتِ والإدارة.</Txt></View>
              <BusyBar />
            </View>
          )}
          {proof.state === "ready" && (
            <View testID="invest-proof-ready" style={[styles.proof, rtl]}>
              {proof.uri ? <Image source={{ uri: proof.uri }} style={styles.proofThumb} contentFit="cover" /> : <FileCheck2 size={22} color={color.success} strokeWidth={1.8} aria-hidden />}
              <View style={{ flex: 1 }}><Txt kind="small" tone="success" style={{ fontFamily: "ArabicBold" }}>رُفعت الصورة</Txt><Txt kind="caption" tone="faint">خاصة بكِ وبالإدارة فقط. تُرفق بالطلب عند الإرسال. إزالتها هنا تلغي إرفاقها ولا تحذف الملف المرفوع.</Txt></View>
              <Pressable accessibilityRole="button" accessibilityLabel="عدم إرفاق هذه الصورة" accessibilityHint="لا تُرفق بالطلب، ويبقى الملف المرفوع في ملفاتكِ الخاصة؛ يمكنكِ اختيار صورة أخرى" hitSlop={8} onPress={() => setProof({ state: "none" })}
                // A lone icon barely changes when dimmed, so the press lays a soft round fill under it instead.
                style={({ pressed }) => [{ width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center" }, pressed && { backgroundColor: color.surfaceAlt }]}>
                <Trash2 size={20} color={color.inkSoft} strokeWidth={1.8} />
              </Pressable>
            </View>
          )}
          {proof.state === "failed" && (
            <View testID="invest-proof-failed" style={{ gap: space.xs }}>
              <Txt kind="small" tone="danger" accessibilityLiveRegion="polite">{proof.message}</Txt>
              <View style={[rtl, { gap: space.sm }]}>
                {!!proof.retry && <View style={{ flex: 1 }}><Button small variant="secondary" icon={RefreshCw} title="إعادة الرفع" onPress={() => void upload(proof.retry!.bytes, proof.retry!.mime, proof.retry!.uri)} /></View>}
                <View style={{ flex: 1 }}><Button small variant="ghost" title="اختيار صورة أخرى" onPress={() => void choose()} /></View>
              </View>
            </View>
          )}
        </View>
        {lost && <Banner tone="warning" animate={false} message="لم يصلنا ردّ الخادم. «إرسال للتحقق» يقرأ الطلب أولاً، ولا يرسل البيانات مرتين." />}
        {!!error && <Banner tone="danger" message={error} />}
        <Button send title={answering ? "إرسال التوضيح" : lost ? "التحقق ثم الإرسال" : "إرسال للتحقق"} loading={busy} disabled={proof.state === "uploading"} onPress={() => void submit()} />
      </Panel>
    </>
  );
}

function CancelSheet({ deposit, onClose, onDone, reload }: { deposit: Deposit; onClose: () => void; onDone: (deposit: Deposit) => void; reload: () => Promise<Deposit | null> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The sheet ignores a close asked while it is busy: the request waits for the render that clears `busy`.
  const { closer, close } = useCloseWhenFree(busy);
  async function cancel() {
    setBusy(true); setError("");
    try {
      const updated = await investApi.depositCancel(deposit.id, reason.trim());
      onDone(updated);
      close();
    } catch (failure) {
      const known = failure instanceof ServerError ? failure : new ServerError("", false, true);
      const outcome = writeOutcome(known);
      if (outcome === "lost") {
        // No answer: read the request instead of repeating the cancel.
        const current = await reload();
        if (current && current.status === "cancelled") { onDone(current); close(); return; }
        // The re-read itself may have failed: then nothing is known about the request, and it is not said to be unchanged.
        setError(current ? "لم يصلنا ردّ الخادم، والطلب ما زال كما هو. أعيدي المحاولة." : "لم نتمكن من التأكد من حالة الطلب، أعيدي المحاولة.");
      } else { setError(outcome === "moved" ? "تغيّر الطلب منذ عرضه؛ حدّثناه." : known.message || "تعذّر إلغاء الطلب."); if (outcome === "moved") void reload(); }
    } finally { setBusy(false); }
  }
  return (
    <Sheet title="إلغاء طلب الإيداع" busy={busy} onClose={onClose} closeRef={closer}
      footer={<><Button variant="danger" title="تأكيد الإلغاء" loading={busy} onPress={() => void cancel()} /><Button variant="ghost" title="تراجع" disabled={busy} onPress={() => close()} /></>}>
      <Txt tone="soft">يُلغى الطلب {deposit.reference} ولا يتغيّر رصيدكِ. إن كنتِ سلّمتِ المبلغ أو حوّلتِه فعلاً فلا تلغي الطلب، وتواصلي مع الإدارة.</Txt>
      <Field label="سبب الإلغاء (اختياري)" value={reason} onChangeText={setReason} maxLength={200} multiline />
      {!!error && <Banner tone="danger" message={error} />}
    </Sheet>
  );
}

const useStyles = themedStyles((color, corners) => ({
  qr: { width: 180, height: 180, borderRadius: corners.md, backgroundColor: "#ffffff" },
  proof: { gap: space.sm, padding: space.sm, borderRadius: corners.md, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface, overflow: "hidden" as const },
  proofThumb: { width: 44, height: 44, borderRadius: corners.sm, backgroundColor: color.surfaceAlt },
}));
