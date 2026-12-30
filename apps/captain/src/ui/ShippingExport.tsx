// «كشف شركات الشحن»: every parcel that reached a company with its state, fee and net, and every payment, as PDF or Excel. The file is complete or
// there is none: a reading that stops halfway makes no file.
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { Bill, Chip, L, LeafButton, Note, PageScroll, PaperPage, Progress, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { api } from "../services/api";
import { base64, carrierStatementHtml, carrierStatementName, carrierStatementXlsx } from "../services/exporters";
import { countAr, ORDERS } from "../domain/arabic";
import { PARCELS } from "../domain/shipping-desk";
import { maskedStatement } from "../domain/carrier-desk";
import { appendById, carrierStatement, morePayments, type CarrierOrder, type CarrierOverview, type CarrierPayment, type CarrierStatementDoc } from "../domain/carrier-accounts";
import type { Say } from "./ShippingAccountParts";
import { buzz } from "./ShippingKit";
import { ShippingPage } from "./ShippingParts";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
const files = {
  pdf: { name: "PDF", mime: "application/pdf" },
  xlsx: { name: "Excel", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
} as const;
type Kind = keyof typeof files;
type State = { at: "reading"; read: number; of: number | null } | { at: "making"; kind: Kind } | { at: "broken"; unread: boolean } | { at: "ready"; kind: Kind; uri: string; doc: CarrierStatementDoc };

/** Every page of a company's orders and payments (null: of all of them). Both are read to their end, or it fails. */
async function readAll(company: string | null, onRead: (read: number, of: number | null) => void) {
  const readOrders = async () => {
    let orders: CarrierOrder[] = [];
    for (let total = Infinity; orders.length < total;) {
      onRead(orders.length, Number.isFinite(total) ? total : null);
      const page = await api.carrierOrders({ state: "all", company, offset: orders.length });
      total = page.total;
      const next = appendById(orders, page.rows);
      if (next.length < total && next.length === orders.length) throw Error("INCOMPLETE");
      orders = next;
    }
    return orders;
  };
  const readPayments = async () => {
    for (let payments: CarrierPayment[] = [];;) {
      const page = await api.carrierPayments(company, payments.length), next = appendById(payments, page.rows);
      if (!morePayments(next.length, page)) return next;
      if (next.length === payments.length) throw Error("INCOMPLETE");
      payments = next;
    }
  };
  // Both finish before he can try again. A partial statement is never made or kept.
  const [orders, payments] = await Promise.allSettled([readOrders(), readPayments()]);
  if (orders.status === "rejected") throw orders.reason;
  if (payments.status === "rejected") throw payments.reason;
  return { orders: orders.value, payments: payments.value };
}
async function writeFile(doc: CarrierStatementDoc, kind: Kind) {
  const target = FileSystem.cacheDirectory + carrierStatementName(doc, kind);
  if (kind === "xlsx") { await FileSystem.writeAsStringAsync(target, base64(carrierStatementXlsx(doc)), { encoding: FileSystem.EncodingType.Base64 }); return target; }
  const { uri } = await Print.printToFileAsync({ html: carrierStatementHtml(doc), base64: false });
  // Its own name when it can be given one; else the file as it was printed.
  return FileSystem.moveAsync({ from: uri, to: target }).then(() => target, () => uri);
}

export function ExportPage({ overview, start, captain, money: s, onClose, onNotice }: {
  overview: CarrierOverview; start: string | null; captain: string; money: Say; onClose: () => void; onNotice: (text: string, error?: boolean) => void;
}) {
  const c = useLeaf(), [company, setCompany] = useState(start), [masked, setMasked] = useState(false), [state, setState] = useState<State | null>(null);
  const kept = useRef<{ key: string; doc: CarrierStatementDoc } | null>(null), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const of = overview.companies.find((x) => x.id === company) ?? overview.totals, busy = state?.at === "reading" || state?.at === "making";
  const share = async (uri: string, kind: Kind, doc: CarrierStatementDoc) => {
    try { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: files[kind].mime, dialogTitle: doc.reference }); }
    catch { onNotice("تعذّر فتح المشاركة. الملف جاهز، جرّب مرة أخرى", true); }
  };
  const make = async (kind: Kind) => {
    if (busy) return;
    const key = company ?? "all";
    let read = kept.current?.key === key;
    try {
      if (!read) {
        const all = await readAll(company, (n, total) => { if (alive.current) setState({ at: "reading", read: n, of: total }); });
        kept.current = { key, doc: carrierStatement({ overview, company, captain, ...all, issuedAt: new Date().toISOString() }) };
        read = true;
      }
      // He left: nothing opens over where he is now.
      if (!alive.current) return;
      setState({ at: "making", kind });
      const doc = s.hidden && masked ? maskedStatement(kept.current!.doc) : kept.current!.doc, uri = await writeFile(doc, kind);
      if (!alive.current) return;
      setState({ at: "ready", kind, uri, doc }); buzz("success");
      await share(uri, kind, doc);
    } catch { if (alive.current) { setState({ at: "broken", unread: !read }); buzz("error"); } }
  };
  const pick = (id: string | null) => { buzz("select"); setCompany(id); setState(null); };
  const line = (label: string, count: number, forms: typeof ORDERS, amount: number, none: string) => ({ label: count ? `${label}، ${countAr(count, forms)}` : label, value: count ? s.bare(amount) : none, words: !count });
  return (
    <ShippingPage title="كشف شركات الشحن" testID="carrier-export-sheet" onClose={onClose}>
      <PaperPage title="كشف شركات الشحن" sub="كل طرد ورسومه، وكل دفعة" foot={(
        <View style={{ gap: 8 }}>
          <LeafButton testID="carrier-export-pdf" size="large" icon="note" label={busy ? "يُجهَّز الكشف" : "جهّز ملف PDF"} busy={busy} onPress={() => void make("pdf")} />
          <LeafButton testID="carrier-export-xlsx" kind="second" label="جهّز ملف Excel" disabled={busy} onPress={() => void make("xlsx")} />
        </View>
      )}>
        <PageScroll>
          <View style={{ gap: 16 }}>
            {overview.companies.length > 1 && (
              <View style={{ gap: 8 }}>
                <L weight={700}>لأي شركة؟</L>
                <View accessibilityRole="radiogroup" accessibilityLabel="الشركة" style={[row, { gap: 8, flexWrap: "wrap" }]}>
                  {[{ id: null as string | null, name: "كل الشركات" }, ...overview.companies].map((x) => <Chip key={x.id ?? "all"} role="radio" testID={"carrier-export-company-" + (x.id ?? "all")} label={x.name} on={company === x.id} disabled={busy} onPress={() => pick(x.id)} />)}
                </View>
              </View>
            )}
            <View>
              <Section first title="ما يظهر فيه" />
              <Bill testID="carrier-export-totals" facts={[
                line("لم تُقبض", of.due.count, ORDERS, of.due.total, "لا شيء"), ...(of.due.count && of.due.net !== of.due.total ? [{ label: "الصافي المتوقع منها", value: s.bare(of.due.net), part: true }] : []),
                line("لم تصل", of.in_flight.count, ORDERS, of.in_flight.total, "لا شيء"), ...(of.flagged?.count ? [line("عليها مشكلة", of.flagged.count, ORDERS, of.flagged.total, "")] : []),
                { label: "قبضته من الشركة", value: of.received.count ? s.bare(of.received.total) : "لا شيء بعد", words: !of.received.count },
              ]} />
              <L size={14} color={c.muted} style={{ marginTop: 8 }}>كل طرد وصل الشركة بحالته ورسومه وصافيه، وكل دفعة قبضتها منها، ومنها الملغاة.</L>
            </View>
            {s.hidden && <Rows><Row testID="carrier-export-masked" mark="switch" on={masked} disabled={busy} title="أخفِ المبالغ في الملف أيضاً" note={masked ? "تظهر نقاط مكان كل مبلغ" : "مخفية على شاشتك، وستظهر في الملف"} onPress={() => { buzz("select"); setMasked(!masked); setState(null); }} /></Rows>}
            {state?.at === "reading" && (
              <View style={{ gap: 8 }} testID="carrier-export-reading">
                <Progress value={state.of ? state.read / state.of : 0} label="قراءة الطرود" />
                <L accessibilityLiveRegion="polite">{state.of ? `نقرأ الطرود، ${state.read} من ${state.of}` : "نقرأ الطرود"}</L>
              </View>
            )}
            {state?.at === "broken" && <Note testID="carrier-export-broken" alert tone="bad" icon="unavailable" title="لم يكتمل الكشف">{state.unread ? "انقطعت القراءة قبل آخر طرد، فلم نُنشئ ملفاً ناقصاً. أعد المحاولة." : "قرأنا كل الطرود، وتعذّر إنشاء الملف على هاتفك. أعد المحاولة."}</Note>}
            {state?.at === "ready" && (
              <Note testID="carrier-export-ready" alert tone="good" icon="checkc" title={"الكشف جاهز، " + files[state.kind].name} action={<LeafButton kind="second" size="small" icon="share" ground={c.paper} label="شارك الملف" onPress={() => void share(state.uri, state.kind, state.doc)} />}>
                {`⁨${carrierStatementName(state.doc, state.kind)}⁩، فيه ${countAr(state.doc.orders.length, PARCELS)}.`}
              </Note>
            )}
          </View>
        </PageScroll>
      </PaperPage>
    </ShippingPage>
  );
}
