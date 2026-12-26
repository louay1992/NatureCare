import React from "react";
import { catalogOf } from "../catalog";
import { productsText } from "../format";
import { SEC_TITLES, sectionEntries } from "../home";
import { CartIcon } from "../v3/Catalog";
import { Art, Header, SearchRow, Title, useTiles } from "../v3/Listing";
import { Page } from "../v3/Page";
import type { SectionsScreen as Native } from "./SectionsScreen";

export function SectionsScreen({ store, open, restore, page, area, openArea, cart, openCart }: React.ComponentProps<typeof Native>) {
  const catalog = catalogOf(store.products);
  const { full } = useTiles(store);
  const ways = ["picks", "popular", "fresh"].filter((sec) => sectionEntries(store, catalog, sec)?.entries.length);
  return <Page name="cats" testID="sections" restore={restore} page={page} scrollKey={store.store.code + "|sections"}>
    <div className="sticky">
      <Header title="الأقسام"><CartIcon cart={cart} open={openCart} /></Header>
      <SearchRow query="" change={(q) => { if (q) open({ q }); }} area={area?.chosen?.name} openArea={openArea} />
    </div>
    <div className="cats">{full.map((tile) => <button key={tile.id} className="catbox" onClick={() => open(tile.target)} data-testid={tile.id === "offers" ? "way-offers" : "section-" + tile.id}>
      <Art tile={tile} /><b>{tile.name}</b><small>{productsText(tile.count)}</small>
    </button>)}</div>
    {!!ways.length && <><Title title="تسوّق حسب" /><div className="pills">{ways.map((sec) => <button key={sec} className="chip" data-testid={"way-" + sec} onClick={() => open({ sec })}>{SEC_TITLES[sec]}</button>)}</div></>}
    {catalog.brands.length > 2 && <><Title title="العلامات" /><div className="pills">{catalog.brands.slice(0, 24).map(({ key, name }) =>
      <button key={key} className="chip" data-testid={"way-brand-" + key} onClick={() => open({ brand: key })}>{name}</button>)}</div></>}
  </Page>;
}
