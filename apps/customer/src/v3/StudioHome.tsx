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
function Poster({ ad, primary }: { primary: boolean; ad: Banner & { preview?: string } }) {
  const url = useStorePhoto(ad.path);
  const picture = ad.image === "upload" ? ad.preview || url : "/v3/" + ad.image + ".webp";
  return prioritizePoster(primary,
    <>
      {picture && <img alt="" src={picture} onError={() => void forgetPhoto(picture)} style={{ objectPosition: ad.x + "% " + ad.y + "%" }} />}
      {(!ad.plain || !picture) && (
        <span className="posterText">
          {ad.brand && <em dir="ltr">{ad.brand}</em>}
          <b>{ad.title}</b>
          {ad.image==="centella" && ad.id==="centella" && ad.title==="عالم السنتيلا" && <small>عناية أقرب لبشرتك</small>}
          <span>
            {ad.button || "اكتشف الآن"}
            <I name="left" size={14} />
          </span>
        </span>
      )}
    </>
  );
}
function Posters({ store, openList, actions, marks }: Props) {
  const [index, show] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [now, tick] = useState(Date.now);
  const [paused, pause] = useState(false);
  const start = useRef([0, 0]);
  const catalog = catalogOf(store.products);
  const eligible = (ad: Banner, at: number) =>
    isShowing(ad, at) &&
    (ad.type === "product"
      ? catalog.byId.get(ad.dest)?.product.available
      : ad.type === "category"
        ? store.products.some((p) => p.available && p.category_id === ad.dest)
        : sectionEntries(store, catalog, "b-" + ad.dest, marks.recent)?.entries.some((e) => e.product.available));
  const list = store.studio!.ads.filter((a) => eligible(a, now));
  const count = list.length,
    selected = index % Math.max(1, count),
    ad = list[selected];
  useEffect(() => {
    const dates = store
      .studio!.ads.flatMap((a) => [a.start, a.end])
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
  return (
    <div
      className="posters"
      ref={box}
      onFocus={() => pause(true)}
      onMouseEnter={() => pause(true)}
      onTouchStart={(e) => {
        start.current = [e.touches[0].clientX, e.touches[0].clientY];
        pause(true);
      }}
      onTouchEnd={(e) => {
        const t = e.changedTouches[0],
          x = t.clientX - start.current[0];
        if (Math.abs(x) > Math.max(36, Math.abs(t.clientY - start.current[1]))) show((selected + (x > 0 ? 1 : -1) + count) % count);
      }}
    >
      <button
        className={"poster " + ad.image}
        key={ad.id}
        aria-label={ad.title}
        onClick={() => {
          if (!eligible(ad, new Date().getTime())) {
            tick(new Date().getTime());
            return;
          }
          if (ad.type === "product") actions.open(ad.dest);
          else openList(ad.type === "category" ? { cat: ad.dest } : { sec: "b-" + ad.dest });
        }}
      >
        <Poster ad={ad} primary={store.studio!.sections.find((section) => !section.hide)?.id === "ads"} />
      </button>
      {count > 1 && (
        <div className="posterDots">
          {list.map((a, i) => (
            <button key={a.id} aria-label={a.title} aria-pressed={selected === i} onClick={() => show(i)}>
              <i />
            </button>
          ))}
          <button aria-label={paused ? "تشغيل الإعلانات" : "إيقاف الإعلانات"} onClick={() => pause(!paused)}>
            {paused ? "▶" : "Ⅱ"}
          </button>
        </div>
      )}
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
  const tiles = rail.filter((c) => !names.get(c.id)?.hide);
  const short = (name:string)=>({"العناية بالفم والأسنان":"الأسنان","الوقاية من الشمس":"الحماية","تنظيف البشرة وتقشيرها":"التنظيف","سيرومات البشرة":"السيرومات","كريمات الوجه ومحيط العين":"الكريمات","الشعر وفروة الرأس":"الشعر"} as Record<string,string>)[name]??name;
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
                  <button key={tile.id} className="cat" onClick={() => openList(tile.target)} data-testid={"cat-" + tile.id}>
                    <Art tile={tile} />
                    <span title={names.get(tile.id)?.title ?? tile.name}>{short(names.get(tile.id)?.title ?? tile.name)}</span>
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
