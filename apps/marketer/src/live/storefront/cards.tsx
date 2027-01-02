import { useJasmine , usePalette, themedStyles, useTextScale } from "../../design/Theme";
import {Favorite} from "../../design/interaction/Favorite";
import { JasmineIcon } from "../../design/JasmineIcon";
import React, { memo, useEffect, useMemo, useRef, useState } from "react";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useSound } from "../../sound/SoundProvider";
import { useCollection } from "../collection/CollectionContext";
import { useCollectionPalette } from "../collection/collectionPalette";
import { cardAmounts, cardHeight, cardName, cardPhotos, initialCardFrame } from "./cardPresentation";
import { CardStepper } from "./CardStepper";
import { NightDim } from "../../design/NightDim";
import { CardPhoto } from "../imageCache/CardPhoto";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { BadgePercent, Box, Eye, EyeOff, Flame, Gift, Heart, ImageIcon, Layers3, Maximize, Pencil, PenLine, Pin, Play, Plus, RotateCw, Sprout, Tags, Timer, Truck } from "lucide-react-native";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type StyleProp, type ViewStyle } from "react-native";
import { DealTag, DeliveryTag, discountLabel, discountSpoken, freeOfferLabel, freeOfferSpoken, OfferCountdown, OfferTag, OfferTerms, OptionSwatches, clearanceLeftText, offerTagColors, useUITheme, type DealOffer, type FreeOffer, type OfferTagSize } from "@naturecare/ui";
import { formatAmount, formatMoney } from "../../design/format";
import { Txt } from "../../design/kit";
import { continuous, font, radius, scale, shadow, space, touch } from "../../design/tokens";
import { schemes } from "../../design/palettes";
import { useReducedMotionSetting } from "../../design/motion";
import type { Place, Product } from "../model";
import { thumbOf } from "../parts";
import { categoryCover, rankingTags, type RankingTag } from "./catalogue";
import { rtlRow } from "./controls";
import { RtlRail } from "./RtlRail";
import { BrandIcon, useIconStyle } from "../../design/icons";
import { offerPriceLines, priceLines, type PriceDisplay } from "./pricing";
import { useOfferTime } from "./useHomeRails";
import { liveOffer, priceRefreshMessage, type LiveOffer } from "./offers";
import { catalogueOrigin } from "../config";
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
  const fail = React.useCallback(() => {
    if (uri) setFailed((list) => [...list.filter((value) => value === primary || value === fallback), uri]);
  }, [primary, fallback, uri]);
  return { uri, fail };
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
  const gift = offerTagColors(theme, "gold").ink;
  const sale = offerTagColors(theme, "brand").ink;
  const lift = [lifted && shadow.card, bare && styles.centred];
  return (
    <View style={style} pointerEvents="none">
      {!!free && <OfferTag testID="free-offer-tag" tone="gold" label={freeOfferLabel(free)} accessibilityLabel={freeOfferSpoken(free)}
        size={size} style={[styles.chip, styles.giftChip, bare && styles.centred]} icon={<Gift size={14} color={gift} strokeWidth={2} aria-hidden />} />}
      {!!half && !(free && bare) && <DealTag offer={half} size={size} style={lift}
        icon={bare ? undefined : <Tags size={mark} color={ink} strokeWidth={2.2} aria-hidden />} />}
      {!!deal && !((free || half) && bare) && <OfferTag testID="discount-tag" tone="brand" label={discountLabel(deal.offer, { short: bare })}
        accessibilityLabel={discountSpoken(deal.offer)} size={size} style={[styles.chip, styles.saleChip, bare && styles.centred]}
        icon={<BadgePercent size={14} color={sale} strokeWidth={2} aria-hidden />} />}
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

// Only the primary amount changes with the selected price basis. Both labels
// remain explicit and the gold share always uses the same accepted profit.
export function ProductPrice({ product, hideAmounts, remembered, compact, display, quote, offer }: {
  quote?: ReturnType<typeof priceLines>;
  /** Her own offer in her customers' preview (PricingTile.offer): the gold strip under the amount, as her customer sees it. */
  offer?: PricingTile["offer"];
  product: Product; hideAmounts: boolean; remembered?: number; compact: boolean; display: PriceDisplay;
}) {
  const styles = useStyles();
  const color = useCollectionPalette();
  const now = useOfferTime();
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  // Team pricing has its own quote. Never strike an offer amount beside a
  // suspended price. Let large amounts wrap instead of losing leading digits.
  if (quote) return (
    <View style={styles.price} accessible accessibilityLabel={[quote.label, quote.amount, quote.note, offer?.terms, offer?.saving].filter(Boolean).join("، ")}>
      <Txt kind={compact ? "body" : "small"} tone={quote.noteTone === "warning" ? "warning" : "brand"} style={styles.bold}>
        {quote.label ? `${quote.label} ${quote.amount}` : quote.amount}
      </Txt>
      {!!quote.note && <Txt kind="caption" tone={quote.noteTone}>{quote.note}</Txt>}
      {!!offer && <OfferTerms text={offer.terms} saving={offer.saving} lines={2} testID="tile-offer-terms"
        icon={(product.free_offer ? <Gift size={13} color={color.goldInk} strokeWidth={2.2} aria-hidden />
          : <BadgePercent size={13} color={color.goldInk} strokeWidth={2.2} aria-hidden />)} />}
    </View>
  );
  if (hideAmounts) return <View style={styles.hiddenPrice} testID="personal-price">
    <EyeOff size={16} color={color.inkSoft} aria-hidden />
    <Txt kind="caption" style={{ color: color.inkSoft }}>المبالغ مخفيّة</Txt>
  </View>;
  const amounts = cardAmounts(product, remembered, now);
  if (!amounts) return <Txt kind="small" tone="warning" testID="offer-price-refresh">{priceRefreshMessage}</Txt>;
  const { profit, customer, limited, stale, share } = amounts;
  const piece = display === "piece";
  const primary = piece ? product.price : customer;
  const secondary = piece ? customer : product.price;
  const label = piece ? "للشركة" : "للزبونة";
  const secondLabel = piece ? "للزبونة" : "الشركة";
  const problem = limited ? "يُحتسب سقف العرض" : stale ? "راجعي الربح المحفوظ" : "";
  const regular = piece ? liveOffer(product, now)?.regular : offerPriceLines(product, display, false, profit, now).regular;
  const amountSize = textScale === 1 && width <= 530 && height <= 700 ? 16.64 : compact ? 18.4 : width <= 370 ? 17.92 : 20.32;
  const narrow = width <= 370 || (compact && width >= 650 && width <= 760);
  const size = compact ? narrow ? 11.52 : 12.32 : narrow ? 10.96 : width >= 990 ? 13.12 : 12.22;
  const small = { fontSize: Math.max(13, size) * textScale, lineHeight: size * 1.7 * textScale };
  const notes = [
    "سعر الشركة " + formatMoney(product.price), profit == null ? "دون تسعير" : "ربحكِ " + formatMoney(profit),
    customer != null && "سعر الزبون " + formatMoney(customer), problem, regular && "قبل العرض " + regular,
  ];
  return <View style={styles.price} testID="personal-price" accessible accessibilityLabel={notes.filter(Boolean).join("، ")}>
    <View style={styles.amount}>
      {primary == null ? <Txt style={[styles.bold, { color: color.brand }]}>حدّدي السعر</Txt> :
        <Txt numeric style={[styles.bold, { fontSize: amountSize * textScale, lineHeight: amountSize * 1.4 * textScale, color: color.brand }]}>
          {formatAmount(primary)} <Text style={{ fontSize: 13 * textScale, lineHeight: 17 * textScale }}>ل.س</Text>
        </Txt>}
      {primary != null && <Txt kind="caption" style={{ fontSize: 13 * textScale, lineHeight: 17 * textScale, color: color.inkSoft }}>{label}</Txt>}
      {piece && regular != null && <Txt kind="caption" style={[small, styles.struck]} tone="soft" testID="offer-price">{typeof regular === "number" ? formatAmount(regular) : regular}</Txt>}
    </View>
    <View style={[styles.margin, compact && styles.marginRow]}>
      <Txt testID={piece ? undefined : "motion-amount-base"} kind="caption" style={[small, { color: color.inkSoft }]}>{secondLabel} {secondary == null ? "—" : formatAmount(secondary)}</Txt>
      <Txt kind="caption" style={[small, styles.bold, { color: color.goldInk }]}>
        {profit == null ? "دون تسعير" : profit === 0 ? "بلا ربح" : "ربحكِ " + formatAmount(profit)}
      </Txt>
    </View>
    {!!problem && <Txt kind="caption" tone="warning">{problem}</Txt>}
    {!compact && customer != null && <View style={[styles.split, { backgroundColor: color.brand }]} testID="profit-share" aria-hidden>
      <View style={[styles.share, { width: `${100 * share}%` }]} />
    </View>}
  </View>;
}

// Each tint belongs to a product, not to an index that changes on filtering.
const mats = [
  ["#fef8f7", "#fbf2f1", "#f4ece9"], ["#f5fbf7", "#ecf5ef", "#e7eee8"],
  ["#fdfbf4", "#f9f4e3", "#f2edde"], ["#f8f6fb", "#efeff5", "#eae9ed"],
  ["#f5f9fb", "#eef3f6", "#e8ecf0"], ["#fcf8f3", "#f5eee9", "#efe8e1"],
] as const;
function mat({ id, name }: Product) {
  // Keep the approved families' mats independent of the catalogue's IDs.
  if (/الملح الوردي|الهيمالايا الوردي/.test(name)) return mats[0];
  if (/(?:شجرة|أوراق) الشاي/.test(name)) return mats[1];
  if (/زيت السعد/.test(name)) return mats[2];
  let index = 0;
  for (let i = 0; i < id.length; i++) index = (index * 31 + id.charCodeAt(i)) % mats.length;
  return mats[index];
}

// Shared by the rail and grid. The indicator slides only on a real
// selection change. Recycled cells start at the correct frame immediately.
function PhotoDot({ current }: { current: boolean }) {
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const width = useSharedValue(current ? 14 : 5);
  useEffect(() => {
    const target = current ? 14 : 5;
    width.set(reduced ? target : withTiming(target, { duration: 230, easing: Easing.bezier(0.18, 0.84, 0.23, 1), reduceMotion: ReduceMotion.Never }));
  }, [current, reduced, width]);
  const transition = useAnimatedStyle(() => ({ width: width.get() }));
  return <Animated.View style={[styles.pip, current && styles.currentPip, transition]} />;
}

function CardArt({ product, here, uri: primary, fallback, visit, frame, tags, deal, free, more, index, box, compact }: {
  product: Product; here: boolean; uri?: string; fallback?: string; visit?: string; frame?: (id: string, node: ViewNode | null) => void;
  tags: RankingTag[]; deal?: LiveOffer; free?: FreeOffer; more: CardOffers; index: number; box: StyleProp<ViewStyle>; compact: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const { uri, fail } = useCardPicture(primary, fallback);
  const position = useSharedValue(0);
  const previous = useRef({ id: product.id, index });
  useEffect(() => {
    const changed = previous.current.id === product.id && previous.current.index !== index;
    previous.current = { id: product.id, index };
    if (!changed || reduced) { position.set(0); return; }
    position.set(index === 0 ? 1 : -1);
    position.set(withTiming(0, { duration: 355, easing: Easing.bezier(0.2, 0.82, 0.22, 1.08), reduceMotion: ReduceMotion.Never }));
  }, [product.id, index, reduced, position]);
  const slide = useAnimatedStyle(() => {
    const t = position.get(), d = Math.abs(t);
    return { opacity: 1 - d * 0.85, transform: [{ translateX: t * 18 }, { rotate: `${-3 * d}deg` }, { scale: 1 - 0.11 * d }] };
  });
  return (
    <View ref={frame && ((node) => frame(product.id, node))} collapsable={false} style={[styles.shopImage, compact && styles.tileImage, box]}>
      {color === schemes.nature.palette && <LinearGradient colors={mat(product)} locations={[0, 0.6, 1]}
        start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />}
      {uri ? (
        <Animated.View style={[styles.photo, color === schemes.nature.palette && uri === fallback && styles.matte, slide]}>
          <CardPhoto key={uri} product={product} uri={uri} name={product.name} visible={here} reduced={reduced}
            onError={fail} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : (
        <BrandIcon name="box" classic={{ draw: () => <Box size={28} strokeWidth={1.3} color={color.inkFaint} /> }} size={28} color={color.inkFaint}
          item={product.id} visit={visit} />
      )}
      <NightDim />
      {!compact && <RankingTags tags={tags} deal={deal} free={free} {...more} style={styles.cornerTags} />}
    </View>
  );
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

export const ProductTile = memo(function ProductTile({ product, compact, favorite, inCart, hideAmounts, display, remembered, open, toggleFavorite, quickAdd, visit, here = true, variant, aspect = 4 / 3, frame, omitTag, pricing, inlineOffers = false }: {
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
  /** The full-width home offer has room for every live benefit, even when their deadlines differ. */
  inlineOffers?: boolean;
}) {
  const color = useCollectionPalette();
  const styles = useStyles();
  const collection = useCollection();
  const textScale = useTextScale();
  const now = useOfferTime();
  const { width, height, fontScale } = useWindowDimensions();
  const sound = useSound();
  const shop = variant === "shop";
  const large = fontScale * textScale > 1.08;
  const narrow = width <= 370 || (width >= 650 && width <= 760);
  const short = width <= 530 && height <= 700 && !large;
  const photoHeight = cardHeight(width, height, large);
  const photos = useMemo(() => cardPhotos(product, catalogueOrigin), [product]);
  const frameIndex = collection?.frame(product.id) ?? initialCardFrame(product, catalogueOrigin);
  const index = Math.max(0, photos.findIndex(photo => photo.frame === frameIndex));
  const photo = photos[index];
  const nextPhoto = () => {
    const next = photos[(index + 1) % photos.length];
    if (!collection || !next) return;
    collection.selectFrame(product.id, next.frame);
    sound("swipe_photo", { index: next.frame });
  };

  const tags = rankingTags(product, { compact, omit: omitTag });
  const deal = liveOffer(product, now);
  const free = cardFree(product, now);
  const more = cardOffers(product, now);
  const title = taggedName(product.name, tags, deal, free, more.half, more.delivery, more.left);
  const label = pricing ? [title, pricing.lines.label, pricing.lines.amount, pricing.lines.note].filter(Boolean).join("، ") : title;
  const family = familyOptions(product).length > 1;
  const editLabel = pricing?.action?.label ?? (pricing?.unavailable ? "راجعي السعر" : pricing?.pinLabel ?? "تفاصيل السعر");
  const heartList = pricing?.favorite ?? "المفضلة";
  const quickLabel = `${pricing ? editLabel : shop ? inCart ? "تعديل في السلة" : "أضيفي للسلة" : inCart ? "تعديل السلة" : "إضافة سريعة"}: ${product.name}`;
  const animated = useIconStyle() === "animated";
  const jasmine = useJasmine();
  const [mark, setMark] = useState({ item: product.id, inCart });
  const shown = animated && mark.item === product.id ? mark.inCart : inCart;
  const onMark = (value: boolean) => setMark({ item: product.id, inCart: value });
  const showStepper = compact && collection?.fast && !pricing && !hideAmounts && collection.canAdjust(product);
  const showBadge = !!(tags.length || deal || free || more.delivery || more.half || more.left != null);
  const { title: brief, brand, unit } = cardName(product.name);
  const hasByline = !!(brand || unit);
  const nameSize = compact ? narrow ? 13.15 : 15 : narrow ? 13.76 : width >= 990 ? 16.64 : 15.2;
  const bySize = compact ? narrow ? 10.4 : 11.68 : narrow ? 10.88 : width >= 990 ? 13.12 : 11.52;
  const byStyle = { color: color.inkSoft, fontSize: Math.max(13,bySize) * textScale, lineHeight: Math.max(16.25,bySize * 1.5) * textScale, letterSpacing: 0.03 * bySize };
  const nameHeight = nameSize * (short || compact ? 1.5 : 1.55) * textScale;
  const minTitle = compact ? nameHeight + (short ? 19 : 24) : shop ? 2 * Math.round(scale.small.line * textScale) : 2 * Math.round(scale.body.line * textScale);
  const [opened] = useState(Date.now);
  const bonus = !deal && !free && !family
    ? (product.point_campaigns ?? []).filter(item => Date.parse(item.ends_at) > (now ?? opened)).reduce((sum, item) => sum + item.extra_points, 0)
    : 0;
  const byLine = compact && showBadge && !inlineOffers;
  const tagSpace = free?.kind === "gift" || more.half ? 90 : 70;
  const copy = <>
    {(hasByline || byLine) && <View style={[styles.byLine, compact && styles.byLineRow, byLine && { marginLeft: tagSpace }, short && (compact ? styles.byLineShortRow : styles.byLineShort)]}>
      {!!brand && <Txt kind="caption" numberOfLines={1} style={byStyle}>{brand}</Txt>}
      {!!brand && !!unit && <View style={[styles.bullet, { backgroundColor: color.inkSoft }]} />}
      {!!unit && <Txt kind="caption" style={byStyle}>{unit}</Txt>}
    </View>}
    <Txt kind="small" numberOfLines={2} style={[styles.bold, { color: color.ink, fontSize: nameSize * textScale,
      lineHeight: nameHeight,
      minHeight: hasByline || byLine ? undefined : minTitle }, hasByline && !compact && {
        marginTop: short ? 0 : 1, marginBottom: short ? 6.6 : narrow ? 2 : 3.35,
      }]}>{brief}</Txt>
    {family && <FamilyLine product={product} />}
    {bonus > 0 && <Txt kind="caption" tone="gold" numberOfLines={1}>+{bonus} نقطة إضافية</Txt>}
    {!!(deal?.offer.ends_at || free?.ends_at || pricing) && <OfferLine deal={deal} free={free} countdownOnly={!pricing || !!pricing.offer} />}
    {!pricing?.unavailable && <ProductAvailabilityBadge product={product} />}
    <ProductPrice product={product} quote={pricing?.lines} offer={pricing?.offer} hideAmounts={hideAmounts} remembered={remembered} display={display} compact={compact} />
  </>;
  const fallback = photo?.fallback ?? thumbOf(product);
  const art = <CardArt product={product} here={here} uri={photo?.uri ?? fallback} fallback={fallback} visit={visit} frame={frame}
    tags={tags} deal={deal} free={free} more={more} index={index} compact={compact}
    box={compact ? styles.rowPhoto : !collection ? { aspectRatio: aspect } : { height: photoHeight }} />;
  const heart = <Pressable accessibilityRole="button"
    accessibilityLabel={shop ? favorite ? `إزالة ${product.name} من ${heartList}` : `إضافة ${product.name} إلى ${heartList}` : favorite ? `إزالة من ${heartList}` : `إضافة إلى ${heartList}`}
    accessibilityState={{ selected: favorite }} aria-selected={favorite} onPress={() => toggleFavorite(product.id)}
    style={({ pressed }) => [styles.shopHeart, compact && styles.rowHeart, pressed && styles.pressed]} testID={shop ? "shop-heart" : undefined}>
    {({ pressed }) => <Favorite key={product.id} selected={favorite}>{shop && jasmine ? <View style={[styles.shopHeartDisc,{backgroundColor:favorite?"#fff5d3":"#fffefa",borderWidth:0.75,borderColor:favorite?"#d5ad59":"#e7dfcf"}]}>
      <JasmineIcon name={favorite?"heart":"like"} size={favorite?22:19} style={{transform:[{scale:pressed?0.85:1}]}} />
    </View> : <View style={styles.shopHeartDisc}>
      <BrandIcon name="heart" size={18} color={favorite ? color.danger : color.ink} on={favorite} item={product.id} pressed={pressed}
        classic={{ draw: () => <MotionIcon icon={Heart} size={18} strokeWidth={1.9} color={favorite ? color.danger : color.ink} pressed={pressed} selected={favorite} fill={favorite ? color.danger : "none"} /> }} />
    </View>}</Favorite>}
  </Pressable>;
  const pips = collection && photos.length > 1 && <Pressable key={product.id} accessibilityRole="button" onPress={nextPhoto}
    accessibilityLabel={`الصورة التالية، ${index + 1} من ${photos.length}، ${product.name}`} hitSlop={{ top: 8, bottom: 8 }} testID={`card-photos-${product.id}`}
    style={({ pressed }) => [styles.pips, compact ? { bottom: 0 } : { top: photoHeight - 32 }, short && { paddingBottom: 4 }, pressed && styles.pressed]}>
    {photos.map((item, k) => Math.abs(index - k) < 4 && <PhotoDot key={item.frame} current={k === index} />)}
  </Pressable>;
  const EditIcon = pricing?.action ? actionIcons[pricing.action.icon] : pricing?.pinLabel ? Pin : Tags;
  const QuickIcon = shown ? Pencil : family ? Layers3 : Plus;
  const ink = shown ? color.brand : color.onBrand;
  const add = showStepper && collection ? <CardStepper key={product.id} product={product} quantity={collection.quantity(product.id)}
    gifts={collection.giftCount(product)} edit={() => quickAdd(product)} adjust={collection.adjust} narrow={narrow} short={short} /> :
    <Pressable accessibilityRole="button" accessibilityLabel={quickLabel} onPress={() => (pricing ? open : quickAdd)(product)}
      hitSlop={{ top: 3, bottom: 3 }} testID={pricing ? `price-edit-${pricing.id}` : shop ? "shop-add" : undefined}
      style={({ pressed }) => [styles.shopAdd, { backgroundColor: shown ? color.brandSoft : color.brand },
        compact && styles.rowQuick, short && styles.shortAdd, pressed && styles.pressed]}>
      {({ pressed }) => <>
        {pricing ? <MotionIcon icon={EditIcon} size={17} color={ink} pressed={pressed} aria-hidden /> :
          <BrandIcon name="boxAdd" classic={{ draw: () => <QuickIcon size={17} color={ink} aria-hidden /> }}
            size={18} color={ink} halo={shown ? color.brandSoft : color.brand} item={product.id} inCart={inCart} here={here} pressed={pressed} onMark={onMark} />}
        <Txt kind="small" style={[styles.bold, { color: ink, fontSize: (short ? 13 : 14.24) * textScale, flexShrink: 1, textAlign: "center" }]}>
          {pricing ? editLabel : shown ? shop ? "تعديل في السلة" : "تعديل السلة" : family ? "اختاري الخيار" : "إضافة سريعة"}
        </Txt>
      </>}
    </Pressable>;
  const openButton = { accessibilityLabel: label, accessibilityHint: pricing ? pricing.action?.hint ?? "يفتح تفاصيل السعر" : "يفتح تفاصيل المنتج", onPress: () => open(product) };
  const id = shop ? `shop-card-${product.id}` : `catalog-card-${product.id}`;
  if (compact) return (
    <View testID={id} style={[styles.row, narrow && styles.narrow, short && styles.short]}>
      <Pressable {...openButton} accessibilityRole="button" style={({ pressed }) => [styles.rowThumb, pressed && styles.pressed]}>
        {art}
      </Pressable>
      <View style={[styles.rowControls, short && { bottom: 6 }]} pointerEvents="box-none">
        {heart}
        {pips}
      </View>
      <View style={[styles.rowBody, short && { gap: 0 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`تفاصيل ${label}`} onPress={openButton.onPress}
          style={({ pressed }) => [styles.shopCopy, pressed && styles.pressed]}>
          {inlineOffers && <RankingTags tags={tags} deal={deal} free={free} {...more} style={styles.inlineOffers} />}
          {copy}
          {!inlineOffers && <RankingTags tags={tags} deal={deal} free={free} {...more} bare style={[styles.rowTag, { maxWidth: tagSpace - 2 }]} />}
        </Pressable>
        {add}
      </View>
    </View>
  );
  return (
    <View style={shop ? styles.shop : styles.tile} testID={id}>
      <Pressable accessible={false} focusable={false} aria-hidden onPress={openButton.onPress}
        style={({ pressed }) => pressed && styles.shopPressed}>
        {art}
      </Pressable>
      <Pressable {...openButton} accessibilityRole="button"
        style={({ pressed }) => [styles.shopCopy, styles.shopOpen, short && styles.shortOpen, pressed && styles.shopPressed]}>
        {copy}
      </Pressable>
      {heart}
      {pips}
      {add}
    </View>
  );
});

const useStyles = themedStyles((color) => StyleSheet.create({
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.75 },
  categoryStrip: { gap: space.sm, paddingHorizontal: space.lg },
  category: { minHeight: touch, maxWidth: 195, ...rtlRow, gap: space.sm, paddingHorizontal: space.md, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.pill },
  categoryActive: { backgroundColor: color.brandSoft, borderColor: color.brand },
  categoryImage: { width: 26, height: 26, borderRadius: 13 },
  tile: { flex: 1, ...continuous, minWidth: 0 },
  tileImage: { borderRadius: 16, ...continuous },
  cornerTags: { position: "absolute", top: 10, right: 8, alignItems: "flex-end", gap: 3, maxWidth: "66%" },
  giftChip: color === schemes.nature.palette ? { backgroundColor: "#f8e5bb" } : {},
  saleChip: color === schemes.nature.palette ? { backgroundColor: "#ddede3" } : {},
  chip: { borderWidth: 0, borderRadius: 10, minHeight: 25, paddingHorizontal: 8, gap: 3 },
  centred: { alignSelf: "center" },
  row: { ...rtlRow, minWidth: 0, alignItems: "stretch", gap: 13, flex: 1, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: color.line },
  rowBody: { flex: 1, minWidth: 0, gap: 3 },
  narrow: { gap: 10 },
  short: { paddingBottom: 6 },
  rowThumb: { minHeight: 100, width: "30%" },
  rowPhoto: { flex: 1 },
  rowControls: { position: "absolute", top: 0, right: 0, bottom: 12, width: "30%" },
  inlineOffers: { ...rtlRow, flexWrap: "wrap", gap: 4, paddingBottom: 3 },
  rowTag: { position: "absolute", top: -6, left: 0, alignItems: "center" },
  rowQuick: { borderRadius: 13, ...continuous, marginTop: 0, minHeight: 42 },
  price: { marginTop: "auto", gap: 0 },
  hiddenPrice: { ...rtlRow, gap: 6, flexWrap: "wrap" },
  amount: { ...rtlRow, alignItems: "baseline", columnGap: 6, flexWrap: "wrap" },
  margin: { ...rtlRow, flexWrap: "wrap", justifyContent: "space-between", columnGap: 4, paddingHorizontal: 1 },
  marginRow: { justifyContent: "flex-start", columnGap: 13 },
  struck: { textDecorationLine: "line-through" },
  split: { height: 3, borderRadius: 6, overflow: "hidden", marginTop: 4, opacity: 0.81 },
  share: { height: 3, alignSelf: "flex-start", backgroundColor: color === schemes.nature.palette ? "#d59e3d" : color.gold },
  shop: { flex: 1, minWidth: 0, ...continuous },
  shopOpen: { paddingTop: 6 },
  shortOpen: { paddingTop: 3 },
  shopPressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  shopImage: { isolation: "isolate", width: "100%", borderRadius: 19, ...continuous, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  matte: { mixBlendMode: "multiply" },
  photo: { position: "absolute", width: "97%", height: "97%" },
  pips: { ...rtlRow, position: "absolute", alignSelf: "center", height: 32, minWidth: 74, justifyContent: "center", alignItems: "flex-end", gap: 5, paddingBottom: 8 },
  pip: { width: 5, height: 5, borderRadius: 9, backgroundColor: color === schemes.nature.palette ? "#23423650" : color.lineStrong },
  currentPip: { backgroundColor: color === schemes.nature.palette ? "#174d39" : color.brand },
  shopCopy: { flexGrow: 1, minWidth: 0 },
  byLine: { ...rtlRow, gap: 6, flexWrap: "wrap", alignContent: "center", paddingTop: 2 },
  byLineRow: { minHeight: 24, paddingTop: 0, gap: 3 },
  byLineShortRow: { minHeight: 18.7 },
  byLineShort: { paddingTop: 0 },
  bullet: { width: 3, height: 3, borderRadius: 2 },
  shopNote: { writingDirection: "rtl" },
  offerLine: { minHeight: 15 },
  offerTitle: { fontFamily: font.bold },
  shopHeart: { position: "absolute", top: 0, left: 0, width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  rowHeart: { top: -3, left: "auto", right: -2 },
  shopHeartDisc: { width: 30, height: 30, borderRadius: 16, backgroundColor: color === schemes.nature.palette ? "#fffc" : color.surface, alignItems: "center", justifyContent: "center", ...shadow.card },
  shopAdd: { ...rtlRow, justifyContent: "center", minHeight: 45, borderRadius: 13, ...continuous, gap: 6, paddingHorizontal: 5, marginTop: 9 },
  shortAdd: { minHeight: 41, marginTop: 6 },
}));
