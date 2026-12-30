// A product he can sell: its picture, its price, what is left of it, and the plus that never moves. As a line, or as a picture among others.
import React, { useRef } from "react";
import { Image, Pressable, View, useWindowDimensions } from "react-native";
import { L, isBig, leaf, useLeaf, useLetters } from "@naturecare/ui";
import { leftWords, offerWords } from "../../domain/sales";
import { privateQtyMax } from "../../domain/offers";
import { money } from "../../domain/model";
import type { CatalogProduct } from "../../domain/types";
import { SkeletonBlock } from "../Loading";
import { Pill, pictureOf } from "./parts";

export interface Rect { x: number; y: number; width: number; height: number }
type Measured = { measureInWindow?: (done: (x: number, y: number, width: number, height: number) => void) => void };

export type ProductProps = {
  p: CatalogProduct; count: number; category?: string;
  /** Over its name: today's offer and how long it runs. */ eyebrow?: string;
  onAdd: (p: CatalogProduct, from: Rect | null) => void; onChange: (p: CatalogProduct, count: number) => void; onOpen: (p: CatalogProduct) => void;
  /** A sachet whose next piece is taken from a closed box. */ opensBox?: boolean; disabled?: boolean;
};

function useProduct({ p, count, onAdd }: ProductProps) {
  const picture = useRef<React.ElementRef<typeof View>>(null), max = privateQtyMax(p), words = offerWords(p), left = leftWords(p, count), gone = left === "نفد";
  const add = () => {
    const node = picture.current as Measured | null;
    if (node?.measureInWindow) node.measureInWindow((x, y, width, height) => onAdd(p, { x, y, width, height })); else onAdd(p, null);
  };
  return { picture, max, words, left, gone, add };
}
const spoken = (p: CatalogProduct, words: ReturnType<typeof offerWords>, left: string) =>
  [p.name, words.gold, words.was ? "كان " + money(words.was, "") : "", money(p.admin_price, "ليرة"), left].filter(Boolean).join("، ");

/** The small line: the price before the offer, the offer, what is left. */
function Small({ p, words, left, gone, opensBox, named }: { /** The offer is already named over the product. */ named?: boolean; p: CatalogProduct; words: ReturnType<typeof offerWords>; left: string; gone: boolean; opensBox?: boolean }) {
  const c = useLeaf();
  return (
    <>
      {!gone && (
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", columnGap: 5 }}>
          {!!words.was && <View testID={"sale-offer-" + p.id} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 3 }}><L size={13} color={c.muted}>بدل</L><L size={13} color={c.muted} style={{ textDecorationLine: "line-through" }}>{money(words.was, "")}</L>{named && <L size={13} color={c.muted} style={{ marginRight: -3 }}>،</L>}</View>}
          {!!words.gold && !named && <L testID={"sale-free-" + p.id} size={13} weight={700} color={c.warn}>{words.gold}</L>}
          <L size={13} color={c.muted}>{left}</L>
        </View>
      )}
      {!!words.quiet && <L testID={"sale-clearance-" + p.id} size={13} color={c.muted}>{words.quiet}</L>}
      {opensBox && !gone && <L testID={"sale-opens-box-" + p.id} size={13} color={c.muted}>يُفتح من علبة</L>}
    </>
  );
}

const faded = { opacity: 0.45, filter: [{ grayscale: 1 }] } as const;

export function ProductRow(props: ProductProps) {
  const { p, count, category, eyebrow, onChange, onOpen, opensBox, disabled } = props, c = useLeaf(), { width } = useWindowDimensions(), big = isBig(useLetters());
  const { picture, max, words, left, gone, add } = useProduct(props), small = width <= 345, size = small ? 42 : 50, under = big && width < 420;
  const pill = gone ? <L size={14} color={c.muted} center style={{ minWidth: 48 }}>نفد</L>
    : <Pill plusID={"sale-product-" + p.id} name={p.name} value={count} max={max} disabled={disabled} onAdd={add} onChange={(n) => onChange(p, n)} />;
  return (
    <View>
      <Pressable testID={"sale-open-" + p.id} accessibilityRole="button" accessibilityLabel={spoken(p, words, left)} accessibilityHint="يفتح تفاصيل المنتج" disabled={disabled} onPress={() => onOpen(p)}
        style={({ pressed }) => [{ position: "absolute", top: 0, bottom: 0, left: -8, right: -8, backgroundColor: pressed ? c.pressed : "transparent" }, leaf("small")]} />
      <View pointerEvents="box-none" style={{ flexDirection: "row-reverse", gap: small ? 9 : 12, paddingTop: 9, paddingBottom: 7 }}>
        <View ref={picture} collapsable={false} pointerEvents="none" style={[{ width: size, height: size, backgroundColor: c.tint, overflow: "hidden", marginTop: 1 }, leaf("tile")]}>
          <Image source={pictureOf(p.image, p.name, category)} accessible={false} accessibilityIgnoresInvertColors style={[{ width: "100%", height: "100%" }, gone && faded]} />
        </View>
        <View pointerEvents="box-none" style={{ flex: 1, minWidth: 0 }}>
          <View pointerEvents="none">
            {!!eyebrow && <L size={13} weight={600} color={c.warn}>{eyebrow}</L>}
            <L weight={600} color={gone ? c.muted : undefined} style={{ lineHeight: undefined }}>{p.name}</L>
          </View>
          <View pointerEvents="box-none" style={{ flexDirection: under ? "column" : "row-reverse", alignItems: under ? "stretch" : "center", gap: under ? 6 : 12, minHeight: 50 }}>
            <View pointerEvents="none" style={under ? undefined : { flex: 1, minWidth: 0 }}>
              <L size={16} weight={gone ? 400 : 700} color={gone ? c.muted : undefined}>{money(p.admin_price, "")}</L>
              <Small p={p} words={words} left={left} gone={gone} opensBox={opensBox} named={!!eyebrow} />
            </View>
            {under ? <View pointerEvents="box-none" style={{ flexDirection: "row" }}>{pill}</View> : pill}
          </View>
        </View>
      </View>
    </View>
  );
}

export function ProductTile(props: ProductProps & { width: number }) {
  const { p, count, category, onChange, onOpen, opensBox, disabled, width } = props, c = useLeaf();
  const { picture, max, words, left, gone, add } = useProduct(props);
  return (
    <View style={{ width, justifyContent: "space-between", gap: 8 }}>
      <Pressable testID={"sale-open-" + p.id} accessibilityRole="button" accessibilityLabel={spoken(p, words, left)} accessibilityHint="يفتح تفاصيل المنتج" disabled={disabled} onPress={() => onOpen(p)} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
        <View ref={picture} collapsable={false} style={{ width: "100%", aspectRatio: 1.12, borderRadius: 32, borderBottomLeftRadius: 11, overflow: "hidden", backgroundColor: c.tint, marginBottom: 8 }}>
          <Image source={pictureOf(p.image, p.name, category)} accessible={false} accessibilityIgnoresInvertColors style={[{ width: "100%", height: "100%" }, gone && faded]} />
        </View>
        <L weight={600} color={gone ? c.muted : undefined}>{p.name}</L>
        <L size={16} weight={gone ? 400 : 700} color={gone ? c.muted : undefined}>{money(p.admin_price, "")}</L>
        <Small p={p} words={words} left={left} gone={gone} opensBox={opensBox} />
      </Pressable>
      {gone ? <View style={{ height: 50, justifyContent: "center" }}><L center size={14} color={c.muted}>نفد</L></View>
        : <Pill wide plusID={"sale-product-" + p.id} name={p.name} value={count} max={max} disabled={disabled} onAdd={add} onChange={(n) => onChange(p, n)} />}
    </View>
  );
}

/** The shape of the lines that come. */
export function ProductsLoading({ label = "جارٍ تحميل المنتجات", count = 4 }: { label?: string; count?: number }) {
  const { width } = useWindowDimensions(), size = width <= 345 ? 42 : 50;
  return (
    <View testID="list-loading" accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} accessibilityLiveRegion="polite">
      {Array.from({ length: count }, (_, n) => (
        <View key={n} style={{ flexDirection: "row-reverse", gap: 12, paddingVertical: 9, minHeight: 90 }}>
          <View style={[{ width: size, height: size, overflow: "hidden" }, leaf("tile")]}><SkeletonBlock width={size} height={size} /></View>
          <View style={{ flex: 1, alignItems: "flex-end", gap: 10, paddingTop: 5 }}><SkeletonBlock width={n % 2 ? "58%" : "72%"} height={14} /><SkeletonBlock width="26%" height={14} /><SkeletonBlock width="20%" height={11} /></View>
          <View style={[{ width: 50, height: 50, alignSelf: "flex-end", overflow: "hidden" }, leaf("key")]}><SkeletonBlock width={50} height={50} /></View>
        </View>
      ))}
    </View>
  );
}
/** The categories that come: pictures over two short lines. */
export function TilesLoading({ columns, width }: { columns: number; width: number }) {
  return (
    <View testID="list-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل التصنيفات" accessibilityState={{ busy: true }} accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 12, rowGap: 18, paddingTop: 4 }}>
      {Array.from({ length: columns * 3 }, (_, n) => (
        <View key={n} style={{ width, alignItems: "center", gap: 9 }}>
          <View style={{ width: Math.min(width, 122), height: Math.min(width, 122) / 1.1, borderRadius: 28, borderBottomLeftRadius: 10, overflow: "hidden" }}><SkeletonBlock width="100%" height={122} /></View>
          <SkeletonBlock width="62%" height={13} /><SkeletonBlock width="38%" height={11} />
        </View>
      ))}
    </View>
  );
}
