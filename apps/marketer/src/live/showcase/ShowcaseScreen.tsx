import { parkedGallery, parkedProps } from "../storefront/galleryVisibility";
// «معرض الزبائن» (docs/customer-app-plan.ar.md §5.2.1): her store drawn with the products gallery itself (owner, 15 December
// 2026: «مثل معرض المنتجات … ومطوّر عليه»): the brand bar with its search, her cover in the banner's place, the category
// circles in her order, her picks and collections as rails above the automatic ones, the grid of shop cards at her
// customers' prices, «عرض الكل» with its sort and filters, and the categories' directory. «كما يراه الزبون» shows only what a
// customer will see once she publishes; «تحرير» shows every product with what to do on its card, a filter, her sections'
// and categories' order, a new collection and a category priced at once. The draft saves itself (latest wins, one save at
// a time); nothing reaches a customer before «نشر».
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePriceRules, usePriceCheck } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
import { Keyboard, Platform, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing, FadeIn, FadeInDown, FadeInUp, FadeOut, FadeOutDown, ReduceMotion, useAnimatedStyle, withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  BadgePercent, ChevronRight, Eye, EyeOff, FolderPlus, LayoutList, Link2, ListOrdered, Pause, Pencil, Pin, PinOff, Play, Heart, QrCode as QrIcon, Share2, Store, Tags,
} from "lucide-react-native";
import { SortableList } from "@naturecare/ui/src/SortableList";
import { moveItem } from "@naturecare/ui/src/sortable";
import { CopyCode, GradientFill, MeaningBadge, Segmented, SkeletonList, useReduceMotion, useToast } from "@naturecare/ui";
import { ShowcaseCover, ShowcaseRoutine } from "@naturecare/ui/src/Showcase";
import {
  COVER_KEYS, IDENTITY_TITLES, PINS_TITLE, SECTION_TITLES, SHOWCASE_COVERS, SHOWCASE_FILTERS, SHOWCASE_LIMITS,
  collectionId, lineBadge, offerTitle, offersOf, orderedCategories, pinsOf, productLink, productsCount, routinesOf, stepsCount,
  setPinNote, storeStatus, summaryLines, toggleHidden, togglePick, togglePin, validHour, withDraftStatus,
  type ShowcaseCollection, type ShowcaseCover as ShowcaseCoverKey, type ShowcaseDraft, type ShowcaseFilter, type ShowcaseIdentity, type ShowcaseLine,
  type ShowcaseState,
} from "@naturecare/ui/src/showcase";
import { Banner, Button, Chip, Empty, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { continuous, radius, shadow, space, touch } from "../../design/tokens";
import { columnWidth } from "../../design/webColumn";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import type { Catalog, Item, Product } from "../model";
import { CatalogScreen } from "../screens/Catalog";
import { CategoriesScreen, type CategoryLayout } from "../screens/Categories";
import { ProductsBand, ProductsHome, type HomeScope } from "../screens/ProductsHome";
import { defaultDisplay } from "../storefront/catalogue";
import { cardImage, homeLayout, searchScope, type HomeRail } from "../storefront/productsHome";
import { cardOf, familyOptions, optionDoc } from "../storefront/options";
import { purchasePreview } from "../storefront/pricing";
import { ProfitInput } from "../storefront/ProfitInput";
import { IconButton, Sheet, rtlRow } from "../storefront/controls";
import { RegionProblem } from "../storefront/LoadingTemplates";
import { LeavePrompt } from "../storefront/DraftSheet";
import { Gallery } from "../storefront/Gallery";
import { RtlRail } from "../storefront/RtlRail";
import { shareText, textShareNotice } from "../share/shareText";
import { openShowcase, publishShowcase, saveShowcase, setShowcaseStatus } from "./api";
import { OffersSheet } from "./ShowcaseOffers";
import { RoutineSheet } from "./ShowcaseRoutines";
import { PhotoField, useShowcasePhoto } from "./ShowcasePhotos";
import { ShowcaseShare } from "./ShowcaseShare";
import { bulkProfits, lineFor, showcaseGallery, type BulkRule, type ShowcaseMode } from "./showcaseGalleryModel";

type Open =
  | { k: "product"; id: string }
  | { k: "identity" }
  | { k: "collection"; id?: string }
  | { k: "routine"; id?: string }
  | { k: "arrange" }
  | { k: "bulk" }
  | { k: "offers" }
  | { k: "share" }
  | { k: "review" };

const noCart: Item[] = [];
const noProfits: Record<string, number> = {};
const noFlight = () => {};
const problemText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const enter = (delay = 0) => FadeInDown.duration(260).delay(delay).reduceMotion(ReduceMotion.System);
// Emil's strong ease-out, as the kit's motion.ts curve for arrivals (the arrange sheet's rows move in SortableList).
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
// The publish bar lives at the bottom edge: it rises into place from below and sinks back, never drops in from above or
// bounces (it comes and goes with every first edit and every publish, so it stays quiet).
const barIn = FadeInUp.duration(240).easing(easeOut).reduceMotion(ReduceMotion.System);
const barOut = FadeOutDown.duration(180).reduceMotion(ReduceMotion.System);
/** A price and its currency never part across lines («32,000» on one line, «ل.س» on the next). */
const keepTogether = (text: string) => text.replace(/ /g, "\u00A0");

/** One notice at a time: a new one replaces the last, so a run of saves never stacks cards over an open sheet's title. */
function useOneToast() {
  const toast = useToast();
  const last = useRef(0);
  return useMemo(() => ({
    show: (input: Parameters<typeof toast.show>[0]) => { if (last.current) toast.dismiss(last.current); last.current = toast.show(input); },
  }), [toast]);
}

/** A supervisor reading a member's showcase (20261216050000): her store as her customers see it, with nothing to change. */
export type ShowcaseViewer = { name: string; load: () => Promise<ShowcaseState> };

export function ShowcaseScreen({ catalog, profits, saveProfit, hideAmounts, offline, onBack, registerBack, viewer }: {
  catalog: Catalog;
  profits: Record<string, number>;
  /** Shell's own save: the server first, then the profits every screen prices with. */
  saveProfit: (product: string, amount: number | null) => Promise<void>;
  hideAmounts: boolean;
  offline?: boolean;
  /** Back to the screen she came from (the gallery draws its own bar, with Back at its right). */
  onBack: () => void;
  /** The system's Back steps back inside the gallery first: the list, the filters, the search, then the category. */
  registerBack: (handler: (() => boolean) | null) => void;
  /** Read-only: a supervisor sees the member's showcase as her customers do; no edit mode, no publishing, no sharing. */
  viewer?: ShowcaseViewer;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const toast = useOneToast();
  const notify = useNotify();
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const textScale = useTextScale();
  const short = height < 700;
  const layout = homeLayout(columnWidth(width, Platform.OS), height, fontScale);
  const [state, setState] = useState<ShowcaseState | null>(null);
  const [failure, setFailure] = useState("");
  const [mode, setMode] = useState<ShowcaseMode>("customer");
  const [filter, setFilter] = useState<ShowcaseFilter>("all");
  const [open, setOpen] = useState<Open | null>(null);
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  // The gallery's own places: the search, the category, the full list and the directory, kept while a sheet is open.
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [all, setAll] = useState<(HomeScope & { visit: number }) | null>(null);
  const [directory, setDirectory] = useState(false);
  const [categoryLayout, setCategoryLayout] = useState<CategoryLayout>("grid");
  const [display, setDisplay] = useState(defaultDisplay);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const closeFilters = useRef<(() => void) | null>(null);
  const home = !all && !directory;

  // The draft saves itself: the newest draft wins, one save at a time, each on the revision the last one returned.
  const revision = useRef(0);
  const latest = useRef<ShowcaseDraft | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const accept = useCallback((fresh: ShowcaseState) => {
    revision.current = fresh.draft_revision;
    if (mounted.current) setState(fresh);
  }, []);

  const load = useCallback(async () => {
    try {
      accept(await (viewer ? viewer.load() : openShowcase()));
    } catch (error) {
      if (mounted.current) setFailure(problemText(error, viewer ? "تعذّر فتح معرضها. تحقّقي من الاتصال وأعيدي المحاولة."
        : "تعذّر فتح معرضكِ. تحقّقي من الاتصال وأعيدي المحاولة."));
    }
  }, [accept, viewer]);
  useEffect(() => { void load(); }, [load]);

  const commit = useCallback((next: ShowcaseDraft) => {
    if (viewer) return;
    latest.current = next;
    setState((s) => (s ? { ...s, draft: next } : s));
    setSaving(true);
    queue.current = queue.current.then(async () => {
      if (latest.current !== next) return;
      try {
        const fresh = await saveShowcase(next, revision.current);
        revision.current = fresh.draft_revision;
        if (!mounted.current) return;
        // A newer draft is on its way: keep what she sees, take the server's prices and counts.
        setState(latest.current === next ? fresh : { ...fresh, draft: latest.current ?? fresh.draft });
      } catch (error) {
        if (!mounted.current) return;
        notify(false);
        toast.show({ meaning: "problem", title: "لم يُحفظ التعديل", message: problemText(error, "أعيدي المحاولة.") });
        latest.current = null;
        await load();
      } finally {
        if (mounted.current && (latest.current === next || latest.current === null)) setSaving(false);
      }
    });
  }, [load, notify, toast, viewer]);
  const settled = () => queue.current;

  const lines = useMemo(() => (state ? withDraftStatus(state.products, state.draft) : []), [state]);
  const name = useCallback((id: string) => cardOf(catalog, id)?.name ?? "منتج", [catalog]);
  const view = useMemo(() => (state ? showcaseGallery(catalog, lines, state.draft, mode, filter, hideAmounts,
    { checks: state.offer_checks ?? [], company: state.company_offers ?? [], name }) : null), [catalog, lines, state, mode, filter, hideAmounts, name]);
  const pricing = useCallback((product: Product) => view!.tiles.get(product.id)!, [view]);
  const openProduct = useCallback((product: Product) => {
    const line = view && lineFor(view.lines, product);
    if (line) { Keyboard.dismiss(); setOpen({ k: "product", id: line.id }); }
  }, [view]);
  const draft = state?.draft;
  const pick = useCallback((id: string) => {
    if (!draft || !view) return;
    const line = lineFor(view.lines, cardOf(catalog, id) ?? ({ id } as Product));
    const result = togglePick(draft, line?.id ?? id);
    if (result.refused) { notify(false); toast.show({ meaning: "attention", title: "اكتملت «مختاراتي»", message: result.refused }); return; }
    commit(result.draft);
  }, [draft, view, catalog, commit, notify, toast]);
  const picked = useMemo(() => {
    if (!draft) return [];
    const chosen = new Set(draft.picks);
    return catalog.products.filter((p) => chosen.has(p.id) || (p.family && chosen.has(p.family.id))).map((p) => p.id);
  }, [draft, catalog]);

  const openDirectory = useCallback(() => { Keyboard.dismiss(); setDirectory(true); }, []);
  const openAll = useCallback((scope: HomeScope) => {
    Keyboard.dismiss();
    setDirectory(false);
    setCategory(scope.category);
    setAll((previous) => ({ ...scope, visit: (previous?.visit ?? 0) + 1 }));
  }, []);
  const switchMode = useCallback((next: ShowcaseMode, nextFilter: ShowcaseFilter = "all") => {
    setMode(next); setFilter(nextFilter); setAll(null); setDirectory(false); setCategory(""); setQuery("");
  }, []);

  const back = useRef<() => boolean>(() => false);
  useEffect(() => {
    back.current = () => {
      Keyboard.dismiss();
      if (directory) setDirectory(false);
      else if (closeFilters.current) closeFilters.current();
      else if (all) setAll(null);
      else if (query) setQuery("");
      else if (category) setCategory("");
      else return false;
      return true;
    };
  });
  useEffect(() => { registerBack(() => back.current()); return () => registerBack(null); }, [registerBack]);
  // Her bar's Back steps back inside the gallery as the system's does, then leaves.
  const leave = useCallback(() => { if (!back.current()) onBack(); }, [onBack]);

  const store = state?.store;
  const published = !!store && store.published_revision > 0;
  const coverPhoto = useShowcasePhoto(draft?.identity.cover_photo);
  const ownPhoto = useShowcasePhoto(draft?.identity.photo);

  const heading = (
    <View accessible accessibilityRole="header" accessibilityLabel={`معرض الزبائن، ${draft?.identity.display_name ?? ""}`}
      style={[rtlRow, styles.heading]}>
      <View style={{ flexShrink: 1, alignItems: "center" }}>
        <Txt kind="heading" tone="onHero" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{draft?.identity.display_name || "معرض الزبائن"}</Txt>
        <Txt kind="caption" numberOfLines={1} style={{ color: colors.heroMuted }}>{viewer ? `معرض ${viewer.name} · كما يراه زبائنها`
          : mode === "edit" ? "تحرير المعرض" : "كما يراه الزبون"}</Txt>
      </View>
    </View>
  );
  const band = (
    <ProductsBand options={<IconButton icon={ChevronRight} dark label="رجوع" onPress={leave} />}
      cart={viewer ? <View style={{ width: touch }} /> : <IconButton icon={Share2} dark label={published ? "بطاقة المعرض للمشاركة" : "شاركي معرضكِ بعد أول نشر"} disabled={!published}
        onPress={() => { Keyboard.dismiss(); setOpen({ k: "share" }); }} />}
      heading={heading} hideSearch={!home || !state} inputRef={inputRef} query={query} setQuery={setQuery} gutter={layout.gutter}
      placeholder={view ? searchScope(view.home, category).placeholder : "ابحثي عن منتج"} />
  );

  if (!state || !view || !draft || !store) {
    return (
      <View style={styles.flex}>
        {band}
        <View style={styles.page}>
          {failure
            ? <RegionProblem title="تعذّر فتح معرض الزبائن" message={failure} retry={() => { setFailure(""); void load(); }} testID="showcase-problem" />
            : <View accessibilityLabel={viewer ? "يُحمَّل معرضها" : "يُحمَّل معرضكِ"} style={{ gap: space.lg }}>
                <View style={[styles.skeletonCover, { backgroundColor: colors.surfaceAlt }]} />
                <SkeletonList count={3} />
              </View>}
        </View>
      </View>
    );
  }

  const editing = mode === "edit";
  const waiting = state.counts.no_profit + state.counts.over_ceiling + state.counts.partial;
  const changes = state.changes.count;
  const toggleStatus = async () => {
    try {
      accept(await setShowcaseStatus(store.status === "paused" ? "active" : "paused"));
      notify(true);
      toast.show({ meaning: "done", title: store.status === "paused" ? "عاد معرضكِ للزبائن" : "أُوقف معرضكِ مؤقتاً",
        message: store.status === "paused" ? undefined : "يرى زبائنكِ أن المعرض متوقف، ولا تُستقبل طلبات منه." });
    } catch (error) {
      notify(false);
      toast.show({ meaning: "problem", title: "لم تتغيّر حالة المعرض", message: problemText(error, "أعيدي المحاولة.") });
    }
  };
  // A real clipboard copies and says so (the kit's check and «تم النسخ»); without one the action is «مشاركة» and never
  // claims a copy, and the code stays selectable for a long press (the phones have no clipboard module in this app).
  const clipboard = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  const copyCode = async (value: string) => {
    if (clipboard) { await clipboard.writeText(value); notify(true); return true; }
    const result = await shareText(value, "رمز معرضي");
    const notice = textShareNotice(result);
    if (notice) toast.show({ meaning: result === "failed" ? "problem" : "info", title: notice });
    return result !== "failed";
  };

  // Her cover in the banner's place: her name, line and welcome, with her code and the store's state under it.
  const hero = (
    <View style={[styles.hero, { paddingHorizontal: layout.gutter }]}>
      <ShowcaseCover testID="showcase-cover" name={draft.identity.display_name} bio={draft.identity.bio} welcome={draft.identity.welcome}
        cover={draft.identity.cover} status={storeStatus(store)} photo={coverPhoto} avatar={ownPhoto}>
        {editing && <View style={[rtlRow, styles.coverActions]}>
          <Button small variant="secondary" title="تعديل الهوية" icon={Pencil} onPress={() => setOpen({ k: "identity" })} testID="showcase-identity" />
          {published && <Button small variant="secondary" title="بطاقة QR" icon={QrIcon} onPress={() => setOpen({ k: "share" })} testID="showcase-share-card-open" />}
        </View>}
      </ShowcaseCover>
      {/* Her code (the customer types it when no link reached her) in the kit's code field: selectable, copied with its
          check, or shared where there is no clipboard; the store's pause sits under it once there is a store to pause. */}
      {!viewer && <View style={styles.codeBlock} testID="showcase-code">
        <CopyCode label="رمز المعرض" code={store.code} mode={clipboard ? "copy" : "share"} onCopy={copyCode} testID="showcase-code-field"
          hint={published ? (clipboard ? undefined : "اضغطي مطوّلاً على الرمز لنسخه.") : "يعمل بعد أول نشر."} />
        {published && (
          <View style={[rtlRow, styles.statusRow]}>
            <Button small variant="ghost" title={store.status === "paused" ? "استئناف" : "إيقاف مؤقت"} icon={store.status === "paused" ? Play : Pause}
              onPress={() => void toggleStatus()} testID="showcase-status" />
          </View>
        )}
      </View>}
    </View>
  );

  // Under the circles: the two ways of seeing the store, what still waits for a profit, and in «تحرير» her tools.
  // Read-only, the tools give way to what the supervisor needs to know: what her customers cannot see yet, and why.
  const viewerNotes = viewer && (
    <View style={[styles.tools, { paddingHorizontal: layout.gutter }]} testID="showcase-viewer-notes">
      {!published && <Banner tone="warning" message="مسودة لم تُنشر بعد؛ لا يراها زبائنها. هذا ما سيرونه حين تنشرها." />}
      {waiting > 0 && <Banner tone="warning" message={`${productsCount(waiting)} في مسودتها بلا ربح صالح لا ${waiting === 1 ? "يراه" : "يراها"} زبائنها.`} />}
      {published && changes > 0 && <Banner tone="info" message={changes === 1 ? "في مسودتها تغيير واحد لم يُنشر بعد." : `في مسودتها ${changes} تغييرات لم تُنشر بعد.`} />}
      <Txt kind="caption" tone="soft">للعرض فقط: تعدّل {viewer.name} معرضها من تطبيقها.</Txt>
    </View>
  );
  const actions = viewerNotes || (
    <View style={[styles.tools, { paddingHorizontal: layout.gutter }]}>
      <Segmented label="طريقة عرض المعرض" value={mode} onChange={(m) => switchMode(m)} testID="showcase-mode"
        options={[{ key: "customer", label: "كما يراه الزبون" }, { key: "edit", label: "تحرير" }]} />
      {waiting > 0 && (
        <Animated.View entering={enter()} exiting={FadeOut.duration(160).reduceMotion(ReduceMotion.System)}>
          <Banner tone="warning" message={`${productsCount(waiting)} بلا ربح صالح لا ${waiting === 1 ? "يراه" : "يراها"} زبائنكِ. أضيفي ربحاً لنشرها.`}
            action={editing && filter === "unpublished" ? undefined : { title: "عرضها", onPress: () => switchMode("edit", "unpublished") }} />
        </Animated.View>
      )}
      {editing && (
        <Animated.View key="tools" entering={FadeIn.duration(200).reduceMotion(ReduceMotion.System)} style={{ gap: space.sm }}>
          {/* Two rows that scroll sideways (right to left) instead of wrapping: the cards stay near the top of the screen. */}
          <RtlRail fade={colors.ivory} accessibilityLabel="تصفية المنتجات" contentContainerStyle={[styles.strip, { paddingHorizontal: layout.gutter }]}
            style={{ marginHorizontal: -layout.gutter }}>
            {SHOWCASE_FILTERS.map((f) => (
              <Chip key={f.key} radio title={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} testID={`showcase-filter-${f.key}`} />
            ))}
          </RtlRail>
          <RtlRail fade={colors.ivory} accessibilityLabel="أدوات المعرض" contentContainerStyle={[styles.strip, { paddingHorizontal: layout.gutter }]}
            style={{ marginHorizontal: -layout.gutter }}>
            <Button small variant="secondary" title="تسعير جماعي" icon={Tags} onPress={() => setOpen({ k: "bulk" })} disabled={offline}
              hint={offline ? "يلزم اتصال لحفظ الأرباح" : undefined} testID="showcase-bulk" />
            <Button small variant="secondary" title={offersOf(draft).length ? `عروضي · ${offersOf(draft).length}` : "عروضي"} icon={BadgePercent}
              onPress={() => setOpen({ k: "offers" })} testID="showcase-offers" />
            <Button small variant="secondary" title="الترتيب" icon={LayoutList} onPress={() => setOpen({ k: "arrange" })} testID="showcase-arrange" />
            <Button small variant="secondary" title="مجموعة جديدة" icon={FolderPlus} disabled={draft.collections.length >= SHOWCASE_LIMITS.collections}
              hint={draft.collections.length >= SHOWCASE_LIMITS.collections ? `${SHOWCASE_LIMITS.collections} مجموعات على الأكثر` : undefined}
              onPress={() => setOpen({ k: "collection" })} testID="showcase-new-collection" />
            {draft.collections.map((c) => (
              <Button key={c.id} small variant="ghost" icon={Pencil} title={`${c.name} · ${c.product_ids.length}`} hint="تعديل المجموعة"
                onPress={() => setOpen({ k: "collection", id: c.id })} testID={`showcase-collection-${c.id}`} />
            ))}
            <Button small variant="secondary" title="روتين جديد" icon={ListOrdered} disabled={routinesOf(draft).length >= SHOWCASE_LIMITS.routines}
              hint={routinesOf(draft).length >= SHOWCASE_LIMITS.routines ? "ثلاثة روتينات على الأكثر" : undefined}
              onPress={() => setOpen({ k: "routine" })} testID="showcase-new-routine" />
            {routinesOf(draft).map((r) => (
              <Button key={r.id} small variant="ghost" icon={Pencil} title={`${r.name} · ${stepsCount(r.steps.length)}`} hint="تعديل الروتين"
                onPress={() => setOpen({ k: "routine", id: r.id })} testID={`showcase-routine-edit-${r.id}`} />
            ))}
          </RtlRail>
        </Animated.View>
      )}
    </View>
  );

  // «روتيني»: each routine in her order among the rails, as numbered steps with their prices and the button that adds it
  // whole. Here it is a preview: the button says what it does for her customer instead of filling a cart.
  const money = (n: number) => (hideAmounts ? "••••" : keepTogether(formatMoney(n)));
  const routineBlock = (rail: HomeRail) => {
    const routine = view.routines.get(rail.id ?? "");
    if (!routine) return null;
    const { total, was, saving } = routine.totals;
    return (
      <View style={{ paddingHorizontal: layout.gutter, paddingBottom: space.lg }}>
        <ShowcaseRoutine testID={`showcase-routine-${routine.routine.id}`} title={routine.routine.name} count={stepsCount(routine.steps.length)}
          note={routine.routine.note || undefined}
          steps={routine.steps.map((step, at) => ({
            key: step.product.id, label: step.label, name: step.product.name, image: cardImage(step.product),
            price: step.price == null ? null : money(step.price), was: step.was != null && !hideAmounts ? money(step.was) : null,
            dimmed: !step.visible, note: step.visible ? undefined : "لا يراه زبائنكِ؛ لا يظهر في الروتين",
            onPress: () => openProduct(step.product), hint: "يفتح المنتج", testID: `showcase-routine-${routine.routine.id}-step-${at + 1}`,
          }))}
          total={total > 0 ? money(total) : null} was={saving > 0 && !hideAmounts ? money(was) : null}
          saving={saving > 0 && !hideAmounts ? `توفّرين ${keepTogether(formatMoney(saving))}` : null}
          add={editing ? undefined : { label: "أضيفي الروتين كاملاً", hint: "يضيف كل خطوات الروتين إلى السلة في تطبيق الزبون",
            testID: `showcase-routine-${routine.routine.id}-add`,
            onPress: () => toast.show({ meaning: "info", title: "يضيف الزبون الروتين كاملاً بضغطة",
              message: `${stepsCount(routine.steps.length)} إلى سلته في تطبيق الزبون. هذه معاينة لما يراه.` }) }}
          edit={editing ? <Button small variant="ghost" icon={Pencil} title="تعديل" hint={`تعديل ${routine.routine.name}`}
            onPress={() => setOpen({ k: "routine", id: routine.routine.id })} testID={`showcase-routine-${routine.routine.id}-edit`} /> : undefined} />
      </View>
    );
  };

  const common = { cart: noCart, favorites: picked, toggleFavorite: pick, open: openProduct, quickAdd: openProduct, profits: noProfits,
    category, setCategory, hideAmounts, priceDisplay: "piece" as const, pricing, onRetry: () => void load() };
  const empty = !view.home.products.length;
  return (
    <View style={styles.flex} testID="showcase-gallery">
      {band}
      {empty ? (
        <View style={[styles.page, { paddingHorizontal: layout.gutter }]}>
          {actions}
          {!catalog.products.length ? (
            <Empty title="لا منتجات في الكتالوج بعد" body="تظهر هنا منتجات NatureCare متى نشرتها الإدارة." icon={<Store size={26} color={colors.brand} />} />
          ) : editing ? (
            <Empty title="لا منتجات بهذه الحالة" body="جرّبي تصفية أخرى." action={{ title: "عرض الكل", onPress: () => setFilter("all") }} />
          ) : viewer ? (
            <Empty title="لا يرى زبائنها أي منتج بعد" body={`حين تضيف ${viewer.name} ربحاً لمنتجاتها وتنشر معرضها تظهر هنا.`} icon={<Store size={26} color={colors.brand} />} />
          ) : (
            <Empty title="لا يرى زبائنكِ أي منتج بعد" body="أضيفي ربحاً لمنتجاتكِ ثم انشري معرضكِ." icon={<Store size={26} color={colors.brand} />}
              action={{ title: "ابدئي التسعير", onPress: () => switchMode("edit", "unpublished") }} />
          )}
        </View>
      ) : <>
        <View {...(!home && parkedProps)} style={home ? { flex: 1 } : parkedGallery}>
          <ProductsHome key={mode} {...common} catalog={view.home} here={home && !open} query={query} setQuery={setQuery} loading={false}
            openAll={openAll} openBanner={() => {}} frame={noFlight} hero={hero} actions={actions}
            ownRails={view.rails} ownBlock={routineBlock} allTitle={editing ? "كل المنتجات" : "كل منتجاتي"} />
        </View>
        {all && <View {...(directory && parkedProps)} style={!directory ? { flex: 1 } : parkedGallery}>
          <CatalogScreen key={`${mode}:${all.visit}`} {...common} catalog={view.list} here={!directory && !open} initialCollection={all.collection}
            initialQuery={all.query} initialSort={all.sort} offersOnly={all.offersOnly} display={display} setDisplay={setDisplay}
            openCategories={openDirectory} closeFilters={closeFilters} />
        </View>}
        {directory && <CategoriesScreen catalog={view.home} layout={categoryLayout} setLayout={setCategoryLayout} retry={() => void load()}
          browse={(id) => {
            setQuery("");
            if (!id) return openAll({ category: "" });
            Keyboard.dismiss();
            setDirectory(false);
            setCategory(id);
            setAll(null);
          }} />}
      </>}

      {changes > 0 && !viewer && (
        <Animated.View entering={barIn} exiting={barOut}
          style={[styles.publishBar, { paddingBottom: space.md + insets.bottom, backgroundColor: colors.surface, borderColor: colors.line }]}>
          {/* The button keeps its row beside the words while both fit, and takes the full width under them when they do not
              (a small phone, larger text). A short window (landscape) keeps the count alone. */}
          <View style={[rtlRow, styles.publishRow]}>
            <View style={styles.publishText}>
              <Txt kind="body" style={{ fontWeight: "700" }}>{changes === 1 ? "تغيير واحد لم يُنشر" : `${changes} تغييرات لم تُنشر`}</Txt>
              {(saving || !short) && <Txt kind="small" tone="soft">{saving ? "يُحفظ التعديل…" : "في مسودتكِ، لا يراها زبائنكِ قبل النشر"}</Txt>}
            </View>
            <View style={[styles.publishAction, { flexBasis: Math.round(176 * textScale) }]}>
              <Button title="مراجعة ونشر" accent onPress={() => setOpen({ k: "review" })} testID="showcase-review" />
            </View>
          </View>
        </Animated.View>
      )}

      {open?.k === "product" && view.lines.get(open.id) && (
        <ProductSheet line={view.lines.get(open.id)!} card={cardOf(catalog, open.id)} draft={draft} editing={editing} profits={viewer ? noProfits : profits} hideAmounts={hideAmounts}
          link={published && !viewer ? productLink(store, open.id) : null} offline={offline} onClose={() => setOpen(null)} commit={commit} readOnly={!!viewer}
          saveProfit={async (id, amount) => { await saveProfit(id, amount); await settled(); accept(await openShowcase()); }} />
      )}
      {open?.k === "share" && published && <ShowcaseShare store={store} close={() => setOpen(null)}
        identity={{ display_name: store.display_name, bio: store.bio, welcome: store.welcome, cover: store.cover, reply_hours: store.reply_hours,
          photo: store.photo ?? null, cover_photo: store.cover_photo ?? null }}
        notify={(title, ok) => toast.show({ meaning: ok ? "done" : "problem", title })} />}
      {open?.k === "identity" && <IdentitySheet identity={draft.identity} onClose={() => setOpen(null)}
        onSave={(identity) => { commit({ ...draft, identity }); setOpen(null); toast.show({ meaning: "done", title: "حُفظت الهوية في المسودة", message: "تظهر لزبائنكِ بعد النشر." }); }} />}
      {open?.k === "collection" && <CollectionSheet draft={draft} id={open.id} lines={lines} name={name} onClose={() => setOpen(null)}
        onSave={(next) => { commit(next); setOpen(null); }} />}
      {open?.k === "routine" && <RoutineSheet draft={draft} id={open.id} lines={lines} name={name} onClose={() => setOpen(null)}
        refused={(message) => { notify(false); toast.show({ meaning: "attention", title: "لم يُحفظ الروتين", message }); }}
        onSave={(next, removed) => {
          commit(next);
          setOpen(null);
          if (removed) toast.show({ meaning: "done", title: "حُذف الروتين من المسودة", message: "يختفي من معرضكِ بعد النشر." });
          else { notify(true); toast.show({ meaning: "done", title: "حُفظ الروتين في المسودة", message: "يراه زبائنكِ بعد النشر." }); }
        }} />}
      {open?.k === "arrange" && <ArrangeSheet draft={draft} categories={catalog.categories.filter((c) => lines.some((l) => l.category_id === c.id))}
        name={name} onClose={() => setOpen(null)} onChange={commit} />}
      {open?.k === "bulk" && <BulkSheet lines={lines} categories={orderedCategories(catalog.categories, draft.category_order)} hideAmounts={hideAmounts}
        initial={category} onClose={() => setOpen(null)}
        apply={async (rows, done) => {
          for (const [index, row] of rows.entries()) { await saveProfit(row.id, row.amount); done(index + 1); }
          await settled();
          accept(await openShowcase());
        }}
        finished={(count) => { notify(true); setOpen(null); toast.show({ meaning: "done", title: `سُعّر ${productsCount(count)}`, message: "تظهر لزبائنكِ بعد النشر." }); }} />}
      {open?.k === "offers" && <OffersSheet draft={draft} lines={lines} checks={state.offer_checks ?? []} company={state.company_offers ?? []}
        name={name} hideAmounts={hideAmounts} onClose={() => setOpen(null)} commit={commit} offline={offline}
        saveProfit={viewer ? undefined : async (id, amount) => { await saveProfit(id, amount); await settled(); accept(await openShowcase()); }}
        refused={(title, message) => { notify(false); toast.show({ meaning: "attention", title, message }); }} />}
      {open?.k === "review" && <ReviewSheet state={state} name={name} money={(n) => (hideAmounts ? "••••" : keepTogether(formatMoney(n)))} onClose={() => setOpen(null)}
        publish={async () => {
          await settled();
          const result = await publishShowcase(revision.current);
          accept(result.state);
          notify(true);
          toast.show({ meaning: "done", title: result.summary.revision === 1 ? "نُشر معرضكِ لأول مرة" : "نُشرت التغييرات",
            message: result.state.store.status === "paused" ? "معرضكِ موقوف مؤقتاً؛ تظهر التغييرات حين تستأنفينه." : "يراها زبائنكِ الآن." });
          setOpen(null);
          switchMode("customer");
        }} />}
    </View>
  );
}

/** One product: its price as the customer pays it, her profit, and in «تحرير» picks, hiding and its link. */
function ProductSheet({ line, card, draft, editing, profits, hideAmounts, link, offline, onClose, commit, saveProfit, readOnly }: {
  line: ShowcaseLine; card?: Product; draft: ShowcaseDraft; editing: boolean; profits: Record<string, number>; hideAmounts: boolean; readOnly?: boolean;
  link: string | null; offline?: boolean; onClose: () => void; commit: (draft: ShowcaseDraft) => void;
  saveProfit: (id: string, amount: number | null) => Promise<void>;
}) {
  const toast = useOneToast();
  const notify = useNotify();
  const options = card ? familyOptions(card) : [];
  const [optionId, setOptionId] = useState(options[0]?.id ?? line.id);
  const doc = card ? (options.length ? optionDoc(card, options.find((o) => o.id === optionId) ?? options[0]) : card) : undefined;
  const sku = line.skus.find((s) => s.id === doc?.id);
  const saved = doc ? profits[doc.id] : undefined;
  const [value, setValue] = useState(saved != null ? String(saved) : "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const preview = doc && value.trim() ? purchasePreview(doc, 1, value) : null;
  const badge = lineBadge(line);
  const picked = draft.picks.includes(line.id);
  const hidden = draft.hidden.includes(line.id);
  const pin = pinsOf(draft).find((p) => p.id === line.id);
  const [note, setNote] = useState(pin?.note ?? "");
  // Pinned again, or her line changed elsewhere: the field starts from the saved line.
  const [noteOf, setNoteOf] = useState(pin?.note);
  if (pin?.note !== noteOf) { setNoteOf(pin?.note); setNote(pin?.note ?? ""); }
  const changed = editing && value.trim() !== (saved != null ? String(saved) : "");
  const short = useWindowDimensions().height < 640;
  const [leaving, setLeaving] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);

  const save = async () => {
    if (!doc || !preview?.line || preview.problem) return false;
    setBusy(true); setProblem("");
    try {
      await saveProfit(doc.id, preview.line.profit);
      notify(true);
      toast.show({ meaning: "done", title: "حُفظ ربحكِ", message: line.live ? "يسري السعر الجديد لزبائنكِ بعد النشر." : "يظهر المنتج لزبائنكِ بعد النشر." });
      return true;
    } catch (error) {
      notify(false);
      setProblem(problemText(error, "تعذّر حفظ الربح. أعيدي المحاولة."));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const rules = usePriceRules();
  const check = usePriceCheck([doc?.id, doc?.price, value, leaving, offline].join("|"), hideAmounts);
  const guarded = (action: () => Promise<boolean>) =>
    check.check([doc ? assess(rules, doc, preview?.line?.profit) : null], () => void action());
  const saveAndLeave = async () => {
    if (await save()) { closeRef.current?.(); return true; }
    setLeaving(false);
    return false;
  };
  const pick = () => {
    const result = togglePick(draft, line.id);
    if (result.refused) { notify(false); toast.show({ meaning: "attention", title: "اكتملت «مختاراتي»", message: result.refused }); return; }
    commit(result.draft);
  };
  const togglePinned = () => {
    const result = togglePin(draft, line.id);
    if (result.refused) { notify(false); toast.show({ meaning: "attention", title: "اكتملت المنتجات المثبّتة", message: result.refused }); return; }
    notify(true);
    commit(result.draft);
  };
  // Her line is saved when she leaves the field (one save, not one per letter).
  const saveNote = () => { if (pin && note.trim() !== pin.note.trim()) commit(setPinNote(draft, line.id, note.trim())); };
  const shareLink = async () => {
    if (!link) return;
    const notice = textShareNotice(await shareText(`${card?.name ?? ""}\n${link}`, card?.name));
    if (notice) toast.show({ meaning: "info", title: notice });
  };

  return (
    <Sheet title={card?.name ?? "منتج"} onClose={onClose} busy={busy} closeRef={closeRef}
      holdClose={() => { if (!changed) return false; setLeaving(true); return true; }}
      footer={leaving ? <LeavePrompt busy={busy} count={1} applyTitle="حفظ والخروج" question="حفظ الربح قبل الخروج؟" apply={() => guarded(saveAndLeave)} stay={() => setLeaving(false)} />
        : editing && doc ? <Button title="حفظ الربح" onPress={() => guarded(save)} loading={busy} disabled={!changed || !preview || !!preview.problem || offline}
        hint={offline ? "يلزم اتصال لحفظ الربح" : undefined} testID="showcase-save-profit" /> : undefined}>
      <View style={{ gap: space.md }}>
        {check.modal}
        {/* The product as her customer opens it: its photos and videos, swiped and zoomed as on the product page. */}
        {card && card.media.length > 0 && <Gallery product={card} height={short || editing ? 180 : 260} />}
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          <MeaningBadge label={badge.label} meaning={badge.meaning} icon />
          {!!pin && <MeaningBadge label={`مثبّت في «${PINS_TITLE}»`} meaning="done" />}
          {picked && <MeaningBadge label="في مختاراتي" meaning="done" />}
        </View>
        {!readOnly && <Txt tone="soft" kind="small">{badge.hint}</Txt>}
        <View style={[rtlRow, { gap: space.lg, flexWrap: "wrap" }]}>
          <Figure label="يدفع الزبون" value={hideAmounts ? "••••" : preview && !preview.problem && preview.unit != null ? formatMoney(preview.unit)
            : sku?.customer_price != null ? formatMoney(sku.customer_price) : line.customer_price != null ? formatMoney(line.customer_price) : "بلا سعر بعد"} />
          {line.live && line.live_price != null && <Figure label="المنشور الآن" value={hideAmounts ? "••••" : formatMoney(line.live_price)} />}
        </View>
        {options.length > 0 && (
          <View style={{ gap: space.xs }}>
            <Txt kind="small" tone="soft">{card?.family?.option_name ?? "الخيار"}</Txt>
            <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
              {options.map((o) => {
                const s = line.skus.find((x) => x.id === o.id);
                return <Chip key={o.id} radio title={o.option_value + (s && !s.ok ? " ·  بلا ربح" : "")} active={o.id === optionId} onPress={() => { setOptionId(o.id); setValue(profits[o.id] != null ? String(profits[o.id]) : ""); }} />;
              })}
            </View>
          </View>
        )}
        {editing && doc && (
          <ProfitInput product={doc} value={value} onChange={setValue} amount={preview && !preview.problem ? preview.line?.profit : undefined}
            problem={preview?.problem ?? ""} remembered={saved} hideAmounts={hideAmounts} />
        )}
        {!!problem && <Banner tone="danger" message={problem} />}
        {editing && (
          <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
            <Button small variant="secondary" icon={pin ? PinOff : Pin} title={pin ? "إلغاء التثبيت" : "تثبيت في الأعلى"} onPress={togglePinned}
              hint={pin ? undefined : `يظهر أول المعرض في «${PINS_TITLE}»، ${SHOWCASE_LIMITS.pins} منتجات على الأكثر`} testID="showcase-pin" />
            <Button small variant="secondary" icon={Heart} title={picked ? "إزالة من مختاراتي" : "إضافة إلى مختاراتي"} onPress={pick} testID="showcase-pick" />
            <Button small variant="secondary" icon={hidden ? Eye : EyeOff} title={hidden ? "إظهاره للزبائن" : "إخفاؤه عن الزبائن"}
              onPress={() => commit(toggleHidden(draft, line.id))} testID="showcase-hide" />
          </View>
        )}
        {editing && pin && (
          <Animated.View entering={enter()}>
            <Field label="سطركِ تحت المنتج" value={note} onChangeText={(t) => setNote(t.slice(0, SHOWCASE_LIMITS.pinNote))} onBlur={saveNote}
              onSubmitEditing={saveNote} returnKeyType="done" maxLength={SHOWCASE_LIMITS.pinNote} placeholder="مثل: أستعمله كل صباح"
              hint={`${note.length}/${SHOWCASE_LIMITS.pinNote} · يقرؤه الزبون على البطاقة. تجنّبي وعود العلاج والشفاء.`} testID="showcase-pin-note" />
          </Animated.View>
        )}
        {link && line.live && <Button small variant="ghost" icon={Link2} title="مشاركة رابط المنتج" onPress={() => void shareLink()} />}
        {!!(card?.summary || card?.description) && (
          <View style={{ gap: space.xs }}>
            <Txt kind="small" tone="soft">عن المنتج</Txt>
            <Txt kind="body" numberOfLines={editing ? 4 : undefined}>{(card?.summary || card?.description || "").trim()}</Txt>
          </View>
        )}
      </View>
    </Sheet>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt kind="small" tone="soft">{label}</Txt>
      <Txt kind="heading" tone="brand" numeric>{value}</Txt>
    </View>
  );
}

/** Her name, line, welcome, cover and reply hours, with the cover drawn live above the fields. */
function IdentitySheet({ identity, onClose, onSave }: { identity: ShowcaseIdentity; onClose: () => void; onSave: (identity: ShowcaseIdentity) => void }) {
  const styles = useStyles();
  const colors = usePalette();
  const reduced = useReduceMotion();
  const [next, setNext] = useState(identity);
  const coverUrl = useShowcasePhoto(next.cover_photo);
  const photoUrl = useShowcasePhoto(next.photo);
  const set = <K extends keyof ShowcaseIdentity>(key: K, value: ShowcaseIdentity[K]) => setNext((n) => ({ ...n, [key]: value }));
  const from = next.reply_hours.from ?? "", to = next.reply_hours.to ?? "";
  const hoursProblem = (from || to) && !(validHour(from) && validHour(to)) ? "اكتبي الساعتين بصيغة 09:00 و21:30، أو اتركيهما فارغتين." : "";
  const nameProblem = next.display_name.trim() ? "" : "اكتبي اسم المعرض";
  const dirty = JSON.stringify(next) !== JSON.stringify(identity);
  const valid = !hoursProblem && !nameProblem;
  const [leaving, setLeaving] = useState(false);
  const save = () => onSave({ ...next, display_name: next.display_name.trim(), bio: next.bio.trim(), welcome: next.welcome.trim(),
    reply_hours: from && to ? { from, to } : {} });
  return (
    <Sheet title="هوية المعرض" onClose={onClose} expanded holdClose={() => { if (!dirty) return false; setLeaving(true); return true; }}
      footer={leaving ? <LeavePrompt busy={false} count={1} applyTitle="حفظ والخروج" question="حفظها في المسودة قبل الخروج؟"
          apply={() => { if (valid) save(); else setLeaving(false); }} stay={() => setLeaving(false)} />
        : <Button title="حفظ في المسودة" disabled={!dirty || !valid} testID="showcase-identity-save" onPress={save} />}>
      <View style={{ gap: space.md }}>
        <ShowcaseCover name={next.display_name || "اسم معرضكِ"} bio={next.bio} welcome={next.welcome} cover={next.cover}
          photo={coverUrl} avatar={photoUrl} />
        <PhotoField kind="photo" path={next.photo} onChange={(path) => set("photo", path)} testID="showcase-photo" />
        <PhotoField kind="cover" path={next.cover_photo} onChange={(path) => set("cover_photo", path)} testID="showcase-cover-photo" />
        <Txt kind="small" tone="soft">{next.cover_photo ? "لون الغلاف (يظهر حين تزيلين صورته)" : IDENTITY_TITLES.cover}</Txt>
        <View style={[rtlRow, { gap: space.md, flexWrap: "wrap" }]} accessibilityRole="radiogroup" accessibilityLabel="غلاف المعرض">
          {COVER_KEYS.map((key: ShowcaseCoverKey) => {
            const cover = SHOWCASE_COVERS[key];
            const active = next.cover === key;
            return (
              <Pressable key={key} onPress={() => set("cover", key)} accessibilityRole="radio" accessibilityState={{ checked: active }}
                accessibilityLabel={`غلاف ${cover.label}`} testID={`showcase-cover-${key}`}
                style={({ pressed }) => [styles.swatchHit, pressed && styles.pressed]}>
                <SwatchRing active={active} reduced={reduced} style={[styles.swatch, { borderColor: active ? colors.gold : colors.line, borderWidth: active ? 3 : 1 }]}>
                  <GradientFill colors={[cover.from, cover.to]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
                </SwatchRing>
                <Txt kind="caption" tone={active ? "brand" : "soft"} style={{ textAlign: "center" }}>{cover.label}</Txt>
              </Pressable>
            );
          })}
        </View>
        <Field label={IDENTITY_TITLES.display_name} value={next.display_name} onChangeText={(t) => set("display_name", t)} maxLength={SHOWCASE_LIMITS.name}
          error={nameProblem || undefined} testID="showcase-name" />
        <Field label={IDENTITY_TITLES.bio} value={next.bio} onChangeText={(t) => set("bio", t)} maxLength={SHOWCASE_LIMITS.bio} multiline
          hint={`${next.bio.length}/${SHOWCASE_LIMITS.bio}`} />
        <Field label={IDENTITY_TITLES.welcome} value={next.welcome} onChangeText={(t) => set("welcome", t)} maxLength={SHOWCASE_LIMITS.welcome} multiline
          hint="أول ما يقرؤه الزبون تحت اسمكِ" />
        <Txt kind="small" tone="soft">{IDENTITY_TITLES.reply_hours}</Txt>
        <View style={[rtlRow, { gap: space.md }]}>
          <View style={styles.flex}><Field label="من" ltr value={from} placeholder="09:00" maxLength={5} keyboardType="numbers-and-punctuation"
            onChangeText={(t) => set("reply_hours", { ...next.reply_hours, from: t.trim() })} /></View>
          <View style={styles.flex}><Field label="إلى" ltr value={to} placeholder="21:00" maxLength={5} keyboardType="numbers-and-punctuation"
            onChangeText={(t) => set("reply_hours", { ...next.reply_hours, to: t.trim() })} /></View>
        </View>
        {!!hoursProblem && <Txt kind="small" tone="danger">{hoursProblem}</Txt>}
      </View>
    </Sheet>
  );
}

/** The chosen cover grows a little into its gold ring over 180ms (and the one she left settles back), in step with the
 *  cover's own cross-fade above, instead of snapping. Reduced motion: no growth; the ring alone marks the choice. */
function SwatchRing({ active, reduced, style, children }: { active: boolean; reduced: boolean; style: React.ComponentProps<typeof View>["style"]; children: React.ReactNode }) {
  const grow = useAnimatedStyle(() => ({
    transform: [{ scale: withTiming(active && !reduced ? 1.06 : 1, { duration: reduced ? 0 : 180, easing: easeOut }) }],
  }), [active, reduced]);
  return <Animated.View style={[style, grow]}>{children}</Animated.View>;
}

/** A collection of hers: its name and up to thirty products, chosen from every product she can show. */
function CollectionSheet({ draft, id, lines, name, onClose, onSave }: {
  draft: ShowcaseDraft; id?: string; lines: ShowcaseLine[]; name: (id: string) => string; onClose: () => void; onSave: (draft: ShowcaseDraft) => void;
}) {
  const existing = draft.collections.find((c) => c.id === id);
  const [title, setTitle] = useState(existing?.name ?? "");
  const [ids, setIds] = useState<string[]>(existing?.product_ids ?? []);
  const full = ids.length >= SHOWCASE_LIMITS.collectionProducts;
  const haptic = useKitHaptics();
  const choices = useMemo(() => [...lines].sort((a, b) => Number(b.status !== "hidden") - Number(a.status !== "hidden")), [lines]);
  const dirty = title !== (existing?.name ?? "") || ids.join() !== (existing?.product_ids ?? []).join();
  const valid = !!title.trim() && ids.length > 0;
  const [leaving, setLeaving] = useState(false);
  const save = () => {
    const collection: ShowcaseCollection = { id: existing?.id ?? collectionId(draft.collections.map((c) => c.id)), name: title.trim(), product_ids: ids };
    onSave({ ...draft, collections: existing ? draft.collections.map((c) => (c.id === existing.id ? collection : c)) : [...draft.collections, collection] });
  };
  return (
    <Sheet title={existing ? "تعديل المجموعة" : "مجموعة جديدة"} onClose={onClose} expanded
      holdClose={() => { if (!dirty) return false; setLeaving(true); return true; }}
      footer={leaving ? <LeavePrompt busy={false} count={1} applyTitle="حفظ والخروج" question="حفظ المجموعة قبل الخروج؟"
          apply={() => { if (valid) save(); else setLeaving(false); }} stay={() => setLeaving(false)} />
        : <View style={{ gap: space.sm }}>
        <Button title={existing ? "حفظ المجموعة" : "إنشاء المجموعة"} disabled={!valid || !dirty} onPress={save} testID="showcase-collection-save"
          hint={!ids.length ? "اختاري منتجاً واحداً على الأقل" : undefined} />
        {existing && <Button variant="danger" small title="حذف المجموعة" onPress={() => onSave({ ...draft, collections: draft.collections.filter((c) => c.id !== existing.id) })} />}
      </View>}>
      <View style={{ gap: space.md }}>
        <Field label="اسم المجموعة" value={title} onChangeText={setTitle} maxLength={SHOWCASE_LIMITS.collectionName} placeholder="مثل: روتين الشتاء" testID="showcase-collection-name" />
        {ids.length > 1 && <>
          <Txt kind="small" tone="soft">ترتيبها في المجموعة: اضغطي مطوّلاً ثم اسحبي، أو استعملي السهمين.</Txt>
          <SortableList haptic={haptic} testID="collection-order" accessibilityLabel="ترتيب منتجات المجموعة"
            rows={ids.map((v) => ({ key: v, title: name(v) }))} onMove={(from, to) => setIds((x) => moveItem(x, from, to))} />
        </>}
        <Txt kind="small" tone={full ? "warning" : "soft"}>{`${ids.length}/${SHOWCASE_LIMITS.collectionProducts} منتجاً`}</Txt>
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          {choices.map((l) => {
            const active = ids.includes(l.id);
            return <Chip key={l.id} title={name(l.id) + (l.status === "hidden" ? " · مخفي" : "")} active={active} disabled={!active && full}
              onPress={() => setIds((x) => (active ? x.filter((v) => v !== l.id) : [...x, l.id]))} />;
          })}
        </View>
      </View>
    </Sheet>
  );
}

/** The order of what her customers see, each list dragged into place (or moved with its arrows): her pinned products,
 *  her picks, her sections and her categories. Every move saves the draft at once. */
function ArrangeSheet({ draft, categories, name, onClose, onChange }: {
  draft: ShowcaseDraft; categories: { id: string; name: string }[]; name: (id: string) => string; onClose: () => void;
  onChange: (draft: ShowcaseDraft) => void;
}) {
  const ordered = orderedCategories(categories, draft.category_order);
  const pins = pinsOf(draft);
  const haptic = useKitHaptics();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.round(64 * Math.min(fontScale, 1.3));
  const heading = (title: string, body: string, first = false) => (
    <View style={{ gap: 2, marginTop: first ? 0 : space.lg }}>
      <Txt kind="heading" accessibilityRole="header">{title}</Txt>
      <Txt kind="small" tone="soft">{body}</Txt>
    </View>
  );
  return (
    <Sheet title="ترتيب المعرض" onClose={onClose} expanded>
      <View style={{ gap: space.sm }}>
        <Txt kind="small" tone="soft">اضغطي مطوّلاً على صفّ ثم اسحبيه، أو استعملي سهميه. يُحفظ كل ترتيب في المسودة فوراً.</Txt>
        {pins.length > 1 && <>
          {heading(PINS_TITLE, "منتجاتكِ المثبّتة أول ما يراه الزبون.", true)}
          <SortableList haptic={haptic} testID="arrange-pins" rowHeight={rowHeight} accessibilityLabel="ترتيب المنتجات المثبّتة"
            rows={pins.map((p) => ({ key: p.id, title: name(p.id), sub: p.note ? `«${p.note}»` : undefined }))}
            onMove={(from, to) => onChange({ ...draft, pins: moveItem(pins, from, to) })} />
        </>}
        {heading("الأقسام", "يرى الزبون شرائط «مختاراتي» ومجموعاتكِ بهذا الترتيب فوق المنتجات.", pins.length < 2)}
        <SortableList haptic={haptic} testID="arrange-sections" rowHeight={rowHeight} accessibilityLabel="ترتيب الأقسام"
          rows={draft.sections.map((key) => ({ key, title: SECTION_TITLES[key] }))}
          onMove={(from, to) => onChange({ ...draft, sections: moveItem(draft.sections, from, to) })} />
        {draft.picks.length > 1 && <>
          {heading(SECTION_TITLES.picks, "بهذا الترتيب تظهر في شريط «مختاراتي».")}
          <SortableList haptic={haptic} testID="arrange-picks" rowHeight={rowHeight} accessibilityLabel="ترتيب مختاراتي"
            rows={draft.picks.map((id) => ({ key: id, title: name(id) }))}
            onMove={(from, to) => onChange({ ...draft, picks: moveItem(draft.picks, from, to) })} />
        </>}
        {ordered.length > 1 && <>
          {heading("التصنيفات", "بهذا الترتيب تظهر دوائر التصنيفات ودليلها لزبائنكِ.")}
          <SortableList haptic={haptic} testID="arrange-categories" rowHeight={rowHeight} accessibilityLabel="ترتيب التصنيفات"
            rows={ordered.map((c) => ({ key: c.id, title: c.name }))}
            onMove={(from, to) => onChange({ ...draft, category_order: moveItem(ordered.map((c) => c.id), from, to) })} />
        </>}
      </View>
    </Sheet>
  );
}

/** «تسعير جماعي»: one rule prices every product of a category that has no valid profit yet, with a preview of how many
 *  and a count while the profits are saved one by one (a profit she already saved within its ceiling is kept). */
function BulkSheet({ lines, categories, hideAmounts, initial, onClose, apply, finished }: {
  lines: ShowcaseLine[]; categories: { id: string; name: string }[]; hideAmounts: boolean; initial: string; onClose: () => void;
  apply: (rows: { id: string; amount: number }[], done: (count: number) => void) => Promise<void>; finished: (count: number) => void;
}) {
  const waiting = (id: string) => bulkProfits(lines, id, { kind: "full" }).length;
  const choices = categories.filter((c) => lines.some((l) => l.category_id === c.id));
  const [category, setCategory] = useState(choices.find((c) => c.id === initial && waiting(c.id))?.id ?? choices.find((c) => waiting(c.id))?.id ?? choices[0]?.id ?? "");
  const [kind, setKind] = useState<BulkRule["kind"]>("half");
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState<number | null>(null);
  const [problem, setProblem] = useState("");
  const typed = Number(amount);
  const rule: BulkRule = kind === "amount" ? { kind, amount: Number.isFinite(typed) ? typed : 0 } : { kind };
  const rules = usePriceRules();
  const rows = bulkProfits(lines, category, rule, rules.open);
  const units = useMemo(() => {
    const index = new Map<string, { id: string; category_id: string; price: number }>();
    for (const l of lines) for (const sku of l.skus.length ? l.skus : [l])
      index.set(sku.id, { id: sku.id, category_id: l.category_id, price: sku.price });
    return index;
  }, [lines]);
  const infos = rows.map(r => assess(rules, units.get(r.id)!, r.amount));
  const high = infos.filter(info => info && info.grade !== "normal").length;
  const check = usePriceCheck([category, kind, amount, rows.length].join("|"), hideAmounts);
  const busy = done !== null;
  const run = async () => {
    setProblem(""); setDone(0);
    try { await apply(rows, setDone); finished(rows.length); }
    catch (error) { setProblem(problemText(error, "توقّف التسعير. ما حُفظ يبقى محفوظاً؛ أعيدي المحاولة للباقي.")); setDone(null); }
  };
  return (
    <Sheet title="تسعير جماعي" onClose={onClose} busy={busy} expanded
      footer={<Button title={busy ? `يُحفظ ${done} من ${rows.length}…` : rows.length ? `تسعير ${productsCount(rows.length)}` : "لا شيء لتسعيره"}
        loading={busy} disabled={!rows.length || busy} onPress={() => check.check(infos, () => void run())} testID="showcase-bulk-apply" />}>
      {check.modal}
      {!!high && <Txt tone="warning">الأسعار المرتفعة في الاختيار {high}، منها {infos.filter(i => i?.grade === "veryHigh").length} مرتفعة جداً.</Txt>}
      {!!rules.open.size && kind !== "amount" && <Txt kind="small">للمنتجات المفتوحة اختاري مبلغاً ثابتاً. تُستثنى من خيارات السقف.</Txt>}
      <View style={{ gap: space.md }}>
        <Txt kind="small" tone="soft">يُضاف الربح للمنتجات التي بلا ربح أو فوق السقف في التصنيف. الأرباح الصالحة التي حفظتِها تبقى كما هي.</Txt>
        <Txt kind="small" tone="soft">التصنيف</Txt>
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          {choices.map((c) => {
            const count = waiting(c.id);
            return <Chip key={c.id} radio title={count ? `${c.name} · ${count}` : c.name} active={c.id === category} onPress={() => setCategory(c.id)} />;
          })}
        </View>
        <Txt kind="small" tone="soft">الربح</Txt>
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          <Chip radio title="نصف السقف" active={kind === "half"} onPress={() => setKind("half")} testID="showcase-bulk-half" />
          <Chip radio title="السقف كاملاً" active={kind === "full"} onPress={() => setKind("full")} />
          <Chip radio title="مبلغ ثابت" active={kind === "amount"} onPress={() => setKind("amount")} testID="showcase-bulk-amount" />
        </View>
        {kind === "amount" && <Field label="الربح لكل منتج" ltr value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ""))}
          keyboardType="number-pad" maxLength={7} hint="لا يتجاوز سقف أي منتج: ما فوقه يُسعَّر بسقفه." />}
        {rows.length > 0 && !hideAmounts && (
          <Txt kind="small" tone="success">{(() => {
            const low = Math.min(...rows.map((r) => r.amount)), high = Math.max(...rows.map((r) => r.amount));
            return low === high ? `ربح كل منتج ${formatMoney(low)}` : `الأرباح من ${formatMoney(low)} إلى ${formatMoney(high)}`;
          })()}</Txt>
        )}
        {!!problem && <Banner tone="danger" message={problem} />}
      </View>
    </Sheet>
  );
}

/** What publishing changes for her customers, one line per kind of change, then «نشر». */
function ReviewSheet({ state, name, money, onClose, publish }: {
  state: ShowcaseState; name: (id: string) => string; money: (n: number) => string; onClose: () => void; publish: () => Promise<void>;
}) {
  const styles = useStyles();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const lines = summaryLines(state.changes, name, money, (id) => {
    const offer = offersOf(state.draft).find((o) => o.id === id);
    return offer ? `${offerTitle(offer, name, money)} على ${name(offer.product_id)}` : "عرض";
  });
  const run = async () => {
    setBusy(true); setProblem("");
    try { await publish(); } catch (error) { setProblem(problemText(error, "تعذّر النشر. أعيدي المحاولة.")); setBusy(false); }
  };
  return (
    <Sheet title="مراجعة قبل النشر" onClose={onClose} busy={busy} holdHeight
      footer={<Button title="نشر التغييرات" accent send loading={busy} onPress={() => void run()} testID="showcase-publish" />}>
      <View style={{ gap: space.sm }}>
        {lines.map((l, i) => (
          <Animated.View key={l.key} entering={enter(Math.min(i, 5) * 45)} style={styles.reviewRow}>
            <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]}>
              <MeaningBadge label={l.meaning === "attention" ? "تنبيه" : l.meaning === "done" ? "جديد" : "تغيير"} meaning={l.meaning} />
              <Txt kind="body" style={[styles.flex, { fontWeight: "700" }]}>{l.title}</Txt>
            </View>
            {!!l.detail && <Txt kind="small" tone="soft">{l.detail}</Txt>}
          </Animated.View>
        ))}
        {!!problem && <Banner tone="danger" message={problem} />}
      </View>
    </Sheet>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  page: { padding: space.lg, gap: space.lg, maxWidth: 1180, width: "100%", alignSelf: "center" },
  heading: { flex: 1, minWidth: 0, justifyContent: "center", gap: space.sm },
  hero: { gap: space.md, marginBottom: space.sm },
  tools: { gap: space.sm, paddingVertical: space.sm },
  wrap: { gap: space.sm, flexWrap: "wrap" },
  strip: { gap: space.sm, alignItems: "center", paddingVertical: 2 },
  skeletonCover: { height: 168, borderRadius: corners.lg, ...continuous },
  coverActions: { gap: space.sm, flexWrap: "wrap", marginTop: space.sm },
  codeBlock: { gap: space.xs },
  statusRow: { justifyContent: "flex-start" },
  // In the flow under the list (not over it): the last row of cards is never hidden behind it.
  publishBar: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: 1, ...shadow.card },
  publishRow: { gap: space.md, alignItems: "center", flexWrap: "wrap" },
  // The words give way first: the button keeps its label on one line (its basis is the label's width at her text
  // size) and takes the full width under the words only when both no longer fit (320 points, larger text).
  publishText: { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0 },
  // Capped so a wide window (landscape, a tablet) does not stretch the pill across half the screen.
  publishAction: { flexGrow: 1, flexShrink: 0, maxWidth: 360 },
  swatchHit: { minWidth: touch, alignItems: "center", gap: space.xs },
  pressed: { opacity: 0.72, transform: [{ scale: 0.96 }] },
  swatch: { width: touch, height: touch, borderRadius: radius.pill, overflow: "hidden" },
  arrangeRow: { gap: space.sm, alignItems: "center", minHeight: touch, paddingHorizontal: space.md, paddingVertical: space.xs,
    backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.md, ...continuous },
  reviewRow: { gap: space.xs, padding: space.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.md, ...continuous },
}));
