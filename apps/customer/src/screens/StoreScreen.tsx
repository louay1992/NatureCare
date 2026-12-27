// Her store. One page holds both of its faces, so the search field is never taken away while she types and Back finds
// everything where it was:
//
//   the home   whose store it is, the search, the categories, and the shelves (home.ts), two rows each;
//   a list     a search, a category or a section whole, with its filters and its order, drawn a few rows at a time.
//
// The address says which (route.ts StoreView). A shelf's «عرض الكل», a category and the first letter of a search each
// open a list as a step of its own; what she changes inside a list replaces it.
import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";
import { ChevronLeft, MessageCircle, SearchX, Sparkles, X } from "lucide-react-native";
import { cssStep } from "@naturecare/ui/src/cssStep";
import { curve } from "@naturecare/ui/src/motion";
import { useToast } from "@naturecare/ui/src/Toast";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { WasPrice } from "@naturecare/ui/src/OfferPrice";
import { CollectionCover, ShowcaseRoutine } from "@naturecare/ui/src/Showcase";
import { routineTotals } from "@naturecare/ui/src/showcase";
import type { AreaApi } from "../area";
import { addRoutine } from "../cart";
import { catalogOf, type Entry } from "../catalog";
import { CategoryChips, CategoryRail, useCategories } from "../CategoryRail";
import { FilterSheet, filtersOf, filterWords, noFilters } from "../FilterSheet";
import { filterCount, filterEntries, search, sortEntries, suggest } from "../find";
import { arDigits, money, productsText, storeTitle } from "../format";
import { homeShelves, SEC_TITLES, sectionEntries, type Shelf } from "../home";
import type { InstallApi } from "../install";
import { InstallInvite } from "../InstallSheet";
import { invites } from "../installWay";
import { gap, leaf, motion, round } from "../identity";
import type { MarksApi } from "../marks";
import { cardPrice, optionPrice, pictureOf, replyHoursText, type OpenStore } from "../model";
import { Photo } from "../Photo";
import { ACT, AddAct, type CardActions } from "../ProductCard";
import { LongGrid, ProductGrid, useShelf } from "../ProductGrid";
import { isList, type StoreView } from "../route";
import { Near, Rail, ScrollPage, type ScrollHandle } from "../scroll";
import { BrandRow, ListRow, SearchRow } from "../StoreHeader";
import { thresholdBenefit } from "../threshold";
import { Column, Press, PrimaryButton, T, rtlRow, useStorePhoto } from "../ui";
import type { CartApi } from "../useCart";
import { useInCart } from "../useShelfActions";

const web = Platform.OS === "web";
// The content that takes the page over (a list opened from the home, and the way back) rises a little as it appears. The
// header and the search do not move: she is still in the same store.
const enter = web ? StyleSheet.create({ in: { animationKeyframes: [{ from: cssStep({ opacity: 0, transform: [{ translateY: 10 }] }), to: cssStep({ opacity: 1, transform: [{ translateY: 0 }] }) }],
  animationDuration: `${motion.state}ms`, animationTimingFunction: `cubic-bezier(${curve.out.join(",")})`, animationFillMode: "backwards" } as ViewStyle }) : null;

export type StoreScreenProps = {
  previewAvatar?: string;
  previewCover?: string;
  openSaved?: () => void; otherStore?: () => void; openSections?: () => void;
  store: OpenStore; view: StoreView; cart: CartApi; marks: MarksApi; area: AreaApi; actions: CardActions;
  /** Changes the list she is in. */ setView: (view: StoreView) => void;
  /** Opens a list from the home, as a step. */ openList: (view: StoreView) => void;
  /** From a list back to where she came from. */ leaveList: () => void;
  /** The search field was emptied: the home, without losing the field. */ clearSearch: () => void;
  openCart: () => void; openArea?: () => void; chat?: { open: () => void; unread: number }; install?: InstallApi; openInstall?: () => void;
  /** Back to it: where she was. */ restore: boolean; page?: React.Ref<ScrollHandle>; /** Opened by typing in «الأقسام»: the field goes on. */ typing?: boolean;
};

export function StoreScreen(props: StoreScreenProps) {
  const { store, view, setView, openList, leaveList, clearSearch, area, chat, restore, page } = props;
  const reduced = useReduceMotion();
  const list = isList(view);
  const catalog = catalogOf(store.products);
  const categories = useCategories(store, catalog);
  const photo = useStorePhoto(store.store.photo);
  const [filtering, setFiltering] = useState(false);
  const province = area.chosen?.provinceName ?? null;
  // The words on the field are hers at once; the list behind them may come a moment later on a slow phone.
  const words = useDeferredValue(view.q ?? "");
  const found = useMemo(() => {
    if (!list) return [];
    const section = view.sec && view.sec !== "all" ? sectionEntries(store, catalog, view.sec, props.marks.recent)?.entries ?? [] : null;
    if (!words) return section ?? catalog.entries;
    const hits = search(catalog, words);
    if (!section) return hits;
    const inside = new Set(section);
    return hits.filter((e) => inside.has(e));
  }, [list, store, catalog, view.sec, words, props.marks.recent]);
  const shown = useMemo(() => (list ? sortEntries(store, filterEntries(store, found, filtersOf(view), province), view.sort) : []), [list, store, found, view, province]);
  const typed = (q: string) => {
    if (!list) { if (q) openList({ q }); return; }
    const next = { ...view, q: q || undefined, was: undefined };
    if (isList(next)) setView(next); else clearSearch();
  };
  const place = `${store.store.code}|${JSON.stringify({ ...view, cart: undefined })}`;
  // The words themselves are in the field under it.
  const title = view.q ? "نتائج البحث" : view.cat ? store.categories.find((c) => c.id === view.cat)?.name ?? "المنتجات" : sectionTitle(store, view.sec);
  const closeFilters = useCallback(() => setFiltering(false), []);
  return (
    <View style={{ flex: 1 }}>
      <ScrollPage place={place} restore={restore} sticky={1} testID="store" handle={page}>
        {list ? <ListRow title={title} count={shown.length} back={leaveList} />
          : <BrandRow name={store.store.display_name} photo={photo} hours={replyHoursText(store.store.reply_hours)} chat={chat} />}
        <SearchRow value={view.q ?? ""} onChange={typed} take={props.typing}
          {...(list ? { filters: { count: filterCount(filtersOf(view)) + (view.sort ? 1 : 0), open: () => setFiltering(true) } }
            : props.openArea ? { area: { name: area.chosen?.name ?? null, open: props.openArea } } : {})} />
        <View key={list ? "list" : "home"} style={[{ paddingTop: list ? 0 : 8 }, !reduced && enter?.in]}>
          {list ? <ListBody {...props} categories={categories} found={found} shown={shown} province={province} /> : <Home {...props} categories={categories} />}
        </View>
      </ScrollPage>
      <FilterSheet open={filtering} close={closeFilters} store={store} catalog={catalog} found={found} view={view} setView={setView} province={province}
        chooseArea={props.openArea} />
    </View>
  );
}
const sectionTitle = (store: OpenStore, sec?: string) => (sec?.startsWith("c-") ? store.collections.find((c) => c.id === sec.slice(2))?.name : SEC_TITLES[sec ?? "all"]) ?? "المنتجات";

type BodyProps = StoreScreenProps & { categories: ReturnType<typeof useCategories> };

function ListBody({ store, view, setView, actions, cart, marks, categories, found, shown, province }: BodyProps & { found: Entry[]; shown: Entry[]; province: string | null }) {
  const theme = useUITheme();
  const inCart = useInCart(cart);
  const catalog = catalogOf(store.products);
  const chips = filterWords(view, catalog, province);
  const other = view.q && !found.length ? suggest(catalog, view.q) : null;
  const inOtherCategories = view.cat && !shown.length && found.length > 0 && !filterCount(filtersOf(view)) ? found.length : 0;
  return (
    <>
      {(!view.sec || view.sec === "all") && <CategoryChips items={categories} selected={view.cat} choose={(cat) => setView({ ...view, cat, sec: cat ? view.sec : "all" })} />}
      {chips.length > 0 && <Column><View style={[rtlRow, { flexWrap: "wrap", gap: 8, paddingBottom: 8 }]} testID="active-filters">
        {chips.map((c) => (
          <Press key={c.key} onPress={() => setView({ ...view, ...c.off })} label={`أزل شرط ${c.label}`} testID={`off-${c.key}`} style={{ paddingHorizontal: 12, backgroundColor: theme.brandSoft, ...leaf(round.button) }}>
            <View style={[rtlRow, { gap: 6 }]}><T size={13} bold color={theme.brand}>{c.label}</T><X size={16} color={theme.brand} /></View>
          </Press>))}
      </View></Column>}
      {!!view.was && !!view.q && <Column><View style={[rtlRow, { flexWrap: "wrap", columnGap: 8, paddingBottom: 6 }]} testID="corrected">
        <T size={14} color={theme.inkSoft}>هذه نتائج «{view.q}».</T>
        <Press onPress={() => setView({ ...view, q: view.was, was: undefined })} label={`ابحث عن ${view.was} كما كتبتها`} testID="as-typed"><T size={14} bold color={theme.brand}>ابحث عن «{view.was}»</T></Press>
      </View></Column>}
      {shown.length > 0 ? <LongGrid testID="store-results" store={store} entries={shown} actions={actions} inCart={inCart} saved={marks.isSaved} /> : (
        <Column style={{ maxWidth: 520, paddingTop: 40, gap: 12, alignItems: "center" }}>
          <View style={{ alignItems: "center", gap: 12 }} testID="store-no-results" accessibilityLiveRegion="polite">
            <View style={{ width: 72, height: 72, alignItems: "center", justifyContent: "center", backgroundColor: theme.surfaceAlt, ...leaf(round.mark) }}><SearchX size={30} color={theme.brand} /></View>
            <T size={18} bold center>{view.q ? `لا نتائج لكلمة «${view.q}»` : "لا منتج بهذه الشروط"}</T>
          </View>
          {other ? <>
            <T size={15} center color={theme.inkSoft}>هل المقصود «{other.text}»؟</T>
            <PrimaryButton testID="suggestion" label={`اعرض «${other.text}» · ${productsText(other.count)}`} onPress={() => setView({ ...view, q: other.text, was: view.q })} />
          </> : inOtherCategories > 0 ? <PrimaryButton label={`ابحث في كل الأقسام · ${productsText(inOtherCategories)}`} onPress={() => setView({ ...view, cat: undefined })} testID="search-everywhere" />
            : filterCount(filtersOf(view)) > 0 ? <PrimaryButton label="امسح الشروط" onPress={() => setView({ ...view, ...noFilters })} testID="clear-filters" />
            : <><T size={15} center color={theme.inkSoft}>جرّب كلمة أقصر أو اسم العلامة وحده.</T>
              <PrimaryButton tone="soft" label="تصفّح كل المنتجات" onPress={() => setView({ sec: "all" })} testID="browse-all" /></>}
        </Column>
      )}
    </>
  );
}

const TITLE = 44, COVER = 136;
function Home({ store, cart, marks, actions, openList, openCart, categories, install, openInstall }: BodyProps) {
  const shelf = useShelf();
  const inCart = useInCart(cart);
  const catalog = catalogOf(store.products);
  // Fixed for this visit: what she opens now joins «شاهدته مؤخراً» the next time she comes to the home, never under her finger.
  const [returning] = useState(() => marks.visits > 1);
  const shelves = useMemo(() => homeShelves(store, catalog, { columns: shelf.columns, recent: marks.recent, returning }), [store, catalog, shelf.columns, marks.recent, returning]);
  const offer = store.thresholds?.[0];
  // Decided as she comes to the home, never while she reads it; «لاحقاً» and an install take it away at once.
  const [came] = useState(Date.now);
  const [useful] = useState(() => cart.cart.lines.length > 0 || marks.saved.length > 0);
  const inviting = !!install?.ready && !!openInstall && invites(install.way, install.invite, useful, came);
  return (
    <View style={{ gap: 8 }}>
      <CategoryRail items={categories} open={(cat) => openList({ cat })} all={() => openList({ sec: "all" })} />
      {!!offer && <Threshold text={`${thresholdBenefit(offer)} لطلبات ${money(offer.min)} وأكثر`} />}
      {shelves.map((s, i) => <React.Fragment key={s.key}><ShelfView shelf={s} now={i < 2} first={i === 0} height={heightOf(s, shelf)} store={store} openList={openList} actions={actions}
        inCart={inCart} saved={marks.isSaved} cart={cart} openCart={openCart} width={shelf.width * shelf.columns + gap.card * (shelf.columns - 1)} side={shelf.side} />
        {i === 0 && inviting && <InstallInvite open={openInstall!} later={install!.later} />}</React.Fragment>)}
      <T size={12} center color="#4a6253" style={{ paddingTop: 8 }}>{storeTitle(store.store.display_name)} · NatureCare</T>
    </View>
  );
}
/** A shelf's height before it is drawn, so the page is as tall as it will be. */
function heightOf(s: Shelf, shelf: ReturnType<typeof useShelf>) {
  if (s.kind === "shelf") return (s.cover ? COVER : TITLE) + Math.ceil(s.entries.length / shelf.columns) * shelf.rowHeight;
  if (s.kind === "recent") return TITLE + RECENT + 48;
  if (s.kind === "pins") return TITLE + s.pins.length * (PIN + gap.card);
  return TITLE + s.routine.steps.length * 72 + 140;
}

/** The one company banner on the home: a threshold that is running (the administration's own), said once and quietly. */
function Threshold({ text }: { text: string }) {
  const theme = useUITheme();
  return (
    <Column><View style={[rtlRow, { gap: 8, minHeight: 40, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: theme.goldSoft, ...leaf(round.button) }]} testID="home-banner">
      <Sparkles size={18} color={theme.goldInk} /><T size={14} bold color={theme.goldInk} style={{ flex: 1 }}>{text}</T>
    </View></Column>
  );
}

function ShelfTitle({ title, all, label, side }: { title: string; all?: () => void; label?: string; side: number }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { height: TITLE, justifyContent: "space-between", paddingHorizontal: side }]}>
      <T size={18} bold accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
      {!!all && <Press onPress={all} label={label ?? `عرض كل ${title}`} testID={`all-${title}`}>
        <View style={[rtlRow, { gap: 2 }]}><T size={14} bold color={theme.brand}>عرض الكل</T><ChevronLeft size={18} color={theme.brand} /></View>
      </Press>}
    </View>
  );
}

const RECENT = 112, PIN = 184;
function ShelfView({ shelf: s, now, first, height, store, openList, actions, inCart, saved, cart, openCart, side, width }: {
  shelf: Shelf; now: boolean; first: boolean; height: number; store: OpenStore; openList: (v: StoreView) => void; actions: CardActions; inCart: Map<string, number>; saved: Set<string>;
  cart: CartApi; openCart: () => void; side: number; width: number;
}) {
  const theme = useUITheme();
  return (
    <Near height={height} now={now} testID={`section-${s.key}`}>
      {s.kind === "shelf" ? <>
        {s.cover ? <View style={{ paddingHorizontal: side, paddingTop: 8, paddingBottom: 12 }}>
          <Press onPress={() => openList({ sec: s.all.sec })} label={`${s.title}، ${productsText(s.total)}`} hint="يعرض المجموعة كاملة" testID={`open-${s.key}`} style={{ overflow: "hidden", justifyContent: "flex-start", ...leaf(round.panel) }}>
            <CollectionCover title={s.title} note={`${productsText(s.total)} · عرض الكل`} image={pictureOf(s.cover.product)} testID={`cover-${s.key}`} />
          </Press>
        </View> : <ShelfTitle side={side} title={s.title} label={`عرض كل ${s.title}، ${productsText(s.total)}`} all={s.total > s.entries.length ? () => openList(s.all.cat ? { cat: s.all.cat } : { sec: s.all.sec }) : undefined} />}
        {s.entries.length > 0 && <ProductGrid store={store} entries={s.entries} actions={actions} inCart={inCart} saved={saved} firstRows={first} />}
      </> : s.kind === "recent" ? <>
        <ShelfTitle side={side} title={s.title} all={s.entries.length > 4 ? () => openList({ sec: "recent" }) : undefined} />
        <Rail pad={side} gap={10} label={s.title}>
          {s.entries.map((e) => <Press key={e.product.id} onPress={() => actions.open(e.product.id)} label={e.parts.short} hint="يفتح صفحة المنتج" testID={`recent-${e.product.id}`} style={{ width: RECENT, justifyContent: "flex-start" }}>
            <Photo uri={pictureOf(e.product)} lazy={!first} style={{ width: RECENT, height: RECENT, borderWidth: 1, borderColor: theme.line, ...leaf(round.picture) }} />
            <T size={12} numberOfLines={2} style={{ height: 36, lineHeight: 18, marginTop: 4 }}>{arDigits(e.parts.short)}</T>
          </Press>)}
        </Rail>
      </> : s.kind === "pins" ? <>
        <ShelfTitle side={side} title={s.title} />
        <View style={{ paddingHorizontal: side, flexDirection: "row-reverse", flexWrap: "wrap", gap: gap.card }} testID="store-pins">
          {s.pins.map(({ entry, note }) => <Pin key={entry.product.id} store={store} entry={entry} note={note} actions={actions} qty={inCart.get(entry.product.id) ?? 0} width={width >= 640 ? (width - gap.card) / 2 : width} seller={store.store.display_name} />)}
        </View>
      </> : <Routine shelf={s} store={store} open={actions.open} cart={cart} openCart={openCart} side={side} />}
    </Near>
  );
}

/** Her own word about a product: the note leads, in a bubble of her voice, with the product beside it. */
function Pin({ store, entry, note, width, seller, actions, qty }: { store: OpenStore; entry: Entry; note: string; width: number; seller: string; actions: CardActions; qty: number }) {
  const theme = useUITheme();
  const { product: p, parts } = entry, { price, was } = cardPrice(store, p);
  return (
    <View style={{ width, minHeight: PIN, padding: 12, gap: 8, backgroundColor: theme.surfaceAlt, ...leaf(round.panel) }}>
      <Press onPress={() => actions.open(p.id)} hint="يفتح صفحة المنتج" testID={`pin-${p.id}`} label={[parts.short, price != null ? money(price) : "", note ? `${seller}: ${note}` : ""].filter(Boolean).join("، ")}>
        <View style={[rtlRow, { gap: 12 }]}>
          <Photo uri={pictureOf(p)} style={{ width: 108, height: 108, ...leaf(round.button) }} />
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
            {!!note && <T size={14} color={theme.ink} numberOfLines={3} style={{ lineHeight: 21 }}>«{note}»</T>}
            <T size={14} bold numberOfLines={2} style={{ lineHeight: 21 }}>{arDigits(parts.short)}</T>
            <View style={[rtlRow, { gap: 6 }]}>
              {price != null && <T size={16} bold color={theme.brand}>{money(price)}</T>}
              {was != null && <WasPrice text={money(was)} />}
            </View>
          </View>
        </View>
      </Press>
      <View style={[rtlRow, { gap: 8 }]}>
        <AddAct store={store} entry={entry} qty={qty} actions={actions} style={{ flex: 1 }} />
        {!!actions.ask && <Press onPress={() => actions.ask!(p.id)} label={`اسأل عن ${parts.short}`} testID={`ask-${p.id}`}
          style={{ height: ACT, paddingHorizontal: 14, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, ...leaf(round.button) }}>
          <View style={[rtlRow, { gap: 6 }]}><MessageCircle size={18} color={theme.brand} /><T size={14} bold color={theme.brand}>اسأل</T></View>
        </Press>}
      </View>
    </View>
  );
}

function Routine({ shelf, store, open, cart, openCart, side }: { shelf: Extract<Shelf, { kind: "routine" }>; store: OpenStore; open: (id: string) => void; cart: CartApi; openCart: () => void; side: number }) {
  const toast = useToast();
  const latest = useRef(cart);
  React.useEffect(() => { latest.current = cart; });
  const { byId } = catalogOf(store.products);
  const steps = shelf.routine.steps.map((step) => ({ step, entry: byId.get(step.product_id) })).filter((x): x is { step: typeof x.step; entry: Entry } => !!x.entry);
  const prices = steps.map(({ entry: { product: p } }) => {
    const option = p.options.find((o) => o.available) ?? p.options[0];
    return { price: optionPrice(store, p, option) ?? 0, was: option?.price ?? p.price };
  });
  const totals = routineTotals(prices);
  // A routine with a product that has options is opened step by step: which shade is hers to say.
  const chooses = steps.some(({ entry }) => entry.product.options.length > 0);
  return (
    <View style={{ paddingHorizontal: side, paddingTop: 8 }}>
      <ShowcaseRoutine testID={`routine-${shelf.routine.id}`} title={shelf.title} note={shelf.routine.note} count={`${arDigits(String(steps.length))} خطوات`}
        steps={steps.map(({ step, entry: { product: p, parts } }, i) => ({ key: p.id, number: arDigits(String(i + 1)), label: step.label, name: arDigits(parts.short), image: pictureOf(p), price: money(prices[i].price),
          was: prices[i].was && prices[i].was! > prices[i].price ? money(prices[i].was!) : null, dimmed: !p.available, note: p.available ? undefined : "نفد حالياً", onPress: () => open(p.id), hint: "يفتح صفحة المنتج" }))}
        total={money(totals.total)} was={totals.saving > 0 ? money(totals.was) : null} saving={totals.saving > 0 ? `توفّر ${money(totals.saving)}` : null}
        add={{ label: chooses ? "أضف ما لا يحتاج اختياراً" : "أضف الروتين إلى السلة", testID: `routine-add-${shelf.routine.id}`, onPress: () => {
          const { cart: now, dispatch } = latest.current;
          const plain = { ...shelf.routine, steps: shelf.routine.steps.filter((s) => !byId.get(s.product_id)?.product.options.length) };
          const result = addRoutine(now, store, plain), skipped = [...result.skipped, ...steps.filter(({ entry }) => entry.product.options.length).map(({ entry }) => ({ name: entry.parts.short, why: `اختر ${entry.product.option_name ?? "الخيار"} من صفحته` }))];
          if (result.cart !== now) dispatch({ type: "replace", cart: result.cart });
          toast.show({ title: result.added.length ? `أُضيفت ${arDigits(String(result.added.length))} خطوات إلى السلة` : "لم يُضف شيء", meaning: result.added.length ? "done" : "info",
            message: skipped.map((x) => `${x.name}: ${x.why}`).join("، ") || undefined, ...(result.added.length ? { action: { label: "السلة", onPress: openCart } } : {}) });
        } }} />
    </View>
  );
}
