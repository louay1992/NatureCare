// «استثماري المختار»: the gallery of products she can fund, the piece picker, the server's preview with every term
// stated before she confirms, the confirmation and its receipt (the new participation).
//
// - A card shows what decides: the picture, the cost of a piece, the fixed profit of a piece, the minimum and what can
//   be funded now. The rest (her cap, open pieces, warehouses, terms version) opens inside the card.
// - The picker is a sheet that follows the keyboard: minus and plus, or the figure typed directly. The row never
//   shifts, the thumbnail answers each change, and the count is exactly what she chose.
// - Every figure of the preview is the server's: principal, profit per piece, totals at completion, the wallet before
//   and after, what her cap leaves. Profit at completion is stated as what completes, never as a balance.
// - A short wallet is answered with an explicit transfer (its own review and confirmation), never one hidden inside.
// - Terms changed since the preview (NC409): the sheet returns to the picker with a fresh preview and says so.
import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import Animated, { FadeIn, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { ChevronDown, PackageSearch } from "lucide-react-native";
import { CountStepper, SlideToConfirm, StatePanel } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { useFeedback, useKitHaptics, useNotify } from "../../design/Feedback";
import { ReduceMotion, timing } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { Sheet } from "../storefront/controls";
import { investApi } from "./api";
import { allocationLine, noCancelLine, piecesCount, selfExclusionLine, settlementLine, teamLine, WALLET_NAME } from "./labels";
import { Divider, Line, LoadProblem, money, Page, Panel, PendingPanel, RowsSkeleton, rtl, Shift, StaleNote, tabular, TermLine, Thumb, useSize } from "./parts";
import { PickHead, PreviewSkeleton, Shortfall, useCloseWhenFree } from "./Picker";
import { rememberPosition } from "./Positions";
import { usePreview } from "./preview";
import type { InvestRoute } from "./routes";
import { countProblem, draftKey, pieceBounds, type Bounds } from "./rules";
import { useBackGuard, useInvest, useLoaded } from "./session";
import type { InvestProduct, Position, SelectedPreview } from "./types";
import { usePendingWrite } from "./write";

type SelectedDraft = { product: string; name: string; pieces: number; terms: string; principal: number };
const validSelected = (v: Record<string, unknown>) => typeof v.product === "string" && typeof v.terms === "string" && typeof v.pieces === "number" && v.pieces > 0;
type Write = ReturnType<typeof usePendingWrite<SelectedDraft, Position>>;

export function ProductsScreen() {
  const { owner, home, hidden, requireVerification, changed, nav } = useInvest();
  const color = usePalette();
  const notify = useNotify();
  const list = useLoaded(() => investApi.products(), []);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const write = usePendingWrite<SelectedDraft, Position>({ storageKey: draftKey(owner, "selected"), valid: validSelected,
    call: (draft) => investApi.selectedConfirm(draft.id, draft.product, draft.pieces, draft.terms), verify: requireVerification ? "تأكيد المشاركة" : null,
    // The participation carries the request's own id: reading it answers whether the confirmation arrived.
    check: (draft) => investApi.position(draft.id) });
  useBackGuard(() => write.busy);
  const currency = list.data?.currency || home.currency;
  const rows = list.data?.rows ?? [];
  const product = picking ? rows.find((row) => row.product_id === picking) ?? null : null;
  const finish = (position: Position) => { notify(true); changed(); nav.push({ k: "position", id: rememberPosition(position).id, fresh: true }); };
  // A lost reply: first a read by the same id; sending again only on her explicit «نفّذيها الآن».
  async function settle(run: boolean) {
    const result = run ? await write.send(null) : await write.resolve();
    if (result.ok) finish(result.result);
    else if (result.outcome === "refused" || result.outcome === "moved" || result.outcome === "off") { notify(false); if (result.outcome !== "refused") { changed(); void list.reload(); } }
  }

  if (write.pending === undefined) return <Page><RowsSkeleton count={3} /></Page>;
  if (write.pending && !picking) return (
    <Page testID="invest-selected-pending">
      <PendingPanel title="مشاركة لم يصلنا تأكيدها" state={write} onCheck={() => void settle(false)} onRun={() => void settle(true)} onDrop={() => void write.drop()}>
        <Line label="المنتج" value={write.pending.name} />
        <Line label="العدد" value={piecesCount(write.pending.pieces)} />
        <Line label="أصل المشاركة" value={money(write.pending.principal, currency, hidden)} strong />
      </PendingPanel>
    </Page>
  );
  return (
    <Page testID="invest-products" refreshing={list.refreshing} onRefresh={() => void list.reload()}>
      {!home.features.selected && (
        <StatePanel testID="invest-products-off" icon={<PackageSearch size={28} color={color.brand} strokeWidth={1.8} />} title="استثماري المختار غير متاح الآن"
          body="أوقفت الإدارة المشاركات الجديدة مؤقتاً. مشاركاتكِ القائمة مستمرة كما هي." action={<Button small variant="secondary" title="مشاركاتي" onPress={() => nav.replace({ k: "positions" })} />} />
      )}
      {home.features.selected && (
        <>
          {!!notice && <Banner tone="warning" message={notice} />}
          {!!write.error && !picking && <Banner tone="danger" message={write.error} />}
          {list.loading && <GallerySkeleton />}
          {!list.loading && !list.data && <LoadProblem connection={list.connection} message={list.error} onRetry={() => void list.reload()} />}
          {!!list.data && !!list.error && <StaleNote message={list.error} onRetry={() => void list.reload()} />}
          {!!list.data && !rows.length && (
            <StatePanel testID="invest-products-empty" icon={<PackageSearch size={28} color={color.brand} strokeWidth={1.8} />} title="لا منتجات متاحة للمشاركة الآن"
              body="تضيف الإدارة المنتجات وشروطها. اسحبي للأسفل للتحديث، أو تابعي مشاركاتكِ القائمة."
              action={<Button small variant="secondary" title="مشاركاتي" onPress={() => nav.push({ k: "positions" })} />} />
          )}
          {!!rows.length && <Txt kind="small" tone="soft">اختاري منتجاً وعدد القطع التي تموّلينها. ربح القطعة ثابت، ويُصرف مع أصلها بعد بيعها وتسليمها وتحصيل ثمنها.</Txt>}
          {rows.map((row, index) => (
            <ProductCard key={row.product_id} index={index} product={row} currency={currency} hidden={hidden} open={expanded === row.product_id}
              onToggle={() => setExpanded((current) => (current === row.product_id ? null : row.product_id))}
              onPick={() => { setNotice(""); write.setError(""); setPicking(row.product_id); }} />
          ))}
        </>
      )}
      {!!product && (
        <PieceSheet product={product} currency={currency} write={write} onClose={() => setPicking(null)} onDone={finish}
          onMoved={(message) => { setNotice(message); changed(); void list.reload(); }}
          go={(route: InvestRoute) => { setPicking(null); nav.push(route); }} />
      )}
    </Page>
  );
}

/** The gallery while it loads: cards shaped like the products (a picture, two lines, two figures). */
function GallerySkeleton() {
  return <RowsSkeleton count={3} testID="invest-products-skeleton" />;
}

function ProductCard({ product, currency, hidden, open, onToggle, onPick, index }: {
  product: InvestProduct; currency: string; hidden: boolean; open: boolean; onToggle: () => void; onPick: () => void; index: number;
}) {
  const size = useSize();
  const color = usePalette();
  const styles = useStyles();
  const feedback = useFeedback();
  const bounds = pieceBounds(product);
  const turn = useSharedValue(open ? 1 : 0);
  useEffect(() => { turn.set(timing(open ? 1 : 0, 180)); }, [open, turn]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }));
  const available = bounds.possible
    ? `متاح للتمويل الآن ${piecesCount(Math.max(0, product.fundable))} · الحد الأدنى ${piecesCount(bounds.min)}`
    : product.reason || "غير متاح للمشاركة الآن";
  return (
    <View testID={`invest-product-${index}`} style={styles.card}>
      <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
        <Thumb uri={product.image} name={product.name} size={76} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2} accessibilityRole="header">{product.name}</Txt>
          {!!product.category && <Txt kind="caption" tone="soft" numberOfLines={1}>{product.category}</Txt>}
          <View style={[rtl, { gap: 6, marginTop: 2 }]}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: bounds.possible ? color.success : color.lineStrong }} />
            <Txt kind="caption" tone={bounds.possible ? "soft" : "warning"} style={{ flex: 1 }}>{available}</Txt>
          </View>
        </View>
      </View>
      <View style={styles.figures}>
        <View accessible accessibilityLabel={`تكلفة القطعة ${hidden ? "مخفية" : money(product.unit_cost, currency)}`} style={styles.figure}>
          <Txt kind="caption" tone="soft">تكلفة القطعة</Txt>
          <Txt style={[styles.figureValue, { fontSize: size(17), lineHeight: size(26) }, tabular]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{money(product.unit_cost, currency, hidden)}</Txt>
        </View>
        <View style={styles.figureRule} />
        <View accessible accessibilityLabel={`ربح القطعة الثابت ${hidden ? "مخفي" : money(product.unit_profit, currency)}، يُصرف بعد بيعها وتسويتها`} style={styles.figure}>
          <Txt kind="caption" tone="soft">ربح القطعة الثابت</Txt>
          <Txt tone="gold" style={[styles.figureValue, { fontSize: size(17), lineHeight: size(26) }, tabular]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{money(product.unit_profit, currency, hidden)}</Txt>
        </View>
      </View>
      {open && (
        <Animated.View testID={`invest-product-details-${index}`} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={{ gap: space.sm }}>
          <Divider dashed />
          <Line label="الحد الأدنى للمشاركة" value={piecesCount(product.min_pieces)} />
          <Line label="حدّكِ الأقصى لهذا المنتج" value={piecesCount(product.max_pieces)} />
          <Line label="قطعكِ المفتوحة فيه" value={product.my_open_pieces ? piecesCount(product.my_open_pieces) : "لا شيء"} />
          <Line label="المتبقي من حدّكِ" value={piecesCount(Math.max(0, product.cap_remaining))} />
          <Line label="المتاح للتمويل الآن" value={piecesCount(Math.max(0, product.fundable))} note="بحسب المخزون والحدود لحظة العرض؛ يتأكد عند المعاينة." />
          {!!product.warehouses?.length && <Line label="مبيعات محتسبة من" value={product.warehouses.join("، ")} />}
          <Line label="إصدار الشروط" value={String(product.terms_version)} />
          <TermLine text={selfExclusionLine} />
        </Animated.View>
      )}
      <View style={[rtl, { gap: space.sm }]}>
        <View style={{ flex: 1 }}>
          <Button small title="اختيار القطع" disabled={!bounds.possible} hint={bounds.possible ? "يفتح اختيار عدد القطع" : available} onPress={onPick} />
        </View>
        <Pressable testID={`invest-product-more-${index}`} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${open ? "إخفاء" : "عرض"} تفاصيل ${product.name}`}
          onPress={() => { feedback(); onToggle(); }} hitSlop={4} style={({ pressed }) => [styles.more, pressed && { backgroundColor: color.surfaceAlt }]}>
          <Txt kind="small" tone="brand">التفاصيل</Txt>
          <Animated.View style={chevron}><ChevronDown size={18} color={color.brand} strokeWidth={2} aria-hidden /></Animated.View>
        </Pressable>
      </View>
    </View>
  );
}

/** The bounds as the latest preview knows them (fresher than the gallery's row). */
const previewBounds = (preview: SelectedPreview): Bounds => {
  const min = Math.max(1, Math.floor(preview.terms.min_pieces || 1));
  const max = Math.max(0, Math.floor(Math.min(preview.cap.max - preview.cap.my_open, preview.fundable)));
  return { min, max, possible: max >= min };
};

function PieceSheet({ product, currency, write, onClose, onDone, onMoved, go }: {
  product: InvestProduct; currency: string; write: Write; onClose: () => void; onDone: (position: Position) => void; onMoved: (message: string) => void; go: (route: InvestRoute) => void;
}) {
  const { hidden } = useInvest();
  const haptic = useKitHaptics();
  const [pieces, setPieces] = useState<number | null>(() => pieceBounds(product).min);
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState<"pick" | "review">("pick");
  const [done, setDone] = useState(false);
  // Set when the sheet is closed by the flow itself (confirmed, or a lost reply): Back then closes instead of stepping back.
  const [leaving, setLeaving] = useState(false);
  const [moved, setMoved] = useState("");
  const { closer, close } = useCloseWhenFree(write.busy);
  const [seen, setSeen] = useState<SelectedPreview | null>(null);
  const bounds = seen ? previewBounds(seen) : pieceBounds(product);
  const problem = countProblem(pieces, bounds, "pieces");
  const question = pieces != null && pieces >= 1 && !problem ? `${product.product_id}:${pieces}` : null;
  const preview = usePreview(question, () => investApi.selectedPreview(product.product_id, pieces!));
  // The freshest answer keeps the bounds current (her cap and the fundable quantity can move while the sheet is open).
  const latest = preview.data ?? preview.last;
  if (latest && latest !== seen) setSeen(latest);
  const current = preview.data;
  const allowed = !!current && current.allowed;
  const amount = (n: number) => money(n, currency, hidden);

  async function confirm() {
    if (!current || !current.allowed || write.busy || done) return;
    setMoved("");
    const result = await write.send({ product: product.product_id, name: product.name, pieces: current.pieces, terms: current.terms.id, principal: current.principal });
    if (result.ok) {
      setDone(true); setLeaving(true);
      // The slide shows its done state for a beat, then the receipt takes over.
      setTimeout(() => { close(); onDone(result.result); }, 400);
      return;
    }
    if (result.outcome === "lost") { setLeaving(true); close(); return; }
    if (result.outcome === "moved") { setStep("pick"); setMoved(result.message); preview.again(); onMoved(""); return; }
    if (result.outcome === "off") { onMoved(result.message); close(); }
  }

  const reviewing = step === "review" && !!current;
  return (
    <Sheet title={reviewing ? "مراجعة المشاركة" : "اختيار القطع"} busy={write.busy} onClose={onClose} closeRef={closer}
      holdClose={() => { if (step === "review" && !leaving) { setStep("pick"); write.setError(""); return true; } return false; }}
      footer={reviewing ? (
        <>
          <SlideToConfirm testID="invest-selected-slide" thumbTestID="invest-selected-thumb" label="اسحبي للتأكيد" busyLabel="جارٍ تأكيد المشاركة…" doneLabel="تأكدت المشاركة"
            failedLabel="لم تُنفَّذ، اسحبي مرة أخرى" accessibilityLabel={`تأكيد تمويل ${piecesCount(current.pieces)} من ${product.name} بمبلغ ${money(current.principal, currency)}`}
            accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للتأكيد" busy={write.busy} done={done} disabled={!allowed && !write.busy && !done} onConfirm={confirm} onHaptic={haptic} />
          <Button variant="ghost" title="تعديل العدد" disabled={write.busy || done} onPress={() => { setStep("pick"); write.setError(""); }} />
        </>
      ) : (
        <Button title="مراجعة المشاركة" disabled={!allowed} hint={allowed ? undefined : "اختاري عدداً تسمح به المعاينة أولاً"} onPress={() => { write.setError(""); setMoved(""); setStep("review"); }} />
      )}>
      {!reviewing ? (
        <View testID="invest-selected-pick" style={{ gap: space.md }}>
          <PickHead image={product.image} name={product.name} caption={`تكلفة القطعة ${amount(current?.terms.unit_cost ?? product.unit_cost)}`} count={pieces}
            countLabel={pieces == null ? "اكتبي العدد" : piecesCount(pieces)} />
          {!!moved && <Banner tone="warning" animate={false} message={moved} />}
          <CountStepper testID="invest-pieces" label="عدد القطع" unit="قطعة" value={pieces} min={bounds.min} max={Math.max(bounds.min, bounds.max)} invalid={touched && !!problem}
            onChange={(next) => { setPieces(next); setTouched(true); setMoved(""); }} onHaptic={haptic} disabled={write.busy} />
          {/* One line is always kept for the range or the problem, so the sheet does not jump as she types. */}
          <Txt kind="caption" tone={touched && problem ? "danger" : "soft"} style={{ textAlign: "center", minHeight: 20 }} accessibilityLiveRegion="polite">
            {touched && problem ? problem : `من ${bounds.min} إلى ${Math.max(bounds.min, bounds.max)} قطعة`}
          </Txt>
          <Panel tone="soft" testID="invest-selected-preview" style={{ gap: space.sm, padding: space.md }}>
            <Txt kind="caption" tone="soft">معاينة من الخادم</Txt>
            {latest ? (
              <View style={{ gap: space.sm, opacity: current ? 1 : 0.45 }} accessibilityState={{ busy: !current }}>
                <Line testID="invest-selected-principal" label="أصل المشاركة" value={amount(latest.principal)} strong />
                <Line label="ربح القطعة الثابت" value={amount(latest.terms.unit_profit)} tone="gold" />
                <Shift testID="invest-selected-wallet" label={WALLET_NAME} before={latest.wallet.before} after={latest.wallet.after} currency={currency} hidden={hidden} tone="down" />
              </View>
            ) : preview.error ? null : <PreviewSkeleton />}
            {!!preview.error && (preview.connection
              ? <LoadProblem testID="invest-preview-problem" connection message="" onRetry={preview.again} />
              : <Banner tone="danger" message={preview.error} action={{ title: "إعادة المعاينة", onPress: preview.again }} />)}
          </Panel>
          {!!current && !current.allowed && current.shortfall > 0 && (
            <Shortfall testID="invest-selected-shortfall" shortfall={current.shortfall} currency={currency} go={go} purpose={`لتمويل ${piecesCount(current.pieces)} من «${product.name}»`} />
          )}
          {!!current && !current.allowed && !(current.shortfall > 0) && <Banner tone="warning" animate={false} message={current.reason || "لا يمكن تأكيد هذه المشاركة الآن."} />}
          {!!current && !current.allowed && current.shortfall > 0 && !!current.reason && <Txt kind="caption" tone="soft">{current.reason}</Txt>}
        </View>
      ) : (
        <View testID="invest-selected-review" style={{ gap: space.md }}>
          <PickHead image={product.image} name={product.name} caption={`الشروط: الإصدار ${current.terms.version}`} count={current.pieces} countLabel={piecesCount(current.pieces)} />
          {/* The terms come first: she reads them before the totals and before the slide is within reach. */}
          <Panel tone="soft" testID="invest-selected-terms" style={{ gap: space.sm, padding: space.md }}>
            <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>شروط تقرئينها قبل التأكيد</Txt>
            <TermLine testID="invest-selected-no-cancel" text={noCancelLine} />
            {current.exclusions.self && <TermLine text={selfExclusionLine} />}
            {!!teamLine(current.terms.team_policy, current.exclusions.applies_team) && <TermLine text={teamLine(current.terms.team_policy, current.exclusions.applies_team)} />}
            <TermLine text={allocationLine(current.allocation)} />
            <TermLine text={settlementLine} />
            {!!current.terms.warehouses?.length && <TermLine text={`تُحتسب مبيعات: ${current.terms.warehouses.join("، ")}.`} />}
          </Panel>
          <Panel style={{ gap: space.sm, padding: space.md }}>
            <Line label="أصل المشاركة" value={amount(current.principal)} strong note={`${piecesCount(current.pieces)} × ${amount(current.terms.unit_cost)}`} />
            <Shift label={WALLET_NAME} before={current.wallet.before} after={current.wallet.after} currency={currency} hidden={hidden} tone="down" />
            <Divider dashed />
            <Txt kind="caption" tone="soft">عند اكتمال بيع القطع كلها وتسويتها</Txt>
            <Line label="الربح عند الاكتمال" value={amount(current.profit_at_completion)} tone="gold" note={`${amount(current.terms.unit_profit)} عن كل قطعة`} />
            <Line label="الأصل والربح معاً" value={amount(current.total_at_completion)} note="ليس رصيداً الآن: يتحقق قطعةً قطعةً مع كل تسوية." />
            <Divider dashed />
            <Line label="قطعكِ في هذا المنتج بعدها" value={`${current.cap.after} من ${current.cap.max}`} note={`يبقى من حدّكِ ${piecesCount(Math.max(0, current.cap.max - current.cap.after))}.`} />
          </Panel>
          {!!write.error && <Banner tone="danger" message={write.error} />}
        </View>
      )}
    </Sheet>
  );
}

const useStyles = themedStyles((color, corners) => ({
  card: { backgroundColor: color.surface, borderRadius: corners.lg, borderWidth: 1, borderColor: color.line, padding: space.lg, gap: space.md },
  figures: { flexDirection: "row-reverse" as const, alignItems: "stretch" as const, backgroundColor: color.surfaceAlt, borderRadius: corners.md, paddingVertical: space.sm },
  figure: { flex: 1, minWidth: 0, paddingHorizontal: space.md, gap: 2 },
  figureRule: { width: 1, backgroundColor: color.line },
  figureValue: { fontFamily: "ArabicBold", fontSize: 17, lineHeight: 26 },
  more: { flexDirection: "row-reverse" as const, alignItems: "center" as const, gap: 4, minHeight: touch, paddingHorizontal: space.md, borderRadius: corners.md },
}));
