// Phase 2 of the animated family, registered in BrandIcon (one block in AnimatedBrandIcon): the products screen (§9),
// the bottom tab bar and the preview tools (§10). In «كلاسيكي» none of this renders: BrandIcon draws the call site's own
// classic icon, untouched.
import React from "react";
import { AddGlyph, ArrowGlyph, BoxGlyph, ClearGlyph, FilterGlyph, HeartGlyph, LayersGlyph, LayoutGlyph, SearchGlyph, ViewGlyph } from "./ProductIcons";
import { TabGlyph, type TabName } from "./TabIcons";
import { FetchGlyph, SparklesGlyph } from "./PreviewIcons";
import type { FetchPhase } from "./products";

export type ProductIconOptions =
  /** The search field's lens; `focus` counts the field's focus events. */
  | { name: "search"; focus?: number }
  /** `active`: filters on; `open`: the sheet is open; `applied` counts «عرض النتائج». */
  | { name: "filters"; active: number; open?: boolean; applied?: number }
  /** What the view button switches to (as the classic icon shows it). */
  | { name: "view"; shows: "grid" | "list" }
  /** «الكل»: only the selected chip reacts. */
  | { name: "layers"; selected: boolean }
  /** A product's favourite heart: follows the favourites list and rolls back when its save fails. */
  | { name: "heart"; on: boolean; item: string }
  /** The placeholder of a product without a photo. */
  | { name: "box"; item: string }
  /** Quick add on a product card; `here`: the card is on screen (not under a sheet or another screen). */
  | { name: "boxAdd"; item: string; inCart: boolean; here: boolean; /** The mark shown changed (the card's words follow it). */ onMark?: (inCart: boolean) => void }
  /** `clears` counts the real clears of the field: the × erases over the emptied field. */
  | { name: "clear"; clears?: number }
  /** An option of the categories' layout control; only the chosen one moves, when chosen. */
  | { name: "layout"; layout: "grid" | "rail" | "list"; selected: boolean }
  | { name: "arrow" }
  /** A bottom tab; `play` changes only when this tab is chosen (useTabMotion). */
  | { name: "tab"; tab: TabName; active: boolean; play: number; /** Mounted by a selection (the floating marker): plays at once. */ fresh?: boolean;
      /** When the bar's marker reaches this tab, in ms after the tap: its motion and highlight count from there. */ wait?: number }
  /** «جلب آخر تعديل»: the preview controller's phase. */
  | { name: "fetch"; phase: FetchPhase }
  /** «معرض اللقب الحي» (glows on entrance and when pressed; `glow` counts other triggers) and a marketing collection's chip
   *  (glows when it becomes `selected`). */
  | { name: "sparkles"; glow?: number; selected?: boolean };
export type ProductIconName = ProductIconOptions["name"];

const names = new Set<string>(["search", "filters", "view", "layers", "heart", "box", "boxAdd", "clear", "layout", "arrow", "tab", "fetch", "sparkles"] satisfies ProductIconName[]);
export function isProductIcon<P extends { name: string }>(props: P): props is Extract<P, { name: ProductIconName }> {
  return names.has(props.name);
}

type Shared = { size?: number; color: string; strokeWidth?: number; pressed?: boolean; visit?: string; delay?: number; halo: string; testID?: string };

export function ProductBrandIcon(props: Shared & ProductIconOptions) {
  const { size, color, pressed, visit, delay, halo } = props;
  const id = props.testID ?? `brand-icon-${props.name === "tab" ? `tab-${props.tab}` : props.name}`;
  switch (props.name) {
    case "search": return <SearchGlyph size={size} color={color} focus={props.focus} visit={visit} delay={delay} testID={id} />;
    case "filters": return <FilterGlyph size={size} color={color} halo={halo} active={props.active} open={props.open} applied={props.applied} pressed={pressed} testID={id} />;
    case "view": return <ViewGlyph size={size} color={color} shows={props.shows} testID={id} />;
    case "layers": return <LayersGlyph size={size} color={color} selected={props.selected} pressed={pressed} testID={id} />;
    case "heart": return <HeartGlyph size={size} color={color} on={props.on} item={props.item} pressed={pressed} testID={id} />;
    case "box": return <BoxGlyph size={size} color={color} item={props.item} visit={visit} testID={id} />;
    case "boxAdd": return <AddGlyph size={size} color={color} halo={halo} item={props.item} inCart={props.inCart} here={props.here} pressed={pressed} onMark={props.onMark} testID={id} />;
    case "clear": return <ClearGlyph size={size} color={color} clears={props.clears} testID={id} />;
    case "layout": return <LayoutGlyph size={size} color={color} layout={props.layout} selected={props.selected} testID={id} />;
    case "arrow": return <ArrowGlyph size={size} color={color} pressed={pressed} testID={id} />;
    case "tab": return <TabGlyph name={props.tab} size={size} color={color} strokeWidth={props.strokeWidth} active={props.active} play={props.play} fresh={props.fresh} wait={props.wait} testID={id} />;
    case "fetch": return <FetchGlyph size={size} color={color} phase={props.phase} testID={id} />;
    case "sparkles": return <SparklesGlyph size={size} color={color} glow={props.glow} selected={props.selected} pressed={pressed} visit={visit} delay={delay} testID={id} />;
  }
}
