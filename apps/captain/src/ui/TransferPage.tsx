// A Sham Cash transfer to the administration as a page of its own: two leaves say who has the money now, and the amount stands under them. The
// requests, their guards and every state are the kit's (`ShamCashPayment`, `view`); this file only draws them, so nothing here can send,
// repeat or cancel anything that the kit would not. The customer's transfer is the golden leaf, his own payment the green one.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Linking, Platform, Share, TextInput, View, type LayoutChangeEvent } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Facts, Field, Ground, HoldButton, L, LeadMoney, LeafButton, LeafIcon, LeafPage, Note, Row, Rows, SkeletonBlock, Squeeze, leaf, springOf, useDew, useLeaf, useReduceMotion } from "@naturecare/ui";
import { native } from "@naturecare/ui/src/motion";
import { QrCode } from "@naturecare/ui/src/QrCode";
import { useCodePaste, useTransferNotice, useVerificationWord, type PaymentFlow, type TsaIntent } from "@naturecare/ui/src/ShamCashPayment";
import { money } from "../domain/model";
import { clock, damascusDay } from "../domain/operations34";
import { sayTime } from "../domain/pick-time";
import { HIDDEN, ago } from "../domain/stand";
import { receiptStand, shortWallet, transferFace, transferMessage, validUntil, type TransferAs, type TransferFace, type TransferStage } from "../domain/transfer";
import type { Order } from "../domain/types";
import { waLink, waNumber } from "../domain/whatsapp";
import { useAnimatedValue } from "./animation";
import { Sheet } from "./Sheet";
import { useTick } from "./tick";
import { Became, Foot, SaveError } from "./WindowParts";

const PAD = { paddingVertical: 14, paddingHorizontal: 16 };
/** Who has it now: the ivory leaf stands on the payer until it is said that he sent it, then it goes over to the administration. */
function TwoLeaves({ face }: { face: TransferFace }) {
  const c = useLeaf(), dew = useDew(), reduced = useReduceMotion(), over = face.at === "admin", [box, setBox] = useState<{ far: number; near: number; w: number } | null>(null), at = useAnimatedValue(over ? 1 : 0);
  useEffect(() => {
    if (reduced) { at.setValue(over ? 1 : 0); return; }
    const run = Animated.spring(at, { toValue: over ? 1 : 0, ...springOf("choice"), useNativeDriver: native });
    run.start();
    return () => run.stop();
  }, [over, reduced, at]);
  const place = (key: "near" | "far") => (event: LayoutChangeEvent) => { const { x, width } = event.nativeEvent.layout; setBox((was) => ({ far: 0, near: 0, ...was, [key]: x, w: width })); };
  const dewLeaf = (key: "near" | "far", on: boolean) => <View onLayout={place(key)} style={[{ flex: 1 }, leaf("body"), on && !box ? { backgroundColor: c.ivory } : dew.face]} />;
  const words = (name: string, does: string, on: boolean) => (
    <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 8, alignItems: "center", justifyContent: "center" }}>
      <L center size={17} weight={700} color={on ? c.onIvory : "#FFFFFF"} numberOfLines={1}>{name}</L>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 5 }}>
        {on && <LeafIcon name="cash" size={16} color={c.onIvory} />}
        <L center size={13} color={on ? c.onIvory : "#FFFFFF"} style={{ lineHeight: undefined }}>{does}</L>
      </View>
    </View>
  );
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`${face.payer} ${face.payerDoes}، الإدارة ${face.adminDoes}`} style={{ marginTop: 10 }}>
      <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, flexDirection: "row-reverse", gap: 72 }}>
        {dewLeaf("near", !over)}{dewLeaf("far", over)}
      </View>
      {!!box && box.w > 0 && <Animated.View style={[{ position: "absolute", top: 0, bottom: 0, left: 0, width: box.w, backgroundColor: c.ivory, boxShadow: "0px 10px 20px -10px rgba(0,0,0,0.6)", transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [box.near, box.far] }) }] }, leaf("body")]} />}
      <View style={{ flexDirection: "row-reverse", minHeight: 62, paddingVertical: 8 }}>
        {words(face.payer, face.payerDoes, !over)}
        <View style={{ width: 72, alignItems: "center", justifyContent: "center" }}><Svg width={52} height={16} viewBox="0 0 52 16"><Path d="M50 8H3M10 1.5 3 8l7 6.5" stroke="#FFFFFF" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" /></Svg></View>
        {words("الإدارة", face.adminDoes, over)}
      </View>
    </View>
  );
}

export type FrameProps = {
  stage: TransferStage; as: TransferAs; amount: number; hidden: boolean; /** Amounts are hidden: this shows this one, here only. */ onShow?: () => void; why?: string; title: string; sub: string; under?: React.ReactNode; testID?: string;
  onBack: () => void; foot?: React.ReactNode; children?: React.ReactNode;
};
/** The page: its leaf in the tone of what is so, the two leaves, the amount, and the paper with what he does about it. */
export function TransferFrame({ stage, as, amount, hidden, onShow, why, title, sub, under, testID, onBack, foot, children }: FrameProps) {
  const dew = useDew(), face = transferFace(stage, as), said = [face.why, why].filter(Boolean).join(" ");
  return (
    <LeafPage ground tone={face.tone} testID={testID} title={title} sub={sub} back={onBack} foot={foot} lead={<View>
      <TwoLeaves face={face} />
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", columnGap: 12, minHeight: 48, marginTop: 8 }}>
        <L accessibilityLiveRegion="polite" accessibilityRole="header" testID="tsa-say" size={17} color="#FFFFFF" style={{ flexShrink: 1 }}>{face.say}</L>
        {hidden && !!onShow && <Squeeze testID="tsa-show" accessibilityRole="button" accessibilityLabel="أظهر المبلغ هنا فقط" onPress={onShow} face={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: 48 }}><LeafIcon name="eye" size={22} color={dew.gold} /><L weight={700} color={dew.gold}>أظهره هنا فقط</L></Squeeze>}
      </View>
      <View style={{ marginTop: -14 }}><LeadMoney testID="tsa-amount" value={amount} hidden={hidden} size={54} share={0.155} name="المبلغ" /></View>
      {!!said && <L size={15} color="#FFFFFF" style={{ marginTop: 4 }}>{said}</L>}
      {under}
    </View>}>
      {children}
    </LeafPage>
  );
}

/** A value that is copied whole. When the clipboard refuses, it stands here whole, to be chosen by hand. */
function CopyLine({ label, value, shown = value, copy, onCopied, onFailed, main, big, testID, children }: {
  label: string; value: string; shown?: string; copy: (value: string) => Promise<void>; onCopied?: () => void; onFailed?: () => void; main?: boolean; big?: boolean; testID: string; children?: React.ReactNode;
}) {
  const c = useLeaf(), [state, set] = useState<"" | "done" | "failed">(""), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(timer.current); }; }, []);
  const press = async () => {
    try { await copy(value); if (!alive.current) return; clearTimeout(timer.current); set("done"); AccessibilityInfo.announceForAccessibility("نُسخ"); onCopied?.(); timer.current = setTimeout(() => set(""), 1900); }
    catch { if (!alive.current) return; clearTimeout(timer.current); set("failed"); onFailed?.(); }
  };
  return (
    <View testID={testID}>
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 14, rowGap: 8 }}>
        <View style={{ flexShrink: 1, flexGrow: 1, minWidth: 120 }}>
          <L size={14} color={c.muted}>{label}</L>
          <L selectable testID={testID + "-value"} accessibilityLabel={`${label}: ${value}`} size={big ? 20 : 17} weight={700} style={{ writingDirection: "ltr", textAlign: "right", ...Platform.select({ web: { overflowWrap: "anywhere" } as object, default: {} }) }}>{state === "failed" ? value : shown}</L>
        </View>
        <LeafButton size="small" kind={main ? "main" : "quiet"} testID={testID + "-copy"} icon={state === "done" ? "check" : "copy"} label={state === "done" ? "نُسخ" : "انسخ"} name={state === "done" ? "نُسخ" : `انسخ ${label.replace(/^\d\. /, "")}`} onPress={() => void press()} style={{ minWidth: 104 }} />
      </View>
      {state === "failed" && <L size={14} color={c.red} accessibilityRole="alert" style={{ marginTop: 6 }}>تعذّر النسخ. حدّد النص وانسخه بيدك.</L>}
      {children}
    </View>
  );
}
/** The clipboard refused: he copies the code by hand, and pasting it here shows that he has it. */
function PasteCheck({ code, paste, confirm }: { code: string; paste: () => Promise<string>; confirm: () => void }) {
  const c = useLeaf(), { input, error, typed, fromClipboard } = useCodePaste({ code, paste, confirm });
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      {Platform.OS === "web" && <TextInput testID="tsa-manual" ref={input} accessibilityLabel="لصق رمز الدفع" value="" placeholder="ألصق الرمز هنا لتأكيد النسخ" placeholderTextColor={c.muted} onChangeText={typed}
        style={{ minHeight: 54, borderRadius: 18, borderWidth: 1.5, borderColor: c.field, backgroundColor: c.bg, color: c.text, paddingHorizontal: 16, textAlign: "right", fontSize: 16 }} />}
      <LeafButton size="small" kind="quiet" label="ألصق الرمز من الحافظة" onPress={fromClipboard} />
      {!!error && <L size={14} color={c.red} accessibilityLiveRegion="polite">{error}</L>}
    </View>
  );
}

/** The wallet as a code that another phone reads: dark on white in every look, as a camera needs it. */
function WalletCode({ wallet, matrix, size }: { wallet: string; matrix: (value: string) => readonly (readonly boolean[])[]; size: number }) {
  const [dots] = useState(() => { try { return matrix(wallet); } catch { return null; } });
  if (!dots) return null;
  return <View style={[{ backgroundColor: "#FFFFFF", padding: 6, alignSelf: "center" }, leaf("tile")]}><QrCode matrix={dots} size={size} testID="tsa-wallet-qr" label="رمز محفظة الإدارة في شام كاش" /></View>;
}

const SEAL: Record<TransferStage, string> = { reading: "reading", unread: "unread", start: "start", code: "code", paused: "paused", checking: "checking", claimed: "checking", delayed: "warning", offline: "warning", review: "warning", refused: "error", expired: "error", cancelled: "cancelled", paid: "paid" };
type PageProps = {
  flow: PaymentFlow; as: TransferAs; order?: Order; title: string; sub: string; hidden: boolean; onShow?: () => void; onClose: () => void;
  copy: (value: string) => Promise<void>; paste: () => Promise<string>; matrix: (value: string) => readonly (readonly boolean[])[];
  /** Giving the code up leads on to another way to pay: said on the button, and told to the page's owner when he does it. */ onGiveUp?: () => void; /** A question to the administration about this order. */ onDecide?: () => void;
  /** The local trial of the review page. */ trial?: React.ReactNode;
};
/** The page of a payment that has its code, in every state it can be in, with its windows. */
export function TransferPage({ flow, as, order, title, sub, hidden, onShow, onClose, copy, paste, matrix, onGiveUp, onDecide, trial }: PageProps) {
  const c = useLeaf(), tick = useTick(), { intent, stage, mutable, personal, working } = flow, { own, ship } = as, notice = useTransferNotice(flow.front && stage === "code");
  const [manual, setManual] = useState(false), [missed, setMissed] = useState(false), [qr, setQr] = useState(false), [checked, setChecked] = useState<number | null>(null), [asking, setAsking] = useState(false);
  const ready = personal || notice.ready, word = useVerificationWord(intent.verification, flow.front && (stage === "checking" || stage === "claimed")), number = order ? waNumber(order.customer_phone) : null;
  const refresh = async () => { if (asking) return; setAsking(true); try { await flow.refresh(); } finally { setAsking(false); setChecked(Date.now()); } };
  const press = () => {
    if (ready) { tick(); flow.sent(); return; }
    setMissed(true); tick();
    AccessibilityInfo.announceForAccessibility(notice.copied ? "راجع أن الرمز وصل إلى خانة الملاحظات" : "انسخ رمز الدفع أولاً");
  };
  const amount = stage === "paid" && own ? receiptStand(intent).received : intent.amount, valid = `صالح حتى ${validUntil(intent.expires_at)}`;
  const reported = intent.reported_at && ["checking", "delayed", "offline", "claimed", "review", "refused"].includes(stage) ? `${intent.reported_elsewhere ? "أُبلغ عن الإرسال" : own ? "أبلغت أنك حوّلت" : "أبلغت عن الإرسال"} ${ago(intent.reported_at)}.` : "";
  const forget = mutable && !personal && <Row testID="tsa-forgot" icon="search" title={own ? "حوّلت ونسيت الرمز" : "حوّل الزبون ونسي الرمز"} note="ابحث عن الحوالة برقم العملية" disabled={working} onPress={() => flow.open("forgot")} />;
  const giveUp = mutable && <Row testID="tsa-unsent" icon="xc" title={own ? "لم أحوّل، ألغِ الدفعة" : onGiveUp ? "لم يحوّل الزبون، غيّر الطريقة" : "لم يحوّل الزبون، ألغِ الرمز"} note={own ? "يتوقف التحقق منها" : "يتوقف التحقق من هذا الرمز"} disabled={working} onPress={() => flow.open("cancel")} />;
  const decide = !own && !!onDecide && <Row icon="msg" title="اطلب قراراً من الإدارة" note="إن أراد الزبون أن يدفع بطريقة أخرى" onPress={onDecide} />;
  const lost = missed && !ready && (
    <View style={{ marginTop: 10, gap: 4 }}>
      <L size={15} weight={600} color={c.warn} accessibilityLiveRegion="polite">{notice.copied ? `تأكد أن الرمز في خانة الملاحظات، ثم أكّد${notice.finished ? "" : ` بعد ${Math.max(1, Math.ceil(10 - notice.elapsed / 1000))} ث`}.` : own ? "انسخ هذا الرمز أولاً، واكتبه وحده في الملاحظات." : "انسخ هذا الرمز أولاً، ليكتبه الزبون وحده في الملاحظات."}</L>
      <LeafButton kind="text" size="small" testID="tsa-already" label={own ? "حوّلت من قبل، سجّل الإرسال" : "حوّل من قبل، سجّل الإرسال"} onPress={flow.sent} style={{ alignSelf: "flex-end" }} />
    </View>
  );
  const failedCopy = manual && !notice.copied && <PasteCheck code={intent.code} paste={paste} confirm={() => notice.setCopied(true)} />;
  const codeLine = (main: boolean, label: string, children?: React.ReactNode) => <CopyLine testID="tsa-note" main={main} big label={label} value={intent.code} copy={copy} onCopied={() => notice.setCopied(true)} onFailed={() => setManual(true)}>{children}{failedCopy}{lost}</CopyLine>;
  const walletLine = (main: boolean, label: string) => <CopyLine testID="tsa-wallet" main={main} big={main} label={label} value={intent.wallet} shown={shortWallet(intent.wallet)} copy={copy} />;
  const later = <Later key={stage} icon={ship ? undefined : "motorcycle"} label={ship ? "حسناً، ونبلّغك عند وصولها" : "تابع جولتك، ونبلّغك عند وصولها"} onPress={onClose} />;
  const again = <Row testID="tsa-refresh" icon="refresh" title={asking ? "نتحقق الآن…" : "تحقّق الآن"} note={checked ? `آخر تحقق ${clock(checked)}` : word ?? "نتحقق وحدنا كل قليل"} disabled={asking || working} onPress={() => void refresh()} />;
  const sendRow = <Row testID="tsa-already" icon="check" title={own ? "حوّلت من قبل" : "أبلغني الزبون أنه حوّل"} note="سجّل الإرسال، ونبحث عن الحوالة" disabled={working} onPress={() => { tick(); flow.sent(); }} />;

  const paper = () => {
    switch (stage) {
      case "code":
        if (ship && !own) return <>
          <Ground style={{ ...PAD, gap: 14 }}>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14 }}>
              <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 110, gap: 10 }}>
                <View accessible accessibilityLabel={`محفظة الإدارة: ${intent.wallet}`}><L size={14} color={c.muted}>1. محفظة الإدارة</L><L testID="tsa-wallet-value" weight={700} style={{ writingDirection: "ltr", textAlign: "right" }}>{shortWallet(intent.wallet)}</L></View>
                <View accessible accessibilityLabel={`رمز الدفع: ${intent.code}`}><L size={14} color={c.muted}>2. في الملاحظات</L><L testID="tsa-note-value" weight={700} style={{ writingDirection: "ltr", textAlign: "right" }}>{intent.code}</L></View>
              </View>
              <WalletCode wallet={intent.wallet} matrix={matrix} size={118} />
            </View>
            <ShipKeys intent={intent} order={order!} number={number} copy={copy} onGiven={() => notice.setCopied(true)} />
          </Ground>
          <L color={c.muted} style={{ marginTop: 14 }}>{`نتحقق وحدنا، ويصلك إشعار عند وصوله. الرمز ${valid}.`}</L>
          <Rows style={{ marginTop: 6 }}>{sendRow}{forget}{giveUp}</Rows>
        </>;
        if (personal) return <>
          <Ground style={PAD}>{walletLine(true, "محفظة الإدارة للكباتن")}</Ground>
          <L color={c.muted} style={{ marginTop: 12 }}>حوّل من محفظتك الأساسية الموثّقة فقط، واترك الملاحظات فارغة. نتعرّف على حوالتك وحدنا.</L>
          <Rows style={{ marginTop: 6 }}><Row testID="tsa-qr" icon="qr" title="المحفظة على هاتف آخر؟" note="يمسحها من شاشتك" onPress={() => setQr(true)} />{giveUp}</Rows>
        </>;
        if (own) return <>
          <Ground style={{ ...PAD, gap: 20 }}>{walletLine(true, "1. محفظة الإدارة للكباتن")}{codeLine(true, "2. الرمز، في خانة الملاحظات", <L size={14} color={c.muted}>{`انسخه أخيراً. ${valid}`}</L>)}</Ground>
          {intent.source === "other" && <L color={c.muted} style={{ marginTop: 12 }}>استخدم المحفظة الأخرى بإذن صاحبها لهذه الدفعة فقط.</L>}
          <Rows style={{ marginTop: 6 }}><Row testID="tsa-qr" icon="qr" title="المحفظة على هاتف آخر؟" note="يمسحها من شاشتك" onPress={() => setQr(true)} />{forget}{giveUp}</Rows>
        </>;
        return <>
          <Ground style={PAD}>{walletLine(false, "1. محفظة الإدارة الرئيسية")}</Ground>
          <Ground style={{ ...PAD, marginTop: 10 }}>{codeLine(true, "2. رمز الدفع، في خانة الملاحظات")}</Ground>
          <L size={14} color={c.muted} style={{ marginTop: 12 }}>{`الرمز ${valid}. إن أرسلتهما إليه فانسخ الرمز أخيراً، لأن نسخ المحفظة بعده يمسحه.`}</L>
          <Rows style={{ marginTop: 6 }}>{forget}{giveUp}</Rows>
        </>;
      case "paused": return <Rows>{again}{sendRow}{forget}{giveUp}</Rows>;
      case "paid": return <Receipt intent={intent} own={own} hidden={hidden} />;
      default: return <>
        {!personal && stage !== "cancelled" && <Ground style={PAD}><Facts items={[{ label: "رمز الدفع", value: intent.code, words: true }, { label: "محفظة الإدارة", value: shortWallet(intent.wallet), words: true }]} /></Ground>}
        <Rows style={{ marginTop: 6 }}>{stage !== "refused" && stage !== "cancelled" && stage !== "expired" && again}{forget}{giveUp}{(stage === "review" || stage === "refused") && decide}</Rows>
      </>;
    }
  };
  const foot = () => {
    if (flow.unsaved) return <Foot error={flow.error || "تعذّر حفظ تأكيد الإرسال."}><LeafButton testID="tsa-resend" icon="refresh" label="أعد تأكيد الإرسال" busy={working} onPress={flow.resend} />{later}</Foot>;
    if (stage === "code") {
      if (ship && !own) return <View style={{ gap: 8 }}>{!!checked && !asking && <L center size={14} color={c.muted} accessibilityLiveRegion="polite">{flow.offline ? "تعذّر الاتصال بالخادم. أعد المحاولة." : `لم يصل المبلغ بعد، آخر تحقق ${clock(checked)}`}</L>}<LeafButton testID="tsa-refresh" icon="refresh" label="تحقّق من وصول المبلغ" busy={asking} onPress={() => void refresh()} /></View>;
      if (own && hidden && onShow) return <LeafButton testID="tsa-show-first" icon="eye" label="أظهر المبلغ قبل التأكيد" onPress={onShow} />;
      return <LeafButton testID="tsa-sent" icon="check" label={own ? "حوّلت المبلغ" : "أرسل الزبون المبلغ"} soft={!ready} busy={working} onPress={press} hint={ready ? "يبدأ التحقق من وصول الحوالة" : undefined} />;
    }
    if (stage === "expired") return <LeafButton testID="tsa-refresh-expired" icon="refresh" label="حدّث حالة الدفعة" busy={asking} onPress={() => void refresh()} />;
    if (stage === "paid" || stage === "cancelled") return <Later key={stage} label="حسناً" onPress={onClose} />;
    return <Foot error={flow.panel === "watch" ? flow.error : ""}>{later}</Foot>;
  };
  return <>
    <TransferFrame testID={"tsa-result-" + SEAL[stage]}
      stage={stage} as={as} amount={amount} hidden={hidden} onShow={onShow} title={title} sub={sub} onBack={onClose} foot={foot()}
      why={[stage === "paid" && intent.paid_at ? sayTime(intent.paid_at) : "", reported].filter(Boolean).join(" ")}
      under={stage === "code" && !own && !ship ? <LeafButton kind="dew" size="small" icon="qr" testID="tsa-qr" label="اعرضه للزبون ليمسحه" onPress={() => setQr(true)} style={{ alignSelf: "flex-end", marginTop: 12 }} /> : undefined}>
      {trial}
      {paper()}
    </TransferFrame>
    {qr && stage === "code" && <Sheet title="محفظة الإدارة" detail={own ? "يمسحها هاتفك الآخر من شاشتك" : "يمسحها الزبون من شاشتك"} testID="tsa-qr-sheet" onClose={() => setQr(false)}>
      <WalletCode wallet={intent.wallet} matrix={matrix} size={232} />
      <L center selectable size={14} color={c.muted} style={{ writingDirection: "ltr", ...Platform.select({ web: { overflowWrap: "anywhere" } as object, default: {} }) }}>{intent.wallet}</L>
      {!personal && <Ground style={PAD}><L center size={14} color={c.muted}>يُكتب وحده في خانة الملاحظات</L><L center selectable size={24} weight={800} style={{ writingDirection: "ltr", lineHeight: undefined }}>{intent.code}</L></Ground>}
    </Sheet>}
    {flow.panel === "forgot" && <FindSheet flow={flow} own={own} sub={sub} />}
    {flow.panel === "cancel" && <GiveUpSheet flow={flow} own={own} onCancel={() => { onGiveUp?.(); flow.cancel(); }} />}
  </>;
}
/** It stands where another button stood a moment ago: a second quick touch meant for that one does not leave the page. */
function Later({ label, icon, onPress }: { label: string; icon?: string; onPress: () => void }) {
  const [born] = useState(() => Date.now());
  return <LeafButton kind="second" testID="tsa-close" icon={icon} label={label} onPress={() => { if (Date.now() - born > 600) onPress(); }} />;
}

/** For a customer who is far away: the two values and the amount in one message, or the code alone. */
function ShipKeys({ intent, order, number, copy, onGiven }: { intent: TsaIntent; order: Order; number: string | null; copy: (value: string) => Promise<void>; onGiven: () => void }) {
  const c = useLeaf(), [done, setDone] = useState(false), [error, setError] = useState(""), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const send = async () => { setError(""); try { await Linking.openURL(waLink(number!, transferMessage(order, intent, money(intent.amount)))); onGiven(); } catch { setError("تعذّر فتح واتساب على هذا الجهاز."); } };
  const take = async () => { setError(""); try { await copy(intent.code); setDone(true); onGiven(); clearTimeout(timer.current); timer.current = setTimeout(() => setDone(false), 1900); } catch { setError("تعذّر النسخ. أعد المحاولة."); } };
  return <>
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 }}>
      {!!number && <LeafButton testID="tsa-send-customer" size="small" kind="second" icon="wa" label="أرسلهما للزبون" onPress={() => void send()} style={{ flexGrow: 1, flexBasis: 128 }} />}
      <LeafButton testID="tsa-note-copy" size="small" kind="second" icon={done ? "check" : "copy"} label={done ? "نُسخ الرمز" : "انسخ الرمز"} onPress={() => void take()} style={{ flexGrow: 1, flexBasis: 128 }} />
    </View>
    {!!error && <L size={14} color={c.red} accessibilityRole="alert">{error}</L>}
  </>;
}

/** Where the number stands on the receipt of the one who sent. A drawing, not a receipt. */
function Example() {
  const c = useLeaf();
  return (
    <Ground testID="tsa-example" style={{ ...PAD, gap: 8 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center" }}><View style={{ flex: 1 }} /><L center weight={700} style={{ flex: 1 }}>العملية</L><L size={13} color={c.muted} style={{ flex: 1, textAlign: "left" }}>مثال فقط</L></View>
      <View accessible accessibilityLabel="رقم العملية في السطر الثاني، فوق تاريخ العملية" style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <L color={c.muted}>رقم العملية</L>
        <View style={[{ borderWidth: 2, borderColor: c.action, backgroundColor: c.paper, paddingHorizontal: 13, paddingVertical: 3 }, leaf("small")]}><L weight={700} style={{ writingDirection: "ltr" }}>123456789</L></View>
      </View>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 10 }}><L color={c.muted}>تاريخ العملية</L><View style={[{ width: 92, height: 12, backgroundColor: c.tint }, leaf("dot")]} /></View>
    </Ground>
  );
}
function FindSheet({ flow, own, sub }: { flow: PaymentFlow; own: boolean; sub: string }) {
  const [missed, setMissed] = useState(false), bad = !!flow.tx && !flow.txValid;
  return (
    <Sheet title={own ? "حوّلت ونسيت الرمز؟" : "ابحث عن الحوالة"} detail={sub} testID="tsa-find-sheet" closeDisabled={flow.working} onClose={() => flow.open("watch")} footer={
      <Foot error={flow.error}><LeafButton testID="tsa-find" icon="search" label="ابحث عن الحوالة" soft={!flow.txValid} busy={flow.working} onPress={() => { if (flow.txValid) flow.find(); else { setMissed(true); AccessibilityInfo.announceForAccessibility("اكتب رقم العملية"); } }} /></Foot>
    }>
      <L>{own ? "لا تحوّل مرة ثانية. في إيصال الإرسال، في السطر الثاني فوق التاريخ:" : "في إيصال الإرسال عند الزبون، في السطر الثاني فوق التاريخ:"}</L>
      <Example />
      <View style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 10 }}>
        <Field label="رقم عملية شام كاش" name="رقم عملية شام كاش، مطلوب" testID="tsa-tx" value={flow.tx} onChangeText={(v) => { setMissed(false); flow.setTx(v); }} keyboardType="number-pad" inputMode="numeric" autoCorrect={false} editable={!flow.working} error={bad ? "أرقام فقط" : missed && !flow.tx ? "اكتب رقم العملية" : undefined} help="أرقام فقط" style={{ flex: 1 }} />
        <LeafButton kind="second" label="ألصق" name="ألصق رقم العملية" disabled={flow.working} onPress={flow.pasteTx} style={{ marginTop: 30 }} />
      </View>
      <Note icon="info">{own ? "البحث لا يحتاج تحويلاً جديداً، والمثال أعلاه ليس رقمك." : "البحث لا يحتاج تحويلاً جديداً. إن كانت الحوالة لمحفظة أخرى غير محفظة الإدارة الرئيسية فستراجعها الإدارة."}</Note>
    </Sheet>
  );
}
function GiveUpSheet({ flow, own, onCancel }: { flow: PaymentFlow; own: boolean; onCancel: () => void }) {
  const tick = useTick();
  return (
    <Sheet title={own ? "هل خرج المبلغ من محفظتك؟" : "هل خرج المبلغ من محفظة الزبون؟"} testID="tsa-cancel-sheet" closeDisabled={flow.working} onClose={() => flow.open("watch")} footer={
      <Foot error={flow.error}>
        <HoldButton testID="tsa-cancel-final" danger icon="xc" label={own ? "لم أحوّل شيئاً، ألغِ الدفعة" : "لم يحوّل شيئاً، ألغِ الرمز"} note="اضغط 3 ثوانٍ ثم ارفع إصبعك" busyLabel="يُلغى الآن" busy={flow.working} onHaptic={() => tick()} onDone={onCancel} />
        <LeafButton kind="second" label={own ? "أبقِ الدفعة" : "أبقِ الرمز"} disabled={flow.working} onPress={() => flow.open("watch")} />
      </Foot>
    }>
      <L>{own ? "إن حوّلت فلا تُلغِ. أبقِ الدفعة أو ابحث برقم العملية. الإلغاء يوقف التحقق ولا يعيد أي مبلغ." : "إن حوّل فلا تُلغِ. أبقِ الرمز أو ابحث برقم العملية. الإلغاء يوقف التحقق ولا يعيد أي مبلغ."}</L>
    </Sheet>
  );
}

function Receipt({ intent, own, hidden }: { intent: TsaIntent; own: boolean; hidden: boolean }) {
  const it = receiptStand(intent), slip = (intent.receipt ?? {}) as { order_no?: number; request_no?: number }, amount = (n: number) => (hidden ? HIDDEN : money(n)), scope = intent.scope === "shipping" ? "عهدة الشحن" : "عهدة التوصيل";
  const figure = (n: number) => (hidden ? HIDDEN : n === 0 ? "لا شيء" : money(n, "")), [error, setError] = useState("");
  const share = () => { setError(""); void Share.share({ message: [own ? `إيصال تسديد${slip.request_no ? " " + slip.request_no : ""}، ${scope}` : `إيصال دفع الطلب ${slip.order_no ?? ""}`.trim(), `وصل إلى الإدارة ${money(it.received)}`, "الطريقة: شام كاش", intent.tx ? `رقم العملية: ${intent.tx}` : "", intent.paid_at ? `${damascusDay(intent.paid_at)} ${clock(intent.paid_at)}` : ""].filter(Boolean).join("\n") }).catch(() => setError("تعذّرت المشاركة")); };
  return (
    <View style={{ gap: 10 }}>
      {own && (it.short > 0 || it.over > 0) && <Note testID="tsa-difference" icon="info" tone="warn" title="وصل مبلغ مختلف">{`المطلوب ${amount(it.asked)} ووصل ${amount(it.received)}. نقصت عهدتك بما وصل فعلاً${it.short ? `، ويبقى الفرق ${amount(it.short)} عليك` : `، وهو أكثر مما طلبته بـ ${amount(it.over)}`}.`}</Note>}
      {own && it.before !== null && it.after !== null && <Became testID="tsa-stand" was={{ label: `${scope} كانت`, value: figure(it.before) }} now={{ label: "صارت", value: figure(it.after) }}>{hidden ? "المبالغ مخفية" : `نقصت ${scope} ${money(it.received)}`}</Became>}
      {!own && <Note icon="checkc" tone="good">لا تحصّل شيئاً من الزبون، ولا يدخل ثمن الطلب عهدتك. أكّد التسليم بعد أن يستلم المنتجات.</Note>}
      <Facts style={{ marginTop: 4 }} items={[{ label: "الطريقة", value: "شام كاش" }, !!intent.tx && { label: "رقم العملية", value: intent.tx, words: true }, own && !!slip.request_no && { label: "رقم الدفعة", value: String(slip.request_no), words: true }]} />
      <Rows><Row icon="share" title="شارك الإيصال" onPress={share} /></Rows>
      <SaveError>{error}</SaveError>
    </View>
  );
}

/** What it is before the server has answered: the page as it will be, with nothing said about the transfer. */
export function TransferLoading() {
  return <View accessibilityLabel="نراجع حالة الحوالة" style={{ gap: 12 }}><SkeletonBlock height={74} /><SkeletonBlock height={74} /><SkeletonBlock height={18} width="70%" /></View>;
}
