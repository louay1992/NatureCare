import { categoryLabel, homeCategories } from "../glass/categoryArt";
import { ShelfTools, discovery } from "../glass/ShelfTools";
import { forgetPhoto } from "../api";
import React, { useEffect, useRef, useState } from "react";
import { useToast } from "@naturecare/ui/src/Toast";
import { isShowing, type Banner } from "../../../../packages/naturecare-ui/src/studio";
import { catalogOf, shipsTo, type Entry } from "../catalog";
import { cartReducer, lineFor, maxQty } from "../cart";
import { arDigits, money, productsText } from "../format";
import { sectionEntries } from "../home";
import { pictureOf, cardPrice, optionPrice } from "../model";
import type { StoreScreenProps } from "../screens/StoreScreen";
import { useStorePhoto } from "../ui";
import { Grid, Picture } from "./Catalog";
import { visibleImage } from "./imageLoading";
import { I } from "./I";
import { Art, Title, useTiles } from "./Listing";

type Props = StoreScreenProps;
// A store poster can be moved below several shelves. Keep the image's
// original src, positioning and error handler intact when setting priority.
function prioritizePoster(primary: boolean, content: React.ReactElement<{ children: React.ReactNode }>) {
  return React.Children.map(content.props.children, (node) => {
    if (!React.isValidElement<React.ComponentPropsWithRef<"img">>(node) || node.type !== "img") return node;
    return React.cloneElement(node, {
      ref: visibleImage, loading: primary ? "eager" : "lazy",
      fetchPriority: primary ? "high" : "auto", decoding: "async",
    });
  });
}
function Poster({ ad, primary, total }: { primary: boolean; ad: Banner & { preview?: string }; total?: number }) {
  const url = useStorePhoto(ad.path);
  const picture = ad.image === "upload" ? ad.preview || url : "/v3/" + ad.image + ".webp";
  const centella = ad.image === "centella" && ad.id === "centella" && ad.title === "عالم السنتيلا";
  const oil = ad.image === "oil" && ad.id === "oil" && ad.title === "زيت السعد";
  return prioritizePoster(primary,
    <>
      {picture && <img alt="" src={picture} onError={() => void forgetPhoto(picture)} style={{ objectPosition: ad.x + "% " + ad.y + "%" }} />}
      {(!ad.plain || !picture) && (
        <span className={"posterText" + (centella || oil ? " signature5" : "")}>
          {ad.brand && <em dir="ltr">{ad.brand}</em>}
          <b>{ad.title}</b>
          {centella && <small>{total === 4 ? "أربع تركيبات لعناية أقرب لبشرتك" : "تركيبات لعناية أقرب لبشرتك"}</small>}
          {oil && <small>زيت طبيعي معصور على البارد</small>}
          <span>
            {ad.button || "اكتشف الآن"}
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
              strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
          </span>
        </span>
      )}
    </>
  );
}
// The editorial fallback exists only for legacy stores without a studio.
// An empty, paused, expired or out-of-stock seller carousel stays empty.
export function Posters({ store, openList, actions, marks, editorial }: Props & { editorial?: Banner[] }) {
  const [index, show] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [now, tick] = useState(Date.now);
  const [paused, pause] = useState(false);
  const start = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppress = useRef(0);
  const catalog = catalogOf(store.products);
  const eligible = (ad: Banner, at: number) =>
    isShowing(ad, at) &&
    (ad.type === "product"
      ? catalog.byId.get(ad.dest)?.product.available
      : ad.type === "category"
        ? store.products.some((p) => p.available && p.category_id === ad.dest)
        : editorial ? ad.id === "centella"
        : sectionEntries(store, catalog, "b-" + ad.dest, marks.recent)?.entries.some((e) => e.product.available));
  const list = (editorial ?? store.studio?.ads ?? []).filter((a) => eligible(a, now));
  const count = list.length,
    selected = index % Math.max(1, count),
    ad = list[selected];
  useEffect(() => {
    const dates = (store.studio?.ads ?? []).flatMap((a) => [a.start, a.end])
      .filter(Boolean)
      .map((s) => Date.parse(s + ":00+03:00"))
      .filter((t) => t > now);
    const id = dates.length
      ? setTimeout(() => tick(Date.now()), Math.min(2147483647, Math.max(1, Math.min(...dates) - Date.now() + 5)))
      : undefined;
    const refresh = () => tick(Date.now());
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [store, now]);
  useEffect(() => {
    if (count < 2 || paused || !box.current) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    const watch = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    watch.observe(box.current);
    const id = setInterval(() => {
      if (visible && !document.hidden && !reduced.matches) show((n) => (n + 1) % count);
    }, 5200);
    return () => {
      clearInterval(id);
      watch.disconnect();
    };
  }, [count, paused]);
  if (!ad) return null;
  const total = !editorial && ad.type === "set" && ad.id === "centella"
    ? sectionEntries(store, catalog, "b-" + ad.dest, marks.recent)?.entries.length : undefined;
  const move = (offset: number) => { pause(true); show((selected + offset + count) % count); };
  const featured = editorial || store.studio?.sections.find(section => !section.hide)?.id === "ads";
  return (
    <div className="posters" ref={box} role="region" aria-label="مختارات المتجر" aria-roledescription="عارض شرائح"
      onFocus={e => { if (e.target.matches(":focus-visible")) pause(true); }}
      onPointerEnter={e => { if (e.pointerType === "mouse") pause(true); }}
      onKeyDown={e => {
        if (count < 2 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        move(e.key === "ArrowLeft" ? 1 : -1);
      }}>
      <button className={"poster " + ad.image} aria-label={ad.title}
        onPointerDown={e => {
          suppress.current = 0;
          if (count < 2 || !e.isPrimary || e.button !== 0) return;
          start.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => { start.current = null; }}
        onLostPointerCapture={() => { start.current = null; }}
        onPointerUp={e => {
          const first = start.current;
          if (!first || first.id !== e.pointerId) return;
          start.current = null;
          const dx = e.clientX - first.x;
          if (Math.abs(dx) > Math.max(34, Math.abs(e.clientY - first.y) * 1.2)) {
            suppress.current = e.timeStamp + 380;
            move(dx > 0 ? 1 : -1);
          }
        }}
        onClick={e => {
          if (e.detail && e.timeStamp < suppress.current) return;
          if (!eligible(ad, new Date().getTime())) { tick(new Date().getTime()); return; }
          if (ad.type === "product") actions.open(ad.dest);
          else if (editorial) openList({ q: "سنتيلا" });
          else openList(ad.type === "category" ? { cat: ad.dest } : { sec: "b-" + ad.dest });
        }}>
        <Poster key={ad.id} ad={ad} primary={!!featured} total={total} />
        {!ad.plain && ad.image !== "upload" && <span key={"shine-" + ad.id} className="botanic5" aria-hidden="true">
          <i /><i /><i />
        </span>}
      </button>
      {count > 1 && <>
        <div className="posterDots" dir="rtl">
          {list.map((a, i) => (
            <button key={a.id} aria-label={a.title} aria-pressed={selected === i} onClick={() => { pause(true); show(i); }}>
              <i />
            </button>
          ))}
        </div>
        <button className="posterMotion5" aria-label={paused ? "تشغيل الإعلانات" : "إيقاف الإعلانات"}
          onClick={() => pause(!paused)}>
          <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d={paused ? "M4 2v12l10-6Z" : "M3 2h3v12H3Zm7 0h3v12h-3Z"} />
          </svg>
        </button>
      </>}
    </div>
  );
}

function SetTile({
  entries,
  cover,
  title,
  note,
  routine,
  open,
}: {
  entries: Entry[];
  cover?: string;
  title: string;
  note?: string;
  routine: boolean;
  open?: () => void;
}) {
  const order = cover ? [...entries].sort((a, b) => Number(b.product.id === cover) - Number(a.product.id === cover)) : entries;
  const content = (
    <>
      <span className="studioMontage">
        {order.slice(0, 3).map((e) => (
          <span key={e.product.id}>
            <Picture uri={pictureOf(e.product)} />
          </span>
        ))}
      </span>
      <span className="grow">
        <small>{routine ? arDigits(String(entries.length)) + " خطوات" : productsText(entries.length)}</small>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
      {open && <I name="left" />}
    </>
  );
  const style = "studioSet" + (routine ? " routine" : "");
  return open ? (
    <button className={style} onClick={open}>
      {content}
    </button>
  ) : (
    <div className={style}>{content}</div>
  );
}
export function SetList({ props, kind, full = false }: { props: Props; kind: string; full?: boolean }) {
  const { store, openList } = props;
  const catalog = catalogOf(store.products);
  const routine = kind === "routines";
  const cards = routine
    ? store.routines.map((r) => ({ name: r.name, note: r.note, sec: "r-" + r.id, cover: undefined }))
    : store.collections.map((c) => ({ name: c.name, note: undefined, sec: "c-" + c.id, cover: c.cover }));
  const title = store.studio?.sections.find((s) => s.id === kind)?.title ?? (routine ? "روتينات العناية" : "المجموعات");
  if (!cards.length) return null;
  return (
    <section>
      {!full && <Title title={title} open={() => openList({ sec: "b-" + kind })} />}
      {cards.slice(0, full ? undefined : 2).map((c) => (
        <SetTile
          key={c.sec}
          entries={sectionEntries(store, catalog, c.sec)?.entries ?? []}
          routine={routine}
          title={c.name}
          note={c.note}
          cover={c.cover}
          open={() => openList({ sec: c.sec })}
        />
      ))}
    </section>
  );
}

export function SetDetail(props: Props) {
  const { store, view, cart, openCart, area } = props;
  const toast = useToast();
  const [options, select] = useState<Record<string, string>>({});
  const sec = view.sec!;
  const routine = store.routines.find((r) => "r-" + r.id === sec),
    group = store.collections.find((c) => "c-" + c.id === sec);
  const result = sectionEntries(store, catalogOf(store.products), sec);
  if (!result?.entries.length) return <p>هذه المجموعة غير متاحة حالياً.</p>;
  const { entries, title } = result;
  const choices = entries.filter((e) => e.product.options.length);
  const total = entries.reduce((sum, { product: p }) => {
    const o = p.options.find((o) => o.id === options[p.id] && o.available);
    return sum + ((o ? optionPrice(store, p, o) : cardPrice(store, p).price) ?? 0);
  }, 0);
  const add = () => {
    let next = cart.cart;
    for (const { product: p } of entries) {
      const option = p.options.find((o) => o.id === options[p.id] && o.available);
      if (p.options.length && !option) {
        toast.show({ title: "اختَر " + (p.option_name || "الخيار") + " من " + p.name, meaning: "info" });
        document.getElementById("choice-" + p.id)?.focus();
        return;
      }
      const line = lineFor(store, p, option?.id ?? null);
      const used = next.lines.filter((l) => l.product_id === p.id).reduce((n, l) => n + l.qty, 0);
      if (!line || !p.available || !shipsTo(p, area.chosen?.provinceName) || used >= maxQty(p)) {
        toast.show({ title: "تعذّرت إضافة " + p.name, message: "تحقّق من التوفّر والكمية ومنطقة التوصيل.", meaning: "info" });
        return;
      }
      const changed = cartReducer(next, { type: "add", line, max: maxQty(p) });
      if (changed === next) {
        toast.show({ title: "السلة ممتلئة", meaning: "info" });
        return;
      }
      next = changed;
    }
    cart.dispatch({ type: "replace", cart: next, expected: cart.cart });
    openCart();
  };
  return (
    <section>
      <SetTile title={title} entries={entries} routine={!!routine} note={routine?.note} cover={group?.cover ?? undefined} />
      {choices.map(({ product: p }) => (
        <label key={p.id} className="setChoice">
          {p.name}
          <select id={"choice-" + p.id} value={options[p.id] ?? ""} onChange={(e) => select({ ...options, [p.id]: e.target.value })}>
            <option value="">اختَر {p.option_name || "الخيار"}</option>
            {p.options.map((o) => (
              <option key={o.id} value={o.id} disabled={!o.available}>
                {o.value} • {o.available ? money(optionPrice(store, p, o) ?? 0) : "نفد"}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button className="primary wide" data-testid="studio-add-all" onClick={add}>
        <I name="bag" />
        أضف الكل • {money(total)}
      </button>
      <p className="studioHint">قطعة من كل منتج</p>
      {routine ? (
        entries.map((e, i) => (
          <div className="studioStep" key={e.product.id}>
            <strong>
              <i>{arDigits(String(i + 1))}</i>
              {routine.steps[i].label || "الخطوة " + arDigits(String(i + 1))}
            </strong>
            <Grid {...props} entries={[e]} />
          </div>
        ))
      ) : (
        <Grid {...props} entries={entries} />
      )}
    </section>
  );
}

export function StudioHome(props: Props) {
  const { store, openList, openSections, marks } = props;
  const { rail,full } = useTiles(store);
  const layout = store.studio!;
  const catalog = catalogOf(store.products);
  const all = () => openList({ sec: "all" });
  const names = new Map(layout.cats.map((c) => [c.id, c]));
  const tiles = homeCategories(rail, store.category_order).filter(c => !names.get(c.id)?.hide);
  const first = layout.sections.find(b=>!b.hide && !["cats","ads","routines","collections"].includes(b.id) &&
    sectionEntries(store,catalog,"b-"+b.id,marks.recent)?.entries.length);
  return (
    <>
      {layout.sections.map((b) => {
        if (b.hide) return null;
        if (b.id === "ads") return <Posters key={b.id} {...props} />;
        if (b.id === "cats")
          return tiles.length ? (
            <section key={b.id} className="glass-categories" aria-label={b.title}>
              {b.title!=="تسوّق حسب القسم" && <Title title={b.title} label="كل الأقسام" open={openSections ?? all} />}
              <div className={"rail " + b.style} data-testid="category-rail">
                <button className="cat" onClick={openSections??all} data-testid="all-تسوّق حسب القسم"><Art tile={full[0]}/><span>كل الأقسام</span></button>
                {full[1]?.id==="offers" && layout.sections.some(s=>s.id==="offers"&&!s.hide) &&
                  <button className="cat" data-testid="cat-offers" onClick={()=>openList({sec:"offers"})}><Art tile={full[1]}/><span>العروض</span></button>}
                {tiles.map((tile) => (
                  <button key={tile.id} className="cat" onClick={() => openList(tile.target)} data-testid={"cat-" + tile.id} aria-label={names.get(tile.id)?.title ?? tile.name}>
                    <Art tile={tile} />
                    <span title={names.get(tile.id)?.title ?? tile.name}>{categoryLabel(names.get(tile.id)?.title ?? tile.name)}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null;
        if (b.id === "collections" || b.id === "routines") return <SetList key={b.id} kind={b.id} props={props} />;
        const sec = "b-" + b.id;
        const entries = sectionEntries(store, catalog, sec, marks.recent)?.entries ?? [];
        if (!entries.length) return null;
        return (
          <section key={b.id} className={b.style === "rail" ? "studioRail" : ""}>
            {b===first ? <ShelfTools code={store.store.code} seller={store.store.display_name} title={b.title} all={()=>openList({sec})}/>
              : <Title title={b.title} open={() => openList({ sec })} />}
            <Grid {...props} entries={(b.id==="discovery"&&!b.products&&!b.category?discovery(entries):entries).slice(0, b.style === "rail" ? 6 : 4)} />
          </section>
        );
      })}
      {!first&&<ShelfTools code={store.store.code} seller={store.store.display_name} title="اكتشف المنتجات" all={all}/>}
      <button className="subtle wide" onClick={all}>
        تصفّح جميع المنتجات <I name="left" />
      </button>
    </>
  );
}
