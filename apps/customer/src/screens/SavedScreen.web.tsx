import React, { useState } from "react";
import { catalogOf } from "../catalog";
import type { StoreView } from "../route";
import { CartIcon } from "../v3/Catalog";
import { EmptyCollection, filterTotal, Header, Listing, SearchRow } from "../v3/Listing";
import { Page } from "../v3/Page";
import type { SavedScreen as Native } from "./SavedScreen";

const views = new Map<string, StoreView>();
export function SavedScreen(props: React.ComponentProps<typeof Native>) {
  const { store, cart, marks, back, shop, restore, openCart, openArea, area } = props;
  const code = store.store.code;
  const [view, change] = useState<StoreView>(() => (restore && views.get(code)) || {});
  const setView = (v: StoreView) => { views.set(code, v); change(v); };
  const [filtering, setFiltering] = useState(false);
  const filter = () => setFiltering(true);
  const available = marks.saved.some((id) => catalogOf(store.products).byId.has(id));
  return <Page name="saved" restore={restore} scrollKey={code + "|saved|" + JSON.stringify(view)}>
    <div className="sticky">
      <Header title="المفضّلة" back={back}><CartIcon cart={cart} open={openCart} /></Header>
      {available && <SearchRow query={view.q ?? ""} change={(q) => setView({ ...view, q })} count={filterTotal(view)} filter={filter} />}
    </div>
    {available ? <Listing {...props} savedOnly view={view} setView={setView} filterOpen={filtering} filter={filter} close={() => setFiltering(false)}
      openArea={openArea} province={area?.chosen?.provinceName} /> : marks.ready && <EmptyCollection saved shop={props} go={shop} />}
  </Page>;
}
