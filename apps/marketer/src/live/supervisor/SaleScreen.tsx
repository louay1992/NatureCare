// «طلب جديد»: the supervisor sells in her own name, at the administration's price on her primary team, with her own
// profit per piece up to the product's ceiling. Three steps on one screen (products, place and customer, review): the
// server prices the order (supervisor_quote_sale) and the slide sends exactly what she reviewed (supervisor_submit_sale,
// idempotent per request id). No supervision and no team deputy on her own sale.
import React, { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Gift, Hourglass, PackageX, Pencil, Search, Trash2 } from "lucide-react-native";
import { CountStepper, ScreenTransition, SlideToConfirm, StatePanel, Stepper } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { SuccessCheck } from "../../design/SuccessCheck";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { space } from "../../design/tokens";
import { rpc } from "../api";
import type { Quote } from "../model";
import { supervisor, type SaleCatalog } from "./data";
import { useLoad } from "./useLoad";
import { ListCard, Line, Loading, Problem, ScreenHeader, StaleProblem, message, money } from "./parts";
import { profitFromText, saleAvailability, saleCatalogReady, saleEmpty, saleHeading, saleHeld, saleHolds, saleItems, salePlace, saleQuoted, saleDecisionCards, saleRejection, saleReviewReady, saleSendItems, settledConsents, withConsent, withoutLine, type SaleLine } from "./sale";
import { rawAmountText } from "../screens/wallet/amountInput";

type Step = "items" | "customer" | "review" | "done";
// Her own quote names the team it was priced on and each line's availability at the destination (20261214021700).
type SaleQuote = Quote & { team_id?: string; team?: string; availability?: unknown[]; availability_gate?: boolean; lead_days?: number; transit_hours?: number };

const NO_CATALOG: SaleCatalog = { team_id: "", team: "", products: [], provinces: [], areas: [] };

/**
 * Her own catalogue (supervisor_sale_catalog): the marketer catalogue needs a membership, which she does not have. The
 * team named is the one the server prices on (catalogue, then quote), never the team selected in the session (NC355-35).
 */
export function SaleScreen({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const source = useLoad(() => supervisor.saleCatalog(), "sale-catalog");
  const catalog = source.data ?? NO_CATALOG;
  const palette = usePalette();
  const haptics = useKitHaptics();
  const notify = useNotify();
  const [step, setStep] = useState<Step>("items");
  const [lines, setLines] = useState<Record<string, SaleLine>>({});
  const [search, setSearch] = useState("");
  // What she typed in each profit field (a point being typed kept); the line holds the figure it means.
  const [profitText, setProfitText] = useState<Record<string, string>>({});
  // The name of each product she chose, so a line the catalogue no longer sells can still be named and removed.
  const [names, setNames] = useState<Record<string, string>>({});
  const [province, setProvince] = useState<string>();
  const [area, setArea] = useState<string>();
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", note: "" });
  const [quote, setQuote] = useState<SaleQuote>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [request] = useState(() => randomUUID());

  const products = useMemo(() => {
    const q = search.trim();
    return catalog.products.filter((p) => !q || p.name.includes(q)).slice(0, 60);
  }, [catalog.products, search]);
  const chosen = Object.values(lines).filter((l) => l.qty > 0);
  const areas = catalog.areas.filter((a) => a.province_id === province);
  const items = saleItems(lines);
  const setLine = (id: string, patch: Partial<SaleLine>, cap: number) => setLines((all) => {
    const next: SaleLine = { ...(all[id] ?? { product_id: id, qty: 0, profit: cap }), ...patch };
    return { ...all, [id]: next };
  });
  // A refused quote or submission: a profit above a lowered ceiling goes back to the products step to correct it
  // (NC355-43); a changed quote back to the customer step for a fresh review (NC355-42). Her customer and lines stay, and
  // the catalogue is read again. Anything else keeps the review for a retry with the same request id.
  // The catalogue on screen when a quote was refused is spent until a new read answers, even if that read fails and leaves
  // it on screen (NC355-44): no quote is sent from its old prices and ceilings.
  const [spent, setSpent] = useState<string>();
  const fresh = saleCatalogReady(spent, source.page);
  const refused = (problem: unknown) => {
    const text = message(problem);
    const kind = saleRejection(text);
    // The availability gate refused a line at submit (NC355-59): the same sale is never sent again as it was. The review
    // is cleared and she quotes again, which reads each line's availability for her area and quantities afresh.
    if (kind === "availability") {
      setQuote(undefined); setStep("customer");
      setError("تغيّر توفّر بعض المنتجات منذ مراجعتكِ؛ راجعي السعر من جديد لتري ما يحتاج قراركِ.");
      return;
    }
    // A definite refusal of a product, its quantity or the place reads the catalogue again too (NC355-50), so the line or
    // the place it refused shows as held there; the draft stays. Only a lost reply or the network keeps the review.
    if (kind !== "retry") { setQuote(undefined); setSpent(source.page ?? ""); source.reload(); setStep(kind === "ceiling" || kind === "product" ? "items" : "customer"); }
    setError(text);
  };
  // A line the refreshed catalogue no longer sells, or a profit above a ceiling it lowered, holds the quote until she fixes
  // it on the products step (NC355-48/49): no quote goes out that the server would have to refuse.
  const holds = source.data && fresh ? saleHolds(lines, catalog.products) : { missing: [], over: [], qty: [] };
  const over = holds.over;
  const held = saleHeld(holds);
  // Her province and area as the catalogue on screen still serves them (NC355-52).
  const place = source.data && fresh ? salePlace(catalog, province, area) : "none";
  const canReview = saleReviewReady({ fresh, holds, province, area, places: catalog, customer });
  const remove = (id: string) => {
    setLines((all) => withoutLine(all, id));
    setProfitText((all) => { const rest = { ...all }; delete rest[id]; return rest; });
  };
  const review = async () => {
    if (busy || !canReview) return;
    setBusy(true); setError("");
    try {
      const next = await rpc<SaleQuote>("supervisor_quote_sale", { p_province: province, p_area: area, p_items: items, p_options: {} });
      const outcome = saleQuoted(catalog, next, source.page);
      if (outcome.kind === "moved") {
        // Her primary team changed since the catalogue: it is spent until the new team's catalogue answers (with a retry
        // if that read fails), then one review quotes on the new team (NC355-45).
        setQuote(undefined); setSpent(outcome.spent); source.reload(); setError(outcome.error);
        return;
      }
      setQuote(next);
      // NC355-109: a consent this review no longer asks for (the line is ready now, or its wait changed) is cleared, so it
      // is never sent unseen and a later shortage asks her again.
      if (province && area) setLines((all) => settledConsents(all, next, province, area));
      setStep("review");
    } catch (problem) { refused(problem); } finally { setBusy(false); }
  };
  // Each line's availability at her destination, as her latest quote says it: a line on request waits for
  // her consent, a line that cannot be sent here is removed before she slides (device run 49065829736).
  const availability = quote && province && area ? saleAvailability(quote, lines, province, area) : undefined;
  const sendable = !availability || availability.ready;
  const agree = (id: string) => { if (province && area) setLines((all) => withConsent(all, id, province, area, availability?.check ?? null)); setError(""); };
  const withdraw = (id: string) => setLines((all) => (all[id] ? { ...all, [id]: { ...all[id], wait: undefined } } : all));
  // A gift or an offer's free units that cannot be sent now (NC355-108), or sachets that need the boxes she takes
  // (NC355-112): she changes her products, and reviews again.
  const edit = () => { setQuote(undefined); setError(""); setStep("items"); };
  // Removing a line changes the price: the review is renewed from the customer step (or the products, if it was the last).
  const drop = (id: string) => {
    const last = chosen.length <= 1;
    remove(id); setQuote(undefined); setError("");
    setStep(last ? "items" : "customer");
  };
  const submit = async () => {
    if (busy || !quote || !province || !area || !sendable) return;
    setBusy(true); setError("");
    try {
      await rpc<string>("supervisor_submit_sale", { p_request: request, p_revision: quote.revision, p_province: province, p_area: area,
        p_customer: customer, p_items: saleSendItems(lines, province, area, availability?.check ?? null), p_options: {} });
      notify(true); setStep("done");
    } catch (problem) { notify(false); refused(problem); } finally { setBusy(false); }
  };
  const back = () => { setError(""); if (step === "customer") setStep("items"); else if (step === "review") setStep("customer"); else onBack(); };
  const stepIndex = step === "items" ? 0 : step === "customer" ? 1 : 2;
  const team = saleHeading(catalog, quote, fresh);

  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title="طلب جديد باسمكِ" subtitle={team ? `بسعر الإدارة على فريق ${team}` : "بسعر الإدارة على فريقكِ الأساسي"} onBack={step === "done" ? undefined : back} testID="sale-title" />
      {step !== "done" && <View style={{ paddingHorizontal: space.lg }}>
        <Stepper steps={["المنتجات", "الزبون والمكان", "المراجعة"]} current={stepIndex} />
      </View>}
      {!!error && <View style={{ paddingHorizontal: space.lg }}><Banner tone="danger" message={error} /></View>}
      {!fresh && (step === "items" || step === "customer") && <View style={{ paddingHorizontal: space.lg }}>
        {source.error ? <StaleProblem message={source.error} retry={source.reload} testID="sale-catalog-stale" />
          : <Loading label="جارٍ تحديث الأسعار والسقوف" count={1} />}
      </View>}
      <ScreenTransition kind="forward" transitionKey={step} initial={false}>
        {step === "items" && (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: 140 }}>
            <Field label="ابحثي عن منتج" hideLabel placeholder="ابحثي عن منتج" value={search} onChangeText={setSearch} icon={Search} testID="sale-search" />
            {holds.missing.map((id) => (
              <ListCard key={`missing-${id}`} testID={`sale-missing-${id}`}>
                <Txt kind="body" style={{ fontWeight: "700" }} numberOfLines={2}>{names[id] ?? "منتج اخترتِه"}</Txt>
                <Txt kind="small" tone="soft">لم يعد متاحاً للبيع. أزيليه من الطلب لتتابعي؛ يبقى الباقي كما هو.</Txt>
                <Button small variant="secondary" title="إزالته من الطلب" onPress={() => remove(id)} testID={`sale-remove-${id}`} />
              </ListCard>
            ))}
            {source.error && !source.data ? <Problem message={source.error} retry={source.reload} />
              : !source.data ? <Loading label="جارٍ تحميل المنتجات" count={3} />
              : products.length === 0 && (saleEmpty(catalog.products.length, search) === "none"
                ? <StatePanel title="لا منتجات للبيع الآن" body="حين تنشر الإدارة منتجات بسقف ربح تظهر هنا." testID="sale-empty" />
                : <StatePanel title="لا منتج بهذا الاسم" body="جرّبي كلمة أقصر." testID="sale-miss" />)}
            {products.map((p) => {
              const line = lines[p.id];
              return (
                <ListCard key={p.id} testID={`sale-product-${p.name}`}>
                  <Txt kind="body" style={{ fontWeight: "700" }} numberOfLines={2}>{p.name}</Txt>
                  <Line label="سعر الإدارة" value={money(p.price)} />
                  {holds.qty.includes(p.id) && <Txt kind="small" tone="danger" testID={`sale-qty-limit-${p.name}`}>
                    {`الحد الآن ${p.max_order_qty} في الطلب الواحد؛ خفّضي الكمية إليه`}</Txt>}
                  <CountStepper label={`كمية ${p.name}`} value={line?.qty ?? 0} min={0} max={p.max_order_qty ?? 99} invalid={holds.qty.includes(p.id)} onHaptic={haptics}
                    onChange={(v) => { setNames((all) => all[p.id] === p.name ? all : { ...all, [p.id]: p.name }); setLine(p.id, { qty: v ?? 0 }, p.max_profit); }} testID={`sale-qty-${p.name}`} />
                  {!!line?.qty && (
                    <Field label={`ربحي بالقطعة (حتى ${money(p.max_profit)})`} keyboardType="decimal-pad"
                      error={over.includes(p.id) ? `السقف الآن ${money(p.max_profit)}؛ خفّضي ربحكِ إليه أو أقل` : undefined} value={profitText[p.id] ?? String(line.profit)} testID={`sale-profit-${p.name}`}
                      onChangeText={(t) => {
                        const profit = profitFromText(t, p.max_profit);
                        const raw = rawAmountText(t);
                        setProfitText((all) => ({ ...all, [p.id]: Number(raw) > profit ? String(profit) : raw }));
                        setLine(p.id, { profit }, p.max_profit);
                      }} />
                  )}
                </ListCard>
              );
            })}
          </ScrollView>
        )}
        {step === "customer" && (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 140 }}>
            {held && <Banner message={holds.missing.length ? "منتج في طلبكِ لم يعد متاحاً للبيع؛ أزيليه قبل مراجعة السعر."
              : holds.qty.length ? "خفّضت الإدارة الحد الأعلى لكمية منتج في طلبكِ؛ خفّضي الكمية قبل مراجعة السعر."
              : "خفّضت الإدارة سقف ربح منتج في طلبكِ؛ صحّحي ربحكِ قبل مراجعة السعر."}
              action={{ title: "تعديل المنتجات", onPress: () => { setError(""); setStep("items"); } }} />}
            {place === "gone" && <Banner message="المنطقة التي اخترتِها لم تعد متاحة للتوصيل؛ اختاري محافظة ومنطقة من جديد. بيانات الزبون باقية." />}
            <Txt kind="heading">المحافظة</Txt>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
              {catalog.provinces.map((pr) => <Chip key={pr.id} title={pr.name} radio active={province === pr.id} testID={`sale-province-${pr.name}`}
                onPress={() => { setProvince(pr.id); setArea(undefined); }} />)}
            </View>
            {!!province && <>
              <Txt kind="heading">المنطقة</Txt>
              <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
                {areas.map((a) => <Chip key={a.id} title={a.name} radio active={area === a.id} onPress={() => setArea(a.id)} testID={`sale-area-${a.name}`} />)}
              </View>
            </>}
            <Field label="اسم الزبون" value={customer.name} onChangeText={(name) => setCustomer((c) => ({ ...c, name }))} testID="sale-customer-name" />
            <Field label="رقم موبايل الزبون" keyboardType="phone-pad" ltr value={customer.phone} onChangeText={(phone) => setCustomer((c) => ({ ...c, phone }))} testID="sale-customer-phone" />
            <Field label="العنوان" value={customer.address} onChangeText={(address) => setCustomer((c) => ({ ...c, address }))} testID="sale-customer-address" multiline />
            <Field label="ملاحظة للكابتن (اختياري)" value={customer.note} onChangeText={(note) => setCustomer((c) => ({ ...c, note }))} />
          </ScrollView>
        )}
        {step === "review" && quote && (
          <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 160 }} testID="sale-review">
            {saleDecisionCards(quote, lines, province ?? "", area ?? "",
              { ...names, ...Object.fromEntries(quote.items.map((it) => [it.product_id, it.name])) },
              catalog.provinces.find((p) => p.id === province)?.name).map((card) => {
              const { product_id: id, name, decision } = card;
              const removal = decision === "removal";
              const benefit = decision === "benefit";
              // A gift that cannot be sent, or sachets that need the boxes she takes (NC355-108/112): she edits her products.
              const edits = benefit || decision === "shared";
              return (
                <ListCard key={`avail-${id}`} testID={`sale-availability-${id}`}>
                  <View style={{ flexDirection: "row-reverse", gap: space.sm, alignItems: "flex-start" }}>
                    {benefit ? <Gift size={20} color={palette.danger} strokeWidth={1.9} />
                      : removal || edits ? <PackageX size={20} color={palette.danger} strokeWidth={1.9} /> : <Hourglass size={20} color={palette.warning} strokeWidth={1.9} />}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt kind="body" style={{ fontWeight: "700" }} numberOfLines={2} testID={`sale-availability-name-${id}`}>{name}</Txt>
                      <Txt kind="small" style={{ fontWeight: "600" }} tone={removal || edits ? "danger" : undefined}>{decision === "waiting" ? "أكّدتِه بانتظار التوريد" : card.title}</Txt>
                      {!!card.body && <Txt kind="caption" tone="soft">{card.body}</Txt>}
                      {!!card.partial && <Txt kind="caption">{card.partial}</Txt>}
                    </View>
                  </View>
                  {edits ? <Button small variant="secondary" icon={Pencil} title="تعديل المنتجات" hint={`تعديل المنتجات: ${name}`} onPress={edit} testID={`sale-availability-edit-${id}`} />
                    : removal ? <Button small variant="secondary" icon={Trash2} title="إزالته من الطلب" hint={`إزالة ${name} من الطلب`} onPress={() => drop(id)} testID={`sale-availability-remove-${id}`} />
                    : decision === "waiting" ? <Button small variant="ghost" title="تغيير" hint={`إلغاء الانتظار: ${name}`} onPress={() => withdraw(id)} testID={`sale-availability-withdraw-${id}`} />
                    : <View style={{ flexDirection: "row-reverse", gap: space.sm, flexWrap: "wrap" }}>
                      <Button small icon={Hourglass} title="تأكيد الطلب بانتظار التوريد" hint={`انتظار التوريد: ${name}`} onPress={() => agree(id)} testID={`sale-availability-wait-${id}`} />
                      <Button small variant="ghost" icon={Trash2} title="إزالته من الطلب" hint={`إزالة ${name} من الطلب`} onPress={() => drop(id)} testID={`sale-availability-remove-${id}`} />
                    </View>}
                </ListCard>
              );
            })}
            <ListCard>
              {quote.items.map((it, i) => <Line key={i} label={`${it.name} × ${it.qty}`} value={money(it.unit_price * it.qty)} />)}
              <Line label="الفريق" value={team} />
              <Line label="التوصيل" value={money(quote.delivery_fee)} />
              <Line label="يدفع الزبون" value={money(quote.total)} strong />
              <Line label="ربحي من هذا البيع" value={money(quote.items.reduce((s, it) => s + it.profit * it.qty, 0))} tone="success" strong />
            </ListCard>
            <Txt kind="small" tone="soft">{`${customer.name} · ${customer.phone}`}</Txt>
            <Txt kind="caption" tone="faint">يُضاف ربحكِ إلى رصيدكِ عند تسليم الطلب، باسم «بيعي الشخصي»، ولا حصة إشراف عليه.</Txt>
          </ScrollView>
        )}
        {step === "done" && (
          <View style={{ flex: 1, padding: space.xl, alignItems: "center", justifyContent: "center", gap: space.md }} testID="sale-done">
            <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: palette.successSoft, alignItems: "center", justifyContent: "center" }}>
              <SuccessCheck size={48} ink={palette.success} />
            </View>
            <Txt kind="title" style={{ textAlign: "center" }}>أُرسل طلبكِ</Txt>
            <Txt kind="body" tone="soft" style={{ textAlign: "center" }}>يصل إلى الإدارة الآن، وتجدينه في «الطلبات ← مبيعاتي».</Txt>
            <Button title="إلى مبيعاتي" onPress={onDone} testID="sale-to-orders" />
          </View>
        )}
      </ScreenTransition>
      {step !== "done" && (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: palette.ivory, borderTopWidth: 1, borderColor: palette.line }}>
          {step === "items" && <Button title={!fresh ? "حدّثي الأسعار أولاً" : holds.missing.length ? "أزيلي ما لم يعد متاحاً" : holds.qty.length ? "خفّضي الكمية إلى الحد" : over.length ? "خفّضي الربح إلى السقف" : chosen.length ? `متابعة (${chosen.length})` : "اختاري منتجاً"}
            disabled={!chosen.length || held || source.loading || !fresh} onPress={() => { setError(""); setStep("customer"); }} testID="sale-next" />}
          {step === "customer" && <Button title="مراجعة السعر" loading={busy} testID="sale-quote"
            disabled={!canReview} onPress={review} />}
          {step === "review" && <SlideToConfirm label={sendable ? "اسحبي لإرسال الطلب" : "قرّري ما ينقص من المنتجات أولاً"} accessibilityLabel="إرسال الطلب باسمكِ" busy={busy} disabled={!sendable} onHaptic={haptics}
            onConfirm={submit} testID="sale-slide" />}
        </View>
      )}
    </View>
  );
}
