// The one product picker of the store: an offer's product, its gift, a collection's products, a routine's steps. A list of
// photo rows with the search and the categories over it; one choice closes it, several are counted in the button that adds
// them and stay chosen through any search or category. Back leaves everything as it was.
import { ImageWindow } from "@naturecare/ui/src/ImageWindow";
import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { Check, ImageOff, Search } from "lucide-react-native";
import { ActionPressable } from "../../design/ActionPressable";
import { Button, Chip, Empty, Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import type { Place, Product } from "../model";
import { CardPhoto } from "../imageCache/CardPhoto";
import { rtlRow, SearchClear } from "../storefront/controls";
import { cardImage } from "../storefront/productsHome";
import { RtlRail } from "../storefront/RtlRail";
import { productsCount } from "@naturecare/ui/src/showcase";
import { findRows, toggleChoice, type PickRow, type RowState } from "./pickerModel";
import { StorePage } from "./StoreWindow";

/** A product's photo at a fixed size: the same box while it loads, without one, and for a product that is gone. */
export function PickPhoto({ card, size = 60, round }: { card?: Product; size?: number; round?: number }) {
  const c = usePalette();
  const uri = card && cardImage(card);
  const [broken, setBroken] = useState<string>();
  return (
    <View aria-hidden style={{ width: size, height: size, borderRadius: round ?? radius.sm, overflow: "hidden", backgroundColor: c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
      {card && uri && broken !== uri ? <CardPhoto product={card} uri={uri} name="" visible={false} reduced style={styles.image} onError={() => setBroken(uri)} />
        : <ImageOff size={Math.round(size / 3)} color={c.inkFaint} />}
    </View>
  );
}

type Props = {
  title: string; note?: string; rows: PickRow[]; categories: Place[]; stateOf: (row: PickRow) => RowState;
  /** An amount beside the name, only where it decides (a gift's cost). */
  amountOf?: (row: PickRow) => string;
  empty?: { title: string; body: string }; testID?: string;
} & ({ many: { already: ReadonlySet<string>; room: number; onAdd: (ids: string[]) => void }; chosen?: undefined; onChoose?: undefined }
  | { many?: undefined; chosen?: string; onChoose: (id: string) => void });

export function ProductPicker({ title, note, rows, categories, stateOf, amountOf, empty, testID = "store-picker", many, chosen, onChoose }: Props) {
  const [query, setQuery] = useState(""), [category, setCategory] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const looking = useDeferredValue(query);
  const found = useMemo(() => findRows(rows, category, looking), [rows, category, looking]);
  const used = useMemo(() => { const ids = new Set(rows.map(r => r.category)); return categories.filter(c => ids.has(c.id)); }, [rows, categories]);
  const list = useRef<FlatList<PickRow>>(null), done = useRef(false);
  const top = () => list.current?.scrollToOffset({ offset: 0, animated: false });
  const single = !many, already = many?.already, room = many?.room ?? 0;
  // One answer, however fast she taps.
  const finish = useCallback((act: () => void) => { if (done.current) return; done.current = true; act(); }, []);
  const press = useCallback((id: string) => {
    if (single) finish(() => onChoose?.(id)); else setPicked(now => toggleChoice(now, id, already!, room));
  }, [single, onChoose, already, room, finish]);
  const at = useMemo(() => new Set(picked), [picked]);
  const full = !!many && picked.length >= room;
  return (
    <StorePage title={title} note={note} scroll={false} testID={testID}
      footer={many && <Button title={picked.length ? `إضافة ${productsCount(picked.length)}` : "إضافة المحدّد"} disabled={!picked.length} testID="store-picker-add"
        hint={picked.length ? undefined : "اختاري منتجاً واحداً على الأقل"} onPress={() => finish(() => many.onAdd(picked))} />}>
      <View style={styles.tools}>
        <Field label="ابحثي عن منتج" hideLabel placeholder="ابحثي باسم المنتج" icon={Search} value={query} onChangeText={t => { setQuery(t); top(); }}
          returnKeyType="search" autoCorrect={false} testID="store-picker-search" />
        {!!query && <View style={styles.clear}><SearchClear query={query} clear={() => { setQuery(""); top(); }} /></View>}
      </View>
      {used.length > 1 && <View><RtlRail accessibilityLabel="التصنيفات" contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
        {[{ id: "", name: "الكل" }, ...used].map(c => <Chip key={c.id} radio title={c.name} active={category === c.id} testID={"store-picker-category-" + (c.id || "all")}
          onPress={() => { setCategory(c.id); top(); }} />)}
      </RtlRail></View>}
      {full && <Txt kind="small" tone="warning" style={styles.full} accessibilityLiveRegion="polite">وصلتِ إلى الحد. أزيلي واحداً لتختاري غيره.</Txt>}
      <ImageWindow>{imageScroll => <FlatList onScroll={imageScroll} scrollEventThrottle={64} ref={list} data={found} keyExtractor={r => r.id} style={styles.fill} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        initialNumToRender={10} maxToRenderPerBatch={10} windowSize={7}
        ListEmptyComponent={rows.length ? <Empty title="لا منتج بهذا الاسم" body={category ? "جرّبي البحث في كل التصنيفات." : "جرّبي كلمة أقصر أو جزءاً من الاسم."}
          action={{ title: category ? "البحث في كل التصنيفات" : "مسح البحث", onPress: () => category ? setCategory("") : setQuery("") }} />
          : <Empty title={empty?.title ?? "لا منتجات هنا"} body={empty?.body} />}
        renderItem={({ item }) => {
          const inside = !!already?.has(item.id), state = inside ? { note: "مضاف", off: true } : stateOf(item);
          return <Row row={item} note={state.note} warn={state.warn} off={!!state.off || (full && !at.has(item.id))} inside={inside} amount={amountOf?.(item)}
            on={single ? chosen === item.id : at.has(item.id)} single={single} onPress={press} />;
        }} />}</ImageWindow>
    </StorePage>
  );
}

const Row = React.memo(function Row({ row, note, warn, off, on, inside, amount, single, onPress }: {
  row: PickRow; note?: string; warn?: boolean; off: boolean; on: boolean; inside: boolean; amount?: string; single: boolean; onPress: (id: string) => void;
}) {
  const c = usePalette(), corners = useCorners();
  const sub = [amount, row.options, note].filter(Boolean).join(" · ");
  return (
    <ActionPressable testID={"store-pick-" + row.id} accessibilityRole={single ? "radio" : "checkbox"} accessibilityState={{ checked: on || inside, disabled: off }} aria-checked={on || inside} disabled={off}
      accessibilityLabel={[row.name, sub].filter(Boolean).join("، ")} onPress={() => onPress(row.id)}
      style={({ pressed }) => [styles.row, { backgroundColor: on ? c.brandSoft : c.surface, borderColor: on ? c.brand : c.line, borderRadius: corners.md, opacity: pressed ? 0.75 : 1 }]}>
      <View style={off && !inside && { opacity: 0.5 }}><PickPhoto card={row.card} /></View>
      <View style={[styles.fill, { gap: 2 }]}>
        <Txt kind="small" tone={off ? "soft" : "ink"} numberOfLines={2} style={styles.bold}>{row.name}</Txt>
        {!!sub && <Txt kind="caption" tone={warn ? "warning" : "soft"} numberOfLines={2}>{sub}</Txt>}
      </View>
      {(!off || on || inside) && <View style={[styles.mark, { borderColor: on || inside ? c.brand : c.fieldLine, backgroundColor: on ? c.brand : "transparent", borderRadius: single ? 13 : 8 }]}>
        {(on || inside) && <Check size={16} strokeWidth={3} color={on ? c.onBrand : c.brand} />}
      </View>}
    </ActionPressable>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  image: { width: "100%", height: "100%" },
  tools: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  clear: { position: "absolute", left: space.lg + 2, top: 2 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.xs },
  full: { paddingHorizontal: space.lg, paddingTop: space.xs },
  list: { padding: space.lg, paddingTop: space.sm, gap: space.sm, flexGrow: 1 },
  row: { ...rtlRow, gap: space.md, padding: space.sm, paddingLeft: space.md, minHeight: touch + 28, borderWidth: 1, borderCurve: "continuous" },
  mark: { width: 26, height: 26, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
