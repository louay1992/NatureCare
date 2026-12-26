import React, { useState } from "react";
import { arDigits } from "./format";
import { useMarks } from "./marks";
import { cardPrice, optionPrice, pictureOf } from "./model";
import type { OptionSheet as Native } from "./OptionSheet";
import { Sheet } from "./Sheet";
import { Picture, Price, Variants } from "./v3/Catalog";

export function OptionSheet(props: React.ComponentProps<typeof Native>) {
  const { entry } = props;
  return entry ? <Pick key={entry.product.id} {...props} entry={entry} /> : null;
}
function Pick({ store, entry, open, close, add }: React.ComponentProps<typeof Native> & { entry: NonNullable<React.ComponentProps<typeof Native>["entry"]> }) {
  const p = entry.product, name = p.option_name ?? "الخيار";
  const { options, isSaved, rememberOption } = useMarks(store.store.code);
  const [picked, setPicked] = useState<string>();
  const option = p.options.find((o) => o.id === (picked ?? options?.[p.id]) && o.available);
  const price = option ? optionPrice(store, p, option) : cardPrice(store, p).price;
  return <Sheet open={open} close={close} title={"اختر " + name} testID="option-sheet" footer={
    <div dir="rtl" className="v3"><button className="primary wide" disabled={!option || price == null} data-testid="option-add"
      onClick={(event) => { if (option) {
        if (isSaved.has(p.id)) rememberOption(p.id, option.id);
        add(p.id, option.id, event.currentTarget);
      } }}>
      {option ? "أضف " + option.value : "اختر " + name + " أولاً"}</button></div>}>
    <div dir="rtl" className="v3"><div className="stack">
      <div className="wideItem"><Picture uri={pictureOf(p, option)} /><div><b>{arDigits(entry.parts.short)}</b><Price value={price} from={!option} /></div></div>
      <Variants store={store} product={p} pick={setPicked} selected={option?.id} sheet />
    </div></div>
  </Sheet>;
}
