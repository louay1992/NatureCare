// «الشحن والتسوية»: the captain's own accounts with the shipping companies (server: 20261205150000, section 6).
// The owner's rule (5 December 2026): the price of a shipping order falls on him, owed to NatureCare, when the company
// delivers it, like a delivery order; that is his «رصيد الشحن» in «حسابي». What a company owes him is between them, and
// the administration does not step in. Here he sees, per company, what was delivered and not paid yet, what has not
// reached the customer yet, and what was paid; he records each payment he receives (the orders it pays and the fee the
// company kept), looks at a payment and voids one recorded by mistake, and searches any of his shipping orders to see
// whether it is paid.
//
// One journey: the summary (his shipping balance, then three tiles that open their lists), the companies as chips, the
// search, four tabs (لم تُقبض / لم تصل / مقبوضة / الدفعات), a card per order or payment, its details in a sheet, and
// the primary action «تسجيل دفعة مقبوضة» at the bottom, in thumb reach. Recording is one sheet: company, orders with
// their fees, date, amount received, a live total with the difference in words, then a receipt. A reply that never
// arrived is sent again with the same request id; the server keeps one payment per request, so the form stays frozen
// as it was sent until the answer comes, and changing it starts a new draft only when he asks for one.
//
// The sheets sit inside the screen: the phone's Back closes the open one, and while a payment or a void is on its way
// nothing leaves (the sheet, Back and the bottom bar all wait, as in «إيداعات المحفظة»). Every amount follows the
// hidden balance. The way back leads to where the screen was opened from («حسابي» or «الإعدادات»).
//
// A parcel lost or disputed with its company (20261205210000_carrier_order_flags) is marked from its sheet with what
// happened: it then shows under its own badge and in «معلّمة», apart from the ordinary unpaid parcels and those on
// their way, until he clears the mark, the company pays it, or the parcel moves on. A mark moves no money.
// «تصدير الكشف» writes the statement of a company (or of all of them) as PDF or Excel: every parcel that reached it with
// its state, fee and net, its payments, and the screen's totals.
//
// Motion: sections rise in on entry (50 ms apart), cards stagger in once per list, the list cross-fades when the tab
// or the company changes, and the receipt rises in. Everything lands at once with reduced motion.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { randomUUID } from "expo-crypto";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as FileSystem from "expo-file-system/legacy";
import { duration, ease } from "@naturecare/ui";
import { BackBar, Button, Empty, Icon, RtlStrip, SegmentTabs, Sheet, StatusBadge, Text, toneColors, useMotion, useTheme } from "./primitives";
import { Stagger } from "./motion";
import { ListLoading } from "./Loading";
import { StateButton } from "./StateButton";
import { base64, carrierStatementHtml, carrierStatementName, carrierStatementXlsx } from "../services/exporters";
import { useAnimatedValue } from "./animation";
import { AccessError, api, NetworkError } from "../services/api";
import { damascusDay, shiftDay } from "../domain/operations34";
import {
  alreadyVoided, appendById, carrierAmount, carrierPageSize, carrierSearch, carrierStatement, carrierStateLook, carrierTabsFor, checkDraft,
  checkFlag, differenceWords, draftItems, flagKinds, flaggable, morePayments, ordersWord, paymentsWord, validCarrierOrders,
  type CarrierOrder, type FlagKind, type CarrierOverview, type CarrierPayment, type CarrierPaymentPage, type CarrierTab, type DraftLine,
} from "../domain/carrier-accounts";

// References keep their own direction inside an Arabic line («#1024», «WB-88»).
const iso = (text: string) => "⁨" + text + "⁩";
const day = (at?: string | null) => {
  if (!at) return "";
  const d = new Date(at.length === 10 ? at + "T12:00:00Z" : at);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString("ar-SY-u-nu-latn", { day: "numeric", month: "short", year: "numeric" }) : "";
};
const message = (e: unknown) => (e as Error)?.message || "تعذّر الاتصال بالخادم";

function Rise({ order = 0, children }: { order?: number; children: React.ReactNode }) {
  const motion = useMotion();
  const a = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) return;
    Animated.timing(a, { toValue: 1, duration: duration.enter, delay: order * 50, easing: ease.out, useNativeDriver: true }).start();
  }, [a, motion, order]);
  return <Animated.View style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>{children}</Animated.View>;
}

type BackSlot = React.MutableRefObject<(() => void) | null>;
/** What the phone's Back does in an open sheet: one step back inside it (`step`, when it has one), else it closes the
 *  sheet the way it opened, never the screen behind it. The sheet hands this to the screen (its slot, `backRef`) and adds
 *  no Back listener of its own: the app's one listener asks the screen first (CaptainApp, the screen's `backRef`), so the
 *  answer never depends on the order listeners were added in. The screen ignores Back while a payment or a void is on
 *  its way. */
function useSheetBack(backRef: BackSlot, closeRef: React.MutableRefObject<(() => void) | null>, onClose: () => void, step?: () => void) {
  const late = useRef({ onClose, step });
  useEffect(() => { late.current = { onClose, step }; });
  useEffect(() => {
    const back = () => {
      if (late.current.step) late.current.step();
      else (closeRef.current ?? late.current.onClose)();
    };
    backRef.current = back;
    return () => { if (backRef.current === back) backRef.current = null; };
  }, [backRef, closeRef]);
}

export function ShippingSettlementScreen({ currency, captain = "", hidden, readonly, backLabel = "رجوع إلى حسابي", onBack, onOrder, onNotice, onBusy, backRef }: {
  currency: string;
  /** His name, on the statements he exports. */
  captain?: string;
  hidden: boolean;
  readonly?: boolean;
  /** The header's way back, to where the screen was opened from. */
  backLabel?: string;
  onBack: () => void;
  onOrder?: (id: string) => void;
  onNotice: (text: string, error?: boolean) => void;
  /** True while a payment or a void is on its way: the app keeps him here until the answer shows (CaptainApp). */
  onBusy?: (busy: boolean) => void;
  /** Receives the screen's answer to the phone's Back, which the app asks before its own: true when the screen took it
   *  (a payment or a void on its way, or its top sheet stepped back or closed), false to leave the screen. */
  backRef?: React.MutableRefObject<(() => boolean) | null>;
}) {
  const { colors, s } = useTheme();
  const m = useMemo(() => carrierAmount(hidden, currency), [hidden, currency]);
  const bare = useMemo(() => carrierAmount(hidden, ""), [hidden]);
  const [o, setO] = useState<CarrierOverview | null>(null), [error, setError] = useState("");
  const [tab, setTab] = useState<CarrierTab>("due");
  const [company, setCompany] = useState<string | null>(null);
  const [typed, setTyped] = useState(""), [search, setSearch] = useState("");
  const [rows, setRows] = useState<CarrierOrder[] | null>(null), [total, setTotal] = useState(0), [listError, setListError] = useState("");
  // The payments shown so far and the last page read (whether more may follow).
  const [payments, setPayments] = useState<CarrierPayment[] | null>(null), [payPage, setPayPage] = useState<CarrierPaymentPage | null>(null);
  const [more, setMore] = useState(false), [moreError, setMoreError] = useState("");
  const [recording, setRecording] = useState(false), [exporting, setExporting] = useState(false);
  const [order, setOrder] = useState<CarrierOrder | null>(null), [payment, setPayment] = useState<string | null>(null);
  const read = useRef(0);
  // A payment or a void on its way, told to the app: it keeps him on this screen until the answer shows.
  const [busy, setBusy] = useState(false);
  const busyNow = useRef(false);
  const markBusy = useCallback((on: boolean) => { busyNow.current = on; setBusy(on); }, []);
  const late = useRef({ onBusy });
  useEffect(() => { late.current = { onBusy }; });
  useEffect(() => { late.current.onBusy?.(busy); }, [busy]);
  useEffect(() => () => { late.current.onBusy?.(false); }, []);
  // The phone's Back, asked by the app before its own: nothing while a payment or a void is on its way, else the top
  // sheet steps back or closes (a payment opens over an order, both over the record sheet), else the app leaves.
  const recordBackRef: BackSlot = useRef(null), orderBackRef: BackSlot = useRef(null), paymentBackRef: BackSlot = useRef(null);
  const exportBackRef: BackSlot = useRef(null);
  useEffect(() => {
    if (!backRef) return;
    const back = () => {
      if (busyNow.current) return true;
      const top = paymentBackRef.current ?? orderBackRef.current ?? exportBackRef.current ?? recordBackRef.current;
      if (!top) return false;
      top();
      return true;
    };
    backRef.current = back;
    return () => { if (backRef.current === back) backRef.current = null; };
  }, [backRef]);

  const loadOverview = useCallback(async () => {
    try { setO(await api.carrierOverview()); setError(""); } catch (e) { setError(message(e)); }
  }, []);
  const loadList = useCallback(async (offset = 0) => {
    const ticket = ++read.current;
    setListError(""); setMoreError("");
    if (offset === 0) { setRows(null); setPayments(null); setPayPage(null); } else setMore(true);
    try {
      if (tab === "payments" && !search) {
        // 50 a page; «عرض المزيد» adds the next page under the ones shown, where he is.
        const page = await api.carrierPayments(company, offset);
        if (ticket !== read.current) return;
        setPayPage(page);
        setPayments((prev) => (offset && prev ? appendById(prev, page.rows) : page.rows));
      } else {
        // A search covers every state, so an order is found wherever it stands. It goes as typed: the server also reads a
        // phone in any form (groups, +963, 00963) and finds a waybill as it is.
        const page = await api.carrierOrders({ state: search ? "all" : tab, company, search, offset });
        if (ticket !== read.current) return;
        setTotal(page.total);
        setRows((prev) => (offset && prev ? appendById(prev, page.rows) : page.rows));
      }
    } catch (e) {
      // A next page that failed keeps the pages shown; the button stays to try again.
      if (ticket === read.current) (offset ? setMoreError : setListError)(message(e));
    } finally {
      if (ticket === read.current) setMore(false);
    }
  }, [tab, company, search]);

  // Loads start after the render that asked for them (the project's pattern: no state set inside the effect itself).
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted) void loadOverview(); }); return () => { mounted = false; }; }, [loadOverview]);
  useEffect(() => { let mounted = true; queueMicrotask(() => { if (mounted) void loadList(0); }); return () => { mounted = false; }; }, [loadList]);
  // The search waits for a short pause in typing, so each key does not call the server.
  useEffect(() => {
    const t = setTimeout(() => setSearch(carrierSearch(typed)), 350);
    return () => clearTimeout(t);
  }, [typed]);
  const reload = useCallback(() => { void loadOverview(); void loadList(0); }, [loadOverview, loadList]);

  const scoped = useMemo(() => {
    if (!o) return null;
    const c = company ? o.companies.find((x) => x.id === company) : null;
    return c ? { due: c.due, in_flight: c.in_flight, flagged: c.flagged, received: c.received } : o.totals;
  }, [o, company]);
  const tabs = carrierTabsFor(scoped?.flagged, tab).map((t) => ({ ...t,
    badge: t.key === "due" ? scoped?.due.count || 0 : t.key === "in_flight" ? scoped?.in_flight.count || 0 : t.key === "flagged" ? scoped?.flagged?.count || 0 : 0 }));
  const canRecord = !readonly && !!o && o.totals.due.count > 0;
  const paidIn = (v: { total: number; payments?: number }) => (typeof v.payments === "number" ? "، الدفعات: " + paymentsWord(v.payments) : "");

  return (
    <View style={{ flex: 1 }} testID="shipping-accounts-screen">
      <ScrollView contentContainerStyle={[s.content, { paddingBottom: 120 }]} keyboardShouldPersistTaps="handled">
        <Rise><BackBar label={backLabel} onPress={onBack} title="الشحن والتسوية" /></Rise>

        {/* The summary: his shipping balance (owed to the administration), then what the companies hold for him. */}
        <Rise order={1}>
          <LinearGradient testID="shipping-summary" colors={colors.dark ? ["#123528", "#1E4F3E"] : [colors.navy, colors.action]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }}
            style={{ borderRadius: 24, padding: 18, gap: 12 }}>
            <View style={[s.row, { gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, minHeight: 28, borderRadius: 14, backgroundColor: "rgba(255,255,255,.14)" }]}>
              <Icon name="truck" size={14} color="#fff" />
              <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>رصيد الشحن</Text>
            </View>
            <Text style={{ color: "rgba(255,255,255,.82)", fontSize: 13 }}>ثمن طلبات الشحن المسلَّمة، مستحق للإدارة</Text>
            {o ? (
              <Text testID="shipping-owed" numberOfLines={1} adjustsFontSizeToFit style={{ color: "#fff", fontSize: 32, lineHeight: 46, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {m(o.owed_to_company)}
              </Text>
            ) : error ? (
              <Text accessibilityRole="alert" style={{ color: "#fff" }}>{error}</Text>
            ) : (
              <View style={{ height: 46, width: 160, borderRadius: 12, backgroundColor: "rgba(255,255,255,.14)" }} accessibilityLabel="جارٍ التحميل" />
            )}
            <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
              {([
                ["due", "لم تُقبض", scoped?.due],
                ["in_flight", "لم تصل", scoped?.in_flight],
                ["received", "مقبوضة", scoped?.received],
              ] as const).map(([key, label, v]) => (
                <Pressable key={key} testID={`shipping-tile-${key}`} accessibilityRole="button" accessibilityState={{ selected: tab === key }}
                  accessibilityLabel={`${label}: ${v ? ordersWord(v.count) + "، " + m(v.total) + paidIn(v) : "جارٍ التحميل"}`}
                  onPress={() => { setTyped(""); setSearch(""); setTab(key); }}
                  style={({ pressed }) => [{ flexGrow: 1, flexBasis: 96, minHeight: 64, padding: 10, borderRadius: 16, gap: 2,
                    backgroundColor: pressed || tab === key ? "rgba(255,255,255,.24)" : "rgba(255,255,255,.1)", borderWidth: 1,
                    borderColor: tab === key ? "rgba(255,255,255,.5)" : "rgba(255,255,255,.14)" }]}>
                  <Text numberOfLines={1} style={{ color: "rgba(255,255,255,.86)", fontSize: 12, fontWeight: "700" }}>{label}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#fff", fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{v ? bare(v.total) : "—"}</Text>
                  <Text numberOfLines={1} style={{ color: "rgba(255,255,255,.7)", fontSize: 11 }}>{v ? ordersWord(v.count) : " "}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ color: "rgba(255,255,255,.78)", fontSize: 12 }}>المبالغ أعلاه بـ{"\u00A0" + currency}. ما تقبضه من شركات الشحن بينك وبينها، والإدارة لا تتدخل فيه.</Text>
          </LinearGradient>
        </Rise>

        {!!o && o.totals.due.overdue > 0 && (
          <Rise order={2}>
            <View testID="shipping-overdue" style={[s.row, s.notice, { gap: 8, backgroundColor: colors.warningFill }]}>
              <Icon name="hourglass" size={18} color={colors.warning} />
              <Text style={{ flex: 1, color: colors.text }}>{ordersWord(o.totals.due.overdue)} تجاوزت مدة التحويل المتفق عليها مع الشركة. راجع الشركة لقبضها.</Text>
            </View>
          </Rise>
        )}

        {!!scoped?.flagged?.count && tab !== "flagged" && !search && (
          <Rise order={2}>
            <Pressable testID="shipping-flagged" accessibilityRole="button" onPress={() => setTab("flagged")}
              accessibilityLabel={`${ordersWord(scoped.flagged.count)} معلّمة: ضائعة أو متنازع عليها. عرضها`}
              style={({ pressed }) => [s.row, s.notice, { gap: 8, backgroundColor: pressed ? colors.soft : scoped.flagged?.lost ? colors.dangerFill : colors.warningFill }]}>
              {/* A lost parcel reads as danger; disputed ones alone as a warning, like their badges. */}
              <Icon name={scoped.flagged?.lost ? "search" : "info"} size={18} color={scoped.flagged?.lost ? colors.red : colors.warning} />
              <Text style={{ flex: 1, color: colors.text }}>
                {scoped.flagged.lost ? `${ordersWord(scoped.flagged.lost)} ضائعة` : ""}{scoped.flagged.lost && scoped.flagged.disputed ? " و" : ""}{scoped.flagged.disputed ? `${ordersWord(scoped.flagged.disputed)} متنازع عليها` : ""} مع الشركة، بقيمة {m(scoped.flagged.total)}.
              </Text>
              <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={16} color={colors.muted} /></View>
            </Pressable>
          </Rise>
        )}

        {/* The companies he works with: all, or one. */}
        {!!o && o.companies.length > 1 && (
          <Rise order={2}>
            {/* Read from the right like every chip row of the app: the strip starts at its right edge and fades where more hide. */}
            <RtlStrip testID="shipping-companies" fade={colors.bg} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8, paddingVertical: 2 }}>
              {[{ id: null as string | null, name: "كل الشركات", due: o.totals.due.count }, ...o.companies.map((c) => ({ id: c.id as string | null, name: c.name, due: c.due.count }))].map((c) => {
                const on = company === c.id;
                return (
                  <Pressable key={c.id ?? "all"} testID={`shipping-company-${c.id ?? "all"}`} accessibilityRole="button" accessibilityState={{ selected: on }}
                    accessibilityLabel={`${c.name}${c.due ? "، " + ordersWord(c.due) + " لم تُقبض" : ""}`} onPress={() => setCompany(c.id)}
                    style={[s.chip, { minHeight: 44, flexDirection: "row-reverse", alignItems: "center", gap: 6, paddingHorizontal: 14,
                      backgroundColor: on ? colors.action : colors.soft, borderColor: on ? colors.action : colors.border }]}>
                    <Text style={{ color: on ? "#fff" : colors.text, fontWeight: "700", fontSize: 13 }}>{c.name}</Text>
                    {c.due > 0 && <View style={{ minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? "rgba(255,255,255,.24)" : colors.warningFill }}>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: on ? "#fff" : colors.warning }}>{c.due}</Text>
                    </View>}
                  </Pressable>
                );
              })}
            </RtlStrip>
          </Rise>
        )}

        {!!o && o.companies.length > 0 && (
          <Rise order={2}>
            <Button testID="shipping-export" outline icon="receipt" label={company ? "تصدير كشف هذه الشركة" : "تصدير كشف الشركات"} onPress={() => setExporting(true)} />
          </Rise>
        )}

        {/* The search: any of his shipping orders, by number, waybill, customer or phone. */}
        <Rise order={3}>
          <View style={[s.row, { gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.card, paddingHorizontal: 12, minHeight: 48 }]}>
            <Icon name="search" size={18} color={colors.muted} />
            <TextInput testID="shipping-search" accessibilityLabel="ابحث في طلبات الشحن" value={typed} onChangeText={setTyped} returnKeyType="search"
              onSubmitEditing={() => setSearch(carrierSearch(typed))} placeholder="رقم الطلب أو البوليصة أو الزبون أو الهاتف" placeholderTextColor={colors.muted}
              style={{ flex: 1, minWidth: 0, minHeight: 46, color: colors.text, textAlign: "right", fontSize: 15 }} maxLength={60} />
            {!!typed && (
              <Pressable testID="shipping-search-clear" accessibilityRole="button" accessibilityLabel="مسح البحث" hitSlop={8} onPress={() => { setTyped(""); setSearch(""); }}
                style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
                <Icon name="xc" size={18} color={colors.muted} />
              </Pressable>
            )}
          </View>
        </Rise>

        {search ? (
          <Text testID="shipping-search-note" style={[s.muted, { fontSize: 13 }]}>نتائج البحث في كل طلبات الشحن{company ? " لهذه الشركة" : ""}: {rows ? ordersWord(total) : "…"}</Text>
        ) : (
          <SegmentTabs items={tabs} value={tab} onChange={setTab} />
        )}

        <ListFade key={`${search ? "search" : tab}:${company ?? "all"}:${search}`}>
          {listError ? (
            <View style={[s.notice, { backgroundColor: colors.dangerFill, gap: 8 }]}>
              <Text accessibilityRole="alert" style={{ color: colors.red, fontWeight: "700" }}>{listError}</Text>
              <Button outline label="إعادة المحاولة" onPress={() => void loadList(0)} />
            </View>
          ) : tab === "payments" && !search ? (
            payments === null ? <ListLoading label="جارٍ تحميل الدفعات" /> : payments.length === 0 ? (
              <Empty icon="receipt" title="لا دفعات مسجلة بعد" detail="سجّل كل دفعة تقبضها من شركة الشحن لتعرف ما بقي لك عندها." />
            ) : (
              <View style={{ gap: 10 }}>
                {payments.map((p, i) => (
                  <Stagger key={p.id} index={i} group={`carrier-payments:${company}`}><PaymentRow p={p} m={m} onPress={() => setPayment(p.id)} /></Stagger>
                ))}
                {!!payPage && morePayments(payments.length, payPage) && (
                  <Button testID="shipping-payments-more" outline label={more ? "جارٍ التحميل…" : payPage.total != null ? `عرض المزيد (${payPage.total - payments.length})` : "عرض المزيد"}
                    disabled={more} onPress={() => void loadList(payments.length)} />
                )}
                {!!moreError && <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13, textAlign: "center" }}>{moreError}</Text>}
              </View>
            )
          ) : rows === null ? <ListLoading label="جارٍ تحميل طلبات الشحن" /> : rows.length === 0 ? (
            search ? <Empty icon="search" title="لا طلب يطابق البحث" detail="جرّب رقم الطلب أو رقم البوليصة أو رقم الهاتف." />
              : <Empty icon={tab === "received" ? "checkc" : tab === "due" ? "wallet" : tab === "flagged" ? "search" : "truck"}
                  title={tab === "due" ? "لا مبالغ معلقة عند الشركات" : tab === "in_flight" ? "لا طرود في الطريق" : tab === "flagged" ? "لا طرود معلّمة" : "لا طلبات مقبوضة بعد"}
                  detail={tab === "due" ? "كل طلب تسلّمه الشركة للزبون يظهر هنا حتى تسجّل قبض ثمنه."
                    : tab === "flagged" ? "علّم الطرد الضائع أو المتنازع عليه من بطاقته، فيبقى ظاهراً هنا حتى ينتهي أمره." : undefined} />
          ) : (
            <View style={{ gap: 10 }}>
              {rows.map((r, i) => (
                <Stagger key={r.id} index={i} group={`carrier-orders:${tab}:${company}:${search}`}><OrderRow r={r} m={m} onPress={() => setOrder(r)} /></Stagger>
              ))}
              {rows.length < total && (
                <Button testID="shipping-more" outline label={more ? "جارٍ التحميل…" : `عرض المزيد (${total - rows.length})`} disabled={more} onPress={() => void loadList(rows.length)} />
              )}
              {!!moreError && <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13, textAlign: "center" }}>{moreError}</Text>}
            </View>
          )}
        </ListFade>
      </ScrollView>

      {/* The primary action, in thumb reach. */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 12, paddingBottom: 16, backgroundColor: colors.bg, borderTopWidth: 1, borderColor: colors.border }}>
        <Button testID="shipping-record" icon="walletin" label="تسجيل دفعة مقبوضة" disabled={!canRecord} onPress={() => setRecording(true)} />
        {!!o && !readonly && o.totals.due.count === 0 && <Text style={[s.muted, { fontSize: 12, textAlign: "center", marginTop: 6 }]}>لا طلبات بانتظار القبض الآن</Text>}
      </View>

      {recording && o && (
        <RecordSheet overview={o} start={company} m={m} hidden={hidden} onBusy={markBusy} backRef={recordBackRef}
          // Closed with an answer still unknown: the payment may be recorded, so the screen reads again.
          onClose={(unsure) => { setRecording(false); if (unsure) reload(); }}
          onSaved={(p) => {
            onNotice(`سُجّلت الدفعة رقم ${p.payment_no}`);
            reload();
          }} />
      )}
      {order && <OrderSheet r={order} m={m} readonly={readonly} onBusy={markBusy} backRef={orderBackRef} onClose={() => setOrder(null)} onOpenOrder={onOrder ? (id) => { setOrder(null); onOrder(id); } : undefined}
        onOpenPayment={(id) => { setOrder(null); setPayment(id); }}
        onChanged={(u, text) => { setOrder(u); onNotice(text); reload(); }} />}
      {exporting && o && <ExportSheet overview={o} start={company} captain={captain} backRef={exportBackRef} onClose={() => setExporting(false)} onNotice={onNotice} />}
      {payment && <PaymentSheet id={payment} m={m} readonly={readonly} onBusy={markBusy} backRef={paymentBackRef}
        // Closed after a void whose answer never came: it may have gone through, so the summary and the lists read again
        // (the orders it paid may be unpaid now, and «تسجيل دفعة مقبوضة» follows them).
        onClose={(unsure) => { setPayment(null); if (unsure) reload(); }}
        onVoided={(p) => { onNotice(`أُلغيت الدفعة رقم ${p.payment_no}`); reload(); }} />}
    </View>
  );
}

/** The list cross-fades in when its filter changes (a short rise; nothing with reduced motion). */
function ListFade({ children }: { children: React.ReactNode }) {
  const motion = useMotion();
  const v = useAnimatedValue(motion ? 0 : 1);
  useEffect(() => {
    if (!motion) return;
    Animated.timing(v, { toValue: 1, duration: duration.feedback, easing: ease.out, useNativeDriver: true }).start();
  }, [v, motion]);
  return <Animated.View style={{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>{children}</Animated.View>;
}

function StateBadge({ state }: { state: string }) {
  const look = carrierStateLook(state);
  return <StatusBadge label={look.label} tone={look.tone} icon={look.icon} />;
}

function OrderRow({ r, m, onPress }: { r: CarrierOrder; m: (n: number) => string; onPress: () => void }) {
  const { colors, s } = useTheme();
  const look = carrierStateLook(r.state);
  const tone = toneColors(colors, look.tone);
  const when = r.state === "received" && r.payment ? `قُبض ${day(r.payment.received_on)}` : r.delivered_at ? `سُلّم ${day(r.delivered_at)}` : r.handed_at ? `سُلّم للشركة ${day(r.handed_at)}` : day(r.created_at);
  return (
    <Pressable testID={`carrier-order-${r.order_no}`} accessibilityRole="button"
      accessibilityLabel={`طلب ${r.order_no}، ${r.customer_name}، ${r.company_name}، ${look.label}، ${m(r.cod_amount)}`}
      onPress={onPress}
      style={({ pressed }) => [s.card, { gap: 8, padding: 14, borderColor: r.overdue ? colors.warning : colors.border, backgroundColor: pressed ? colors.soft : colors.card }]}>
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: tone.fill }}>
          <Icon name={look.icon} size={18} color={tone.ink} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontWeight: "700" }}>{iso("#" + r.order_no)} · {r.customer_name}</Text>
          <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>{r.company_name}{r.waybill_no ? " · " + iso(r.waybill_no) : ""}</Text>
        </View>
        <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{m(r.cod_amount)}</Text>
      </View>
      <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
        <StateBadge state={r.state} />
        {r.overdue && <StatusBadge label="متأخر" tone="warning" icon="hourglass" />}
        <View style={{ flex: 1 }} />
        <Text style={[s.muted, { fontSize: 12 }]}>{when}</Text>
      </View>
      {!!r.flag && <Text numberOfLines={2} style={{ fontSize: 12, color: tone.ink }}>{r.flag.note}</Text>}
    </Pressable>
  );
}

function PaymentRow({ p, m, onPress }: { p: CarrierPayment; m: (n: number) => string; onPress: () => void }) {
  const { colors, s } = useTheme();
  const voided = !!p.voided_at;
  return (
    <Pressable testID={`carrier-payment-${p.payment_no}`} accessibilityRole="button"
      accessibilityLabel={`دفعة ${p.payment_no} من ${p.company_name}، ${m(p.received_amount)}${voided ? "، ملغاة" : ""}`}
      onPress={onPress} style={({ pressed }) => [s.card, { gap: 6, padding: 14, opacity: voided ? 0.7 : 1, backgroundColor: pressed ? colors.soft : colors.card }]}>
      <View style={[s.row, { gap: 10 }]}>
        <View style={{ width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: voided ? colors.soft : colors.successFill }}>
          <Icon name={voided ? "xc" : "walletin"} size={18} color={voided ? colors.muted : colors.green} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontWeight: "700" }}>دفعة {iso("#" + p.payment_no)} · {p.company_name}</Text>
          <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>{day(p.received_on)} · {ordersWord(Number(p.orders ?? p.items?.length ?? 0))}</Text>
        </View>
        <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"], textDecorationLine: voided ? "line-through" : "none" }}>{m(p.received_amount)}</Text>
      </View>
      {voided ? <StatusBadge label="ملغاة" tone="neutral" icon="xc" />
        : Number(p.difference) !== 0 && <Text style={{ fontSize: 12, color: Number(p.difference) < 0 ? colors.warning : colors.info }}>{differenceWords(Number(p.difference), m)}</Text>}
    </Pressable>
  );
}

function Line({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  const { s } = useTheme();
  return (
    <View style={[s.row, { gap: 10, minHeight: 32 }]}>
      <Text style={[s.muted, { flex: 1, fontSize: 14 }]}>{label}</Text>
      <Text testID={testID} style={{ fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"], fontSize: strong ? 16 : 14 }}>{value}</Text>
    </View>
  );
}

function OrderSheet({ r, m, readonly, onBusy, backRef, onClose, onOpenOrder, onOpenPayment, onChanged }: {
  r: CarrierOrder; m: (n: number) => string; readonly?: boolean; onBusy: (busy: boolean) => void; backRef: BackSlot; onClose: () => void;
  onOpenOrder?: (id: string) => void; onOpenPayment: (id: string) => void;
  /** The order after a mark was saved or cleared, with the notice to show. */
  onChanged: (r: CarrierOrder, notice: string) => void;
}) {
  const { colors, s } = useTheme();
  const closeRef = useRef<(() => void) | null>(null);
  // «flag»: marking (or changing the mark); «clear»: ending it. Back from either returns to the order.
  const [mode, setMode] = useState<null | "flag" | "clear">(null);
  const [kind, setKind] = useState<FlagKind | null>(r.flag?.kind ?? null), [note, setNote] = useState(r.flag?.note ?? "");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [tried, setTried] = useState(false);
  useSheetBack(backRef, closeRef, onClose, mode && !busy ? () => { setMode(null); setError(""); } : undefined);
  const flagTone = r.flag ? toneColors(colors, carrierStateLook(r.flag.kind).tone) : null;
  const problem = checkFlag({ kind, note });
  const open = (next: "flag" | "clear") => { setMode(next); setError(""); setTried(false); setKind(r.flag?.kind ?? null); setNote(next === "flag" ? r.flag?.note ?? "" : ""); };
  const send = async () => {
    setTried(true);
    if (mode === "flag" && problem) return;
    setBusy(true); onBusy(true); setError("");
    try {
      const u = mode === "flag" ? await api.flagCarrierOrder(r.id, kind!, note.trim()) : await api.clearCarrierFlag(r.id, note.trim());
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMode(null);
      onChanged(u, mode === "flag" ? `عُلّم الطلب ${r.order_no}: ${carrierStateLook(kind!).label}` : `أُزيلت العلامة عن الطلب ${r.order_no}`);
    } catch (e) {
      // The same mark sent again changes nothing on the server, so «حفظ» can simply be pressed again.
      setError(e instanceof NetworkError ? "لم يصل الرد. اضغط مرة أخرى؛ لن تتكرر العلامة." : message(e));
    } finally { setBusy(false); onBusy(false); }
  };
  const footer = mode ? (
    <View style={{ gap: 8 }}>
      <Button testID="carrier-flag-save" color={mode === "clear" ? undefined : colors.red} label={busy ? "جارٍ الحفظ…" : mode === "clear" ? "إزالة العلامة" : r.flag ? "حفظ التعديل" : "حفظ العلامة"}
        disabled={busy} onPress={() => void send()} />
      <Button outline label="تراجع" disabled={busy} onPress={() => { setMode(null); setError(""); }} />
    </View>
  ) : (
    <View style={{ gap: 8 }}>
      {!readonly && flaggable(r) && <Button testID="carrier-flag" outline icon="search" label="تعليم: ضائع أو متنازع عليه" onPress={() => open("flag")} />}
      {!readonly && !!r.flag && (
        // Side by side where both labels fit, one above the other on a narrow phone (never «تعديل …»).
        <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
          <View style={{ flexGrow: 1, flexBasis: 150 }}><Button testID="carrier-flag-edit" outline icon="edit" label="تعديل العلامة" onPress={() => open("flag")} /></View>
          <View style={{ flexGrow: 1, flexBasis: 150 }}><Button testID="carrier-flag-clear" outline icon="checkc" label="إزالة العلامة" onPress={() => open("clear")} /></View>
        </View>
      )}
      {onOpenOrder && <Button outline icon="box" label="فتح الطلب" onPress={() => onOpenOrder(r.id)} />}
    </View>
  );
  return (
    <Sheet testID="carrier-order-sheet" title={mode === "flag" ? `تعليم الطلب ${iso("#" + r.order_no)}` : mode === "clear" ? `إزالة علامة الطلب ${iso("#" + r.order_no)}` : `طلب ${iso("#" + r.order_no)}`}
      onClose={onClose} closeRef={closeRef} closeDisabled={busy} footer={footer} steady>
      {mode === "flag" ? (
        <View style={{ gap: 10 }}>
          <Text style={[s.muted, { fontSize: 13 }]}>يبقى الطرد ظاهراً في «معلّمة» ولا يُحسب مع غير المقبوضة أو التي لم تصل. العلامة لا تغيّر شيئاً في رصيدك.</Text>
          <View accessibilityRole="radiogroup" style={[s.row, { gap: 8 }]}>
            {flagKinds.map((k) => {
              const on = kind === k.key, t = toneColors(colors, carrierStateLook(k.key).tone);
              return (
                <Pressable key={k.key} testID={`carrier-flag-kind-${k.key}`} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: busy }}
                  accessibilityLabel={`${k.label}: ${k.hint}`} disabled={busy} onPress={() => setKind(k.key)}
                  style={{ flex: 1, minHeight: 72, padding: 10, gap: 4, borderRadius: 14, borderWidth: on ? 2 : 1,
                    borderColor: on ? t.ink : colors.border, backgroundColor: on ? t.fill : colors.card }}>
                  <View style={[s.row, { gap: 6 }]}>
                    <Icon name={carrierStateLook(k.key).icon} size={16} color={t.ink} />
                    <Text style={{ fontWeight: "700", color: on ? t.ink : colors.text }}>{k.label}</Text>
                  </View>
                  <Text style={[s.muted, { fontSize: 12 }]}>{k.hint}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={{ fontWeight: "700" }}>ما الذي حدث؟</Text>
          <TextInput testID="carrier-flag-note" accessibilityLabel="ما الذي حدث مع الطرد" value={note} onChangeText={setNote} editable={!busy} maxLength={300} multiline
            placeholder="مثلاً: الشركة لا تجد الطرد في فرعها" placeholderTextColor={colors.muted} style={[s.input, { minHeight: 72, textAlignVertical: "top" }]} />
          {tried && problem ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{problem}</Text> : null}
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{error}</Text>}
        </View>
      ) : mode === "clear" ? (
        <View style={{ gap: 10 }}>
          <Text style={[s.muted, { fontSize: 13 }]}>يعود الطرد إلى حالته ({carrierStateLook(r.flag?.base_state ?? "").label}) وتبقى العلامة في السجل مع ما تكتبه.</Text>
          <Text style={{ fontWeight: "700" }}>كيف انتهى الأمر؟ (اختياري)</Text>
          <TextInput testID="carrier-flag-resolution" accessibilityLabel="كيف انتهى أمر الطرد" value={note} onChangeText={setNote} editable={!busy} maxLength={300} multiline
            placeholder="مثلاً: وجدته الشركة" placeholderTextColor={colors.muted} style={[s.input, { minHeight: 64, textAlignVertical: "top" }]} />
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{error}</Text>}
        </View>
      ) : (
      <View style={{ gap: 4 }}>
        <View style={[s.row, { gap: 8, flexWrap: "wrap", marginBottom: 6 }]}>
          <StateBadge state={r.state} />
          {r.overdue && <StatusBadge label="تجاوز مدة التحويل" tone="warning" icon="hourglass" />}
        </View>
        {!!r.flag && flagTone && (
          <View testID="carrier-order-flag" style={[s.notice, { gap: 4, backgroundColor: flagTone.fill, marginBottom: 6 }]}>
            <Text style={{ fontWeight: "700", color: flagTone.ink }}>{carrierStateLook(r.flag.kind).label} منذ {day(r.flag.flagged_at)}</Text>
            <Text style={{ color: colors.text }}>{r.flag.note}</Text>
          </View>
        )}
        <Line label="الزبون" value={r.customer_name} />
        {!!r.area && <Line label="المنطقة" value={[r.province, r.area].filter(Boolean).join(" · ")} />}
        <Line label="شركة الشحن" value={r.company_name} />
        {!!r.waybill_no && <Line label="رقم البوليصة" value={iso(r.waybill_no)} />}
        <Line label="تحصّله الشركة من الزبون" value={m(r.cod_amount)} strong />
        {r.state === "due" && r.expected_fee != null && <Line label="رسوم الشركة المتوقعة" value={m(r.expected_fee)} />}
        {r.state === "due" && r.expected_fee != null && <Line label="صافي متوقع لك" value={m(Math.max(0, r.cod_amount - r.expected_fee))} />}
        {r.owed_amount > 0 && r.status === "delivered" && <Line label="على رصيد الشحن للإدارة" value={m(r.owed_amount)} />}
        {!!r.handed_at && <Line label="سُلّم للشركة" value={day(r.handed_at)} />}
        {!!r.delivered_at && <Line label="سلّمته الشركة للزبون" value={day(r.delivered_at)} />}
        {r.payment && (
          <Pressable testID="carrier-order-payment" accessibilityRole="button" accessibilityLabel={`فتح الدفعة رقم ${r.payment.payment_no}`} onPress={() => onOpenPayment(r.payment!.id)}
            style={[s.row, s.notice, { gap: 8, marginTop: 6 }]}>
            <Icon name="walletin" size={18} />
            <Text style={{ flex: 1 }}>قُبض ضمن الدفعة {iso("#" + r.payment.payment_no)} في {day(r.payment.received_on)} · رسوم {m(r.payment.fee)}</Text>
            <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={16} /></View>
          </Pressable>
        )}
        {!!r.tracking_url && (
          <Button outline icon="share" label="تتبع الطرد لدى الشركة" onPress={() => void Linking.openURL(r.tracking_url!)} />
        )}
      </View>
      )}
    </Sheet>
  );
}

/** The statement of a company (or of all of them) as PDF or Excel: every parcel that reached it, its payments, totals. */
function ExportSheet({ overview, start, captain, backRef, onClose, onNotice }: {
  overview: CarrierOverview; start: string | null; captain: string; backRef: BackSlot; onClose: () => void; onNotice: (text: string, error?: boolean) => void;
}) {
  const { colors, s } = useTheme();
  const closeRef = useRef<(() => void) | null>(null);
  useSheetBack(backRef, closeRef, onClose);
  const [company, setCompany] = useState<string | null>(start);
  const [progress, setProgress] = useState("");
  const cache = useRef<{ key: string; doc: ReturnType<typeof carrierStatement> } | null>(null);
  const picked = company ? overview.companies.find((c) => c.id === company) : null;
  // Every page of orders and payments, read once per company while the sheet is open.
  const build = async () => {
    const key = company ?? "all";
    if (cache.current?.key === key) return cache.current.doc;
    const readOrders = async () => {
      let orders: CarrierOrder[] = [];
      for (let total = Infinity; orders.length < total;) {
        setProgress(`جارٍ جمع الطرود… ${orders.length}${Number.isFinite(total) ? " من " + total : ""}`);
        const page = await api.carrierOrders({ state: "all", company, offset: orders.length });
        total = page.total;
        const next = appendById(orders, page.rows);
        if (next.length < total && next.length === orders.length) throw Error("تعذّر إكمال قراءة الطرود. أعد المحاولة.");
        orders = next;
      }
      return orders;
    };
    const readPayments = async () => {
      let payments: CarrierPayment[] = [];
      for (;;) {
        const page = await api.carrierPayments(company, payments.length);
        const next = appendById(payments, page.rows);
        if (!morePayments(next.length, page)) return next;
        if (next.length === payments.length) throw Error("تعذّر إكمال قراءة الدفعات. أعد المحاولة.");
        payments = next;
      }
    };
    // Finish both readers before allowing a retry. Never publish or cache a partial statement.
    const [parcelResult, paymentResult] = await Promise.allSettled([readOrders(), readPayments()]);
    setProgress("");
    if (parcelResult.status === "rejected") throw parcelResult.reason;
    if (paymentResult.status === "rejected") throw paymentResult.reason;
    const orders = parcelResult.value, payments = paymentResult.value;
    const doc = carrierStatement({ overview, company, captain, orders, payments, issuedAt: new Date().toISOString() });
    cache.current = { key, doc };
    return doc;
  };
  const share = async (uri: string, mime: string, title: string) => {
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: title });
  };
  const run = (make: () => Promise<void>) => async () => {
    try { await make(); } catch (e) { setProgress(""); onNotice(message(e), true); throw e; }
  };
  return (
    <Sheet testID="carrier-export-sheet" title="تصدير الكشف" onClose={onClose} closeRef={closeRef}
      footer={
        <View style={[s.row, { gap: 8 }]}>
          <View style={{ flex: 1 }}>
            <StateButton testID="carrier-export-pdf" label="PDF" icon="receipt" savingLabel="جارٍ التجهيز…" doneLabel="تم" onPress={run(async () => {
              const doc = await build();
              const { uri } = await Print.printToFileAsync({ html: carrierStatementHtml(doc), base64: false });
              const target = FileSystem.cacheDirectory + carrierStatementName(doc, "pdf");
              await FileSystem.moveAsync({ from: uri, to: target }).catch(() => {});
              await share(target, "application/pdf", doc.reference).catch(() => share(uri, "application/pdf", doc.reference));
            })} />
          </View>
          <View style={{ flex: 1 }}>
            <StateButton testID="carrier-export-xlsx" outline label="Excel" icon="chart" savingLabel="جارٍ التجهيز…" doneLabel="تم" onPress={run(async () => {
              const doc = await build();
              const target = FileSystem.cacheDirectory + carrierStatementName(doc, "xlsx");
              await FileSystem.writeAsStringAsync(target, base64(carrierStatementXlsx(doc)), { encoding: FileSystem.EncodingType.Base64 });
              await share(target, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", doc.reference);
            })} />
          </View>
        </View>
      }>
      <View style={{ gap: 10 }}>
        <Text style={[s.muted, { fontSize: 13 }]}>كل طرد وصل إلى الشركة بحالته ورسومه وصافيه، والدفعات التي قبضتها منها، مع إجماليات الشاشة.</Text>
        {overview.companies.length > 1 && (
          <View accessibilityRole="radiogroup" style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            {[{ id: null as string | null, name: "كل الشركات" }, ...overview.companies.map((c) => ({ id: c.id as string | null, name: c.name }))].map((c) => {
              const on = company === c.id;
              return (
                <Pressable key={c.id ?? "all"} testID={`carrier-export-company-${c.id ?? "all"}`} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  onPress={() => setCompany(c.id)}
                  style={[s.chip, { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, backgroundColor: on ? colors.action : colors.soft, borderColor: on ? colors.action : colors.border }]}>
                  <Text style={{ color: on ? "#fff" : colors.text, fontWeight: "700", fontSize: 13 }}>{c.name}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        <View style={[s.notice, { gap: 2 }]}>
          <Text style={{ fontWeight: "700" }}>{picked ? picked.name : "كل شركات الشحن"}</Text>
          <Text style={[s.muted, { fontSize: 13 }]}>
            {ordersWord((picked ?? overview.totals).due.count)} لم تُقبض · {ordersWord((picked ?? overview.totals).in_flight.count)} لم تصل
            {(picked ?? overview.totals).flagged?.count ? ` · ${ordersWord((picked ?? overview.totals).flagged!.count)} معلّمة` : ""}
          </Text>
        </View>
        {!!progress && <Text accessibilityLiveRegion="polite" style={[s.muted, { fontSize: 13, textAlign: "center" }]}>{progress}</Text>}
      </View>
    </Sheet>
  );
}

function PaymentSheet({ id, m, readonly, onBusy, backRef, onClose, onVoided }: {
  id: string; m: (n: number) => string; readonly?: boolean; onBusy: (busy: boolean) => void; backRef: BackSlot;
  /** `unsure`: closed while the answer to a void he sent is still unknown (the server may have voided the payment). */
  onClose: (unsure: boolean) => void;
  onVoided: (p: CarrierPayment) => void;
}) {
  const { colors, s } = useTheme();
  const [p, setP] = useState<CarrierPayment | null>(null), [error, setError] = useState("");
  const [voiding, setVoiding] = useState(false), [reason, setReason] = useState(""), [busy, setBusy] = useState(false);
  // A void whose reply never arrived: it may have gone through, so closing reads the screen again.
  const unsure = useRef(false);
  const close = () => onClose(unsure.current);
  const closeRef = useRef<(() => void) | null>(null);
  // Back from the reason goes back to the payment; from the payment, it closes the sheet.
  useSheetBack(backRef, closeRef, close, voiding ? () => setVoiding(false) : undefined);
  useEffect(() => { api.carrierPayment(id).then(setP, (e) => setError(message(e))); }, [id]);
  const working = (on: boolean) => { setBusy(on); onBusy(on); };
  const voided = (done: CarrierPayment) => {
    // The answer is known now, and onVoided reads the screen again itself.
    unsure.current = false;
    setP(done); setVoiding(false); onVoided(done);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };
  const doVoid = async () => {
    working(true); setError("");
    try {
      // A newer server answers a void sent again with the voided payment: the same success.
      voided(await api.voidCarrierPayment(id, reason.trim()));
    } catch (e) {
      if (e instanceof NetworkError) {
        unsure.current = true;
        setError("لم يصل الرد. اضغط «إلغاء الدفعة» مرة أخرى؛ لن تُلغى مرتين.");
      } else if (alreadyVoided(message(e))) {
        // An older server: the first void went through and its reply was lost. Show the payment as it is now.
        const now = await api.carrierPayment(id).catch(() => null);
        voided(now?.voided_at ? now : { ...(now ?? p!), voided_at: new Date().toISOString(), void_reason: reason.trim() });
      } else setError(message(e));
    } finally { working(false); }
  };
  const footer = p && !p.voided_at && !readonly ? (
    voiding ? (
      <View style={{ gap: 8 }}>
        <Button testID="carrier-void-confirm" color={colors.red} label={busy ? "جارٍ الإلغاء…" : "إلغاء الدفعة"} disabled={busy || !reason.trim()} onPress={() => void doVoid()} />
        <Button outline label="تراجع" disabled={busy} onPress={() => setVoiding(false)} />
      </View>
    ) : <Button testID="carrier-void" outline icon="undo" label="إلغاء دفعة سُجّلت بالخطأ" onPress={() => setVoiding(true)} />
  ) : undefined;
  return (
    <Sheet testID="carrier-payment-sheet" title={p ? `دفعة ${iso("#" + p.payment_no)}` : "دفعة"} onClose={close} closeRef={closeRef} closeDisabled={busy} footer={footer}>
      {!p ? (error ? <Text accessibilityRole="alert" style={{ color: colors.red }}>{error}</Text> : <ListLoading label="جارٍ تحميل الدفعة" count={2} />) : (
        <View style={{ gap: 4 }}>
          {!!p.voided_at && <View style={[s.notice, { backgroundColor: colors.soft, marginBottom: 6 }]}><Text>أُلغيت في {day(p.voided_at)}: {p.void_reason}</Text></View>}
          <Line label="الشركة" value={p.company_name} />
          <Line label="تاريخ القبض" value={day(p.received_on)} />
          <Line label="مجموع الطلبات" value={m(p.gross_amount)} />
          <Line label="رسوم الشركة" value={m(p.fees_total)} />
          <Line label="الصافي المتوقع" value={m(p.expected_net)} />
          <Line label="المبلغ المقبوض" value={m(p.received_amount)} strong testID="carrier-payment-received" />
          {Number(p.difference) !== 0 && <Text style={{ color: Number(p.difference) < 0 ? colors.warning : colors.info, fontSize: 13 }}>{differenceWords(Number(p.difference), m)}</Text>}
          {!!p.note && <Text style={[s.muted, { marginTop: 4 }]}>ملاحظة: {p.note}</Text>}
          <Text style={[s.heading, { marginTop: 10 }]}>{p.voided_at ? "الطلبات التي كانت فيها" : "الطلبات"} ({(p.items || []).length})</Text>
          {(p.items || []).map((i) => (
            <View key={i.order_id} style={[s.row, { gap: 8, minHeight: 52, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1}>{iso("#" + i.order_no)} · {i.customer_name}</Text>
                <Text numberOfLines={1} style={[s.muted, { fontSize: 12, fontVariant: ["tabular-nums"] }]}>{m(i.cod_amount)} − رسوم {m(i.fee)}</Text>
              </View>
              <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{m(i.net)}</Text>
            </View>
          ))}
          {voiding && (
            <View style={{ gap: 6, marginTop: 10 }}>
              <Text style={{ fontWeight: "700" }}>سبب الإلغاء</Text>
              <TextInput testID="carrier-void-reason" accessibilityLabel="سبب إلغاء الدفعة" value={reason} onChangeText={setReason} editable={!busy} maxLength={300} multiline autoFocus
                placeholder="مثلاً: سُجّلت مرتين" placeholderTextColor={colors.muted} style={[s.input, { minHeight: 64, textAlignVertical: "top" }]} />
              <Text style={[s.muted, { fontSize: 12 }]}>تعود طلباتها غير مقبوضة، وتبقى الدفعة في السجل ملغاة.</Text>
            </View>
          )}
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red, marginTop: 6 }}>{error}</Text>}
        </View>
      )}
    </Sheet>
  );
}

/** Recording a payment received from a company: company, orders and fees, date, amount, then the receipt. */
function RecordSheet({ overview, start, m, hidden, onBusy, backRef, onClose, onSaved }: {
  overview: CarrierOverview; start: string | null;
  /** The screen's formatter: every amount is masked while he hides his balance. */
  m: (n: number) => string; hidden: boolean;
  onBusy: (busy: boolean) => void;
  backRef: BackSlot;
  /** `unsure`: closed while the answer to a payment he sent is still unknown (the server may have recorded it). */
  onClose: (unsure: boolean) => void;
  onSaved: (p: CarrierPayment) => void;
}) {
  const { colors, s } = useTheme();
  const owed = overview.companies.filter((c) => c.due.count > 0);
  const [company, setCompany] = useState<string | null>(() => (start && owed.some((c) => c.id === start) ? start : owed.length === 1 ? owed[0].id : null));
  const [orders, setOrders] = useState<CarrierOrder[] | null>(null), [loadError, setLoadError] = useState("");
  const [picked, setPicked] = useState<Record<string, string>>({});
  const today = damascusDay();
  const [on, setOn] = useState(today), [received, setReceived] = useState(""), [note, setNote] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [shown, setShown] = useState(false);
  const [done, setDone] = useState<CarrierPayment | null>(null);
  // The reply to this draft never arrived. The server may already hold the payment, and it answers the same request id
  // with that first payment whatever is sent again: the form stays frozen as it was sent, «تسجيل الدفعة» sends it again,
  // and changing it is a new draft (a new request id) only when he asks for one.
  const [resend, setResend] = useState(false);
  // A new draft reads the company's unpaid orders again (the first payment may have taken some of them).
  const [draft, setDraft] = useState(0);
  const unsure = useRef(false);
  const request = useRef(randomUUID());
  const closeRef = useRef<(() => void) | null>(null);
  const close = () => onClose(unsure.current);
  useSheetBack(backRef, closeRef, close);
  const working = (v: boolean) => { setBusy(v); onBusy(v); };
  const frozen = busy || resend;

  // Choosing another company starts a new draft: no orders, nothing picked, a new request id.
  const chooseCompany = (id: string) => {
    if (id === company || frozen) return;
    setOrders(null); setPicked({}); setLoadError(""); request.current = randomUUID(); setCompany(id);
  };
  useEffect(() => {
    if (!company) return;
    let alive = true;
    (async () => {
      // Every unpaid order of the company (up to 500, the most one payment takes).
      const all: CarrierOrder[] = [];
      for (let offset = 0; offset < 500; offset += carrierPageSize) {
        const page = validCarrierOrders(await api.carrierOrders({ state: "due", company, offset }));
        if (!page) throw Error("تعذّر قراءة طلبات الشحن من الخادم");
        all.push(...page.rows);
        if (all.length >= page.total || !page.rows.length) break;
      }
      if (alive) setOrders(all);
    })().catch((e) => { if (alive) setLoadError(message(e)); });
    return () => { alive = false; };
  }, [company, draft]);

  const lines: DraftLine[] = useMemo(() => (orders || []).filter((r) => r.id in picked).map((r) => ({ order: r, feeText: picked[r.id] })), [orders, picked]);
  const check = checkDraft({ company, receivedText: received, receivedOn: on, lines, note, today });
  const allPicked = !!orders?.length && lines.length === orders.length;

  const save = async () => {
    setShown(true);
    if (!check.ok || !company || check.received === null || !check.receivedOn) return;
    working(true); setError("");
    try {
      const p = await api.recordCarrierPayment({ request: request.current, company, receivedOn: check.receivedOn, received: check.received, items: draftItems(lines), note: note.trim() });
      unsure.current = false; setResend(false); setDone(p); onSaved(p);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e) {
      if (e instanceof NetworkError) {
        // No reply: the same request goes again as it is, and the server answers with the same payment.
        unsure.current = true; setResend(true);
      } else {
        // The server read the request and refused it, so nothing is kept under this id and the form opens again. A
        // refused access says nothing about the first send: a pending resend stays pending.
        if (!(e instanceof AccessError)) setResend(false);
        setError(message(e));
      }
    } finally { working(false); }
  };
  // He chose to change the payment: a new request id, the form open again, and the company's unpaid orders read again
  // (if the first payment was recorded after all, its orders are gone from the list, and the server refuses them anyway).
  const newDraft = () => {
    if (busy) return;
    request.current = randomUUID(); setResend(false); setError(""); setShown(false); setOrders(null); setLoadError(""); setDraft((n) => n + 1);
  };

  if (done) {
    return (
      <Sheet testID="carrier-record-sheet" title="سُجّلت الدفعة" onClose={close} closeRef={closeRef}
        footer={<Button testID="carrier-record-done" label="تم" onPress={() => (closeRef.current ? closeRef.current() : close())} />}>
        <Rise>
          <View testID="carrier-receipt" style={{ alignItems: "center", gap: 8, paddingVertical: 8 }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: colors.successFill }}>
              <Icon name="checkc" size={32} color={colors.green} />
            </View>
            <Text style={{ fontSize: 18, fontWeight: "700" }}>دفعة {iso("#" + done.payment_no)} · {done.company_name}</Text>
            <Text style={s.muted}>{day(done.received_on)} · {ordersWord(done.items?.length || 0)}</Text>
          </View>
          <Line label="الصافي المتوقع" value={m(done.expected_net)} />
          <Line label="المبلغ المقبوض" value={m(done.received_amount)} strong />
          <Text style={{ color: Number(done.difference) < 0 ? colors.warning : Number(done.difference) > 0 ? colors.info : colors.green, fontSize: 13, marginTop: 4 }}>
            {differenceWords(Number(done.difference), m)}
          </Text>
          <Text style={[s.muted, { fontSize: 12, marginTop: 8 }]}>صارت طلبات الدفعة «مقبوضة». رصيد الشحن للإدارة لا يتغير بها؛ تسدده للإدارة كالمعتاد.</Text>
        </Rise>
      </Sheet>
    );
  }

  const err = (k: keyof typeof check.errors) => (shown ? check.errors[k] : undefined);
  return (
    <Sheet testID="carrier-record-sheet" title="تسجيل دفعة مقبوضة" onClose={close} closeRef={closeRef} closeDisabled={busy} holdHeight
      footer={
        <View style={{ gap: 8 }}>
          {!!company && lines.length > 0 && (
            <View testID="carrier-draft-total" style={{ gap: 2 }}>
              <View style={[s.row, { gap: 8 }]}>
                <Text style={[s.muted, { flex: 1, fontSize: 13 }]}>{ordersWord(lines.length)} · صافي متوقع</Text>
                <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{m(check.net)}</Text>
              </View>
              {check.difference !== null && (
                <Text style={{ fontSize: 12, color: check.difference < 0 ? colors.warning : check.difference > 0 ? colors.info : colors.green }}>{differenceWords(check.difference, m)}</Text>
              )}
            </View>
          )}
          {resend && (
            <Rise key="resend">
              <View testID="carrier-record-resend" accessibilityRole="alert" style={[s.notice, { gap: 4, backgroundColor: colors.warningFill }]}>
                <View style={[s.row, { gap: 8 }]}>
                  <Icon name="lock" size={18} color={colors.warning} />
                  <Text style={{ flex: 1, fontWeight: "700", color: colors.text }}>لم يصل ردّ الخادم</Text>
                </View>
                <Text style={{ fontSize: 13, lineHeight: 22, color: colors.text }}>
                  ربما سُجّلت الدفعة. أرسلها كما هي بـ«تسجيل الدفعة»، ولن تُسجَّل مرتين. الحقول مقفلة حتى يصل الرد.
                </Text>
              </View>
            </Rise>
          )}
          {!!error && <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{error}</Text>}
          {shown && !check.ok && <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{Object.values(check.errors)[0]}</Text>}
          <Button testID="carrier-record-save" icon={resend ? "refresh" : "walletin"} label={busy ? "جارٍ التسجيل…" : "تسجيل الدفعة"} disabled={busy} onPress={() => void save()} />
          {resend && (
            <Pressable testID="carrier-record-new-draft" accessibilityRole="button" accessibilityState={{ disabled: busy }} disabled={busy} onPress={newDraft}
              accessibilityHint="يفتح الحقول للتعديل ويسجّلها دفعةً جديدة؛ إن كانت الأولى سُجّلت فلن تُقبل طلباتها مرة ثانية"
              style={({ pressed }) => ({ minHeight: 44, alignItems: "center", justifyContent: "center", opacity: busy ? 0.45 : pressed ? 0.65 : 1 })}>
              <Text style={{ color: colors.primary, fontWeight: "700" }}>تعديل الدفعة وتسجيلها من جديد</Text>
            </Pressable>
          )}
        </View>
      }>
      {/* Frozen while a resend is pending: what he reads is exactly what goes again. */}
      <View style={{ gap: 14, opacity: resend ? 0.72 : 1 }}>
        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700" }}>الشركة</Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            {owed.map((c) => {
              const sel = company === c.id;
              return (
                <Pressable key={c.id} testID={`carrier-record-company-${c.id}`} accessibilityRole="radio" accessibilityState={{ checked: sel, disabled: frozen }} disabled={frozen}
                  accessibilityLabel={`${c.name}، ${ordersWord(c.due.count)} لم تُقبض`} onPress={() => chooseCompany(c.id)}
                  style={[s.chip, { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", backgroundColor: sel ? colors.action : colors.soft, borderColor: sel ? colors.action : colors.border }]}>
                  <Text style={{ color: sel ? "#fff" : colors.text, fontWeight: "700", fontSize: 13 }}>{c.name} · {c.due.count}</Text>
                </Pressable>
              );
            })}
          </View>
          {!!err("company") && <Text style={{ color: colors.red, fontSize: 12 }}>{err("company")}</Text>}
        </View>

        {!!company && (
          <View style={{ gap: 6 }}>
            <View style={[s.row, { gap: 8 }]}>
              <Text style={{ fontWeight: "700", flex: 1 }}>الطلبات التي تشملها الدفعة</Text>
              {!!orders?.length && (
                <Pressable testID="carrier-record-all" accessibilityRole="button" accessibilityState={{ disabled: frozen }} disabled={frozen} hitSlop={6}
                  onPress={() => setPicked(allPicked ? {} : Object.fromEntries(orders.map((r) => [r.id, picked[r.id] ?? ""])))}
                  style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 4 }}>
                  <Text style={{ color: colors.primary, fontWeight: "700" }}>{allPicked ? "إلغاء التحديد" : "تحديد الكل"}</Text>
                </Pressable>
              )}
            </View>
            <Text style={[s.muted, { fontSize: 12 }]}>اترك الرسوم فارغة لتُحسب من تعرفة الشركة، أو اكتب ما خصمته فعلاً.</Text>
            {loadError ? <Text accessibilityRole="alert" style={{ color: colors.red }}>{loadError}</Text>
              : orders === null ? <ListLoading label="جارٍ تحميل الطلبات" count={2} lines={1} />
              : orders.map((r) => {
                const sel = r.id in picked;
                const fe = check.feeErrors[r.id];
                return (
                  <View key={r.id} style={[s.row, { gap: 10, minHeight: 56, paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }]}>
                    <Pressable testID={`carrier-record-order-${r.order_no}`} accessibilityRole="checkbox" accessibilityState={{ checked: sel, disabled: frozen }} disabled={frozen}
                      accessibilityLabel={`طلب ${r.order_no}، ${r.customer_name}، ${m(r.cod_amount)}`}
                      onPress={() => setPicked((p) => { const n = { ...p }; if (sel) delete n[r.id]; else n[r.id] = ""; return n; })}
                      style={[s.row, { gap: 10, flex: 1, minHeight: 44 }]}>
                      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: sel ? colors.action : colors.field, backgroundColor: sel ? colors.action : "transparent", alignItems: "center", justifyContent: "center" }}>
                        {sel && <Icon name="check" size={16} color="#fff" />}
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ fontWeight: "700" }}>{iso("#" + r.order_no)} · {r.customer_name}</Text>
                        <Text numberOfLines={1} style={[s.muted, { fontSize: 12 }]}>{m(r.cod_amount)} · سُلّم {day(r.delivered_at)}</Text>
                      </View>
                    </Pressable>
                    {sel && (
                      <TextInput testID={`carrier-record-fee-${r.order_no}`} accessibilityLabel={`رسوم الشركة للطلب ${r.order_no}`} value={picked[r.id]} editable={!frozen}
                        onChangeText={(t) => setPicked((p) => ({ ...p, [r.id]: t }))} keyboardType="decimal-pad" inputMode="decimal" maxLength={12}
                        placeholder={r.expected_fee != null && !hidden ? String(r.expected_fee) : "الرسوم"} placeholderTextColor={colors.muted}
                        style={[s.input, { width: 96, minHeight: 44, textAlign: "center", borderColor: shown && fe ? colors.red : colors.field }]} />
                    )}
                  </View>
                );
              })}
            {!!err("orders") && <Text style={{ color: colors.red, fontSize: 12 }}>{err("orders")}</Text>}
          </View>
        )}

        {!!company && lines.length > 0 && (
          <View style={[s.notice, { gap: 2 }]}>
            <Line label="مجموع ما حصّلته الشركة" value={m(check.gross)} />
            <Line label="رسوم الشركة" value={m(check.fees)} />
            <Line label="الصافي المتوقع" value={m(check.net)} strong />
          </View>
        )}

        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700" }}>المبلغ الذي قبضته</Text>
          <View style={[s.row, { gap: 8 }]}>
            <TextInput testID="carrier-record-amount" accessibilityLabel="المبلغ المقبوض من الشركة" value={received} onChangeText={setReceived} editable={!frozen}
              keyboardType="decimal-pad" inputMode="decimal" maxLength={15} placeholder="0" placeholderTextColor={colors.muted}
              style={[s.input, { flex: 1, minWidth: 0, fontSize: 18, fontVariant: ["tabular-nums"], borderColor: err("amount") ? colors.red : colors.field }]} />
            {/* Not while the balance is hidden: it would write the masked net in clear in the field. */}
            {lines.length > 0 && !check.errors.fee && !hidden && (
              <Pressable testID="carrier-record-match" accessibilityRole="button" accessibilityLabel="المبلغ يساوي الصافي المتوقع" accessibilityState={{ disabled: frozen }} disabled={frozen}
                onPress={() => setReceived(String(check.net))}
                style={[s.chip, { minHeight: 44, flexShrink: 0, paddingHorizontal: 12, justifyContent: "center" }]}>
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>= الصافي</Text>
              </Pressable>
            )}
          </View>
          {!!err("amount") && <Text style={{ color: colors.red, fontSize: 12 }}>{err("amount")}</Text>}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700" }}>تاريخ القبض</Text>
          <View style={[s.row, { gap: 8, flexWrap: "wrap" }]}>
            {[["اليوم", today], ["أمس", shiftDay(today, -1)], ["قبل يومين", shiftDay(today, -2)]].map(([label, d]) => (
              <Pressable key={d} testID={`carrier-record-day-${d}`} accessibilityRole="radio" accessibilityState={{ checked: on === d, disabled: frozen }} disabled={frozen} onPress={() => setOn(d)}
                style={[s.chip, { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", backgroundColor: on === d ? colors.action : colors.soft, borderColor: on === d ? colors.action : colors.border }]}>
                <Text style={{ color: on === d ? "#fff" : colors.text, fontWeight: "700", fontSize: 13 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput testID="carrier-record-date" accessibilityLabel="تاريخ القبض بصيغة سنة-شهر-يوم" value={on} onChangeText={setOn} editable={!frozen} maxLength={10}
            keyboardType="numbers-and-punctuation" placeholder="2026-12-05" placeholderTextColor={colors.muted}
            style={[s.input, { textAlign: "left", writingDirection: "ltr", borderColor: err("date") ? colors.red : colors.field }]} />
          {!!err("date") && <Text style={{ color: colors.red, fontSize: 12 }}>{err("date")}</Text>}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700" }}>ملاحظة (اختياري)</Text>
          <TextInput testID="carrier-record-note" accessibilityLabel="ملاحظة على الدفعة" value={note} onChangeText={setNote} editable={!frozen} maxLength={500} multiline
            placeholder="مثلاً: حوالة عبر المكتب" placeholderTextColor={colors.muted} style={[s.input, { minHeight: 64, textAlignVertical: "top" }]} />
        </View>
      </View>
    </Sheet>
  );
}
