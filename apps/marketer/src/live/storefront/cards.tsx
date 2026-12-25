import {PointCampaign} from "./PointCampaign";
import React, { memo, useState } from "react";
import { NightDim } from "../../design/NightDim";
import { CardPhoto } from "../imageCache/CardPhoto";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { BadgePercent, Box, Check, Eye, Flame, Gift, Heart, ImageIcon, Layers3, Maximize, PackagePlus, PenLine, Pin, Play, RotateCw, Sprout, Tags, Timer, Truck } from "lucide-react-native";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { DealTag, DeliveryTag, DiscountTag, FreeOfferTag, OfferCountdown, OfferPrice, OfferTag, OfferTerms, OptionSwatches, clearanceLeftText, offerTagColors, useUITheme, type DealOffer, type FreeOffer, type OfferTagSize } from "@naturecare/ui";
import { formatMoney } from "../../design/format";
import { Txt } from "../../design/kit";
import { continuous, font, radius, scale, shadow, space, touch } from "../../design/tokens";
import { schemes } from "../../design/palettes";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import type { Place, Product } from "../model";
import { thumbOf } from "../parts";
import { categoryCover, rankingTags, type RankingTag } from "./catalogue";
import { IconButton, rtlRow } from "./controls";
import { RtlRail } from "./RtlRail";
import { BrandIcon, useIconStyle } from "../../design/icons";
import { suggestedCap } from "./suggestedProfit";
import { offerPriceLines, priceLines, type PriceDisplay } from "./pricing";
import { useOfferTime } from "./useHomeRails";
import { expiredDiscount, liveOffer, priceRefreshMessage, type LiveOffer } from "./offers";
import { catalogueOrigin } from "../config";
import { allowed } from "../imageCache/engine";
import { MotionIcon } from "../../design/MotionIcon";
import { cardSwatches, familyLine, familyOptions, optionAvailable } from "./options";
import { productFree } from "./freeOffers";
import { cardDelivery, cardHalf, clearanceOf } from "./dealOffers";
import { ProductAvailabilityBadge } from "./AvailabilityParts";

/** A card's free-piece offer (phase 5): the product's own, else the first option's that has one (a family's card). */
export function cardFree(product: Product, now = Date.now()): FreeOffer | undefined {
  return productFree(product, now) ?? familyOptions(product).filter(optionAvailable).map((option) => productFree(option, now)).find(Boolean);
}

/** A card's new offers (8 December 2026): the half-price piece, free delivery and a clearance's pieces left. */
type CardOffers = { half?: DealOffer; delivery: boolean; left?: number };
const cardOffers = (product: Product, now?: number): CardOffers => ({ half: cardHalf(product, now), delivery: !!cardDelivery(product, now), left: clearanceOf(product, now)?.remaining });

/** A laid-out view (measureInWindow). */
export type ViewNode = React.ComponentRef<typeof View>;

export const mediaInfo = {
  image: { label: "صورة", icon: ImageIcon },
  video: { label: "فيديو", icon: Play },
  spin360: { label: "دوران 360°", icon: RotateCw },
  panorama: { label: "بانوراما", icon: Maximize },
} as const;

export function Categories({ places, selected, select, includeAll = true, lead }: {
  places: Place[];
  selected?: string;
  select: (id: string) => void;
  includeAll?: boolean;
  // Extra chips placed right after "all" (the catalogue puts its marketing collections there).
  lead?: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  const items = includeAll ? [{ id: "", name: "الكل" }, ...places] : places;
  if (!items.length) return null;
  return (
    <RtlRail fadingEdgeLength={20} contentContainerStyle={styles.categoryStrip}>
      {items.map((place, index) => {
        const uri = categoryCover(place);
        const active = selected === place.id;
        const chip = (
          <Pressable key={place.id} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={place.name} onPress={() => select(place.id)}
            style={({ pressed }) => [styles.category, active && styles.categoryActive, pressed && styles.pressed]}>
            {({ pressed }) => <>
              {uri ? <Image source={uri} recyclingKey={uri} cachePolicy="memory-disk" contentFit="cover" style={styles.categoryImage} />
                : !place.id ? <BrandIcon name="layers" classic={{ draw: () => <Layers3 size={16} color={color.brand} /> }} size={16} color={color.brand}
                  selected={active} pressed={pressed} /> : null}
              <Txt kind="small" tone={active ? "brand" : "ink"} style={active && styles.bold} numberOfLines={1}>{place.name}</Txt>
            </>}
          </Pressable>
        );
        return includeAll && index === 0 && lead ? <React.Fragment key="all">{chip}{lead}</React.Fragment> : chip;
      })}
    </RtlRail>
  );
}

// Cards use a separate derivative. Never substitute it for the original used for detail or sharing.
function useCardPicture(primary?: string, fallback?: string) {
  const [failed, setFailed] = useState<string[]>([]);
  const uri = [primary, fallback].find((candidate) => candidate && !failed.includes(candidate));
  const fail = () => { if (uri) setFailed((list) => [...list.filter((value) => value === primary || value === fallback), uri]); };
  return { uri, fail };
}

function TileImage({ product, here, uri: primary, fallback, name, compact, item, visit, children }: { product: Product; here: boolean; uri?: string; fallback?: string; name: string; compact: boolean; item: string; visit?: string; children?: React.ReactNode }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const { uri, fail } = useCardPicture(primary, fallback);
  return (
    <View style={[styles.tileImage, compact && styles.tileImageSmall]}>
      {uri ? (
        <CardPhoto key={uri} product={product} uri={uri} name={name} visible={here && !compact}
          reduced={reduced} onError={fail} style={StyleSheet.absoluteFill} />
      ) : (
        <BrandIcon name="box" classic={{ draw: () => <Box size={26} strokeWidth={1.3} color={color.inkFaint} /> }} size={26} color={color.inkFaint}
          item={item} visit={visit} />
      )}
      <NightDim />
      {children}
    </View>
  );
}

/** The best seller's place among the first three, drawn where the tag's icon goes: the tag's own two colours swapped, so
 *  it reads in every theme exactly as well as the word beside it. */
function RankMark({ rank, size }: { rank: number; size: OfferTagSize }) {
  const theme = useUITheme();
  const gold = offerTagColors(theme, "gold");
  const textScale = theme.textScale ?? 1;
  const disc = Math.round((size === "small" ? 14 : 16) * textScale);
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants"
      style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: gold.ink, alignItems: "center", justifyContent: "center" }}>
      <Text allowFontScaling={false} style={{ color: gold.fill, fontFamily: font.bold, fontSize: Math.round(disc * 0.68), lineHeight: disc, textAlign: "center",
        includeFontPadding: false }}>{rank}</Text>
    </View>
  );
}

/** The automatic rankings' tags (rankingTags): the best seller in gold, with its place for the first three and a flame
 *  further down, then «جديد» in green with a sprout. Laid over a card's picture they are `small`; on the product page
 *  `regular`. `bare` drops the marks, for the narrow pill under a compact row's thumbnail. Tags never animate: the card
 *  is what arrives. */
export function RankingTags({ tags, size = "small", bare = false, lifted = false, deal, free, half, delivery = false, left, style }: {
  tags: RankingTag[]; size?: OfferTagSize; bare?: boolean;
  /** Laid over a photo: each tag is lifted off it by a soft shadow. */
  lifted?: boolean;
  /** A time-limited discount (phase 2): its tag comes first, and alone in a compact row's one place. */
  deal?: LiveOffer;
  /** A free-piece offer (phase 5): «1+1», «2+1» or «هدية», before the discount, and the one tag of a compact row. */
  free?: FreeOffer;
  /** The half-price piece (8 December 2026): «2+1 بنصف السعر», after a free offer and before the discount. */
  half?: DealOffer;
  /** Free delivery for an order with this product: after the price tags, never a compact row's one tag. */
  delivery?: boolean;
  /** A clearance's pieces left: «باقي 12 قطعة» after the discount, never a compact row's one tag. */
  left?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const styles = useStyles();
  if (!tags.length && !deal && !free && !half && !delivery && left == null) return null;
  const mark = size === "small" ? 11 : 13;
  const priced = !!(deal || free || half);
  const shown = priced && bare ? [] : tags;
  const ink = offerTagColors(theme, "deal").ink;
  const lift = [lifted && shadow.card, bare && styles.centred];
  return (
    <View style={style} pointerEvents="none">
      {!!free && <FreeOfferTag offer={free} size={size} style={lift}
        icon={bare ? undefined : <Gift size={mark} color={ink} strokeWidth={2.2} aria-hidden />} />}
      {!!half && !(free && bare) && <DealTag offer={half} size={size} style={lift}
        icon={bare ? undefined : <Tags size={mark} color={ink} strokeWidth={2.2} aria-hidden />} />}
      {!!deal && !((free || half) && bare) && <DiscountTag offer={deal.offer} size={size} short={bare} style={lift} />}
      {left != null && !bare && <OfferTag testID="tag-clearance" label={clearanceLeftText(left)} tone="attention" size={size} style={lift} />}
      {delivery && !(bare && priced) && <DeliveryTag size={size} style={lift}
        icon={bare ? undefined : <Truck size={mark} color={offerTagColors(theme, "brand").ink} strokeWidth={2.2} aria-hidden />} />}
      {shown.map((tag) => {
        const ink = offerTagColors(theme, tag.tone).ink;
        const icon = bare ? undefined : tag.rank != null ? <RankMark rank={tag.rank} size={size} />
          : tag.kind === "popular" ? <Flame size={mark} color={ink} strokeWidth={2.2} aria-hidden /> : <Sprout size={mark} color={ink} strokeWidth={2.2} aria-hidden />;
        return <OfferTag key={tag.kind} testID={`tag-${tag.kind}`} label={tag.label} tone={tag.tone} size={size} icon={icon} accessibilityLabel={tag.accessibilityLabel}
          style={[lifted && shadow.card, bare && styles.centred]} />;
      })}
    </View>
  );
}
/** The card's name for a screen reader: the product's name, then what its tags say. */
const taggedName = (name: string, tags: RankingTag[], deal?: LiveOffer, free?: FreeOffer, half?: DealOffer, delivery = false, left?: number) =>
  [name, ...(free ? [`عرض «${free.title}»`] : []), ...(half ? [`عرض «${half.title}»`] : []), ...(deal ? [`عرض «${deal.offer.title}»`] : []),
    ...(left != null ? [clearanceLeftText(left)] : []), ...(delivery ? ["توصيل مجاني"] : []), ...tags.map((tag) => tag.accessibilityLabel)].join("، ");

// Price and profit in two lines: the base amount, then what she can add on top (priceLines). The catalogue's shop card
// («shop») draws the amount alone, large, with its label folded into the line under it.
export function ProductPrice({ product, hideAmounts, remembered, compact, display, layout = "line", quote, offer }: {
  quote?: ReturnType<typeof priceLines>;
  /** Her own offer in her customers' preview (PricingTile.offer): the gold strip under the amount, as her customer sees it. */
  offer?: PricingTile["offer"];
  product: Product; hideAmounts: boolean; remembered?: number; compact: boolean; display: PriceDisplay; layout?: "line" | "shop";
}) {
  const styles = useStyles();
  const color = usePalette();
  const now = useOfferTime();
  // Team pricing has its own quote. Never strike an offer amount beside a
  // suspended price. Let large amounts wrap instead of losing leading digits.
  if (quote) return (
    <View style={styles.price} accessible accessibilityLabel={[quote.label, quote.amount, quote.note, offer?.terms, offer?.saving].filter(Boolean).join("، ")}>
      <Txt kind={compact && layout === "line" ? "body" : "small"} tone={quote.noteTone === "warning" ? "warning" : "brand"} style={styles.bold}>
        {quote.label ? `${quote.label} ${quote.amount}` : quote.amount}
      </Txt>
      {!!quote.note && <Txt kind="caption" tone={quote.noteTone}>{quote.note}</Txt>}
      {!!offer && <OfferTerms text={offer.terms} saving={offer.saving} lines={2} testID="tile-offer-terms"
        icon={(product.free_offer ? <Gift size={13} color={color.goldInk} strokeWidth={2.2} aria-hidden />
          : <BadgePercent size={13} color={color.goldInk} strokeWidth={2.2} aria-hidden />)} />}
    </View>
  );
  if (expiredDiscount(product, now)) return <Txt kind="small" tone="warning" testID="offer-price-refresh">{priceRefreshMessage}</Txt>;
  // A time-limited discount: a saved profit above the offer's lower cap counts as the cap (as the product page starts it),
  // and the amount gets the regular price struck beside it (drawn once per session). A customer range strikes nothing.
  const deal = liveOffer(product, now);
  const clamped = !!deal && remembered != null && remembered > product.max_profit;
  const counted = clamped ? suggestedCap(product) : remembered;
  const base = priceLines(product, display, hideAmounts, counted);
  // The amount already holds the cap: the note says why, in the few words a narrow card has (the product page says more).
  const lines = clamped && !hideAmounts ? { ...base, note: "+ ربحك بسقف العرض", noteTone: "success" as const } : base;
  const struck = deal ? offerPriceLines(product, display, hideAmounts, counted, now).regular : undefined;
  const drawKey = deal ? `${product.id}:${deal.offer.id}` : undefined;
  if (!hideAmounts) {
    const customer = priceLines(product, "customer", false, counted);
    const regular = display === "customer" ? struck : undefined;
    const stale = remembered != null && (remembered < 0 || !Number.isFinite(remembered) || remembered > product.max_profit);
    const company = "سعر الشركة " + formatMoney(product.price);
    const profit = "ربحك المحفوظ " + (remembered == null ? "غير محدد" : formatMoney(remembered));
    const total = "سعر الزبون " + customer.amount;
    const warning = clamped ? "يُحتسب سقف العرض " + formatMoney(suggestedCap(product))
      : stale ? "راجعي الربح المحفوظ" : "";
    return <View style={styles.price} testID="personal-price" accessible
      accessibilityLabel={[company, profit, warning, total, regular && "قبل العرض " + regular].filter(Boolean).join("، ")}>
      {display === "piece" && struck ? <OfferPrice amount={formatMoney(product.price)} label="سعر الشركة" regular={struck} size="compact"
        drawKey={drawKey} color={color.brand} stacked testID="offer-price" /> :
        <Txt kind="caption" tone={display === "piece" ? "brand" : "soft"}>{company}</Txt>}
      <Txt kind="caption" tone={stale ? "warning" : remembered == null ? "soft" : "success"}>{profit}</Txt>
      {!!warning && <Txt kind="caption" tone="warning">{warning}</Txt>}
      {regular ? <OfferPrice amount={customer.amount} label="سعر الزبون" regular={regular} size="compact" drawKey={drawKey}
        color={color.brand} stacked testID="offer-price" /> :
        <Txt kind={compact ? "caption" : "small"} tone="brand" style={styles.bold}>{total}</Txt>}
    </View>;
  }
  if (struck && layout === "shop") {
    const range = lines.amount.includes("–");
    const amount = range ? lines.amount.replace(/\s*ل\.س$/, "") : lines.amount;
    const label = display === "customer" ? (range ? `${lines.label} (ل.س)` : lines.label) : "";
    const note = [label, lines.note].filter(Boolean).join(" · ");
    return (
      <View style={styles.price} accessible accessibilityLabel={[struck ? `السعر قبل العرض ${struck}` : "", lines.label, lines.amount, lines.note].filter(Boolean).join("، ")}>
        <OfferPrice amount={amount} regular={struck} size="compact" drawKey={drawKey} accessible={false} color={color.brand} stacked testID="offer-price" />
        {!!note && <Txt kind="caption" tone={lines.noteTone} numberOfLines={1} style={styles.shopNote}>{note}</Txt>}
      </View>
    );
  }
  if (struck) {
    return (
      <View style={styles.price}>
        {/* A grid card is narrow: the struck price takes its own line there; a compact row has room beside the amount. */}
        <OfferPrice amount={lines.amount} label={lines.label || undefined} regular={struck} size={compact || display === "customer" ? "compact" : "regular"} drawKey={drawKey}
          color={color.brand} stacked={!compact} testID="offer-price" />
        {!!lines.note && <Txt kind="caption" tone={lines.noteTone} numberOfLines={1}>{lines.note}</Txt>}
      </View>
    );
  }
  if (layout === "shop") {
    // A customer range is long: the card shows its two numbers large and names the currency in the line under them.
    const range = lines.amount.includes("–");
    const amount = range ? lines.amount.replace(/\s*ل\.س$/, "") : lines.amount;
    const label = display === "customer" ? (range ? `${lines.label} (ل.س)` : lines.label) : "";
    const note = [label, lines.note].filter(Boolean).join(" · ");
    return (
      <View style={styles.price} accessible accessibilityLabel={[lines.label, lines.amount, lines.note].filter(Boolean).join("، ")}>
        <Txt kind={range ? "small" : "body"} tone="brand" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.bold}>{amount}</Txt>
        {!!note && <Txt kind="caption" tone={lines.noteTone} numberOfLines={1} style={styles.shopNote}>{note}</Txt>}
      </View>
    );
  }
  if (display === "customer") {
    return (
      <View style={styles.price}>
        <Txt kind="small" tone="brand" style={styles.bold}>{lines.label} {lines.amount}</Txt>
        {!!lines.note && <Txt kind="caption" tone={lines.noteTone}>{lines.note}</Txt>}
      </View>
    );
  }
  return (
    <View style={styles.price}>
      <Txt kind={compact ? "body" : "heading"} tone="brand" numberOfLines={1} style={styles.bold}>
        {lines.label ? `${lines.label} ${lines.amount}` : lines.amount}
      </Txt>
      <Txt kind="caption" tone={lines.noteTone} numberOfLines={1}>{lines.note}</Txt>
    </View>
  );
}

/** Single contained photograph on a calm, consistent surface. No duplicated blurred image. */
function ShopImage({ product, here, uri: primary, name, aspect, visit, frame, tags, deal, free, more }: {
  product: Product; here: boolean; uri?: string; name: string; aspect: number; visit?: string; frame?: (node: ViewNode | null) => void; tags: RankingTag[]; deal?: LiveOffer; free?: FreeOffer;
  more: CardOffers;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const { uri, fail } = useCardPicture(primary, thumbOf(product));
  return (
    <View ref={frame} collapsable={false} style={[styles.shopImage, { aspectRatio: aspect }]}>
      {uri ? (
        <CardPhoto key={uri} product={product} uri={uri} name={name} visible={here} reduced={reduced}
          onError={fail} style={primary === uri && uri !== thumbOf(product) ? StyleSheet.absoluteFill : styles.shopContained} />
      ) : (
        <BrandIcon name="box" classic={{ draw: () => <Box size={28} strokeWidth={1.3} color={color.inkFaint} /> }} size={28} color={color.inkFaint}
          item={product.id} visit={visit} />
      )}
      <NightDim />
      <RankingTags tags={tags} deal={deal} free={free} {...more} lifted style={styles.cornerTags} />
    </View>
  );
}

/** A real fact under the name, when there is one: extra points running now, else the product's own summary. */
function shopInfo(product: Product) {
  const now = Date.now();
  const bonus = (product.point_campaigns ?? []).filter((item) => Date.parse(item.ends_at) > now).reduce((sum, item) => sum + item.extra_points, 0);
  if (bonus > 0) return { text: `+${bonus} نقطة إضافية`, tone: "gold" as const };
  const summary = product.summary?.trim();
  return summary ? { text: summary, tone: "soft" as const } : undefined;
}

/** Under a card's name: how long the offer lasts, else its title (an offer without an end). One line, never taller. A
 *  free-piece offer comes first when both run (it is the one that changes the order). */
function OfferLine({ deal, free, countdownOnly = false }: { deal?: LiveOffer; free?: FreeOffer;
  /** Her own offer in the preview: its terms are in the gold strip under the price, so only its countdown stays here. */
  countdownOnly?: boolean }) {
  const color = usePalette();
  const styles = useStyles();
  const offer = free ?? deal?.offer;
  if (!offer || (countdownOnly && !offer.ends_at)) return null;
  if (offer.ends_at) {
    return <OfferCountdown short endsAt={offer.ends_at} size={scale.caption.size} color={color.goldInk} style={styles.offerLine}
      icon={(ink) => <Timer size={12} color={ink} strokeWidth={2.2} aria-hidden />} />;
  }
  // Two lines: an offer's terms in words («مع كل قطعة، «منتج 2» هدية مجانية») are its whole meaning.
  return <Txt kind="caption" numberOfLines={2} style={[styles.shopNote, styles.offerTitle, { color: color.goldInk }]}>{offer.title}</Txt>;
}

/** A family's card under its name: «3 خيارات» and the first colours (docs/product-options.ar.md). One line. */
function FamilyLine({ product }: { product: Product }) {
  const count = familyLine(product);
  if (!count) return null;
  const { swatches, more } = cardSwatches(product);
  return <OptionSwatches count={count} swatches={swatches} more={more} testID={`family-${product.id}`} />;
}

/** Optional team price. The same cards and media work in all three views.
 * Without a quote, the personal cart and pricing controls are unchanged. */
export type PricingTile = {
  id: string; pinLabel: string | null; unavailable?: boolean; lines: ReturnType<typeof priceLines>;
  /** The card's button when it is not the team's pricing (the customer showcase): its words, its mark and what it opens. */
  action?: { label: string; icon: "view" | "price" | "edit"; hint: string };
  /** The list the heart adds to when it is not her favourites (the customer showcase: «مختاراتي»). */
  favorite?: string;
  /** Her own offer in her customers' preview: its terms in the gold strip under the price, and what it saves beside them. */
  offer?: { terms: string; saving?: string };
};
const actionIcons = { view: Eye, price: Tags, edit: PenLine } as const;

export const ProductTile = memo(function ProductTile({ product, compact, favorite, inCart, hideAmounts, display, remembered, open, toggleFavorite, quickAdd, visit, here = true, variant, aspect = 4 / 3, frame, omitTag, pricing }: {
  pricing?: PricingTile;
  product: Product;
  compact: boolean;
  favorite: boolean;
  inCart: boolean;
  hideAmounts: boolean;
  display: PriceDisplay;
  remembered?: number;
  open: (product: Product) => void;
  toggleFavorite: (id: string) => void;
  quickAdd: (product: Product) => void;
  /** The catalogue's visit and whether it is on screen («متحرّك وتفاعلي»: the placeholder enters, the add answers). */
  visit?: string;
  here?: boolean;
  /** «shop»: the catalogue entry's card (picture, heart at the top left, name, price, a filled add button across it). */
  variant?: "shop";
  /** The shop card's picture ratio (about 4:3). */
  aspect?: number;
  /** Reports the shop card's picture, where the thumbnail's flight to the cart starts. */
  frame?: (id: string, node: ViewNode | null) => void;
  /** In a rail, the tag its title already says («وصل حديثاً» leaves out «جديد»). */
  omitTag?: RankingTag["kind"];
}) {
  const color = usePalette();
  const styles = useStyles();
  const textScale = useTextScale();
  const now = useOfferTime();
  const viewport = useWindowDimensions();
  const narrowPrice = viewport.width < 385 * viewport.fontScale * textScale;
  const fallback = thumbOf(product);
  const gallery = product.media.find((m) => m.kind === "image" && m.gallery)?.gallery;
  const uri = gallery && allowed(catalogueOrigin, gallery) ? gallery : fallback;
  // A compact row has room for one tag (the best seller wins); the cards show both.
  const tags = rankingTags(product, { compact: compact && variant !== "shop", omit: omitTag });
  // A time-limited discount: its tag, the struck price, and no points (the server sends none on an offer product).
  const deal = liveOffer(product, now);
  // A free-piece offer (phase 5): «1+1», «2+1» or «هدية» on the picture, and no points either.
  const free = cardFree(product, now);
  // The owner's new offers (8 December 2026): the half-price piece, free delivery and a clearance's pieces left.
  const more = cardOffers(product, now);
  const title = taggedName(product.name, tags, deal, free, more.half, more.delivery, more.left);
  const label = pricing ? [title, pricing.lines.label, pricing.lines.amount, pricing.lines.note].filter(Boolean).join("، ") : title;
  const media = new Set(product.media.map((entry) => entry.kind));
  const QuickIcon = inCart ? Check : PackagePlus;
  const editLabel = pricing?.action?.label ?? (pricing?.unavailable ? "راجعي السعر" : pricing?.pinLabel ?? "تفاصيل السعر");
  const heartList = pricing?.favorite ?? "المفضلة";
  const editId = pricing ? `price-edit-${pricing.id}` : undefined;
  const quickLabel = `${pricing ? editLabel : inCart ? "تعديل السلة" : "إضافة سريعة"}: ${product.name}`;
  // «متحرّك وتفاعلي»: the button's words change with its drawn mark (an add made behind the sheet shows both together
  // when she is back); the accessible name above changes at once. «كلاسيكي» keeps its words on the cart, as before.
  // The mark is kept with its product: a list cell reused for another product shows that product's words at once.
  const animated = useIconStyle() === "animated";
  const [mark, setMark] = useState({ item: product.id, inCart });
  const shown = animated && mark.item === product.id ? mark.inCart : inCart;
  const onMark = (value: boolean) => setMark({ item: product.id, inCart: value });
  const favoriteButton = <IconButton icon={Heart} label={favorite ? `إزالة من ${heartList}` : `إضافة إلى ${heartList}`}
    selected={favorite} filled={favorite} onPress={() => toggleFavorite(product.id)}
    brand={{ name: "heart", size: 20, color: favorite ? color.brand : color.ink, on: favorite, item: product.id }} />;
  // `drawn`: the animated mark's size (its badge reads at 18 on the card); the classic icon keeps `size`.
  const editIcon = (size: number, ink: string, pressed: boolean) =>
    <MotionIcon icon={pricing?.action ? actionIcons[pricing.action.icon] : pricing?.pinLabel ? Pin : Tags} size={size} color={ink} pressed={pressed} aria-hidden />;
  const quickIcon = (size: number, halo: string, pressed: boolean, drawn = size) => pricing ? editIcon(size, color.brand, pressed) : <BrandIcon name="boxAdd" classic={{ draw: () => <QuickIcon size={size} color={color.brand} aria-hidden={size === 16 || undefined} /> }}
    size={drawn} color={color.brand} halo={halo} item={product.id} inCart={inCart} here={here} pressed={pressed} onMark={onMark} />;
  if (variant === "shop") {
    const family = familyOptions(product).length > 1;
    // A family's line takes the summary's place: the card stays one line taller at most.
    const info = deal || free || family ? undefined : shopInfo(product);
    return (
      <View style={styles.shop} testID={`shop-card-${product.id}`}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={pricing ? pricing.action?.hint ?? "يفتح تفاصيل السعر" : "يفتح تفاصيل المنتج"} onPress={() => open(product)}
          style={({ pressed }) => [styles.shopOpen, pressed && styles.shopPressed]}>
          <ShopImage here={here} key={uri ?? product.id} product={product} uri={uri} name={product.name} aspect={aspect} visit={visit} frame={frame && ((node) => frame(product.id, node))} tags={tags} deal={deal} free={free} more={more} />
          <View style={styles.shopCopy}>
            <Txt kind="small" numberOfLines={2} style={[styles.bold, { minHeight: 2 * Math.round(scale.small.line * textScale) }]}>{product.name}</Txt>
            {!!(deal || free) && <OfferLine deal={deal} free={free} countdownOnly={!!pricing?.offer} />}
            {family && <FamilyLine product={product} />}
            {!!info && <Txt kind="caption" tone={info.tone} numberOfLines={1} style={styles.shopNote}>{info.text}</Txt>}
            {!pricing?.unavailable && <ProductAvailabilityBadge product={product} />}
            <ProductPrice product={product} quote={pricing?.lines} offer={pricing?.offer} hideAmounts={hideAmounts} remembered={remembered} display={display} compact layout="shop" />
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={favorite ? `إزالة ${product.name} من ${heartList}` : `إضافة ${product.name} إلى ${heartList}`}
          accessibilityState={{ selected: favorite }} aria-selected={favorite} onPress={() => toggleFavorite(product.id)} style={styles.shopHeart} testID="shop-heart">
          {({ pressed }) => <View style={styles.shopHeartDisc}>
            <BrandIcon name="heart" size={18} color={favorite ? color.brand : color.ink} on={favorite} item={product.id} pressed={pressed}
              classic={{ draw: () => <MotionIcon icon={Heart} size={18} strokeWidth={1.9} color={favorite ? color.brand : color.ink} pressed={pressed} selected={favorite} fill={favorite ? color.brand : "none"} /> }} />
          </View>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={pricing ? quickLabel : `${shown ? "تعديل في السلة" : "أضيفي للسلة"}: ${product.name}`} onPress={() => (pricing ? open : quickAdd)(product)}
          hitSlop={{ top: 7, bottom: 7 }} testID={editId ?? "shop-add"}
          style={({ pressed }) => [styles.shopAdd, shown && styles.shopAddDone, pressed && styles.shopAddPressed]}>
          {({ pressed }) => <>
            {pricing ? editIcon(17, color.onBrand, pressed) : <BrandIcon name="boxAdd" classic={{ draw: () => <QuickIcon size={16} color={shown ? color.brand : color.onBrand} aria-hidden /> }}
              size={17} color={shown ? color.brand : color.onBrand} halo={shown ? color.brandSoft : color.brand} item={product.id} inCart={inCart} here={here} pressed={pressed} onMark={onMark} />}
            <Txt kind="caption" tone={shown ? "brand" : "onBrand"} numberOfLines={1} style={styles.bold}>{pricing ? editLabel : shown ? "تعديل في السلة" : "أضيفي للسلة"}</Txt>
          </>}
        </Pressable>
      </View>
    );
  }
  if (compact) {
    // At small widths the price range needs the full row, including the
    // space under the photo, so the currency does not wrap onto its own line.
    const fullPrice = !pricing && !hideAmounts && narrowPrice;
    const prices = <ProductPrice product={product} quote={pricing?.lines} offer={pricing?.offer} hideAmounts={hideAmounts} remembered={remembered} display={display} compact />;
    return (
      <View style={[styles.tile, styles.row, fullPrice && { flexWrap: "wrap" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => open(product)}
          style={({ pressed }) => [styles.rowOpen, pressed && styles.pressed]}>
          {/* The one tag sits across the thumbnail's lower edge, inside the row's own padding: the row is no taller. */}
          <View style={styles.rowThumb}>
            <TileImage product={product} here={here} key={uri ?? product.id} uri={uri} fallback={fallback} name={product.name} compact item={product.id} visit={visit} />
            <RankingTags tags={tags} deal={deal} free={free} {...more} bare lifted style={styles.rowTag} />
          </View>
          <View style={styles.rowCopy}>
            <Txt kind="small" numberOfLines={2} style={styles.bold}>{product.name}</Txt>
            <FamilyLine product={product} />
            {!pricing?.unavailable && <ProductAvailabilityBadge product={product} />}
            {!deal && !free && <PointCampaign product={product} compact />}{!fullPrice && prices}
            {(product.media.length > 1 || media.has("video") || media.has("spin360") || media.has("panorama")) && <View accessible accessibilityLabel={`وسائط المنتج: ${Object.entries(mediaInfo).filter(([kind]) => media.has(kind)).map(([, info]) => info.label).join("، ")}`} style={styles.formats}>{Object.entries(mediaInfo).map(([key, { icon: Icon }]) => media.has(key) && <Icon key={key} size={13} color={color.inkSoft} />)}{product.media.length > 1 && <Txt kind="caption" tone="soft">{product.media.length}</Txt>}</View>}
          </View>
        </Pressable>
        <View style={styles.rowActions}>
          {favoriteButton}
          <Pressable accessibilityRole="button" accessibilityLabel={quickLabel} testID={editId} onPress={() => (pricing ? open : quickAdd)(product)}
            style={({ pressed }) => [styles.rowQuick, { backgroundColor: color.brandSoft }, pressed && styles.pressed]}>{({ pressed }) => <>{quickIcon(19, color.brandSoft, pressed)}<Txt kind="caption" tone="brand">{pricing?.unavailable ? "مراجعة" : pricing ? "تسعير" : shown ? "تعديل" : "أضيفي"}</Txt></>}</Pressable>
        </View>
        {fullPrice && <View style={{ width: "100%", paddingHorizontal: space.sm, paddingBottom: space.sm }}>{prices}</View>}
      </View>
    );
  }
  return (
    <View style={styles.tile}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => open(product)}
        style={({ pressed }) => [styles.tileOpen, pressed && styles.pressed]}>
        <TileImage product={product} here={here} key={uri ?? product.id} uri={uri} fallback={fallback} name={product.name} compact={false} item={product.id} visit={visit}>
          <RankingTags tags={tags} deal={deal} free={free} {...more} lifted style={styles.cornerTags} />
        </TileImage>
        <View style={styles.tileCopy}>
          <Txt kind="body" numberOfLines={2} style={[styles.bold, { minHeight: 2 * Math.round(scale.body.line * textScale) }]}>{product.name}</Txt>
          <FamilyLine product={product} />
          {!pricing?.unavailable && <ProductAvailabilityBadge product={product} />}
          {deal || free ? <OfferLine deal={deal} free={free} countdownOnly={!!pricing?.offer} /> : <PointCampaign product={product} compact />}<ProductPrice product={product} quote={pricing?.lines} offer={pricing?.offer} hideAmounts={hideAmounts} remembered={remembered} display={display} compact={false} />
        </View>
      </Pressable>
      <View style={styles.tileFavorite}>{favoriteButton}</View>
      <View style={styles.tileFooter}>
        <Pressable accessibilityRole="button" accessibilityLabel={quickLabel} testID={editId} onPress={() => (pricing ? open : quickAdd)(product)}
          style={({ pressed }) => [styles.quick, pressed && styles.pressed]}>
          {({ pressed }) => <>
            {quickIcon(16, color.surface, pressed, 18)}
            <Txt kind="caption" tone="brand" style={styles.bold}>{pricing ? editLabel : shown ? "تعديل السلة" : "إضافة سريعة"}</Txt>
          </>}
        </Pressable>
        {media.size > 0 && (
          <View style={styles.formats} accessible accessibilityLabel={Object.entries(mediaInfo).filter(([key]) => media.has(key)).map(([, info]) => info.label).join("، ")}>
            {Object.entries(mediaInfo).map(([key, { icon: Icon }]) => media.has(key) && <Icon key={key} size={13} color={color.inkSoft} />)}
          </View>
        )}
      </View>
    </View>
  );
});

const useStyles = themedStyles((color) => StyleSheet.create({
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.75 },
  rtlScroll: { direction: "rtl" },
  categoryStrip: { gap: space.sm, paddingHorizontal: space.lg },
  category: { minHeight: touch, maxWidth: 195, ...rtlRow, gap: space.sm, paddingHorizontal: space.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.pill },
  categoryActive: { backgroundColor: color.brandSoft, borderColor: color.brand },
  categoryImage: { width: 26, height: 26, borderRadius: 13 },
  tile: { flex: 1, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, ...continuous, backgroundColor: color.surface, overflow: "hidden" },
  tileOpen: { flex: 1, padding: space.sm, gap: space.sm },
  // Square photo, filled edge to edge: product photos are square, so nothing is letterboxed.
  tileImage: { width: "100%", aspectRatio: 1, borderRadius: radius.md, ...continuous, backgroundColor: color === schemes.nature.palette ? "#EDF4EE" : color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  tileImageSmall: { width: 76, height: 76, aspectRatio: undefined, borderRadius: radius.sm },
  // The tags laid over a picture: at its top right (where a right-to-left eye starts; the heart keeps the top left),
  // stacked when there are two, lifted off the photo by a soft shadow.
  cornerTags: { position: "absolute", top: 6, right: 6, alignItems: "flex-end", gap: 4, maxWidth: "70%" },
  // A compact row's one tag straddles its thumbnail's lower edge, centred, a little wider than the thumbnail at most.
  rowThumb: { width: 76, height: 76 },
  rowTag: { position: "absolute", bottom: -9, left: -4, right: -4, alignItems: "center" },
  centred: { alignSelf: "center" },
  tileCopy: { paddingHorizontal: 3, gap: 2 },
  price: { gap: 0 },
  tileFavorite: { position: "absolute", left: 9, top: 9 },
  row: { ...rtlRow, alignItems: "center", paddingLeft: space.xs },
  rowOpen: { ...rtlRow, flex: 1, alignItems: "center", gap: space.md, padding: space.sm },
  rowCopy: { flex: 1, minWidth: 0, gap: 2 },
  rowActions: { gap: 2 },
  rowQuick: { minWidth: touch, minHeight: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, ...continuous, paddingHorizontal: space.xs },
  tileFooter: { paddingHorizontal: space.sm, ...rtlRow, justifyContent: "space-between", borderTopWidth: 1, borderColor: color.line, gap: 2 },
  quick: { ...rtlRow, minHeight: touch, flexShrink: 1, gap: space.xs },
  formats: { flexDirection: "row", gap: 2, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 36 },
  // The shop card: the picture inset in the card, two lines of name, the price, and the add button pinned at the foot so
  // the buttons of one row line up.
  shop: { flex: 1, borderRadius: radius.md + 2, ...continuous, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, padding: 5, gap: 5, overflow: "hidden" },
  shopOpen: { flexGrow: 1, gap: 5 },
  shopPressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  shopImage: { width: "100%", borderRadius: radius.sm + 2, ...continuous, backgroundColor: color === schemes.nature.palette ? "#EDF4EE" : color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  shopContained: { position: "absolute", top: 6, right: 6, bottom: 6, left: 6 },
  shopCopy: { paddingHorizontal: 3, gap: 1 },
  shopNote: { writingDirection: "rtl" },
  offerLine: { minHeight: 15 },
  offerTitle: { fontFamily: font.bold },
  shopHeart: { position: "absolute", top: 4, left: 4, width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  shopHeartDisc: { width: 32, height: 32, borderRadius: 16, backgroundColor: color.surface, alignItems: "center", justifyContent: "center", ...shadow.card },
  shopAdd: { ...rtlRow, justifyContent: "center", minHeight: 34, borderRadius: radius.pill, backgroundColor: color.brand, gap: 6, paddingHorizontal: space.sm },
  shopAddDone: { backgroundColor: color.brandSoft, borderWidth: 1, borderColor: color.brand },
  shopAddPressed: { transform: [{ scale: 0.97 }], opacity: 0.92 },
}));
