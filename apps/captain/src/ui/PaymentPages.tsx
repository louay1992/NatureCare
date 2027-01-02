// What he settled with the administration, and one of these payments: the approved pages of «ما سدّدته للإدارة» (29 December 2026). A payment
// that waits for the administration has not left his custody yet, and every page of it says so.
import React, { useState } from "react";
import { View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Facts, Field, Hands, L, LeafButton, LeafPage, MoneyLead, Note, PageScroll, PaperPage, Row, Rows, Section, SumPanel, useLeaf, type LeafTone } from "@naturecare/ui";
import { MoneyWindow, RunButton, moment, signedText, useSay, useShown, type Say } from "./MoneyKit";
import { requestState, type PaymentProof, type PaymentRequestRow, type PaymentRequestsBalance, type RequestDraft, type RequestScope } from "../domain/payment-requests";

export const scopeNames: Record<RequestScope, string> = { delivery: "عهدة التوصيل", shipping: "رصيد الشحن" };
/** Each way of paying: how it is chosen, what he did with it, and its short name. */
export const ways = {
  cash: ["دفعتها نقداً", "دفعت للإدارة", "نقداً باليد"], postal: ["أرسلتها بحوالة بريدية", "أرسلت للإدارة", "حوالة بريدية"],
  shamcash: ["أدفعها بشام كاش الآن", "ستدفع للإدارة", "شام كاش"], shot: ["أرسلتها بشام كاش ومعي الإشعار", "أرسلت للإدارة", "شام كاش بصورة الإشعار"], expense: ["مصروف عمل", "صرفت للعمل", "مصروف عمل"],
} as const;
export const wayOf = (r: Pick<PaymentRequestRow, "kind" | "method" | "label" | "tsa_managed">) => (r.kind === "expense" ? "مصروف عمل" : r.method === "shamcash" ? ways[r.tsa_managed ? "shamcash" : "shot"][2] : r.method ? ways[r.method][2] : r.label);

/** What became of it: in one line of the list, and as the tone of its own page. */
export function fateOf(r: PaymentRequestRow): { icon: string; tone: LeafTone | undefined; say: string; label: string; ground: "wait" | "done" | "stop" | "off"; after: string } {
  const it = r.kind === "expense";
  if (r.status === "pending") {
    const label = r.tsa_managed ? (r.tsa_review ? "الحوالة قيد مراجعة الإدارة" : "تنتظر وصول الحوالة") : it ? "ينتظر موافقة الإدارة" : "تنتظر موافقة الإدارة";
    return { icon: "hourglass", tone: "info", say: label, label, ground: "wait", after: r.tsa_managed ? "لا تحوّل مرة ثانية" : "" };
  }
  if (r.status === "approved") return { icon: "checkc", tone: undefined, say: r.tsa_managed ? "وصلت الحوالة، نقصت عهدتك" : "وافقت الإدارة، نقصت عهدتك", label: it ? "اعتمدت الإدارة مصروفك" : "وصلت إلى الإدارة", ground: "done", after: "" };
  if (r.status === "rejected") return { icon: "xc", tone: "bad", say: `${it ? "رفضته" : "رفضتها"} الإدارة، لم تتغيّر عهدتك`, label: `${it ? "رفضته" : "رفضتها"} الإدارة`, ground: "stop", after: "" };
  if (r.status === "cancelled") return { icon: "xc", tone: undefined, say: `${it ? "ألغيته" : "ألغيتها"}، لم تتغيّر عهدتك`, label: `${it ? "ألغيت المصروف" : "ألغيت الدفعة"}`, ground: "off", after: "" };
  return { icon: "info", tone: undefined, say: requestState(r.status).label, label: requestState(r.status).label, ground: "off", after: "" };
}

export function PaymentRow({ row, say, onPress }: { row: PaymentRequestRow; say: Say; onPress: () => void }) {
  const f = fateOf(row), title = row.kind === "expense" ? row.note || "مصروف عمل" : wayOf(row), at = moment(row.status !== "pending" && row.decided_at ? row.decided_at : row.created_at);
  return (
    <View testID={"payment-request-" + row.request_no}>
      <Row testID={row.tsa_managed ? "tsa-resume-" + row.request_no : undefined} icon={f.icon} tone={f.tone} title={title} note={`${f.say}. ${at}${row.scope === "shipping" ? "، من الشحن" : ""}`} numberOfLines={2} end={say.bare(row.amount)} chevron={false} onPress={onPress}
        label={`${row.kind === "expense" ? "المصروف" : "الدفعة"} ${row.request_no}، ${title}، ${say.m(row.amount)}، ${f.say}${row.status === "rejected" && row.reason ? "، السبب: " + row.reason : ""}، ${at}`} />
    </View>
  );
}

export function PaymentList({ rows, balance: b, say, tools, refresh, back, backLabel, readonly, error, onOpen, onPay, onExpense }: {
  rows: PaymentRequestRow[]; balance: PaymentRequestsBalance; say: Say; tools?: React.ReactNode; refresh: React.ComponentProps<typeof PaperPage>["refresh"]; back?: () => void; backLabel?: string; readonly: boolean; error: string;
  onOpen: (row: PaymentRequestRow) => void; onPay: () => void; onExpense: () => void;
}) {
  const c = useLeaf(), { m, bare } = say, open = rows.filter((r) => r.status === "pending"), ended = rows.filter((r) => r.status !== "pending"), left = Math.max(0, b.total - b.pending);
  return (
    <PaperPage testID="payment-list" title="ما سدّدته للإدارة" titleTestID="page-title" sub="التسديدات والمصاريف وقراراتها" back={back} backLabel={backLabel} tools={tools} refresh={refresh}
      foot={<>{readonly && <L size={14} color={c.muted}>اتصل بالإنترنت لتسجيل دفعة.</L>}<LeafButton testID="payment-start" icon="payoutleft" label="سدّد للإدارة" onPress={onPay} /><LeafButton testID="payment-start-expense" kind="text" label="سجّل مصروف عمل" onPress={onExpense} /></>}>
      <PageScroll gap={0}>
        <SumPanel testID="payment-balance" items={b.pending || b.shipping > 0 ? [
          { label: "عليك من التوصيل", value: bare(b.delivery) }, b.shipping > 0 && { label: "عليك من الشحن", value: bare(b.shipping) },
          b.pending > 0 && { label: "سدّدته وينتظر الموافقة", value: signedText("−", bare(b.pending)) }, { label: "بقي أن تسدّد", value: m(left), total: true },
        ] : [{ label: "بقي أن تسدّد", value: m(left), words: true }]} />
        {!!error && <View style={{ marginTop: 12 }}><Note icon="unavailable" tone="bad" alert>{error}</Note></View>}
        <Section title="تنتظر قراراً" end={open.length ? "لم تنقص عهدتك بعد" : undefined} />
        {open.length ? <Rows>{open.map((r) => <PaymentRow key={r.id} row={r} say={say} onPress={() => onOpen(r)} />)}</Rows> : <L color={c.muted}>لا دفعة معلّقة. ما تسدّده وتسجّله يظهر هنا.</L>}
        {!!ended.length && <><Section title="انتهت" tight={!!open.length} /><Rows>{ended.map((r) => <PaymentRow key={r.id} row={r} say={say} onPress={() => onOpen(r)} />)}</Rows></>}
      </PageScroll>
    </PaperPage>
  );
}

/** One payment he recorded, whole: where it stands, what he sent with it, and taking it back before the administration decides. */
export function PaymentPage({ row, fresh, hidden, currency, readonly, onBack, onProof, onCancel, onAgain }: {
  row: PaymentRequestRow; /** He sent it just now. */ fresh?: boolean; hidden: boolean; currency: string; readonly: boolean; onBack: () => void;
  onProof: (proof: PaymentProof) => Promise<void>; onCancel: (row: PaymentRequestRow) => Promise<void>; onAgain: () => void;
}) {
  const { hide, eye } = useShown(hidden), say = useSay(currency, hide), f = fateOf(row), it = row.kind === "expense", pending = row.status === "pending", [asking, setAsking] = useState(false);
  const sentence = pending ? `${fresh ? (it ? "سُجّل الآن" : "سُجّلت الآن") : `${it ? "سجّلته" : "أرسلتها"} ${moment(row.created_at)}`}. لم تنقص عهدتك بعد، والمبلغ محجوز حتى القرار.`
    : row.status === "rejected" ? `${row.reason ? `السبب: ${row.reason}. ` : ""}لم تتغيّر عهدتك.` : row.status === "approved" ? `نقصت بها عهدتك، ${moment(row.decided_at || row.created_at)}` : row.status === "cancelled" ? "لم تتغيّر عهدتك." : undefined;
  return (
    <>
      <LeafPage ground tone={f.ground} testID={fresh ? "payment-request-done" : "payment-page"} title={it ? `مصروف العمل ${row.request_no}` : `دفعتك ${row.request_no}`} titleTestID="page-title" sub={`${it ? "لغير الإدارة" : "منك إلى الإدارة"}، ${scopeNames[row.scope]}`}
        lead={<View accessibilityLiveRegion={fresh ? "polite" : undefined}><MoneyLead top={it || row.status === "cancelled" ? undefined : <Hands way="out" who="الإدارة" done verb={pending ? "لم توافق بعد" : row.status === "rejected" ? "رفضت التسجيل" : undefined} />}
          label={f.label} end={eye()} value={row.amount} hidden={hide} currency={currency} sentence={sentence} /></View>}
        foot={row.status === "rejected" ? <LeafButton testID="payment-again" icon="edit" label="صحّحه وأرسله من جديد" disabled={readonly} onPress={onAgain} /> : <LeafButton kind="second" label={pending ? "حسناً، أنتظر القرار" : "حسناً"} onPress={onBack} />}>
        <View style={{ gap: 10 }}>
          <Facts items={[{ label: "الطريقة", value: wayOf(row), words: true }, { label: it ? "سجّلته" : "سدّدتها", value: moment(row.created_at), words: true }, { label: "تُخصم من", value: scopeNames[row.scope], words: true },
            !!row.note && { label: it ? "المصروف" : "ملاحظتك", value: row.note, words: true }, { label: "الصورة", value: row.proof ? "مرفقة" : "دون صورة", words: true }]} />
          <Rows>
            {!!row.proof && <Row testID="payment-proof-open" icon="eye" title="اعرض الصورة" note="تراها أنت والإدارة فقط" disabled={readonly} onPress={() => { if (row.proof) void onProof(row.proof); }} />}
            {pending && !row.tsa_managed && <Row testID={"payment-request-cancel-" + row.request_no} icon="xc" tone="bad" title={it ? "ألغِ تسجيل المصروف" : "لم أدفع المبلغ، ألغِ التسجيل"} note="ممكن قبل قرار الإدارة فقط" disabled={readonly} onPress={() => setAsking(true)} />}
          </Rows>
        </View>
      </LeafPage>
      {asking && <CancelWindow row={row} say={say} onClose={() => setAsking(false)} onCancel={() => onCancel(row)} />}
    </>
  );
}

function CancelWindow({ row, say, onClose, onCancel }: { row: PaymentRequestRow; say: Say; onClose: () => void; onCancel: () => Promise<void> }) {
  const it = row.kind === "expense", [busy, setBusy] = useState(false), [error, setError] = useState("");
  return (
    <MoneyWindow testID="payment-cancel" title={it ? "ألغِ تسجيل المصروف؟" : "هل دفعت المبلغ فعلاً؟"} onClose={onClose} closeDisabled={busy} footer={
      <View style={{ gap: 8 }}>
        <LeafButton testID={"payment-request-cancel-confirm-" + row.request_no} kind="danger" label={busy ? "يُلغى التسجيل…" : it ? "ألغِ التسجيل" : "لم أدفعه، ألغِ التسجيل"} busy={busy}
          onPress={() => { setBusy(true); setError(""); void onCancel().then(onClose, (e) => { setError((e as Error).message); setBusy(false); }); }} />
        <LeafButton kind="text" label="أبقِه مسجّلاً" disabled={busy} onPress={onClose} />
      </View>}>
      <View style={{ gap: 12 }}>
        <L>{it ? "لن تراجعه الإدارة، ولن يُخصم من عهدتك." : `إن دفعت ${say.m(row.amount)} فأبقِ التسجيل، فهو دليلك عند الإدارة. ألغِه فقط إن لم تدفع شيئاً.`}</L>
        {!!error && <Note icon="unavailable" tone="bad" alert title="لم يُلغَ التسجيل">{error}</Note>}
      </View>
    </MoneyWindow>
  );
}

/** The last look before it is recorded: what he paid, from which custody, and what the administration's approval will do to it. */
export function ReviewWindow({ draft, value, scope, electronic, source, tail, owed, hidden, currency, busy, readonly, onClose, onConfirm }: {
  draft: RequestDraft; value: number; scope: RequestScope; electronic: boolean; source: "personal" | "other"; tail?: string; /** What stands now in the balance it is taken from. */ owed: number; hidden: boolean; currency: string; busy: boolean; readonly: boolean; onClose: () => void; onConfirm: () => void;
}) {
  const { hide, eye, show } = useShown(hidden), { m, bare } = useSay(currency, hide), it = draft.kind === "expense", way = it ? ways.expense : draft.method === "shamcash" ? ways[electronic ? "shamcash" : "shot"] : ways[draft.method ?? "cash"];
  const note = draft.note.trim();
  return (
    <MoneyWindow testID="payment-review" title={it ? "راجع المصروف" : "راجع الدفعة"} onClose={onClose} closeDisabled={busy} footer={
      <View style={{ gap: 8 }}>
        {hide ? <LeafButton testID="payment-review-show" icon="eye" label="أظهر المبلغ قبل التأكيد" onPress={show} />
          : <LeafButton testID="payment-review-confirm" icon="check" busy={busy} disabled={readonly} label={busy ? "يُرسَل إلى الإدارة…" : electronic ? source === "personal" ? "افتح خطوات التحويل" : "جهّز رمز الدفع" : it ? `صرفت ${m(value)} للعمل` : `${way[1]} ${m(value)}`} onPress={onConfirm} />}
        <LeafButton kind="text" label="عدّل" disabled={busy} onPress={onClose} />
      </View>}>
      <View style={{ gap: 14 }}>
        <MoneyLead label={way[1]} end={eye()} value={value} hidden={hide} currency={currency} size={44} sentence={it ? note : `${way[2]}${note ? `. ${note}` : ""}`} />
        {!it && <Hands way="out" who="الإدارة" done={!electronic} />}
        <SumPanel items={[{ label: "تُخصم من", value: scopeNames[scope], words: true },
          electronic ? { label: "من محفظة", value: source === "personal" ? `الأساسية${tail && !hide ? "، " + tail : ""}` : "أخرى، برمز", words: true } : { label: "الصورة", value: draft.proof ? "مرفقة" : "دون صورة", words: true },
          { label: scope === "shipping" ? "رصيد الشحن الآن" : "عهدتك الآن", value: bare(owed) }, { label: electronic ? "بعد وصول الحوالة" : "بعد موافقة الإدارة", value: bare(owed - value) }]} />
        <Note icon="hourglass" tone="info" title={electronic ? "لا تنقص عهدتك حتى تصل الحوالة" : "لا تنقص عهدتك بالتسجيل"}>
          {electronic ? source === "personal" ? "حوّل من محفظتك الأساسية فقط، بعد أن تأخذ عنوان محفظة الإدارة في الخطوة التالية." : "تأخذ رمز الدفعة في الخطوة التالية، وتكتبه في ملاحظات شام كاش عند التحويل." : "تنقص عندما توافق الإدارة، ويبقى المبلغ محجوزاً حتى قرارها."}
        </Note>
      </View>
    </MoneyWindow>
  );
}

const WALLET = /^[A-Za-z0-9_-]{16,128}$/;
/** His own Sham Cash wallet: the administration verifies its address once. */
export function WalletWindow({ review, busy, error, readonly, onClose, onSend }: { /** An address of his is with the administration already. */ review: boolean; busy: boolean; error: string; readonly: boolean; onClose: () => void; onSend: (address: string) => void }) {
  const [address, setAddress] = useState(""), [asked, setAsked] = useState(false), value = address.trim(), ready = WALLET.test(value);
  const wrong = !asked || ready ? undefined : !value ? "الصق عنوان محفظتك أولاً" : value.length < 16 ? "العنوان قصير. انسخه كاملاً من شام كاش" : "في العنوان رمز غير مقبول. انسخه كما هو";
  const paste = async () => { const text = await Clipboard.getStringAsync(); if (text) setAddress(text.trim().slice(0, 128)); };
  return (
    <MoneyWindow testID="payment-wallet" title={review ? "صحّح عنوان محفظتك" : "اربط محفظتك"} detail="محفظة شام كاش باسمك أنت" onClose={onClose} closeDisabled={busy}
      footer={<LeafButton testID="tsa-link-send" icon="shield" label={busy ? "يُرسَل العنوان…" : "أرسل العنوان للتوثيق"} busy={busy} soft={!ready} disabled={readonly} onPress={() => { setAsked(true); if (ready) onSend(value); }} />}>
      <View style={{ gap: 12 }}>
        <View>
          <L weight={700} style={{ marginBottom: 6 }}>عنوان محفظتك</L>
          <View style={{ flexDirection: "row-reverse", gap: 8, alignItems: "flex-start" }}>
            <Field testID="tsa-link-address" name="عنوان محفظتي الشخصية" value={address} onChangeText={setAddress} autoCapitalize="none" autoCorrect={false} maxLength={128} error={wrong} help={ready ? `ينتهي بـ ${value.slice(-4)}. قارنه بالذي في شام كاش` : "من شام كاش: حسابي، ثم انسخ العنوان"} style={{ flex: 1 }} />
            <RunButton testID="tsa-link-paste" kind="second" size="medium" label="الصق" name="الصق عنوان محفظتك" onPress={paste} />
          </View>
        </View>
        <Note icon="info">تراجع الإدارة العنوان مرة واحدة. لا تحوّل شيئاً قبل أن نبلّغك بتوثيقه.</Note>
        {!!error && <Note icon="unavailable" tone="bad" alert title="لم يُرسل العنوان">{error}</Note>}
      </View>
    </MoneyWindow>
  );
}
