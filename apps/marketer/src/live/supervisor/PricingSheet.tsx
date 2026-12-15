// One full-screen window for the team's pricing, with the same gallery and product editor as the store.
// Each preview is tied to the exact plan she requested. A failed write must be reconciled by a fresh read.
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Modal, Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight, RefreshCw } from "lucide-react-native";
import { KeyboardRoom, ScreenTransition, ToastLayer, useToast, withAlpha } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { useNotify } from "../../design/Feedback";
import { Banner, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import { WEB_COLUMN } from "../../design/webColumn";
import { rpc } from "../api";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { useWebBack } from "../web/history";
import { Loading, Problem, message } from "./parts";
import { useLoad } from "./useLoad";
import { pricingService, savedBandRule, type BandRule, type PriceImpact, type PricingBook, type PricingPlan, type PricingPreference, type PricingPreview,
  type PricingRule, type PricingTemplate } from "./pricing";
import { checkGroupReview, type GroupChoice, type PinChange } from "./pricingWorkspace";
import { teamSettings, type PricingReview as GroupReview } from "./teamSettings";
import { PricingGallery } from "./PricingGallery";
import { PricingGroup, PricingGroupResult } from "./PricingGroup";
import { PricingProduct } from "./PricingProduct";
import { StrategyPicker } from "./StrategyPicker";
import { PricingReview } from "./PricingReview";
import { PricingPin, PricingSaved, PricingTools } from "./PricingTools";
import { PricingTemplates, SavePricingTemplate } from "./PricingTemplates";

const service = pricingService(rpc);
const groups = teamSettings(rpc);
type Editor =
  | { kind: "product"; id: string }
  | { kind: "strategy"; mode: "quick" | "help" | "bands"; category: string; fromTemplates?: boolean;
    initialRule?: BandRule; initialName?: string }
  | { kind: "templates"; category: string };
type Panel =
  | { kind: "template"; rule: PricingRule; category: string; name?: string }
  | { kind: "pin"; change: PinChange }
  | { kind: "group-review" | "group-saved"; review: GroupReview }
  | { kind: "review" | "saved"; plan: PricingPlan; preview: PricingPreview; template?: PricingTemplate };

type Props = { team: string; hidden: boolean; onClose: () => void; onChanged: () => void };

export function PricingSheet(props: Props) {
  return <Workspace key={props.team} {...props} />;
}

function Workspace({ team, hidden, onClose, onChanged }: Props) {
  const c = usePalette();
  const notify = useNotify();
  const toast = useToast();
  const read = useLoad(() => service.book(team), team);
  const book = read.data;
  // One read of the customers' prices per reviewed plan: the same loader while the review stays on screen.
  const impactRead = useRef<{ book: PricingBook; plan: PricingPlan; load: () => Promise<PriceImpact> }>(undefined);
  const impactOf = (on: PricingBook, plan: PricingPlan) => {
    const last = impactRead.current;
    if (last && last.book === on && last.plan === plan) return last.load;
    const load = () => service.impact(on, plan);
    impactRead.current = { book: on, plan, load };
    return load;
  };
  const [category, setCategory] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [group, setGroup] = useState<{ category: string; product?: string }>();
  const [panel, setPanel] = useState<Panel>();
  const [returning, setReturning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [reconcile, setReconcile] = useState("");
  const lock = useRef(false);
  const mounted = useRef(true);
  const galleryBack = useRef<(() => boolean) | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const key = panel?.kind ?? (group ? group.product ? "product" : "group" : editor?.kind ?? "gallery");
  const productId = group?.product ?? (editor?.kind === "product" ? editor.id : undefined);
  const product = productId ? book?.products.find(row => row.id === productId) : undefined;
  const title = key === "group" ? "تحديد منتجات بالاسم" : panel?.kind === "review" || panel?.kind === "saved" ? "تسعير المنتجات"
    : panel?.kind === "pin" ? (panel.change.locked ? "تثبيت الربح" : "فكّ التثبيت")
      : panel?.kind === "template" ? "حفظ قالب" : editor?.kind === "templates" ? "قوالب التسعير"
        : key === "product" ? "تسعير المنتج" : "تسعير المنتجات";
  const reset = () => {
    Keyboard.dismiss();
    setNotice(""); setEditor(undefined); setGroup(undefined); setPanel(undefined); setReturning(true);
  };
  const refresh = () => {
    if (lock.current || read.loading) return;
    reset(); setReconcile(""); read.reload();
  };
  const back = () => {
    if (lock.current) return;
    Keyboard.dismiss();
    if (reconcile || read.error) { onClose(); return; }
    if (panel?.kind === "saved" || panel?.kind === "group-saved") { reset(); return; }
    setNotice(""); setReturning(true);
    if (panel) setPanel(undefined);
    else if (group) setGroup(group.product ? { category: group.category } : undefined);
    else if (editor?.kind === "strategy" && editor.fromTemplates) setEditor({ kind: "templates", category });
    else if (editor) setEditor(undefined);
    else if (!galleryBack.current?.()) onClose();
  };
  useWebBack(true, back);

  const open = (next: Editor) => {
    if (lock.current || read.loading) return;
    Keyboard.dismiss();
    setReturning(false); setNotice(""); setEditor(next);
  };
  const show = (next: Panel) => {
    Keyboard.dismiss();
    setReturning(false); setNotice(""); setPanel(next);
  };
  const pin = (change: PricingPreference) => {
    if (!lock.current && !read.loading && (change.kind === "category" || change.kind === "product")) show({ kind: "pin", change });
  };
  const editBands = (template?: PricingTemplate) => {
    if (!book || lock.current || read.loading) return;
    if (template && (template.rule.kind !== "bands" || (template.category !== null && !template.category?.trim())
      || (category && category !== template.category))) return;
    const initialRule = template?.rule.kind === "bands" ? savedBandRule(template.rule, book) : undefined;
    setPanel(undefined);
    open({ kind: "strategy", mode: "bands", category: template ? template.category ?? "" : category,
      fromTemplates: true, initialRule, initialName: template?.name });
  };

  const run = async (writing: boolean, work: (page: string) => Promise<void>, refreshGroup = false) => {
    if (lock.current || !read.page || read.loading || read.error || reconcile) return;
    lock.current = true;
    Keyboard.dismiss();
    setBusy(true); setNotice("");
    try {
      await work(read.page);
    } catch (problem) {
      if (!mounted.current) return;
      notify(false);
      if (refreshGroup) {
        // A stale group or an uncertain legacy write must never be resubmitted.
        // Drop its selection and re-read the current team, including its pins.
        reset(); read.reload();
        const detail = hidden ? "تعذّر تأكيد الأسعار." : message(problem);
        setNotice(detail + (writing ? " راجعي أسعار المجموعة قبل أي تعديل آخر." : " اختاري المجموعة من القائمة المحدّثة."));
        if (writing) onChanged();
      } else if (writing) {
        // Do not retry a write that may already have reached the server. Her next action starts
        // from the newest team book and has to be reviewed again.
        setReconcile(message(problem) + " حدّثي أسعار الفريق للتأكّد من نتيجة الحفظ.");
        onChanged();
      } else setNotice(message(problem));
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const reviewGroup = (choice: GroupChoice) => {
    if (!book || !group || lock.current || read.loading) return;
    if (choice.kind === "product") {
      Keyboard.dismiss(); setReturning(false); setGroup({ ...group, product: choice.id }); return;
    }
    void run(false, async () => {
      const result = await groups.review(team, choice.selection);
      const checked = checkGroupReview(book, choice, result);
      if (mounted.current) show({ kind: "group-review", review: checked });
    }, true);
  };
  const applyGroup = () => {
    if (panel?.kind !== "group-review") return;
    void run(true, async page => {
      await groups.apply(panel.review);
      if (!mounted.current) return;
      const next = await service.book(team);
      if (!mounted.current) return;
      read.append(page, () => next);
      setGroup(undefined); setEditor(undefined); show({ ...panel, kind: "group-saved" });
      notify(true); onChanged();
    }, true);
  };

  const review = (plan: PricingPlan, template?: PricingTemplate) => {
    if (!book) return;
    void run(false, async () => {
      const preview = await service.preview(book, plan);
      if (mounted.current) show({ kind: "review", plan, preview, template });
    });
  };
  const apply = () => {
    if (panel?.kind !== "review") return;
    void run(true, async page => {
      const next = await service.apply(panel.preview, panel.plan);
      if (!mounted.current) return;
      read.append(page, () => next);
      setGroup(undefined); setEditor(undefined);
      show({ ...panel, kind: "saved" });
      notify(true);
      onChanged();
    });
  };
  const preference = (change: PricingPreference) => {
    if (!book) return;
    void run(true, async page => {
      const next = await service.preference(book, change);
      if (!mounted.current) return;
      read.append(page, () => next);
      setPanel(undefined); setReturning(true);
      if (change.kind === "save" && editor?.kind === "strategy" && editor.fromTemplates) {
        setEditor({ kind: "templates", category });
      }
      notify(true);
      toast.show({ meaning: "done", title: change.kind === "save" ? "حُفظ القالب" : change.kind === "delete"
        ? "حُذف القالب" : change.locked ? "ثُبّت الربح" : "فُكّ التثبيت",
        message: "locked" in change && !change.locked ? "راجعي الأسعار المحدّثة في المعرض." : "بقيت الأسعار كما هي." });
      onChanged();
    });
  };

  const problem = reconcile || read.error;
  const gallery = !!book && !problem && !editor && !group && !panel;
  const navigation = (refreshing: boolean, dark: boolean) => {
    const Icon = refreshing ? RefreshCw : ChevronRight;
    const ink = dark ? c.onHero : c.brand;
    const disabled = busy || (refreshing && read.loading);
    return (
      <ActionPressable testID={refreshing ? "prices-refresh" : "prices-back"} accessibilityRole="button"
        accessibilityLabel={refreshing ? "تحديث أسعار الفريق" : "رجوع"} accessibilityState={{ disabled, busy: refreshing && read.loading }}
        disabled={disabled} onPress={refreshing ? refresh : back}
        style={({ pressed }) => [styles.icon, { backgroundColor: dark ? withAlpha(ink, pressed ? 0.25 : 0.12) : pressed ? c.brandSoft : c.surfaceAlt }]}>
        {refreshing && read.loading ? <ActivityIndicator size="small" color={ink} /> : <Icon size={refreshing ? 20 : 24} color={ink} aria-hidden />}
      </ActionPressable>
    );
  };

  return (
    <Modal visible animationType="none" onRequestClose={back} aria-label="تسعير المنتجات">
      <GestureHandlerRootView style={[styles.fill, { backgroundColor: c.ivory }]}>
        <SafeAreaView style={[styles.fill, Platform.OS === "web" && styles.column]} accessibilityViewIsModal onAccessibilityEscape={back} testID="prices-workspace">
          <KeyboardRoom reveal style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : "height"}>
            {!gallery && <View style={styles.head}>
              {navigation(false, false)}
              <View style={styles.fill}>
                <Txt kind="heading" accessibilityRole="header">{title}</Txt>
                {!!book && <Txt kind="small" tone="soft" numberOfLines={1}>{maskAmounts(book.team, hidden)}</Txt>}
              </View>
              {!panel && navigation(true, false)}
            </View>}
            {!!notice && <View style={styles.warning}>
              <Banner tone="warning" message={maskAmounts(notice, hidden)} action={{ title: "تحديث الأسعار", onPress: refresh }} announce />
            </View>}
            {problem ? <Problem message={maskAmounts(problem, hidden)} retry={refresh} />
              : !book ? <Loading label="جارٍ تحميل أسعار الفريق" count={5} /> :
                <ScreenTransition kind={returning ? "back" : key === "gallery" ? "riseIn" : key === "saved" ? "expand" : "slideIn"}
                  transitionKey={key}>
                  {/* The exact gallery stays mounted, including its search, category and scroll position. */}
                  <View style={gallery ? styles.fill : styles.off}>
                    <PricingGallery book={book} category={category} setCategory={setCategory} hidden={hidden} here={gallery}
                      galleryBack={galleryBack} back={navigation(false, true)} refresh={navigation(true, true)} onRefresh={refresh}
                      onProduct={row => open({ kind: "product", id: row.id })}
                      actions={<PricingTools book={book} category={category} busy={busy || read.loading} onPin={pin}
                        onStart={mode => open({ kind: "strategy", category, mode })}
                        onTemplates={() => open({ kind: "templates", category })} />} />
                  </View>
                  {editor && editor.kind !== "product" && <View style={panel || group ? styles.off : styles.fill}>
                    {editor.kind === "strategy" && <StrategyPicker book={book} category={editor.category} mode={editor.mode} hidden={hidden} busy={busy}
                      initialRule={editor.initialRule} onReview={review}
                      onSelectProducts={() => {
                        if (lock.current || read.loading) return;
                        Keyboard.dismiss(); setReturning(false); setNotice(""); setGroup({ category: editor.category });
                      }}
                      onTemplate={rule => show({ kind: "template", category: editor.category, name: editor.initialName, rule })} />}
                    {editor.kind === "templates" && <PricingTemplates book={book} category={editor.category} hidden={hidden} busy={busy}
                      onEdit={editBands} onReview={review} onChange={preference} onBack={back} />}
                  </View>}
                  {group && <View style={panel || group.product ? styles.off : styles.fill}>
                    <PricingGroup key={book.revision} book={book} gallery={group.category} hidden={hidden} busy={busy} onNext={reviewGroup} />
                  </View>}
                  {productId && <View style={panel ? styles.off : styles.fill}>
                    {product ? <PricingProduct key={product.id + book.revision} book={book} row={product} hidden={hidden} busy={busy}
                      onReview={review} onPin={pin} /> : <Problem message="لم يعد المنتج متاحاً في هذا الفريق." retry={refresh} />}
                  </View>}
                  {(panel?.kind === "group-review" || panel?.kind === "group-saved") &&
                    <PricingGroupResult review={panel.review} saved={panel.kind === "group-saved"} hidden={hidden}
                      busy={busy} onConfirm={applyGroup} onBack={back} />}
                  {panel?.kind === "template" && <SavePricingTemplate book={book} category={panel.category} rule={panel.rule}
                    initialName={panel.name} hidden={hidden} busy={busy} onChange={preference} onBack={back} />}
                  {panel?.kind === "pin" && <PricingPin book={book} change={panel.change} hidden={hidden} busy={busy}
                    onConfirm={preference} onBack={back} />}
                  {panel?.kind === "review" && <PricingReview book={book} plan={panel.plan} preview={panel.preview} hidden={hidden} impact={impactOf(book, panel.plan)}
                    busy={busy} onConfirm={apply} onBack={panel.template?.rule.kind === "bands" ? () => editBands(panel.template) : back} />}
                  {panel?.kind === "saved" && <PricingSaved book={book} plan={panel.plan} preview={panel.preview} hidden={hidden} onDone={reset} />}
                </ScreenTransition>}
          </KeyboardRoom>
        </SafeAreaView>
        <ToastLayer />
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" },
  off: { display: "none" },
  icon: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  head: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  warning: { paddingHorizontal: space.lg, paddingBottom: space.sm },
});
