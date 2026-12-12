// The home tab's second entrance to the existing «عروض محدودة» catalogue rail (owner, 9 December 2026).
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { useReducedMotionSetting } from "../../design/motion";
import { space } from "../../design/tokens";
import { columnWidth } from "../../design/webColumn";
import type { Catalog, Item, Product } from "../model";
import { ProductTile, type ViewNode } from "./cards";
import { HomeRailRow, type Wave } from "./HomeRailRow";
import { inCartIds } from "./options";
import type { PriceDisplay } from "./pricing";
import { homeLayout, railCardWidth } from "./productsHome";
import { useHomeRails } from "./useHomeRails";

export const HomeLimitedOffers = memo(function HomeLimitedOffers({ catalog, cart, favorites, profits, hideAmounts, priceDisplay,
  open, quickAdd, toggleFavorite, openAll, frame, here, reportBottom }: {
  catalog: Catalog; cart: Item[]; favorites: string[]; profits: Record<string, number>; hideAmounts: boolean; priceDisplay: PriceDisplay;
  open: (product: Product) => void; quickAdd: (product: Product) => void; toggleFavorite: (id: string) => void; openAll: () => void;
  frame: (id: string, node: ViewNode | null) => void; here: boolean;
  reportBottom: (bottom: number | null) => void;
}) {
  const { width: windowWidth, height, fontScale } = useWindowDimensions();
  const width = columnWidth(windowWidth, Platform.OS);
  const layout = homeLayout(width, height, fontScale);
  const rails = useHomeRails(catalog);
  const rail = rails.find((entry) => entry.key === "offers");
  const reduced = useReducedMotionSetting();
  const [wave, setWave] = useState<Wave>("waiting");
  if (wave === "waiting" && here && rail) setWave(reduced ? "played" : "playing");
  if (wave === "playing" && !rail) setWave("played");
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  const inCart = useMemo(() => inCartIds(cart, catalog), [cart, catalog]);
  // Both tabs remain mounted. Publish only the pressed picture; Shell snapshots it for the quick-add operation, so
  // later refs from hidden product cards cannot replace it before the sheet closes.
  const pictures = useRef(new Map<string, ViewNode>());
  const rememberFrame = useCallback((id: string, node: ViewNode | null) => {
    if (node) pictures.current.set(id, node); else pictures.current.delete(id);
  }, []);
  const add = useCallback((product: Product) => {
    frame(product.id, pictures.current.get(product.id) ?? null);
    quickAdd(product);
  }, [frame, quickAdd]);
  const showing = Boolean(rail);
  useEffect(() => {
    if (showing) return () => reportBottom(null);
  }, [showing, reportBottom]);
  if (!rail) return null;
  return (
    <View style={styles.fullWidth} testID="home-limited-offers" onLayout={({ nativeEvent: { layout } }) => reportBottom(layout.y + layout.height)}>
      <HomeRailRow rail={rail} order={0} wave={wave} reduced={reduced} cardWidth={railCardWidth(width, layout.columns, space.lg)}
        gutter={space.lg} showWindow={false} seeAll={openAll} testIDPrefix="home-" card={(product) => (
          <ProductTile variant="shop" aspect={1.3} product={product} compact={false} favorite={favoriteIds.has(product.id)}
            inCart={inCart.has(product.id)} hideAmounts={hideAmounts} display={priceDisplay} remembered={profits[product.id]} open={open}
            toggleFavorite={toggleFavorite} quickAdd={add} here={here} frame={rememberFrame} />
        )} />
    </View>
  );
});

const styles = StyleSheet.create({ fullWidth: { marginHorizontal: -space.lg } });
