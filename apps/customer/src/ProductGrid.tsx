// Cards in rows. `ProductGrid` is a whole short shelf; `LongGrid` draws only the rows near the screen (a store of
// thousands costs the page a dozen cards), keeping the full height from the start so a return lands where she was.
import React, { useMemo } from "react";
import { View, useWindowDimensions } from "react-native";
import type { Entry } from "./catalog";
import { gap } from "./identity";
import { cardHeight, ProductCard, type CardActions } from "./ProductCard";
import type { OpenStore } from "./model";
import { useRows } from "./scroll";
import { MARGIN, PAGE_MAX } from "./ui";

export type ShelfProps = { store: OpenStore; entries: Entry[]; actions: CardActions; /** Pieces in the cart by product. */ inCart: Map<string, number>; saved: Set<string>; firstRows?: boolean };

export function useShelf() {
  const { width: window } = useWindowDimensions();
  return useMemo(() => {
    const page = Math.min(window, PAGE_MAX), inner = page - MARGIN * 2;
    const columns = window < 600 ? 2 : window < 900 ? 3 : window < 1120 ? 4 : 5;
    const width = Math.floor((inner - gap.card * (columns - 1)) / columns);
    return { columns, width, height: cardHeight(width), rowHeight: cardHeight(width) + gap.block + 4, side: (window - page) / 2 + MARGIN };
  }, [window]);
}

function Row({ entries, shelf, first, ...rest }: Omit<ShelfProps, "firstRows"> & { shelf: ReturnType<typeof useShelf>; first: boolean }) {
  return (
    <View style={{ flexDirection: "row-reverse", gap: gap.card, height: shelf.rowHeight }}>
      {entries.map((entry) => <ProductCard key={entry.product.id} store={rest.store} entry={entry} width={shelf.width} actions={rest.actions}
        qty={rest.inCart.get(entry.product.id) ?? 0} saved={rest.saved.has(entry.product.id)} first={first} />)}
    </View>
  );
}
const rowsOf = (entries: Entry[], columns: number) => Array.from({ length: Math.ceil(entries.length / columns) }, (_, i) => entries.slice(i * columns, (i + 1) * columns));

export function ProductGrid({ entries, firstRows = false, ...rest }: ShelfProps) {
  const shelf = useShelf();
  return <View style={{ paddingHorizontal: shelf.side }}>{rowsOf(entries, shelf.columns).map((row, i) =>
    <Row key={row[0].product.id} entries={row} shelf={shelf} first={firstRows && i === 0} {...rest} />)}</View>;
}

export function LongGrid({ entries, testID, ...rest }: ShelfProps & { testID?: string }) {
  const shelf = useShelf();
  const count = Math.ceil(entries.length / shelf.columns);
  const { rows: [from, to], onLayout } = useRows(count, shelf.rowHeight);
  const drawn = useMemo(() => rowsOf(entries.slice(from * shelf.columns, to * shelf.columns), shelf.columns), [entries, from, to, shelf.columns]);
  return (
    <View testID={testID} onLayout={onLayout} style={{ height: count * shelf.rowHeight, paddingTop: from * shelf.rowHeight, paddingHorizontal: shelf.side }}>
      {drawn.map((row, i) => <Row key={row[0].product.id} entries={row} shelf={shelf} first={from + i === 0} {...rest} />)}
    </View>
  );
}
