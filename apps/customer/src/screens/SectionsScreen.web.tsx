import React from "react";
import { catalogOf } from "../catalog";
import { productsText } from "../format";
import { SEC_TITLES, sectionEntries } from "../home";
import { CartIcon } from "../v3/Catalog";
import { I } from "../v3/I";
import { Art, Header, SearchRow, Title, useTiles } from "../v3/Listing";
import { Page } from "../v3/Page";
import type { SectionsScreen as Native } from "./SectionsScreen";

export function SectionsScreen({ store, open, restore, page, area, openArea, cart, openCart }: React.ComponentProps<typeof Native>) {
  const catalog = catalogOf(store.products);
  const { full, rail } = useTiles(store);
  const [searching, setSearching] = React.useState(false);
  const offers = full.find(c => c.id === "offers");
  const routines = !!store.routines.length && store.studio?.sections.some(s => s.id === "routines" && !s.hide);
  const ways = ["picks", "popular", "fresh"].filter((sec) => sectionEntries(store, catalog, sec)?.entries.length);
  return <Page name="cats" testID="sections" restore={restore} page={page} scrollKey={store.store.code + "|sections"}>
    <div className="sticky">
      <Header title="الأقسام">
        <button className="ico" aria-label="بحث" aria-expanded={searching} onClick={() => setSearching(!searching)}><I name={searching ? "x" : "search"} size={20} /></button>
        <CartIcon cart={cart} open={openCart} />
      </Header>
      {searching && <SearchRow take query="" change={(q) => { if (q) open({ q }); }} area={area?.chosen?.name} openArea={openArea} />}
    </div>
    <div className="nc-dept-ways">
      <button data-testid="section-all" onClick={() => open({ sec: "all" })}><I name="grid" size={21} />جميع المنتجات</button>
      {offers && <button data-testid="way-offers" onClick={() => open(offers.target)}><I name="tag" size={21} />العروض</button>}
      {routines && <button data-testid="way-routines" onClick={() => open({ sec: "b-routines" })}><I name="leaf" size={21} />الروتينات</button>}
    </div>
    <div className="cats nc-depts">{rail.map((tile) => <button key={tile.id} className="catbox" onClick={() => open(tile.target)} data-testid={"section-" + tile.id}>
      <Art tile={tile} /><b>{tile.name}</b><small>{productsText(tile.count)}</small>
    </button>)}</div>
    {!!ways.length && <><Title title="تسوّق حسب" /><div className="pills">{ways.map((sec) => <button key={sec} className="chip" data-testid={"way-" + sec} onClick={() => open({ sec })}>{SEC_TITLES[sec]}</button>)}</div></>}
    {catalog.brands.length > 2 && <><Title title="العلامات" /><div className="pills">{catalog.brands.slice(0, 24).map(({ key, name }) =>
      <button key={key} className="chip" data-testid={"way-brand-" + key} onClick={() => open({ brand: key })}>{name}</button>)}</div></>}
  </Page>;
}
