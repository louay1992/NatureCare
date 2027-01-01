// «بيع خاص»: what waits from his last sales, today's offer, and his goods by kind; a kind's products with the plus that never moves; what he
// marked and what he sold lately; a search and the camera. The cart stays in reach at the foot, whatever part he looks at.
import React, { useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Modal, ScrollView, View } from "react-native";
import { ViewportList } from "@naturecare/ui/src/ImageWindow";
import { Chip, L, LeafButton, LeafIcon, PageFrameProvider, PageList, PageScroll, PageTool, PaleFlower, PaperPage, Row, Rows, SearchField, Section, Squeeze, Strip, glow, leaf, readDailyDeals, useGutter, useLeaf, useLetters, usePageFrame, usePageList, useRoom, Picture } from "@naturecare/ui";
import { api } from "../../services/api";
import { vault } from "../../services/vault";
import { countAr, PIECES } from "../../domain/arabic";
import { ascii, money } from "../../domain/model";
import { privateOpen, type CartLine } from "../../domain/operations";
import { isFreeItem } from "../../domain/offers";
import { saleOpensBox } from "../../domain/packs";
import type { Preferences } from "../../domain/preferences";
import { recentSales } from "../../domain/salePreset";
import { SALES, SORTS, dealLeft } from "../../domain/sales";
import type { CatalogProduct, Order } from "../../domain/types";
import { BarcodeScanner } from "../BarcodeScanner";
import { familyPicture } from "../familyPicture";
import { Motion, UiContext } from "../primitives";
import { ProductRow, ProductTile, ProductsLoading, TilesLoading, type Rect } from "./Products";
import { ProductWindow } from "./ProductWindow";
import { Window } from "./parts";
import { useSaleList, type Criteria } from "./useSaleList";

type Part = "catalog" | "fav" | "recent";
type Kind = { name: string; total: number; available: number };
type GalleryProps = {
  scope: string; orders: Order[]; families: Kind[]; products: CatalogProduct[] | null; daily?: unknown; cart: CartLine[]; total: number; currency: string;
  offline: boolean; error: string; withProfit: boolean;
  /** The answer to his last sale never came: nothing new is written before it is asked for. */ lost: boolean;
  /** Goes back inside the page first; false when the page itself is to be left. */ innerBack: React.RefObject<(() => boolean) | null>;
  cartAnchor: React.RefObject<React.ElementRef<typeof View> | null>;
  onAdd: (p: CatalogProduct, from: Rect | null) => void; onChange: (p: CatalogProduct, count: number) => void; onCart: () => void;
  onSales: () => void; onSale: (order: Order) => void; onProfits: () => void; onRepeat: (order: Order) => void; /** Opens one product's stock and its movements; without it the product's window does not offer them. */ onMoves?: (productId: string, product: CatalogProduct) => void; onSettings: () => void;
  onRetry: () => void; onPrefs: (change: Partial<Preferences>) => void; notify: (message: string, error?: boolean) => void;
};

export function SaleGallery(props: GalleryProps) {
  const { scope, orders, families, products, daily, cart, currency, offline, error, withProfit, lost, innerBack, onAdd, onChange, onCart, onSales, onSale, onRepeat, onMoves, onRetry, notify } = props;
  const { prefs } = useContext(UiContext), c = useLeaf(), side = useGutter(), { width } = useRoom(), letters = useLetters(), frame = usePageFrame();
  const [{ text, exactId }, find] = useState<{ text: string; exactId?: string }>({ text: "" }), [searching, setSearching] = useState(false);
  const [category, setCategory] = useState<string | null>(null), [first, setFirst] = useState<string | null>(null), [chosen, choose] = useState<Part>();
  const [scanner, setScanner] = useState(false), [open, setOpen] = useState(""), [menu, setMenu] = useState(false), [way, setWay] = useState<"forward" | "back" | "fade">("fade");

  /* ---- what he marked ---- */
  const storage = "sale-favourites-" + scope, [saved, store] = useState<string[] | null>(null), saving = useRef(false);
  useEffect(() => {
    let live = true;
    void vault.get<string[]>(storage).then((ids) => { if (live) store(Array.isArray(ids) ? ids : []); }).catch(() => { if (live) store([]); });
    return () => { live = false; };
  }, [storage]);
  const favourites = useMemo(() => new Set(saved), [saved]);
  const favourite = async (id: string) => {
    if (!saved || saving.current) return;
    saving.current = true;
    const ids = favourites.has(id) ? saved.filter((x) => x !== id) : [...saved, id];
    try { await vault.set(storage, ids); store(ids); }
    catch { notify("تعذّر حفظ المفضّلة على الجهاز", true); }
    finally { saving.current = false; }
  };

  /* ---- the part he looks at ---- */
  const last = useMemo(() => recentSales(orders), [orders]);
  const recent = useMemo(() => [...new Set(last.flatMap((o) => o.order_items.filter((i) => !isFreeItem(i)).map((i) => i.product_id).filter((id): id is string => !!id)))], [last]);
  const query = ascii(text.trim()).toLowerCase();
  const part: Part = chosen ?? ((prefs.saleStart === "fav" && saved && !saved.length) || (prefs.saleStart === "recent" && !recent.length) ? "catalog" : prefs.saleStart);
  const kinds = useMemo(() => {
    const shown = families.filter((k) => !prefs.saleAvailable || k.available > 0), at = shown.findIndex((k) => k.name === first);
    return at > 0 ? { all: shown, chips: [shown[at], ...shown.filter((_, n) => n !== at)] } : { all: shown, chips: shown };
  }, [families, prefs.saleAvailable, first]);
  const home = part === "catalog" && !searching && !category;
  const criteria = useMemo<Criteria | null>(() => {
    if (home) return null;
    const base = { available: prefs.saleAvailable };
    if (exactId) return { ...base, ids: [exactId] };
    if (searching) return query ? { ...base, search: query } : { ...base, ids: recent.slice(0, 8) };
    return part === "fav" ? { ...base, ids: [...favourites] } : part === "recent" ? { ...base, ids: recent } : category ? { ...base, category } : base;
  }, [home, exactId, searching, query, part, category, recent, favourites, prefs.saleAvailable]);
  const { current, retained, refreshing, problem, more, loadMore, keep, retry } = useSaleList({ criteria, products, offline, error, typed: !!query && !exactId });
  const pieces = cart.reduce((n, l) => n + l.qty, 0), counts = new Map(cart.map((l) => [l.product.id, l.qty])), inCart = (id: string) => counts.get(id) ?? 0;

  /* ---- the way back ---- */
  const back = (): boolean => {
    if (searching) { setWay("back"); setSearching(false); find({ text: "" }); return true; }
    if (category) { setWay("back"); setCategory(null); return true; }
    if (pieces) notify("سلتك محفوظة: " + countAr(pieces, PIECES));
    return false;
  };
  useImperativeHandle(innerBack, () => back);
  const openKind = (name: string) => { setWay("forward"); choose("catalog"); setFirst(name); setCategory(name); };

  /* ---- today's offer: the product is found by its number, not by a name two products may share ---- */
  const deals = useMemo(() => readDailyDeals(daily), [daily]);
  const today = deals.live ? (products ?? []).find((p) => p.id === deals.live!.product_id) : undefined;
  const focus = open ? [current?.rows, products, cart.map((l) => l.product)].flatMap((list) => list ?? []).find((p) => p.id === open) : undefined;

  const view = searching ? "search" : category ? "kind-" + category : part, asGrid = prefs.saleLayout === "grid" && width >= 335 && !searching;
  // Every part of the page keeps its own place: a kind he opens begins at its top, and the kinds stand where he left them.
  const [places] = useState(() => new Map<string, number>());
  const placed = useMemo(() => (view === "catalog" ? frame : { ...frame, kept: { read: () => places.get(view) ?? 0, keep: (y: number) => { places.set(view, y); } } }), [frame, view, places]);
  useEffect(() => { for (const id of [...places.keys()]) if (id !== view && (id.startsWith("kind-") || id === "search")) places.delete(id); }, [places, view]);

  const scan = <PageTool key="scan" icon="scan" label="مسح باركود البيع" disabled={offline || !products} onPress={() => setScanner(true)} />;
  const tools = [
    <PageTool key="find" testID="sale-find" icon="search" label="ابحث عن منتج" onPress={() => { setWay("forward"); setSearching(true); }} />, scan,
    <PageTool key="more" testID="sale-settings" icon="more" label="مبيعاتي وإعدادات البيع" onPress={() => setMenu(true)} />,
  ];
  const parts = (
    <Strip label="أصناف البيع" inset={side} value={part} onChange={(next) => { setWay("fade"); choose(next); }} items={[
      { key: "catalog", label: "التصنيفات", testID: "sale-part-catalog" }, { key: "fav", label: "المفضّلة", testID: "sale-part-fav" }, { key: "recent", label: "الأخيرة", testID: "sale-part-recent" },
    ]} />
  );
  const chips = <KindChips kinds={kinds.chips.map((k) => k.name)} value={category ?? ""} onChange={(name) => { setWay("fade"); setCategory(name); }} />;

  const waits = useMemo(() => privateOpen(orders), [orders]);
  const line = (p: CatalogProduct, eyebrow?: string) => (
    <ProductRow key={p.id} p={p} count={inCart(p.id)} eyebrow={eyebrow} category={p.category ?? category ?? undefined} disabled={offline || refreshing} opensBox={saleOpensBox(p, retained?.boxes ?? [], inCart(p.id) + 1)}
      onAdd={add} onChange={onChange} onOpen={(one) => setOpen(one.id)} />
  );
  const add = (p: CatalogProduct, from: Rect | null) => { if (prefs.saleQuick || inCart(p.id)) onAdd(p, from); else setOpen(p.id); };
  const words = {
    offline: <Nothing icon="clock" title="الأسعار والكميات تحتاج اتصالاً" note={pieces ? "ما في سلتك محفوظ. تظهر المنتجات حين يعود الاتصال." : "تظهر المنتجات حين يعود الاتصال."} />,
    error: <Nothing alert icon="info" title="تعذّر تحميل المنتجات" note={[error || problem, pieces ? "سلتك كما هي." : ""].filter(Boolean).join(" ")} action={<LeafButton kind="second" icon="refresh" label="أعد المحاولة" onPress={() => (error ? onRetry() : retry())} />} />,
  };

  /* ---- the kinds ---- */
  const columns = Math.max(2, Math.floor((Math.min(width, 760) - side * 2 + 12) / ((letters >= 1.3 ? 132 : 98) + 12))), tile = Math.floor((Math.min(width, 760) - side * 2 - 12 * (columns - 1)) / columns);
  const directory = (
    <PageScroll testID={products ? "sale-directory" : undefined}>
      {lost ? <Rows><Row testID="sale-lost" icon="replyWait" tone="warn" title="بيعك الأخير لم تُعرف نتيجته" note="تحقّق منه قبل أي بيع جديد" onPress={onCart} /></Rows>
        : waits.length === 1 ? <Rows><Row testID="sale-waits" icon="hourglass" tone="warn" title={`البيع ${waits[0].order_no} لم يُسلَّم بعد`} note={`${countAr(waits[0].order_items.reduce((n, i) => n + Number(i.qty), 0), PIECES)}، ${money(waits[0].total, currency)}`} onPress={() => onSale(waits[0])} /></Rows>
        : waits.length > 1 ? <Rows><Row testID="sale-waits" icon="hourglass" tone="warn" title={`${countAr(waits.length, SALES)} لم تُسلَّم بعد`} note={money(waits.reduce((n, o) => n + Number(o.total), 0), currency)} onPress={onSales} /></Rows> : null}
      {offline ? words.offline : error ? words.error : !products ? <TilesLoading columns={columns} width={tile} /> : (
        <>
          {today && deals.live && line(today, `عرض اليوم، ${dealLeft(deals.live.ends_at)}`)}
          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", columnGap: 12, rowGap: 18, paddingTop: 10 }}>
            {kinds.all.map((kind, n) => <KindTile key={kind.name} testID={"sale-category-" + n} kind={kind} width={tile} onPress={() => openKind(kind.name)} />)}
          </View>
          {!kinds.all.length && <Nothing icon="boxes" title="لا شيء عندك للبيع الآن" note="حين تستلم مناقلة تظهر تصنيفاتها هنا." />}
        </>
      )}
    </PageScroll>
  );

  /* ---- products ---- */
  const again = last[0], room = usePageListRoom(side), cells = asGrid ? Math.max(1, Math.floor((Math.min(width, 760) - side * 2 + 14) / (148 * Math.max(1, letters * 0.92) + 14))) : 1, cell = Math.floor((Math.min(width, 760) - side * 2 - 14 * (cells - 1)) / cells);
  const waiting = !offline && !error && !problem && (!products || !retained);
  const empty = part === "fav" && !searching
    ? <Nothing icon="star" title="لا مفضّلة بعد" note="المس أي منتج ثم «أضفه إلى المفضّلة»، فتجد ما تبيعه كثيراً هنا أولاً." action={<LeafButton kind="second" label="اعرض التصنيفات" onPress={() => { setWay("fade"); choose("catalog"); }} />} />
    : part === "recent" && !searching ? <Nothing icon="replyHistory" title="لا مبيعات خاصة بعد" note="ما تبيعه يظهر هنا لتعود إليه بسرعة." />
    : searching ? (query ? <Nothing icon="search" title="لا منتج مطابق" note="جرّب كلمة واحدة من الاسم." action={<LeafButton kind="second" icon="scan" label="امسح الباركود" onPress={() => setScanner(true)} />} /> : null)
    : <Nothing icon="boxes" title="لا متاح في هذا التصنيف" note="أظهر النافد من إعدادات البيع إن أردت أن تراه." />;
  const over = (
    <View>
      {searching && !query && <L size={14} color={c.muted} style={{ paddingTop: 6 }}>اكتب جزءاً من الاسم، أو امسح الباركود على العبوة.</L>}
      {searching && !query && recent.length > 0 && <Section title="بعتها أخيراً" />}
      {part === "recent" && !searching && again && !pieces && products && !offline && (
        <Rows><Row testID="sale-repeat" icon="replyHistory" title={"كرّر البيع " + again.order_no} note={countAr(again.order_items.reduce((n, i) => n + Number(i.qty), 0), PIECES) + "، بأسعار اليوم والمتاح الآن"} onPress={() => onRepeat(again)} /></Rows>
      )}
      {offline ? words.offline : error || (problem && !current) ? words.error : waiting && !(searching && !query && !recent.length) ? <ProductsLoading /> : null}
    </View>
  );
  const list = (
    <PageList>
      <ViewportList key={"list-" + cells} data={retained?.rows ?? []} keyExtractor={(p) => p.id} numColumns={cells} columnWrapperStyle={cells > 1 ? { gap: 14, flexDirection: "row-reverse" } : undefined}
        contentContainerStyle={[room, cells > 1 && { rowGap: 24 }]} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={7} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} keyboardDismissMode="on-drag"
        ListHeaderComponent={over} ListEmptyComponent={current && !offline && !error ? empty ?? undefined : undefined}
        ListFooterComponent={retained && retained.total > retained.rows.length ? (
          <View style={{ paddingTop: 14 }}>
            {!!problem && !!current && <L center color={c.red} accessibilityRole="alert">{problem}</L>}
            <LeafButton testID="sale-more" kind="quiet" label={`اعرض المزيد، بقي ${countAr(retained.total - retained.rows.length, SORTS)}`} busy={more || refreshing} onPress={() => void loadMore()} />
          </View>
        ) : undefined}
        renderItem={({ item }) => (
          <View pointerEvents={refreshing ? "none" : "auto"} accessibilityState={{ busy: refreshing }} style={{ opacity: refreshing ? 0.5 : 1 }}>
            {cells > 1 ? <ProductTile p={item} width={cell} count={inCart(item.id)} category={item.category ?? category ?? undefined} disabled={refreshing} opensBox={saleOpensBox(item, retained?.boxes ?? [], inCart(item.id) + 1)} onAdd={add} onChange={onChange} onOpen={(one) => setOpen(one.id)} />
              : line(item)}
          </View>
        )} />
    </PageList>
  );

  const foot = lost ? <LeafButton testID="sale-cart" kind="gold" icon="replyWait" label="تحقّق من البيع الأخير" onPress={onCart} />
    : pieces ? <CartButton pieces={pieces} total={props.total} currency={currency} anchor={props.cartAnchor} onPress={onCart} /> : undefined;
  return (
    <PageFrameProvider value={placed}>
      <PaperPage testID="sale-page" title={category ?? "بيع خاص"} back={frame.back} backLabel={searching ? "العودة من البحث" : category ? "عد إلى التصنيفات" : undefined}
        middle={searching ? <SearchField testID="sale-search" label="ابحث عن منتج" placeholder="اسم المنتج أو رقمه" value={text} onChange={(value) => find({ text: value })} autoFocus /> : undefined}
        tools={searching ? scan : tools} strip={searching ? undefined : category ? chips : parts} foot={foot}>
        <Motion identity={"sale-" + view} kind={way}>{home ? directory : list}</Motion>
      </PaperPage>
      {scanner && (
        <Modal visible transparent onRequestClose={() => setScanner(false)}>
          <BarcodeScanner title="امسح لتبيع" hint="امسح المنتج لترى سعره والمتاح منه قبل إضافته." onClose={() => setScanner(false)}
            onCode={async (code) => {
              const result = await api.saleSelection({ barcode: ascii(code).trim() }), match = result.products[0];
              if (!match) return { kind: "missing", title: "الصنف غير موجود" };
              if (match.available <= 0 && prefs.saleAvailable) return { kind: "missing", title: "نفد الصنف" };
              if (products && !offline) keep({ available: prefs.saleAvailable, ids: [match.id] }, result, products);
              setSearching(true); find({ text: code, exactId: match.id }); setScanner(false);
              return { kind: "close" };
            }} />
        </Modal>
      )}
      {focus && <ProductWindow p={focus} count={inCart(focus.id)} currency={currency} withProfit={withProfit} starred={favourites.has(focus.id)} canStar={!!saved} onStar={() => void favourite(focus.id)} onMoves={onMoves && (() => { setOpen(""); onMoves(focus.id, focus); })} offline={offline}
        category={focus.category ?? category ?? undefined} onAdd={() => onAdd(focus, null)} onChange={(n) => onChange(focus, n)} onCart={() => { setOpen(""); onCart(); }} onClose={() => setOpen("")} />}
      {menu && <SaleMenu {...props} waits={waits.length} last={again} canRepeat={!!products && !offline && !pieces} onClose={() => setMenu(false)} />}
    </PageFrameProvider>
  );
}

function usePageListRoom(side: number) {
  const { contentContainerStyle } = usePageList();
  return { ...contentContainerStyle, paddingHorizontal: side, flexGrow: 1 };
}

/** The kinds as choices over a kind's products; the one he opened stands first. */
function KindChips({ kinds, value, onChange }: { kinds: string[]; value: string; onChange: (name: string) => void }) {
  const side = useGutter(), scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" accessibilityLabel="التصنيف" keyboardShouldPersistTaps="handled" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      style={{ marginHorizontal: -side, flexGrow: 0 }} contentContainerStyle={{ flexDirection: "row-reverse", flexGrow: 1, gap: 9, paddingHorizontal: side }}>
      {kinds.map((name) => <Chip key={name} role="radio" label={name} on={name === value} onPress={() => { if (name !== value) onChange(name); }} />)}
    </ScrollView>
  );
}

function KindTile({ kind, width, onPress, testID }: { kind: Kind; width: number; onPress: () => void; testID: string }) {
  const c = useLeaf(), wide = Math.min(width, 122), gone = kind.available <= 0, note = gone ? "لا متاح الآن" : countAr(kind.available, SORTS);
  return (
    <Squeeze testID={testID} accessibilityRole="button" accessibilityLabel={kind.name} accessibilityHint={"يعرض منتجات التصنيف، " + note} onPress={onPress} style={{ width }} face={{ alignItems: "center" }}>
      <View style={{ width: wide, height: Math.round(wide / 1.1), borderRadius: 28, borderBottomLeftRadius: 10, overflow: "hidden", backgroundColor: c.tint, marginBottom: 8 }}>
        <Picture source={familyPicture(kind.name)} accessible={false} accessibilityIgnoresInvertColors resizeMode="cover" style={[{ width: "100%", height: "100%" }, gone && { opacity: 0.5 }]} />
      </View>
      <L center weight={600} style={{ lineHeight: undefined }}>{kind.name}</L>
      <L center size={13} color={c.muted} style={{ lineHeight: undefined, marginTop: 2 }}>{note}</L>
    </Squeeze>
  );
}

/** Nothing here: the pale flower, what it means, and the way on. */
export function Nothing({ icon, title, note, action, alert }: { icon: string; title: string; note?: string; action?: React.ReactNode; alert?: boolean }) {
  const c = useLeaf();
  return (
    <View accessibilityRole={alert ? "alert" : undefined} style={{ alignItems: "center", paddingTop: 44, paddingBottom: 24, paddingHorizontal: 12, gap: 6 }}>
      <PaleFlower icon={icon} />
      <L center size={20} weight={700} style={{ marginTop: 12 }}>{title}</L>
      {!!note && <L center color={c.muted} style={{ maxWidth: 330 }}>{note}</L>}
      {!!action && <View style={{ marginTop: 14 }}>{action}</View>}
    </View>
  );
}

/** The cart at the foot: how many pieces, what they come to. */
function CartButton({ pieces, total, currency, onPress, anchor }: { pieces: number; total: number; currency: string; onPress: () => void; anchor: React.RefObject<React.ElementRef<typeof View> | null> }) {
  const c = useLeaf();
  return (
    <Squeeze testID="sale-cart" accessibilityRole="button" accessibilityLabel={`السلة، ${countAr(pieces, PIECES)}، ${money(total, currency)}`} onPress={onPress}
      face={[{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 12, minHeight: 56, paddingHorizontal: 20, paddingVertical: 9, backgroundColor: c.action, boxShadow: glow(c.action) }, leaf("body")]}>
      <View ref={anchor} collapsable={false} style={{ width: 26, height: 26, alignItems: "center", justifyContent: "center" }}>
        <LeafIcon name="cart" size={24} color="#FFFFFF" />
        <View style={{ position: "absolute", top: -9, left: -11, minWidth: 21, height: 21, paddingHorizontal: 5, borderRadius: 11, borderBottomLeftRadius: 4, backgroundColor: c.ivory, alignItems: "center", justifyContent: "center" }}>
          <L size={13} weight={700} color={c.onIvory} maxFontSizeMultiplier={1.15} style={{ lineHeight: 20 }}>{pieces}</L>
        </View>
      </View>
      <L testID="sale-cart-total" size={17} weight={700} color="#FFFFFF" style={{ lineHeight: undefined }}>{"السلة، " + money(total, currency)}</L>
    </Squeeze>
  );
}

/** «بيعك الخاص»: his sales and his profits, the last sale again, and how the goods are shown. */
function SaleMenu({ waits, last, canRepeat, withProfit, onClose, onSales, onProfits, onRepeat, onRetry, onSettings, onPrefs, notify, offline }: GalleryProps & { waits: number; last?: Order; canRepeat: boolean; onClose: () => void }) {
  const { prefs } = useContext(UiContext), { width } = useRoom(), close = useRef<(() => void) | null>(null);
  const go = (then: () => void) => () => { onClose(); then(); };
  return (
    <Window title="بيعك الخاص" onClose={onClose} closeRef={close}>
      <Rows>
        <Row testID="sale-mine" icon="cart" title="مبيعاتي" note={waits ? `${countAr(waits, SALES)} بانتظار التسليم` : "كل ما بعته بنفسك"} onPress={go(onSales)} />
        <Row testID="sale-profits" icon="chart" title="أرباحي" note={withProfit ? "ربحك من مبيعاتك المسلّمة" : "إضافة الربح متوقفة"} onPress={go(onProfits)} />
        {last && canRepeat && <Row testID="sale-again" icon="replyHistory" title={"كرّر البيع " + last.order_no} note="بأسعار اليوم والمتاح الآن" onPress={go(() => onRepeat(last))} />}
        <Row icon="refresh" title="حدّث الأسعار والكميات" disabled={offline} onPress={go(() => { onRetry(); notify("تُحدَّث الأسعار والكميات الآن"); })} />
      </Rows>
      <View style={{ height: 10 }} />
      <Rows>
        <Row testID="sale-hide-gone" title="أخفِ ما نفد" mark="switch" on={prefs.saleAvailable} onPress={() => onPrefs({ saleAvailable: !prefs.saleAvailable })} />
        {width >= 335 && <Row testID="sale-grid" title="اعرضها شبكة صور" mark="switch" on={prefs.saleLayout === "grid"} onPress={() => onPrefs({ saleLayout: prefs.saleLayout === "grid" ? "list" : "grid" })} />}
        <Row testID="sale-preferences" icon="sliders" title="كل إعدادات البيع والربح" onPress={go(onSettings)} />
      </Rows>
    </Window>
  );
}
