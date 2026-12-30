// «كشف حساب» (the approved design, 29 December 2026): which statement, over which days, and what it will say, before it is issued. The issued one
// is a page of its own: its number, its figures and its movements, shared as PDF or Excel. Its figures do not change after that.
import React, { useState } from "react";
import { View } from "react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { DayFlower, Facts, Ground, L, LeafButton, MoneyRow, PageScroll, PaperPage, Row, Rows, Section, SumPanel, WordLink, useLeaf, usePageWidth } from "@naturecare/ui";
import { api } from "../services/api";
import { base64, statementHtml, statementName, statementXlsx } from "../services/exporters";
import { countAr } from "../domain/arabic";
import { MOVES, movementTitle, type Span } from "../domain/money-view";
import { statementKinds, type AccountOverview, type StatementDoc } from "../domain/operations34";
import { CopyButton, Empty } from "./primitives";
import { InnerPages, useInnerBack } from "./InnerPages";
import { EntryReceipt } from "./EntryReceipt";
import { usePeriodOverview } from "./FinanceWindows";
import { PeriodChips, usePeriod } from "./Period";
import { Failure, LinesLoading, MovementRow, RunButton, signed, signedText, useSay, moment, type Say } from "./MoneyKit";

type Kind = StatementDoc["kind"];
const notes: Record<Kind, string> = { all: "كل ما زاد العهدة وما أنقصها", pickups: "ما دفعته للمسوّقات وأجرتك منه", payments: "ما سدّدته للإدارة ومصاريف العمل", wages: "أجورك من التوصيل والقبض، خارج العهدة" };
const nameOf = (kind: Kind) => statementKinds.find(([k]) => k === kind)?.[1] ?? "كشف";

/** What the period says for each kind, before anything is issued: its lines, and under them what they come to. */
function shown(a: AccountOverview, kind: Kind, { m, bare }: Say) {
  const wages = Number(a.wages.delivery) + Number(a.wages.pickup), sum = (label: string, value: number) => ({ label, value: m(value), total: true });
  if (kind === "wages") return [{ label: "أجور التوصيل", value: bare(a.wages.delivery) }, { label: "أجور القبض", value: bare(a.wages.pickup) }, sum("أجورك", wages)];
  if (kind === "payments") return [{ label: "تسديدات ومصاريف معتمدة", value: String(a.payments.count) }, sum("نقصت بها العهدة", a.payments.total)];
  if (kind === "pickups") return [{ label: "للمسوّقات", value: bare(a.pickups.net) }, { label: "أجورك", value: bare(a.pickups.fees) }, sum("نقصت بها العهدة", a.pickups.deducted)];
  return [{ label: "في البداية", value: bare(a.opening) }, { label: "زادت", value: signedText("+", bare(a.flow.in)) }, { label: "نقصت", value: signedText("−", bare(a.flow.out)) }, sum("في النهاية", a.closing)];
}
const kindOfEntries: Record<Kind, string | null> = { all: null, pickups: "pickup_payout", payments: "admin_payment", wages: null };

function Issued({ doc, words, say, captain }: { doc: StatementDoc; words: string; say: Say; captain: string }) {
  const c = useLeaf(), { m, bare } = say, [all, setAll] = useState(false), rows = all ? doc.rows : doc.rows.slice(0, 20);
  const share = async (uri: string, mime: string) => { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: doc.reference }); };
  const [failed, setFailed] = useState("");
  const pdf = async () => {
    const { uri } = await Print.printToFileAsync({ html: statementHtml(doc), base64: false });
    const target = FileSystem.cacheDirectory + statementName(doc, "pdf");
    await FileSystem.moveAsync({ from: uri, to: target }).catch(() => {});
    await share(target, "application/pdf").catch(() => share(uri, "application/pdf"));
  };
  const excel = async () => {
    const target = FileSystem.cacheDirectory + statementName(doc, "xlsx");
    await FileSystem.writeAsStringAsync(target, base64(statementXlsx(doc)), { encoding: FileSystem.EncodingType.Base64 });
    await share(target, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  };
  const run = (make: () => Promise<void>) => () => { setFailed(""); return make().catch((e) => { setFailed((e as Error).message || "تعذّر تجهيز الملف"); }); };
  return (
    <PaperPage testID="statement-issued" title="كشف صادر" titleTestID="page-title" sub={"\u2068" + doc.reference + "\u2069"} tools={<CopyButton value={doc.reference} label="رقم الكشف" />}
      foot={<View style={{ flexDirection: "row-reverse", gap: 10 }}><RunButton testID="statement-pdf" label={usePageWidth() < 320 ? "شارك PDF" : "شارك ملف PDF"} name="شارك ملف PDF" icon="share" onPress={run(pdf)} style={{ flex: 1 }} /><RunButton testID="statement-xlsx" label="Excel" name="شارك ملف Excel" kind="second" onPress={run(excel)} /></View>}>
      <PageScroll gap={12}>
        {!!failed && <Failure title="لم يُجهَّز الملف">{failed}</Failure>}
        <Ground testID="statement-doc" style={{ borderRadius: 30, paddingVertical: 20, paddingHorizontal: 18 }}>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12 }}>
            <DayFlower lit={8} size={46} /><View style={{ flex: 1 }}><L size={17} weight={700}>{nameOf(doc.kind)}</L><L size={13} color={c.muted}>{doc.captain || captain}، {words}</L><L size={13} color={c.muted} testID="statement-reference">{doc.reference}</L></View>
          </View>
          <Facts style={{ marginTop: 8 }} items={doc.kind === "wages" ? [{ label: "أجورك في الفترة", value: m(doc.total_in), total: true }]
            : [{ label: "في البداية", value: bare(doc.opening) }, { label: "زادت", value: signedText("+", bare(doc.total_in)) }, { label: "نقصت", value: signedText("−", bare(doc.total_out)) }, { label: "في النهاية", value: m(doc.closing), total: true }]} />
          <L size={13} color={c.muted} style={{ marginTop: 10 }}>{doc.rows.length ? countAr(doc.rows.length, MOVES) : "لا حركات في هذه الفترة"}</L>
          <View style={{ marginHorizontal: -16 }}>{rows.map((x, i) => <MoneyRow key={i} title={movementTitle(x)} lines={[moment(x.at)]} amount={signed(x.amount, bare)} />)}</View>
          {doc.rows.length > 20 && <WordLink testID="statement-all" label={all ? "اعرض أقل" : `اعرض كل الحركات، ${doc.rows.length}`} onPress={() => setAll(!all)} style={{ justifyContent: "center" }} />}
        </Ground>
      </PageScroll>
    </PaperPage>
  );
}

export function StatementScreen({ currency, hidden, captain, start, onBack, onLedger, onOrder, onPeer }: {
  currency: string; hidden: boolean; captain: string; start?: Kind; onBack: () => void; onLedger?: (q: Span & { kind?: string | null }) => void; onOrder?: (id: string) => void; onPeer?: (id: string) => void;
}) {
  const say = useSay(currency, hidden), period = usePeriod("today"), [kind, setKind] = useState<Kind>(start || "all"), { o, state, retry } = usePeriodOverview(period);
  const [doc, setDoc] = useState<StatementDoc | null>(null), [issuing, setIssuing] = useState(false), [error, setError] = useState(""), [receipt, setReceipt] = useState<number | null>(null);
  // The number is being given: he stays until it is here.
  useInnerBack(issuing ? () => {} : null);
  const issue = async () => {
    if (issuing) return;
    setError(""); setIssuing(true);
    try { setDoc(await api.issueStatement(period.span.from, period.span.to, kind)); } catch (e) { setError((e as Error).message); } finally { setIssuing(false); }
  };
  const view = o ? shown(o, kind, say) : null, entries = o && kind !== "wages" ? o.recent.filter((x) => !kindOfEntries[kind] || x.kind === kindOfEntries[kind]).slice(0, 4) : [];
  return (
    <>
      <InnerPages id={doc ? "doc" : "form"} depth={doc ? 1 : 0} back={() => setDoc(null)} backLabel="رجوع إلى كشف حساب">
        {doc ? <Issued doc={doc} words={period.words} say={say} captain={captain} /> : (
          <PaperPage testID="statement-screen" title="كشف حساب" titleTestID="page-title" sub="يصدر برقم، ولا تتغيّر أرقامه بعد ذلك" back={issuing ? () => {} : onBack} backLabel="رجوع إلى حسابي"
            foot={<LeafButton testID="statement-preview" icon="receipt" label={issuing ? "يصدر الآن…" : `أصدر ${nameOf(kind)}`} busy={issuing} onPress={() => void issue()} />}>
            <PageScroll gap={14}>
              <View pointerEvents={issuing ? "none" : "auto"} style={{ gap: 14 }}>
                <Rows ground role="radiogroup" label="نوع الكشف">{statementKinds.map(([key, label]) => <Row key={key} testID={"statement-kind-" + key} mark="radio" on={kind === key} title={label} note={notes[key]} onPress={() => setKind(key)} />)}</Rows>
                <PeriodChips value={period} />
              </View>
              {!!error && <Failure title="لم يصدر الكشف">{error}</Failure>}
              <View>
                <Section title="ما سيظهر فيه" tight end={view && kind === "all" && o ? countAr(o.flow.count, MOVES) : period.words} />
                {!view ? (state === "failed" ? <Failure onRetry={retry}>تعذّر الوصول إلى أرقام الفترة. يمكنك أن تصدر الكشف مع ذلك.</Failure> : <LinesLoading label="جارٍ إعداد المعاينة" count={3} />)
                  : <View testID="statement-summary" style={{ opacity: state === "loading" ? 0.55 : 1 }}><SumPanel items={view} /></View>}
              </View>
              {!!view && kind !== "wages" && (
                <View>
                  <Section title="أحدث حركات الفترة" tight end={onLedger && <WordLink testID="statement-ledger" label="كل الحركات" onPress={() => onLedger({ ...period.span, kind: kindOfEntries[kind] })} />} />
                  {entries.length ? entries.map((r) => <MovementRow key={r.seq} r={r} say={say} brief={moment(r.at)} testID={"statement-row-" + r.seq} onPress={() => setReceipt(r.seq)} />)
                    : o && o.flow.count > 0 && kind === "all" ? null : <Empty icon="receipt" title="لا حركات في هذه الفترة" detail="يصدر الكشف مع ذلك برصيد البداية والنهاية." />}
                </View>
              )}
            </PageScroll>
          </PaperPage>
        )}
      </InnerPages>
      {receipt !== null && <EntryReceipt seq={receipt} say={say} onClose={() => setReceipt(null)} onOrder={onOrder} onPeer={onPeer} />}
    </>
  );
}
