// The sales web app opens the customer storefront itself. Its seller tools use
// the same draft, revision checks and publishing review as product management.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, StyleSheet, TextInput, View, useWindowDimensions } from "react-native";
import Animated, { FadeOutDown, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronRight, Pencil, Share2, Store } from "lucide-react-native";
import { EASE_OUT } from "@naturecare/ui/src/curves";
import { Landing, CopyCode, MeaningBadge, Segmented, SkeletonList, useToast } from "@naturecare/ui";
import { CollectionCover, ShowcaseCover, ShowcaseRoutine } from "@naturecare/ui/src/Showcase";
import {
  SHOWCASE_FILTERS, changesCount, offerTitle, offersOf, orderedCategories, productLink, productsCount, stepsCount, storeStatus, summaryLines, togglePick, withDraftStatus,
  type ShowcaseDraft, type ShowcaseFilter, type ShowcaseState,
} from "@naturecare/ui/src/showcase";
import { Banner, Button, Chip, Empty, Txt } from "../../design/kit";
import { formatMoney, keepTogether } from "../../design/format";
import { continuous, shadow, space, touch } from "../../design/tokens";
import { columnWidth } from "../../design/webColumn";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { useNotify } from "../../design/Feedback";
import type { Catalog, Item, Product } from "../model";
import type { Origin, WindowHandle } from "../pricing/Window";
import { CatalogScreen } from "../screens/Catalog";
import { CategoriesScreen, type CategoryLayout } from "../screens/Categories";
import { ProductsBand, ProductsHome, type HomeScope } from "../screens/ProductsHome";
import { defaultDisplay } from "../storefront/catalogue";
import { cardImage, homeLayout, searchScope, type HomeRail } from "../storefront/productsHome";
import { cardOf } from "../storefront/options";
import { IconButton, Sheet, rtlRow } from "../storefront/controls";
import { parkedGallery, parkedProps } from "../storefront/galleryVisibility";
import { RegionProblem } from "../storefront/LoadingTemplates";
import { RtlRail } from "../storefront/RtlRail";
import { shareText, textShareNotice } from "../share/shareText";
import { offerAction, openShowcase, publishShowcase, saveShowcase, setShowcaseStatus } from "./api";
import { offerStanding } from "./offersModel";
import { pickRows } from "./pickerModel";
import { ProductSheet } from "./ShowcaseProduct";
import { useShowcasePhoto } from "./ShowcasePhotos";
import { ShowcaseShare } from "./ShowcaseShare";
import { lineFor, showcaseGallery, type ShowcaseMode } from "./showcaseGalleryModel";
import { displayCatalog, publicPreviewKey, readCustomerThresholds, type CustomerThreshold } from "./customerDisplay";
import { rpc } from "../api";
import { customerPreview } from "./customerPreview";
import { Studio } from "./Studio";
import type { StudioProps } from "./studioModel";
import { bannerLinks } from "./studioController";
import { CustomerWindow, embeddedShop } from "./CustomerWindow";
import { StoreArrange } from "./StoreArrange";
import type { Say, StoreDesk } from "./storeDesk";
import { StoreEdit, type DeskKey } from "./StoreEdit";
import { StoreIdentity } from "./StoreIdentity";
import { StoreOffers, type OfferAct } from "./StoreOffers";
import { StoreCollections, StoreRoutines } from "./StoreSets";
import { StoreWindow } from "./StoreWindow";

type Open =
  | { k: "product"; id: string }
  | { k: "desk"; desk: DeskKey; origin: Origin | null; start?: string }
  | { k: "arrange" }
  | { k: "share" }
  | { k: "review" };
const DESKS: Record<DeskKey, string> = { identity: "هوية متجري", offers: "عروضي", collections: "مجموعاتي", routines: "روتيناتي" };
/** Where she was in her store before a product's page took its place: she comes back to it. */
export type ShowcasePlace = { mode: ShowcaseMode; filter: ShowcaseFilter; category: string };

const noCart: Item[] = [];
const noProfits: Record<string, number> = {};
const noFlight = () => {};
const problemText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const enter = (delay = 0) => ({ from: "below", ms: 260, delay } as const);
// The publish bar lives at the bottom edge: it rises into place from below and sinks back, never drops in from above or
// bounces (it comes and goes with every first edit and every publish, so it stays quiet).
const barIn = { from: "below", ms: 240 } as const;
const barOut = FadeOutDown.duration(180).easing(EASE_OUT).reduceMotion(ReduceMotion.System);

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

export function ShowcaseScreen({ catalog: sourceCatalog, profits, hideAmounts, offline, onBack, onPrice, place, onPlace, registerBack, viewer }: {
  catalog: Catalog;
  profits: Record<string, number>;
  /** To the products gallery, the one place a price is set: a product's page, or the list of what needs a price. */
  onPrice?: (product?: Product, origin?: Origin) => void;
  place?: ShowcasePlace; onPlace?: (place: ShowcasePlace) => void;
  hideAmounts: boolean;
  offline?: boolean;
  /** Back to the screen she came from (the gallery draws its own bar, with Back at its right). */
  onBack: () => void;
  /** The system's Back steps back inside the gallery first: the list, the filters, the search, then the category. */
  registerBack: (handler: (() => boolean) | null) => void;
  /** Read-only: a supervisor sees the member's showcase as her customers do; no edit mode, no publishing, no sharing. */
  viewer?: ShowcaseViewer;
}) {
  const catalog = useMemo(() => displayCatalog(sourceCatalog), [sourceCatalog]);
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
  const [mode, setMode] = useState<ShowcaseMode>(place?.mode ?? "customer");
  const [manage, setManage] = useState(false);
  const [filter, setFilter] = useState<ShowcaseFilter>(place?.filter ?? "all");
  const [open, setOpen] = useState<Open | null>(null);
  const deskWindow = useRef<WindowHandle>(null);
  const closeDesk = () => deskWindow.current?.close();
  const [saving, setSaving] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  // When the state was read: her offers' time left and standing are told from it.
  const [readAt, setReadAt] = useState(0);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  // The gallery's own places: the search, the category, the full list and the directory, kept while a sheet is open.
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(place?.category ?? "");
  const [all, setAll] = useState<(HomeScope & { visit: number }) | null>(null);
  const [directory, setDirectory] = useState(false);
  const [categoryLayout, setCategoryLayout] = useState<CategoryLayout>("grid");
  const [display, setDisplay] = useState(defaultDisplay);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const closeFilters = useRef<(() => void) | null>(null);
  const home = !all && !directory;

  // The draft saves itself: the newest draft wins, one save at a time, each on the revision the last one returned.
  useEffect(() => { onPlace?.({ mode, filter, category }); }, [mode, filter, category, onPlace]);

  const revision = useRef(0);
  const latest = useRef<ShowcaseDraft | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const accept = useCallback((fresh: ShowcaseState) => {
    revision.current = fresh.draft_revision;
    if (mounted.current) { setState(fresh); setReadAt(Date.now()); }
  }, []);

  const load = useCallback(async () => {
    try {
      accept(await (viewer ? viewer.load() : openShowcase()));
    } catch (error) {
      if (mounted.current) setFailure(problemText(error, viewer ? "تعذّر فتح متجرها. تحقّقي من الاتصال وأعيدي المحاولة."
        : "تعذّر فتح متجركِ. تحقّقي من الاتصال وأعيدي المحاولة."));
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
  // Her prices moved in the products gallery (its window opens over this screen): the store is read again once her
  // last save is in, unless she wrote something newer meanwhile, whose own save brings the new prices.
  const priced = useRef(profits);
  useEffect(() => {
    if (priced.current === profits || viewer) return;
    priced.current = profits;
    const before = latest.current;
    queue.current = queue.current.then(async () => {
      try { const fresh = await openShowcase(); if (latest.current === before) accept(fresh); } catch { /* the next save reads them */ }
    });
  }, [profits, viewer, accept]);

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
  const say = useCallback((said: Say) => {
    notify(said.ok);
    toast.show({ meaning: said.ok ? "done" : "attention", title: said.title, message: said.message,
      ...(said.undo && { durationMs: 6000, action: { label: "تراجع", onPress: said.undo } }) });
  }, [notify, toast]);
  const rows = useMemo(() => pickRows(catalog, lines), [catalog, lines]);
  const byId = useMemo(() => new Map(rows.map(r => [r.id, r])), [rows]);
  const pick = useCallback((id: string) => {
    if (!draft || !view) return;
    const line = lineFor(view.lines, cardOf(catalog, id) ?? ({ id } as Product));
    const result = togglePick(draft, line?.id ?? id);
    if (result.refused) { say({ ok: false, title: "اكتملت «مختاراتي»", message: result.refused }); return; }
    commit(result.draft);
  }, [draft, view, catalog, commit, say]);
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
    if (next === "customer") setManage(false);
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
      else if (manage) setManage(false);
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

  const [images, setImages] = useState<Record<string,string|undefined>>({});
  const [focus, setFocus] = useState<{target:string; stamp:number}>();
  useEffect(()=>{
    if(!draft?.studio?.ads.length)return;
    let active=true;
    void bannerLinks(draft).then(links=>{if(active)setImages(links)}).catch(()=>{});
    return ()=>{active=false};
  },[draft]);
  const direct = embeddedShop && !hideAmounts && !offline;
  const editing = mode === "edit" && !viewer;
  const publicKey = !offline && !hideAmounts && (direct || Platform.OS !== "web") ? publicPreviewKey(store) : null;
  // A reconnect must obtain a fresh response even when the revision stayed unchanged.
  const request = useMemo(() => publicKey ? { key: publicKey } : null, [publicKey]);
  const [tiers, setTiers] = useState<{ request: { key: string }; data: CustomerThreshold[] }>();
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    // The customer's tiers differ from the ones available to the signed-in sales account.
    // Never expose the store code, session or the rest of the public response to the frame.
    void rpc<unknown>("customer_store_light", { p_code: request.key.split(":")[0] }, controller.signal)
      .then(result => {
        const data = readCustomerThresholds(result, request.key);
        if (data && !controller.signal.aborted) setTiers({ request, data });
      }).catch(() => { /* Without a confirmed store read the preview has no threshold claims. */ });
    return () => controller.abort();
  }, [request]);
  const thresholds = request && tiers?.request === request ? tiers.data : undefined;
  const buildPreview = useCallback(() => customerPreview(catalog, state!, editing, ownPhoto, coverPhoto, images, focus, thresholds),
    [catalog, state, editing, ownPhoto, coverPhoto, images, focus, thresholds]);

  const heading = (
    <View accessible accessibilityRole="header" accessibilityLabel={`${viewer ? "متجر " + viewer.name : "متجري"}، ${draft?.identity.display_name ?? ""}`}
      style={[rtlRow, styles.heading]}>
      <View style={{ flexShrink: 1, alignItems: "center" }}>
        <Txt kind="heading" tone="onHero" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{draft?.identity.display_name || "متجري"}</Txt>
        <Txt kind="caption" numberOfLines={1} style={{ color: colors.heroMuted }}>{viewer ? `متجر ${viewer.name} · كما يراه زبائنها`
          : mode === "edit" ? "تحرير المتجر" : "كما يراه الزبون"}</Txt>
      </View>
    </View>
  );
  const band = (
    <ProductsBand options={<IconButton icon={ChevronRight} dark label="رجوع" onPress={leave} />}
      cart={viewer ? <View style={{ width: touch }} /> : <IconButton icon={Share2} dark label={published ? "بطاقة المتجر للمشاركة" : "شاركي متجركِ بعد أول نشر"} disabled={!published}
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
            ? <RegionProblem title="تعذّر فتح متجري" message={failure} retry={() => { setFailure(""); void load(); }} testID="showcase-problem" />
            : <View accessibilityLabel={viewer ? "يُحمَّل متجرها" : "يُحمَّل متجركِ"} style={{ gap: space.lg }}>
                <View style={[styles.skeletonCover, { backgroundColor: colors.surfaceAlt }]} />
                <SkeletonList count={3} />
              </View>}
        </View>
      </View>
    );
  }


  const waiting = state.counts.no_profit + state.counts.over_ceiling + state.counts.partial;
  const deals = state.products.filter((l) => l.offer && l.status === "over_ceiling").length;
  const desk: StoreDesk = { draft, rows, byId, categories: orderedCategories(catalog.categories, draft.category_order), hideAmounts, offline,
    money: n => hideAmounts ? "••••" : keepTogether(formatMoney(n)), say,
    commit: next => commit(typeof next === "function" ? next(latest.current ?? draft) : next),
    onPrice: id => onPrice?.(cardOf(catalog, id)) };
  const publishedOffers = new Map(state.published ? offersOf(state.published).map(o => [o.id, o]) : []);
  const standings = offersOf(draft).map(o => offerStanding(o, { check: state.offer_checks?.find(c => c.id === o.id), published: publishedOffers.get(o.id) ?? null,
    publishedCheck: state.published_offer_checks?.find(c => c.id === o.id), storePaused: store.status === "paused", now: readAt }).key);
  const offerCounts = { all: standings.length, live: standings.filter(x => x === "live").length, stopped: offersOf(draft).filter((o, i) => standings[i] === "stopped" && !o.paused).length };
  // Stopping, starting or deleting an offer is the one thing here that reaches her customers at once: it waits for her
  // last save, and its answer is the store as it is now.
  const act = (id: string, action: OfferAct) => {
    const run = queue.current.then(async () => { const fresh = await offerAction(id, action, revision.current); latest.current = null; accept(fresh); });
    queue.current = run.catch(() => {});
    return run;
  };
  const writeStudio = (next:ShowcaseDraft|null,id?:string) => {
    if(viewer||offline||hideAmounts||!editing||saving)return Promise.reject(Error("التعديل غير متاح حالياً."));
    setSaving(true);
    const run=queue.current.then(async ()=>{
      if(revision.current!==state.draft_revision)throw Error("تغيّر المتجر. أعيدي فتح المحرّر.");
      const fresh=next?await saveShowcase(next,revision.current):await offerAction(id!,"pause",revision.current);
      latest.current=null;
      accept(fresh);
      return fresh;
    });
    queue.current=run.then(()=>{},()=>{});
    return run.finally(()=>{if(mounted.current)setSaving(false)});
  };
  const studio:StudioProps={desk,state,save:next=>writeStudio(next),pause:id=>writeStudio(null,id),
    preview:target=>{setFocus({target,stamp:Date.now()});switchMode("customer")}};
  const changes = state.changes.count;
  const toggleStatus = async () => {
    if (statusBusy) return;
    setStatusBusy(true);
    try {
      accept(await setShowcaseStatus(store.status === "paused" ? "active" : "paused"));
      notify(true);
      toast.show({ meaning: "done", title: store.status === "paused" ? "عاد متجركِ للزبائن" : "أُوقف متجركِ مؤقتاً",
        message: store.status === "paused" ? undefined : "يرى زبائنكِ أنه متوقف، ولا يطلبون منه." });
    } catch (error) {
      notify(false);
      toast.show({ meaning: "problem", title: "لم تتغيّر حالة المتجر", message: problemText(error, "أعيدي المحاولة.") });
    } finally { if (mounted.current) setStatusBusy(false); }
  };
  // A real clipboard copies and says so (the kit's check and «تم النسخ»); without one the action is «مشاركة» and never
  // claims a copy, and the code stays selectable for a long press (the phones have no clipboard module in this app).
  const clipboard = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  const copyCode = async (value: string) => {
    if (clipboard) { await clipboard.writeText(value); notify(true); return true; }
    const result = await shareText(value, "رمز متجري");
    const notice = textShareNotice(result);
    if (notice) toast.show({ meaning: result === "failed" ? "problem" : "info", title: notice });
    return result !== "failed";
  };

  // Her cover in the banner's place, the way her customer meets it; over it, the two ways of seeing the store. The tools
  // of the edit mode stand under it.
  const hero = (
    <View style={[styles.hero, { paddingHorizontal: layout.gutter }]}>
      {!viewer && <Segmented label="طريقة عرض المتجر" value={mode} onChange={(m) => switchMode(m)} testID="showcase-mode"
        options={[{ key: "customer", label: "كما يراه الزبون", testID: "showcase-mode-customer" }, { key: "edit", label: "تحرير المتجر", testID: "showcase-mode-edit" }]} />}
      {direct && <Button title="العودة إلى متجري" onPress={() => setManage(false)} />}
      {editing && !hideAmounts && !offline && !embeddedShop && <Studio {...studio}/>}
      {!embeddedShop && Platform.OS !== "web" && !hideAmounts && !offline && <CustomerWindow request={focus?.stamp} edit={editing} build={buildPreview}
        action={key => {
          if (viewer || !editing) return;
          setOpen(key === "arrange" ? { k: "arrange" } : { k: "desk", desk: key, origin: null });
        }} />}
      {!direct && <ShowcaseCover testID="showcase-cover" name={draft.identity.display_name} bio={draft.identity.bio} welcome={draft.identity.welcome}
        cover={draft.identity.cover} status={viewer || (!editing && store.status !== "active") ? storeStatus(store) : undefined} photo={coverPhoto} avatar={ownPhoto} />}
      {editing && <Landing key="edit" from={{ y: 8 }} ms={200} gentle><StoreEdit state={state} draft={draft} waiting={waiting - deals} deals={deals} offers={offerCounts} offline={offline} statusBusy={statusBusy}
        onOpen={(key, origin) => { Keyboard.dismiss(); setOpen({ k: "desk", desk: key, origin }); }} onPrice={(origin) => onPrice?.(undefined, origin)}
        onArrange={() => setOpen({ k: "arrange" })} onShare={() => setOpen({ k: "share" })} onStatus={() => void toggleStatus()}
        /* Her code (the customer types it when no link reached her) in the kit's code field: selectable, copied with its check, or shared where there is no clipboard. */
        code={<View testID="showcase-code"><CopyCode label="رمز المتجر" code={store.code} mode={clipboard ? "copy" : "share"} onCopy={copyCode} testID="showcase-code-field"
          hint={published ? (clipboard ? undefined : "اضغطي مطوّلاً على الرمز لنسخه.") : "يعمل بعد أول نشر."} /></View>} /></Landing>}
    </View>
  );

  // Under the circles: in the edit mode, which products the list shows. Read-only, what the supervisor needs to know: what
  // her customers cannot see yet, and why.
  const viewerNotes = viewer && (
    <View style={[styles.tools, { paddingHorizontal: layout.gutter }]} testID="showcase-viewer-notes">
      {!published && <Banner tone="warning" message="مسوّدة لم تُنشر بعد، ولا يراها زبائنها. هذا ما سيرونه حين تنشرها." />}
      {waiting > 0 && <Banner tone="warning" message={`${productsCount(waiting)} في مسوّدتها بحاجة لتسعير، ولا ${waiting === 1 ? "يراه" : "يراها"} زبائنها.`} />}
      {published && changes > 0 && <Banner tone="info" message={`في مسوّدتها ${changesCount(changes)} ${changes === 1 ? "لم يُنشر" : "لم تُنشر"} بعد.`} />}
      <Txt kind="caption" tone="soft">للعرض فقط: تعدّل {viewer.name} متجرها من تطبيقها.</Txt>
    </View>
  );
  const actions = viewerNotes || (editing ? (
    <View style={[styles.tools, { paddingHorizontal: layout.gutter }]}>
      <Txt kind="heading" accessibilityRole="header">منتجات المتجر</Txt>
      <RtlRail fade={colors.ivory} accessibilityLabel="تصفية المنتجات" contentContainerStyle={[styles.strip, { paddingHorizontal: layout.gutter }]} style={{ marginHorizontal: -layout.gutter }}>
        {SHOWCASE_FILTERS.map((f) => <Chip key={f.key} radio title={f.label} active={filter === f.key} onPress={() => setFilter(f.key)} testID={`showcase-filter-${f.key}`} />)}
      </RtlRail>
    </View>
  ) : undefined);

  // «روتيني»: each routine in her order among the rails, as numbered steps with their prices and the button that adds it
  // whole. Here it is a preview: the button says what it does for her customer instead of filling a cart.
  const money = (n: number) => (hideAmounts ? "••••" : keepTogether(formatMoney(n)));
  const ownBlock = (rail: HomeRail) => {
    // A collection's cover, over its products as on the customer's page.
    if (rail.cover) return <View style={{ paddingHorizontal: layout.gutter, paddingBottom: space.sm }}>
      <CollectionCover title={rail.title} note={productsCount(rail.total)} image={cardImage(rail.cover)} testID={`cover-${rail.id}`} />
    </View>;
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
            dimmed: !step.visible, note: step.visible ? undefined : "لا يراه زبائنكِ، فلا يظهر في الروتين",
            onPress: () => openProduct(step.product), hint: "يفتح المنتج", testID: `showcase-routine-${routine.routine.id}-step-${at + 1}`,
          }))}
          total={total > 0 ? money(total) : null} was={saving > 0 && !hideAmounts ? money(was) : null}
          saving={saving > 0 && !hideAmounts ? `توفّرين ${keepTogether(formatMoney(saving))}` : null}
          add={editing ? undefined : { label: "أضيفي الروتين كاملاً", hint: "يضيف كل خطوات الروتين إلى السلة في تطبيق الزبون",
            testID: `showcase-routine-${routine.routine.id}-add`,
            onPress: () => toast.show({ meaning: "info", title: "يضيف الزبون الروتين كاملاً بضغطة",
              message: `${stepsCount(routine.steps.length)} إلى سلته في تطبيق الزبون. هذه معاينة لما يراه.` }) }}
          edit={editing ? <Button small variant="ghost" icon={Pencil} title="تعديل" hint={`تعديل ${routine.routine.name}`}
            onPress={() => setOpen({ k: "desk", desk: "routines", origin: null, start: routine.routine.id })} testID={`showcase-routine-${routine.routine.id}-edit`} /> : undefined} />
      </View>
    );
  };

  const common = { cart: noCart, favorites: picked, toggleFavorite: pick, open: openProduct, quickAdd: openProduct, profits: noProfits,
    category, setCategory, hideAmounts, priceDisplay: "piece" as const, pricing, onRetry: () => void load() };
  const empty = !view.home.products.length;
  return (
    <View style={styles.flex} testID="showcase-gallery">
      {direct && !manage ? <CustomerWindow edit={editing} build={buildPreview}
        controls={{
          studio: editing ? studio : undefined,
          close: onBack, suspended: !!open,
          notice: saving ? "يُحفظ التعديل…" : changes ? "مسوّدة غير منشورة" : store.status !== "active" ? storeStatus(store).label : "",
          switchEdit: viewer ? undefined : on => switchMode(on ? "edit" : "customer"),
          manage: editing ? () => setManage(true) : undefined,
          share: published && !viewer ? () => setOpen({ k: "share" }) : undefined,
          review: changes > 0 && !viewer && !saving ? () => setOpen({ k: "review" }) : undefined,
        }}
        action={key => {
          if (editing) setOpen(key === "arrange" ? { k: "arrange" } : { k: "desk", desk: key, origin: null });
        }} /> : <>
      {band}
      {empty ? (
        <View style={[styles.page, { paddingHorizontal: layout.gutter }]}>
          {hero}
          {actions}
          {!catalog.products.length ? (
            <Empty title="لا منتجات في الكتالوج بعد" body="تظهر هنا منتجات NatureCare متى نشرتها الإدارة." icon={<Store size={26} color={colors.brand} />} />
          ) : editing ? (
            <Empty title="لا منتجات بهذه الحالة" body="جرّبي تصفية أخرى." action={{ title: "عرض الكل", onPress: () => setFilter("all") }} />
          ) : viewer ? (
            <Empty title="لا يرى زبائنها أي منتج بعد" body={`حين تسعّر ${viewer.name} منتجاتها وتنشر متجرها تظهر هنا.`} icon={<Store size={26} color={colors.brand} />} />
          ) : (
            <Empty title="لا يرى زبائنكِ أي منتج بعد" body="سعّري منتجاتكِ من معرض المنتجات، ثم انشري متجركِ." icon={<Store size={26} color={colors.brand} />}
              action={{ title: "ابدئي التسعير", onPress: () => onPrice?.() }} />
          )}
        </View>
      ) : <>
        <View {...(!home && parkedProps)} style={home ? { flex: 1 } : parkedGallery}>
          <ProductsHome key={mode} {...common} catalog={view.home} here={home && !open} query={query} setQuery={setQuery} loading={false}
            openAll={openAll} openBanner={() => {}} frame={noFlight} hero={hero} actions={actions}
            ownRails={view.rails} ownBlock={ownBlock} allTitle={editing ? "كل المنتجات" : "كل منتجاتي"} />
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
        <Animated.View exiting={barOut}><Landing {...barIn} style={[styles.publishBar, { paddingBottom: space.md + insets.bottom, backgroundColor: colors.surface, borderColor: colors.line }]}>
          {/* The button keeps its row beside the words while both fit, and takes the full width under them when they do not
              (a small phone, larger text). A short window keeps the count alone, beside it. */}
          <View style={[rtlRow, styles.publishRow]}>
            <View style={[styles.publishText, short && { flexBasis: Math.round(116 * textScale) }]}>
              <Txt kind="body" style={{ fontWeight: "700" }}>{changesCount(changes)} {changes === 1 ? "لم يُنشر" : "لم تُنشر"}</Txt>
              {(saving || !short) && <Txt kind="small" tone="soft">{saving ? "يُحفظ التعديل…" : "في المسوّدة، لا يراها زبائنكِ قبل النشر"}</Txt>}
            </View>
            <View style={[styles.publishAction, { flexBasis: Math.round((short ? 144 : 176) * textScale) }]}>
              <Button title="مراجعة ونشر" accent onPress={() => setOpen({ k: "review" })} testID="showcase-review" />
            </View>
          </View>
        </Landing></Animated.View>
      )}

      </>}
      {open?.k === "product" && view.lines.get(open.id) && (
        <ProductSheet line={view.lines.get(open.id)!} offer={view.own.get(open.id)} card={cardOf(catalog, open.id)} draft={draft} editing={editing} money={desk.money}
          link={published && store.status === "active" && !viewer && view.lines.get(open.id)?.live ? productLink(store, open.id) : null} onClose={() => setOpen(null)} commit={commit} readOnly={!!viewer} say={say}
          onPrice={viewer ? undefined : () => desk.onPrice(open.id)} />
      )}
      {open?.k === "share" && published && <ShowcaseShare store={store} close={() => setOpen(null)}
        identity={{ display_name: store.display_name, bio: store.bio, welcome: store.welcome, cover: store.cover, reply_hours: store.reply_hours,
          photo: store.photo ?? null, cover_photo: store.cover_photo ?? null }}
        notify={(title, ok) => toast.show({ meaning: ok ? "done" : "problem", title })} />}
      {open?.k === "arrange" && <StoreWindow label="ترتيب المتجر" onClosed={() => setOpen(null)}>
        <StoreArrange draft={draft} categories={catalog.categories.filter((c) => lines.some((l) => l.category_id === c.id))} name={name} onChange={commit} />
      </StoreWindow>}
      {open?.k === "desk" && <StoreWindow ref={deskWindow} label={DESKS[open.desk]} origin={open.origin} onClosed={() => setOpen(null)}>
        {open.desk === "identity" ? <StoreIdentity desk={desk} onClose={closeDesk} />
          : open.desk === "offers" ? <StoreOffers desk={desk} checks={state.offer_checks ?? []} published={state.published} publishedChecks={state.published_offer_checks ?? []}
            company={state.company_offers ?? []} storePaused={store.status === "paused"} now={readAt} act={act} />
            : open.desk === "collections" ? <StoreCollections desk={desk} start={open.start} /> : <StoreRoutines desk={desk} start={open.start} />}
      </StoreWindow>}
      {open?.k === "review" && <ReviewSheet state={state} name={name} money={(n) => (hideAmounts ? "••••" : keepTogether(formatMoney(n)))} onClose={() => setOpen(null)}
        publish={async () => {
          await settled();
          const result = await publishShowcase(revision.current);
          accept(result.state);
          notify(true);
          toast.show({ meaning: "done", title: result.summary.revision === 1 ? "نُشر متجركِ لأول مرة" : "نُشرت التغييرات",
            message: result.state.store.status === "paused" ? "متجركِ متوقف مؤقتاً. تظهر التغييرات حين تستأنفينه." : "يراها زبائنكِ الآن." });
          setOpen(null);
          switchMode("customer");
        }} />}
    </View>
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
          <Landing key={l.key} {...enter(Math.min(i, 5) * 45)} style={styles.reviewRow}>
            <View style={[rtlRow, { gap: space.sm, alignItems: "center" }]}>
              <MeaningBadge label={l.meaning === "attention" ? "تنبيه" : l.meaning === "done" ? "جديد" : "تغيير"} meaning={l.meaning} />
              <Txt kind="body" style={[styles.flex, { fontWeight: "700" }]}>{l.title}</Txt>
            </View>
            {!!l.detail && <Txt kind="small" tone="soft">{l.detail}</Txt>}
          </Landing>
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
  strip: { gap: space.sm, alignItems: "center", paddingVertical: 2 },
  skeletonCover: { height: 168, borderRadius: corners.lg, ...continuous },
  // In the flow under the list (not over it): the last row of cards is never hidden behind it.
  publishBar: { paddingHorizontal: space.lg, paddingTop: space.md, borderTopWidth: 1, ...shadow.card },
  publishRow: { gap: space.md, alignItems: "center", flexWrap: "wrap" },
  // The words give way first: the button keeps its label on one line (its basis is the label's width at her text
  // size) and takes the full width under the words only when both no longer fit (320 points, larger text).
  publishText: { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0 },
  // Capped so a wide window (landscape, a tablet) does not stretch the pill across half the screen.
  publishAction: { flexGrow: 1, flexShrink: 0, maxWidth: 360 },
  reviewRow: { gap: space.xs, padding: space.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.md, ...continuous },
}));
