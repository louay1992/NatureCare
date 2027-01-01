// One product's page over a page that is not the stock: the sale asks how many of it he holds and what moved it. It stands over that page, and
// closing it leaves everything there as it was: the place he had reached, and the basket. In the stock itself the list opens the same page
// (StockScreen). The saved stock draws it at once; the server's own row, with a box and its sachets, takes its place when it comes.
import React, { useEffect, useState } from "react";
import { api } from "../services/api";
import { useLiveRevision } from "../services/liveBus";
import { pairRow, type PackState } from "../domain/packs";
import { productRow, type NamedProduct, type StockRow } from "../domain/stock";
import type { Snapshot } from "../domain/types";
import { PacksPage } from "./Packs";
import { StockItem } from "./StockItem";
import { stockMemory } from "./useStock";

type Ways = Pick<React.ComponentProps<typeof StockItem>, "onRestock" | "onSupply" | "onSell" | "onGive" | "onAsk">;
export function StockProduct({ data, product, readonly, onClose, onSell, ...ways }: Ways & { data: Snapshot; product: NamedProduct; readonly: boolean; onClose: () => void }) {
  const [at, go] = useState(product), [read, setRead] = useState<{ row?: StockRow; low?: number; older?: boolean }>(), [pack, setPack] = useState<PackState>(), [packs, showPacks] = useState(false);
  // An older server has no list of its own to ask: what the phone keeps is all there is, and there is no record of movements.
  const live = !readonly && !read?.older && stockMemory(data.owner).server !== false, revision = useLiveRevision("stock", live), low = read?.low ?? Number(data.settings.low_stock || 3);
  useEffect(() => {
    if (!live) return;
    let here = true;
    void api.stockPage(at.barcode ? { barcode: at.barcode } : { search: at.name }).then((page) => {
      if (!here) return;
      const row = page?.rows.find((x) => x.product_id === at.id);
      setRead(page ? { row, low: page.low } : { older: true }); setPack(row?.pack ?? undefined);
    }).catch(() => { /* The saved row stays; its movements say what did not come and ask again. */ });
    return () => { here = false; };
  }, [live, at, revision, data.stock]);
  const row = !readonly && read?.row?.product_id === at.id ? read.row : productRow(data.stock, low, at), mine = pack && (pack.box.id === at.id ? "box" : pack.sachet.id === at.id ? "sachet" : undefined);
  return (
    <>
      <StockItem key={at.id} item={pack && mine ? { ...row, ...pairRow(pack, mine, low) } : row} low={low} levels={!!read?.row || data.stock.some((x) => x.reserved !== undefined)} live={live} readonly={readonly} owner={data.owner} onClose={onClose}
        pack={mine && pack} onPacks={() => showPacks(true)} onOther={(which, pair) => go({ id: pair[which].id, name: pair[which].name, category: at.category })} onSell={readonly ? undefined : onSell} {...ways} />
      {packs && !!pack && <PacksPage pairs={[pack]} readonly={readonly} onClose={() => showPacks(false)} onDone={setPack} />}
    </>
  );
}
