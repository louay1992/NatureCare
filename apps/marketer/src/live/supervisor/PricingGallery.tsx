import { useStableCallback } from "../stable";
import { parkedGallery, parkedProps } from "../storefront/galleryVisibility";
import React, { useCallback, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, TextInput, useWindowDimensions, View } from "react-native";
import { Button, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { columnWidth } from "../../design/webColumn";
import { LiveBrandMark } from "../BrandLogo";
import type { Item, Product } from "../model";
import { CatalogScreen } from "../screens/Catalog";
import { CategoriesScreen, type CategoryLayout } from "../screens/Categories";
import { ProductsBand, ProductsHome, type HomeScope } from "../screens/ProductsHome";
import { defaultDisplay } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { cardOf } from "../storefront/options";
import { homeLayout, searchScope, sectionTitle, type HomeBanner } from "../storefront/productsHome";
import { Problem } from "./parts";
import type { PricingBook, PricingRow } from "./pricing";
import { galleryModel, pricingId } from "./pricingGalleryModel";

const noCart: Item[] = [];
const noProfits: Record<string, number> = {};
const noFlight = () => {};

type Props = {
  book: PricingBook;
  category: string;
  setCategory: (id: string) => void;
  hidden: boolean;
  onProduct: (row: PricingRow) => void;
  here: boolean;
  actions: React.ReactNode;
  back: React.ReactNode;
  refresh: React.ReactNode;
  galleryBack: React.RefObject<(() => boolean) | null>;
  onRefresh: () => void;
};

/** The actual Products tab, with local navigation and prices from the selected
 * team. Keep the lists mounted underneath the editor so returning preserves
 * the category, search, chosen sort and the exact place in the grid. */
export function PricingGallery({ book, category, setCategory, hidden, onProduct, here,
  actions, back, refresh, galleryBack, onRefresh }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const color = usePalette();
  const layout = homeLayout(columnWidth(width, Platform.OS), height, fontScale);
  const { complete, rows, cards, catalog } = useMemo(() => galleryModel(book, hidden), [book, hidden]);
  const [query, setQuery] = useState("");
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [all, setAll] = useState<(HomeScope & { visit: number }) | null>(null);
  const [directory, setDirectory] = useState(false);
  const [categoryLayout, setCategoryLayout] = useState<CategoryLayout>("grid");
  const [display, setDisplay] = useState(defaultDisplay);
  const [favorites, setFavorites] = useState<string[]>([]);
  const closeFilters = useRef<(() => void) | null>(null);
  const home = !all && !directory;
  const toggleFavorite = useCallback((id: string) => {
    setFavorites(chosen => chosen.includes(id) ? chosen.filter(item => item !== id) : [...chosen, id]);
  }, []);
  const open = useStableCallback((product: Product) => {
    const row = rows.get(pricingId(product));
    if (row) { Keyboard.dismiss(); onProduct(row); }
  });
  const pricing = useCallback((product: Product) => cards.get(product.id)!, [cards]);
  const openDirectory = useCallback(() => { Keyboard.dismiss(); setDirectory(true); }, []);
  const openAll = useCallback((scope: HomeScope) => {
    Keyboard.dismiss();
    setDirectory(false);
    setCategory(scope.category);
    setAll(previous => ({ ...scope, visit: (previous?.visit ?? 0) + 1 }));
  }, [setCategory]);
  const openBanner = useCallback((banner: HomeBanner) => {
    if (banner.kind === "collection") return openAll({ category: "", collection: banner.id });
    const product = cardOf(catalog, banner.id);
    if (product) open(product);
  }, [catalog, open, openAll]);
  useImperativeHandle(here ? galleryBack : undefined, () => () => {
    Keyboard.dismiss();
    if (directory) setDirectory(false);
    else if (closeFilters.current) closeFilters.current();
    else if (all) setAll(null);
    else if (query) setQuery("");
    else if (category) setCategory("");
    else return false;
    return true;
  }, [all, category, directory, query, setCategory]);

  const teamName = maskAmounts(book.team, hidden);
  const heading = (
    <View accessible accessibilityRole="header" accessibilityLabel={`تسعير المنتجات، ${teamName}`}
      style={[rtlRow, { flex: 1, minWidth: 0, justifyContent: "center", gap: space.sm }]}>
      {width >= 380 && fontScale <= 1.15 && <LiveBrandMark size={30} animated />}
      <View style={{ flexShrink: 1, alignItems: "center" }}>
        <Txt kind="heading" tone="onHero" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>تسعير المنتجات</Txt>
        <Txt kind="caption" numberOfLines={1} style={{ color: color.heroMuted }}>{teamName}</Txt>
      </View>
    </View>
  );
  const actionBar = <View style={{ paddingHorizontal: layout.gutter, paddingVertical: space.sm, gap: space.sm }}>
    {actions}
    {home && !query.trim() && !!sectionTitle(catalog, category).collection &&
      <Button title="عرض كل المنتجات" variant="ghost" onPress={() => openAll({ category: "" })} testID="prices-all-products" />}
  </View>;
  const common = { catalog, cart: noCart, favorites, toggleFavorite, open, quickAdd: open, profits: noProfits,
    category, setCategory, hideAmounts: hidden, priceDisplay: "piece" as const, pricing, onRetry: onRefresh };
  return <View style={{ flex: 1 }} testID="pricing-gallery">
    <ProductsBand options={back} cart={refresh} heading={heading} hideSearch={!home || !complete}
      inputRef={inputRef} query={query} setQuery={setQuery} gutter={layout.gutter} placeholder={searchScope(catalog, category).placeholder} />
    {!complete ? <Problem message="تغيّرت قائمة المنتجات. حدّثي الأسعار قبل المتابعة." retry={onRefresh} /> : <>
      <View {...(!home && parkedProps)} style={home ? { flex: 1 } : parkedGallery}>
        <ProductsHome {...common} here={here && home} query={query} setQuery={setQuery} loading={false}
          openAll={openAll} openBanner={openBanner} frame={noFlight} actions={home ? actionBar : null} />
      </View>
      {all && <View {...(directory && parkedProps)} style={!directory ? { flex: 1 } : parkedGallery}>
        <CatalogScreen key={all.visit} {...common} here={here && !directory} initialCollection={all.collection} initialQuery={all.query}
          initialSort={all.sort} offersOnly={all.offersOnly} display={display} setDisplay={setDisplay}
          openCategories={openDirectory} actions={directory ? null : actionBar} closeFilters={closeFilters} />
      </View>}
      {directory && <CategoriesScreen catalog={catalog} layout={categoryLayout} setLayout={setCategoryLayout}
        offersEntry={actions} retry={onRefresh} browse={id => {
          setQuery("");
          if (!id) return openAll({ category: "" });
          Keyboard.dismiss();
          setDirectory(false);
          setCategory(id);
          setAll(null);
        }} />}
    </>}
  </View>;
}
