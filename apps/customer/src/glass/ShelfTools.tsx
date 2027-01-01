import { OrderStrip } from "./OrderStrip";
import React from "react";
import { I } from "../v3/I";
import { openCompare } from "./CompareFlow";
import { storeTitle } from "../format";
import type { Entry } from "../catalog";

/** The seller's curated shelves always win. Only reorder the automatic discovery shelf. */
export function discovery(entries: Entry[]) {
  const titled = entries.filter(e=>e.product.available && e.product.price!=null);
  const favourites = [titled.find(e=>/anua/i.test(e.product.name) && /المرمم/.test(e.product.name)),
    titled.find(e=>/ستيك/.test(e.product.name) && /الشمس/.test(e.product.name) && /skin\s?1004/i.test(e.product.name))].filter((e):e is Entry=>!!e);
  return [...new Set([...favourites,...titled,...entries])];
}

export function ShelfTools({code,seller,title,all}:{code:string;seller:string;title:string;all:()=>void}){
  const name = storeTitle(seller).replace(/^متجر\s+/,'');
  return <div className="glass-heading">
    <button className="glass-all" onClick={all} data-testid={"all-"+title}>{title==="اكتشف المنتجات"?"مختارات "+name:title}<I name="left" size={16}/></button>
    <button className="glass-compare" onClick={()=>openCompare(code)} data-testid="home-compare"><I name="compare" size={18}/>قارن في سلّتي</button>
    <OrderStrip code={code} />
  </div>
}
