import React from "react";
import { I } from "./v3/I";
import { piecesText } from "./format";
import type { OpenStore, StoreProduct } from "./model";
import { watchFor, watchKey, type WatchArea } from "./WatchModel";
import { useWatches, watchTitle } from "./WatchNotices";

export function WatchButton({ store, area, product, option, chooseArea }: {
  store: OpenStore; area?: WatchArea | null; product: StoreProduct; option?: string; chooseArea?: () => void;
}) {
  const { list, change } = useWatches();
  if (store.store.code === "PREVIEW" || product.is_demo || product.price == null) return null;
  if (!area) return chooseArea ? <button className="subtle wide" type="button" onClick={chooseArea} data-testid="product-watch-area">
    <I name="bell" size={19} /> اختر المنطقة لتنبيهات المنتج
  </button> : null;
  if (area.area !== store.stockArea) return null;

  // A disabled color in the variant picker must still be watchable. The watch
  // control does not change what the customer can add or the selected variant.
  const ids = product.options.length
    ? product.options.filter(o => o.id === option || o.order_limit === 0).map(o => o.id)
    : [null];
  const rows = ids.map(id => watchFor(store,area,product,id)).filter(w => !!w);
  if (!rows.length) return null;
  return <div data-testid="product-alerts" style={{display:"grid", gap:6}}>
    {rows.map(w => {
      const existing = list.find(old => watchKey(old) === watchKey(w));
      const active = !!existing && !existing.at && !existing.ended;
      const variant = product.options.find(o => o.id === w.option);
      const action = active ? "إيقاف تنبيه " + watchTitle(existing) :
        w.kind === "quantity" ? "نبّهني عند توفّر كمية العرض · " + piecesText(w.target) :
        w.kind === "stock" ? "نبّهني عند التوفّر" : "نبّهني عند انخفاض السعر";
      return <button key={watchKey(w)} type="button" className="subtle wide" aria-pressed={active}
        style={{ minHeight: 46, height:"auto", paddingBlock:8, flexWrap:"wrap", ...(active ? {background:"var(--mint, #e5f4ea)"} : {}) }}
        data-testid={"product-watch-" + (w.option ?? w.id)} onClick={() => change(active ? existing : w, active)}>
        <I name={active ? "tick" : "bell"} size={18} />{action}{variant && " · " + variant.value}
      </button>;
    })}
    <small aria-live="polite" style={{lineHeight:1.6}}>داخل المتجر على هذا الجهاز عند تحديث التوفّر والأسعار في {area.name}.</small>
  </div>;
}
