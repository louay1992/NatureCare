import { ShelfTools } from "../glass/ShelfTools";
import { StudioHome, SetDetail, SetList } from "../v3/StudioHome";
import { forgetPhoto } from "../api";
import React, { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { CollectionCover, ShowcaseRoutine } from "@naturecare/ui/src/Showcase";
import { routineTotals, SHOWCASE_COVERS } from "@naturecare/ui/src/showcase";
import { useToast } from "@naturecare/ui/src/Toast";
import { addRoutine } from "../cart";
import { catalogOf, fold, shipsTo, type Entry } from "../catalog";
import { search } from "../find";
import { arDigits, money, productsText, storeTitle } from "../format";
import { homeShelves, SEC_TITLES, sectionEntries, type Shelf } from "../home";
import { InstallInvite } from "../InstallSheet";
import { invites } from "../installWay";
import { optionPrice, pictureOf, productOffers, replyHoursText, type OpenStore } from "../model";
import { NoticeBell } from "../NoticeBell";
import { isList } from "../route";
import { Sheet } from "../Sheet";
import { thresholdBenefit } from "../threshold";
import { useStorePhoto } from "../ui";
import type { CartApi } from "../useCart";
import { useInCart } from "../useShelfActions";
import { CartIcon, Grid, n, Picture, ProductCard } from "../v3/Catalog";
import { I } from "../v3/I";
import { Art, EmptyCollection, filterTotal, Header, Listing, SearchRow, Title, useTiles } from "../v3/Listing";
import { Page } from "../v3/Page";
import type { StoreScreenProps } from "./StoreScreen";

export function StoreScreen(props: StoreScreenProps) {
  const { store, view, setView, openList, leaveList, clearSearch, area, restore, page, openArea, cart, openCart } = props;
  const list = isList(view), tiles = useTiles(store);
  const [filtering, setFiltering] = useState(false);
  const filter = () => setFiltering(true);
  const typed = (q: string) => {
    if (!list) { if (q) openList({ q }); return; }
    const next = { ...view, q: q || undefined, was: undefined };
    if (isList(next)) setView(next); else clearSearch();
  };
  const place = store.store.code + "|" + JSON.stringify({ ...view, cart: undefined });
  const title = view.q ? "نتائج البحث" : view.cat ? store.categories.find((c) => c.id === view.cat)?.name :
    view.sec && /^(r|b)-/.test(view.sec) ? sectionEntries(store,catalogOf(store.products),view.sec)?.title : view.sec?.startsWith("c-") ? store.collections.find((c) => c.id === view.sec?.slice(2))?.name : SEC_TITLES[view.sec ?? "all"];
  const empty = view.sec === "recent" && props.marks.ready && !props.marks.recent.some((id) => catalogOf(store.products).byId.has(id));
  return <Page name={list ? "listing" : "home"} testID="store" page={page} scrollKey={place} restore={restore}>
    {!list && <Brand {...props} />}
    <div className="sticky">
      {list && <Header title={title ?? "المنتجات"} back={leaveList}><CartIcon cart={cart} open={openCart} /></Header>}
      {!empty && <SearchRow query={view.q ?? ""} change={typed} take={props.typing} area={area.chosen?.name} openArea={openArea}
        count={filterTotal(view)} filter={list ? filter : undefined} />}
    </div>
    {empty ? <EmptyCollection shop={props} go={() => setView({ sec: "all" })} />
      : !view.q && (view.sec==="b-collections"||view.sec==="b-routines") ? <SetList props={props} kind={view.sec.slice(2)} full/>
      : !view.q && view.sec && /^(r|c)-/.test(view.sec) && store.studio ? <SetDetail {...props}/>
      : list ? <Listing {...props} filterOpen={filtering} filter={filter} close={() => setFiltering(false)} province={area.chosen?.provinceName} categories={tiles.full} />
      : store.studio ? <StudioHome {...props}/> : <Home {...props} />}
  </Page>;
}

function Brand({ previewAvatar, previewCover, store, openSaved, chat, otherStore, openArea, area }: StoreScreenProps) {
  const [open, setOpen] = useState(false);
  const seller = store.store;
  const signedPhoto = useStorePhoto(seller.photo);
  const photo = previewAvatar || signedPhoto;
  const signedCover = useStorePhoto(open ? seller.cover_photo : undefined);
  const coverPhoto = previewCover || signedCover;
  const tone = SHOWCASE_COVERS[seller.cover] ?? SHOWCASE_COVERS.leaf;
  const name = storeTitle(seller.display_name);
  const hours = replyHoursText(seller.reply_hours);
  return <div className="top" data-testid="store-cover">
    <button className="brand" aria-label={name + " ومعلومات التوصيل"} onClick={() => setOpen(true)} style={{ minWidth: 0 }}>
      <img src={photo || "/v3/logo0.webp"} width={44} height={44} alt="" style={photo ? { borderRadius: "50%", objectFit:"cover" } : undefined}
        onError={e => { void forgetPhoto(photo); if (!e.currentTarget.src.endsWith("/v3/logo0.webp")) e.currentTarget.src = "/v3/logo0.webp"; }} />
      <span style={{ minWidth: 0 }}><bdi className="word" dir="ltr">NatureCare</bdi><span className="seller"><span style={{ whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>{name}</span><I name="down" size={14} /></span></span>
    </button>
    <div className="actions">
      {openSaved && <button className="ico" data-testid="open-saved" aria-label="المفضّلة" onClick={openSaved}><I name="heart" /></button>}
      <NoticeBell />
      {chat && <button className="ico" data-testid="open-chat" aria-label={"محادثة " + name} onClick={chat.open}><I name="chat" />
        {!!chat.unread && <i className="badge" data-testid="chat-unread">{n(chat.unread)}</i>}</button>}
    </div>
    <Sheet title={name} open={open} close={() => setOpen(false)} testID="store-info">
      <div className="v3" dir="rtl"><div className="stack">
        {coverPhoto ? <img src={coverPhoto} onError={() => void forgetPhoto(coverPhoto)} alt="" style={{ width: "100%", height: 128, objectFit: "cover", borderRadius: 18 }} />
          : <div aria-hidden="true" style={{ height: 8, borderRadius: 8, background: `linear-gradient(100deg,${tone.from},${tone.to})` }} />}
        <div className="row"><img alt="" width={54} height={54} src={photo || "/v3/logo0.webp"} onError={() => void forgetPhoto(photo)} /><div>{seller.welcome || name}<p className="small">{hours}</p></div></div>
        {seller.bio && <p>{seller.bio}</p>}
        {openArea && <button className="areaLine" onClick={() => { setOpen(false); openArea(); }}><I name="pin" /><span className="grow">{area.chosen?.name ?? "عنوان التوصيل"}</span><I name="left" /></button>}
        {otherStore && <button className="subtle wide" onClick={() => { setOpen(false); otherStore(); }}>فتح متجر آخر</button>}
      </div></div>
    </Sheet>
  </div>;
}

// Editorial artwork is only shown when its products are actually in the current seller's live catalog.
function Hero({ store, openList, actions }: StoreScreenProps) {
  const rail = useRef<HTMLDivElement>(null);
  const [alt, setAlt] = useState(false);
  const catalog = catalogOf(store.products);
  const { centella, oil } = useMemo(() => ({
    centella: search(catalog, "سنتيلا").some((e) => /skin\s*1004/i.test(e.product.name + " " + e.brand)),
    oil: search(catalog, "زيت السعد").find((e) => e.product.available && fold(e.product.name).includes("زيت السعد")),
  }), [catalog]);
  if (!centella && !oil) return null;
  return <div className="hero">
    <div ref={rail} className="slides" aria-label="مختارات العناية" onScroll={(e) => setAlt(Math.abs(e.currentTarget.scrollLeft) > e.currentTarget.clientWidth / 2)}>
      {centella && <button className="slide" onClick={() => openList({ q: "سنتيلا" })}>
        <img src="/v3/centella.webp" alt="" loading="eager" fetchPriority="high" decoding="async" /><span className="copy"><em dir="ltr">SKIN1004</em><strong>عالم السنتيلا</strong><span className="link">اكتشف المجموعة</span></span>
      </button>}
      {oil && <button className="slide oil" onClick={() => actions.open(oil.product.id)}>
        <img src="/v3/oil.webp" alt="" loading={centella ? "lazy" : "eager"} fetchPriority={centella ? "auto" : "high"} decoding="async" /><span className="copy"><em dir="ltr">NatureCare</em><strong>زيت السعد</strong><span className="link">اكتشف المنتج</span></span>
      </button>}
    </div>
    {centella && oil && <button aria-label="تغيير الغلاف" className={"heroDots" + (alt ? " alt" : "")} style={{ pointerEvents: "auto" }}
      onClick={() => { const el = rail.current; el?.scrollTo({ left: alt ? 0 : -el.clientWidth - 12 }); }}>
      <i className={!alt ? "sel" : ""} /><i className={alt ? "sel" : ""} /></button>}
  </div>;
}

function Home(props: StoreScreenProps) {
  const { store, marks, actions, cart, openList, openCart, openSections, install, openInstall, area } = props;
  const catalog = catalogOf(store.products), counts = useInCart(cart);
  const { rail } = useTiles(store);
  const [came] = useState(Date.now);
  const [useful] = useState(() => cart.cart.lines.length > 0 || marks.saved.length > 0);
  const inviting = !!install?.ready && !!openInstall && invites(install.way, install.invite, useful, came);
  const offer = store.thresholds?.[0];
  const all = () => openList({ sec: "all" });
  const { shelves, discovery, more } = useMemo(() => {
    const shelves = homeShelves(store, catalog, { columns: 2, recent: marks.recent, returning: true });
    const editorial = ["امبول السانتيلا الشاي", "امبول السانتيلا الهيمالايا", "ستيك السنتيلا", "باقة الكولاجين Medicube",
      "الكريم المرمم الهارت", "سيروم بيرتش", "زيت السعد", "شامبو الصبغة Dexe"];
    const hits = new Set<Entry>();
    for (const q of editorial) {
      const match = search(catalog, q).find((e) => e.product.available && e.product.price != null && pictureOf(e.product));
      if (match) hits.add(match);
    }
    const curated = hits.size >= 4 ? [...hits] : [];
    return { shelves, discovery: curated.slice(0, 4), more: curated.slice(4) };
  }, [store, catalog, marks.recent]);
  const wide = (entry: Entry, single: "pin" | "promo", note?: string) =>
    <ProductCard key={entry.product.id} entry={entry} single={single} store={store} qty={counts.get(entry.product.id) ?? 0}
      saved={marks.isSaved.has(entry.product.id)} actions={actions} note={note} openCart={openCart} />;
  const offers = discovery.length ? sectionEntries(store, catalog, "offers")?.entries ?? [] : [];
  const promo = offers.filter((e) => e.product.available && e.product.price != null && pictureOf(e.product) && !discovery.includes(e) && !more.includes(e))
    .sort((a, b) => (productOffers(store, b.product)[0]?.perPiece ?? 0) - (productOffers(store, a.product)[0]?.perPiece ?? 0))[0];
  const pins = discovery.length ? shelves.find((s) => s.kind === "pins") : undefined;
  const displayed = new Set([...discovery, ...more, ...(promo ? [promo] : [])]);
  const remaining = shelves.filter((s) => s !== pins && (s.kind !== "shelf" || s.cover || s.entries.some((e) => !displayed.has(e))));
  const pinRow = (s: Extract<Shelf, { kind: "pins" }>) => <><Title title={"من اختيار " + storeTitle(store.store.display_name)} />
    <div data-testid="store-pins" className="stack">{s.pins.map(({ entry, note }) => wide(entry, "pin", note))}</div></>;
  return <>
    <Hero {...props} />
    <Title title="تسوّق حسب القسم" label="كل الأقسام" open={openSections ?? all} />
    <div className="rail" data-testid="category-rail">
      {rail.map((tile) => <button key={tile.id} className="cat" onClick={() => openList(tile.target)} data-testid={"cat-" + tile.id} aria-label={tile.name}>
        <Art tile={tile} /><span>{tile.name}</span>
      </button>)}
    </div>
    <ShelfTools code={store.store.code} seller={store.store.display_name} title="اكتشف المنتجات" all={all}/>
    {!!discovery.length && <><Grid {...props} entries={discovery} /></>}
    {!!promo && <><Title title={productOffers(store, promo.product)[0]?.ends_at ? "عرض لفترة محدودة" : "عرض المتجر"} label="تفاصيل العرض" open={() => openList({ sec: "offers" })} />
      <section className="promo">
        <button onClick={() => actions.open(promo.product.id)} aria-label="تفاصيل العرض"><Picture uri={pictureOf(promo.product)} alt="غلاف العرض" /></button>
        {wide(promo, "promo")}
      </section></>}
    {pins && <section data-testid="section-pins">{pinRow(pins)}</section>}
    {!!more.length && <><Title title="المزيد من العناية" open={all} /><Grid {...props} entries={more} offset={4} /></>}
    {offer && <div className="subtle space" data-testid="home-banner"><I name="tag" size={18} />{thresholdBenefit(offer)} لطلبات {money(offer.min)} وأكثر</div>}
    {remaining.map((s, i) => <section key={s.key} data-testid={"section-" + s.key}>
      {s.kind === "pins" ? pinRow(s)
        : s.kind === "routine" ? <Routine shelf={s} store={store} open={actions.open} cart={cart} openCart={openCart} side={0} province={area.chosen?.provinceName} />
        : s.kind === "recent" ? <><Title title="شاهدت مؤخراً" open={() => openList({ sec: "recent" })} /><div className="rail">
          {s.entries.map((entry) => <button className="cat" key={entry.product.id} data-testid={"recent-" + entry.product.id} onClick={() => actions.open(entry.product.id)}>
            <Picture uri={pictureOf(entry.product)} /><span style={{ width: "100%", textOverflow: "ellipsis", overflow: "hidden" }}>{entry.parts.short}</span></button>)}</div></>
        : !promo && s.key === "offers" && s.entries.length === 1 ? <><Title title={productOffers(store, s.entries[0].product)[0]?.ends_at ? "عرض لفترة محدودة" : "عرض المتجر"} label="تفاصيل العرض" open={() => openList(s.all)} />
          <section className="promo"><button onClick={() => actions.open(s.entries[0].product.id)} aria-label="تفاصيل العرض"><Picture uri={pictureOf(s.entries[0].product)} alt="غلاف العرض" /></button>
            {wide(s.entries[0], "promo")}</section></>
        : <><Title title={s.title} open={() => openList(s.all)} />
          {s.cover && <button className="wide" data-testid={"open-" + s.key} onClick={() => openList(s.all)}>
            <CollectionCover title={s.title} note={productsText(s.total) + " · عرض الكل"} image={pictureOf(s.cover.product)} testID={"cover-" + s.key} />
          </button>}
          <Grid {...props} entries={s.entries.filter((entry) => !displayed.has(entry))} offset={4} /></>}
      {i === 0 && inviting && <InstallInvite open={openInstall!} later={install!.later} />}
    </section>)}
    <div className="pad"><button className="primary wide" role="link" onClick={all}>جميع المنتجات · {n(catalog.entries.length)}</button></div>
    <div className="end">{storeTitle(store.store.display_name)} · NatureCare</div>
  </>;
}

function Routine({ shelf, store, open, cart, openCart, side, province }: { shelf: Extract<Shelf, { kind: "routine" }>; store: OpenStore; open: (id: string) => void; cart: CartApi; openCart: () => void; side: number; province?: string }) {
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
          const plain = { ...shelf.routine, steps: steps.filter(({ entry }) => !entry.product.options.length && shipsTo(entry.product, province)).map(({ step }) => step) };
          const result = addRoutine(now, store, plain), skipped = [...result.skipped, ...steps.filter(({ entry }) => entry.product.options.length).map(({ entry }) => ({ name: entry.parts.short, why: `اختر ${entry.product.option_name ?? "الخيار"} من صفحته` }))];
          for (const { entry } of steps) if (!entry.product.options.length && !shipsTo(entry.product, province)) skipped.push({ name: entry.parts.short, why: "لا يصل إلى " + province });
          if (result.cart !== now) dispatch({ type: "replace", cart: result.cart });
          toast.show({ title: result.added.length ? `أُضيفت ${arDigits(String(result.added.length))} خطوات إلى السلة` : "لم يُضف شيء", meaning: result.added.length ? "done" : "info",
            message: skipped.map((x) => `${x.name}: ${x.why}`).join("، ") || undefined, ...(result.added.length ? { action: { label: "السلة", onPress: openCart } } : {}) });
        } }} />
    </View>
  );
}
