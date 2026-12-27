import type { Banner, Block, Storefront } from "../../../../../packages/naturecare-ui/src/studio.ts";
import type {
  ShowcaseDraft,
  ShowcaseOffer,
  ShowcaseSectionKey,
  ShowcaseState,
} from "../../../../../packages/naturecare-ui/src/showcase.ts";
import type { StoreDesk } from "./storeDesk";
import { offerStanding } from "./offersModel.ts";

type Deal = {
  id: string;
  pid: string;
  kind: string;
  buy?: number;
  gift?: string;
  percent?: string;
  amount?: string;
  end?: string;
  hide?: boolean;
  draft?: boolean;
};
type SetCard = { id: string; title: string; ids: string[]; labels?: Record<string, string>; cover?: string; note?: string; hide?: boolean };
export type Editing = Omit<Storefront, "ads"> & {
  ads: (Banner & { url?: string })[];
  offers: Deal[];
  collections: SetCard[];
  routines: SetCard[];
};
export type StudioProps = {
  desk: StoreDesk;
  state: ShowcaseState;
  save: (draft: ShowcaseDraft) => Promise<ShowcaseState>;
  preview: (target: string) => void;
  pause: (id: string) => Promise<ShowcaseState>;
};
const titles: Record<string, string> = {
  ads: "إعلانات الواجهة",
  cats: "تسوّق حسب القسم",
  picks: "مختاراتي",
  offers: "عروض المتجر",
  collections: "المجموعات",
  routines: "روتينات العناية",
  fresh: "وصل حديثاً",
  popular: "الأكثر طلباً",
  pins: "أنصح بها",
  discovery: "اكتشف المنتجات",
  recent: "شاهدته مؤخراً",
};
const styles: Record<string, string> = {
  ads: "banner",
  cats: "tiles",
  collections: "group",
  routines: "group",
  picks: "rail",
  popular: "rail",
  recent: "rail",
};
const standard = (id: string): Block => ({ id, title: titles[id], style: styles[id] ?? "grid" });
const local = (s: string | null) => (s ? new Date(Date.parse(s) + 10800000).toISOString().slice(0, 16) : "");
export function studioInput({ desk: { rows, categories, draft }, state }: Pick<StudioProps, "desk" | "state">) {
  const layout = draft.studio;
  const items = rows
    .filter((r) => r.shown && r.line.customer_price != null)
    .map(({ id, card, line, name, category, inStock }) => {
      const im = card.media.find((m) => m.kind === "image");
      return {
        id,
        name,
        price: line.customer_price!,
        cost: line.price,
        profit: line.profit,
        cat: category,
        available: inStock,
        skus: line.skus.filter((s) => s.ok).map((s) => ({ price: s.customer_price, profit: s.profit })),
        image: im?.thumb || im?.url,
        popular: card.popular_rank,
        fresh: card.fresh,
        brand: (card.tags ?? []).join(" "),
      };
    });
  const first = new Map<string, string>(),
    shown = new Set(items.map((p) => p.id));
  for (const p of items) if (!first.has(p.cat)) first.set(p.cat, p.id);
  const old = new Map(layout?.cats.map((c) => [c.id, c]));
  const cats = categories.map((c) => ({ ...old.get(c.id), title: old.get(c.id)?.title ?? c.name, id: c.id, img: first.get(c.id) }));
  const sections =
    layout?.sections ??
    [
      "ads",
      "cats",
      "discovery",
      "pins",
      ...new Set([...draft.sections.filter((k) => k !== "categories"), "offers", "collections", "routines", "picks"]),
      "fresh",
      "popular",
      "recent",
    ].map(standard);
  const ads: Banner[] = [];
  if (!layout) {
    const oil = items.find((p) => p.available && p.name.includes("زيت السعد"));
    const plants = items.filter((p) => p.available && /س[ا]?نتيلا/.test(p.name)).slice(0, 30);
    if (plants.length) {
      sections.push({ id: "centella", custom: true, title: "عالم السنتيلا", style: "rail", products: plants.map((p) => p.id) });
      ads.push({
        id: "centella",
        title: "عالم السنتيلا",
        brand: "SKIN1004",
        button: "اكتشف المجموعة",
        type: "set",
        dest: "centella",
        image: "centella",
        x: 50,
        y: 50,
      });
    }
    if (oil)
      ads.push({
        id: "oil",
        title: "زيت السعد",
        brand: "NatureCare",
        button: "اكتشف المنتج",
        type: "product",
        dest: oil.id,
        image: "oil",
        x: 50,
        y: 50,
      });
  }
  const status = Object.fromEntries(
    (draft.offers ?? []).map((o) => [
      o.id,
      offerStanding(o, {
        now: Date.now(),
        storePaused: state.store.status === "paused",
        check: state.offer_checks?.find((c) => c.id === o.id),
        published: state.published?.offers?.find((p) => p.id === o.id) ?? null,
        publishedCheck: state.published_offer_checks?.find((c) => c.id === o.id),
      }),
    ]),
  );
  const config: Editing = {
    ads: layout?.ads ?? ads,
    sections,
    cats,
    offers: (draft.offers ?? []).map((o) => ({
      id: o.id,
      pid: o.product_id,
      kind: o.kind === "discount" ? o.discount_type! : o.kind,
      buy: o.buy_qty,
      gift: o.gift_product_id,
      hide: o.paused,
      draft: o.draft,
      end: local(o.ends_at),
      ...(o.discount_type ? { [o.discount_type]: String(o.discount_value) } : {}),
    })),
    collections: draft.collections.map((c) => ({
      id: c.id,
      title: c.name,
      ids: c.product_ids,
      cover: c.cover ?? "",
      hide: layout?.hidden?.includes("collections:" + c.id),
    })),
    routines: (draft.routines ?? []).map((r) => ({
      id: r.id,
      title: r.name,
      note: r.note,
      ids: r.steps.map((s) => s.product_id),
      labels: Object.fromEntries(r.steps.map((s) => [s.product_id, s.label])),
      hide: layout?.hidden?.includes("routines:" + r.id),
    })),
  };
  return {
    config,
    items,
    status,
    name: draft.identity.display_name,
    picks: draft.picks,
    pins: draft.pins?.map((p) => p.id) ?? [],
    company: (state.company_offers ?? [])
      .filter((o) => !o.hidden)
      .map((o) => ({ title: o.title, ids: o.product_ids.filter((id) => shown.has(id)) }))
      .filter((o) => o.ids.length),
  };
}
const value = (s?: string) =>
  Number(
    s
      ?.replace(/[٫,]/g, ".")
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))),
  );
export function studioDraft(draft: ShowcaseDraft, c: Editing): ShowcaseDraft {
  const hidden = ["collections", "routines"].flatMap((key) =>
    c[key as "collections" | "routines"].filter((x) => x.hide).map((x) => key + ":" + x.id),
  );
  const names: Record<string, ShowcaseSectionKey> = {
    cats: "categories",
    offers: "offers",
    routines: "routines",
    collections: "collections",
    picks: "picks",
  };
  return {
    ...draft,
    sections: c.sections.flatMap((s) => names[s.id] ?? []),
    category_order: c.cats.map((a) => a.id),
    studio: {
      sections: c.sections,
      hidden,
      cats: c.cats.map(({ id, title, hide }) => ({ id, title, hide })),
      ads: c.ads.map(({ id, title, type, dest, brand, button, image, path, x, y, hide, plain, start, end }) => ({
        id,
        title,
        type,
        dest,
        brand,
        button,
        image,
        x,
        y,
        hide,
        plain,
        start,
        end,
        ...(image === "upload" ? { path } : {}),
      })),
    },
    collections: c.collections.map((g) => ({ id: g.id, name: g.title, product_ids: g.ids, ...(g.cover ? { cover: g.cover } : {}) })),
    routines: c.routines.map((r) => ({
      id: r.id,
      name: r.title,
      note: r.note ?? "",
      steps: r.ids.map((product_id) => ({ product_id, label: r.labels?.[product_id] ?? "" })),
    })),
    offers: c.offers.map((o): ShowcaseOffer => {
      const same = draft.offers?.find((x) => x.id === o.id),
        end =
          local(same?.ends_at ?? null) === (o.end ?? "")
            ? (same?.ends_at ?? null)
            : o.end
              ? new Date(o.end + ":00+03:00").toISOString()
              : null;
      const base = {
        id: o.id,
        product_id: o.pid,
        ends_at: end,
        ...(o.hide ? { paused: true as const } : {}),
        ...(o.draft ? { draft: true as const } : {}),
      };
      if (o.kind === "gift" || o.kind === "bundle")
        return { ...base, kind: o.kind, buy_qty: o.buy, ...(o.kind === "gift" ? { gift_product_id: o.gift } : {}) };
      const mode = o.kind === "percent" ? "percent" : "amount";
      return { ...base, kind: "discount", discount_type: mode, discount_value: value(o[mode]) };
    }),
  };
}
