// A product on a shelf. Picture, price and «أضف» are the clearest things on it; the brand, the size and the place the
// catalogue names have a line of their own instead of a crowded name. Its height is known from its width alone, so every
// card in a row lines its price up with the next and a long list can be drawn a few rows at a time.
//
//   «أضف»       a product with no options goes to the cart at once, and the button becomes − ٢ + in the same place.
//   «اختر …»    a product with options asks which one first (OptionSheet): never a shade she did not choose.
//   the bubble  a question about this product to the seller; ♡ keeps it on this device.
import React, { memo, useLayoutEffect, useRef } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";
import { MessageCircle, Plus } from "lucide-react-native";
import { offerInk } from "@naturecare/ui/src/OfferPitch";
import { WasPrice } from "@naturecare/ui/src/OfferPrice";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { maxQty } from "./cart";
import type { Entry } from "./catalog";
import { arDigits, money } from "./format";
import { latinFace, leaf, round, type, type ViewNode } from "./identity";
import { cardPrice, pictureOf, productOffers, type OpenStore } from "./model";
import { OfferMark } from "./offerView";
import { Photo } from "./Photo";
import { QtyStepper } from "./QtyStepper";
import { arrivePicture, hasPicture, leavePicture } from "./sharedPicture";
import { Press, PressIcon, SaveHeart, T, isOn, rtlRow } from "./ui";

export const ACT = 44;
/** Two lines of name and one of brand and size. */
const TEXT = 42 + 18;
/** A card's height at a width: picture, name and brand, price, button. */
export const cardHeight = (width: number) => width + 8 + TEXT + 28 + 6 + ACT;

export type CardActions = {
  open: (id: string, option?: string) => void; add: (id: string, from: unknown) => void; choose: (id: string) => void; set: (id: string, qty: number, from?: unknown) => void;
  /** Absent while the store has no conversations. */
  ask?: (id: string, option?: string) => void; save: (id: string, option?: string) => void;
};

export const ProductCard = memo(function ProductCard({ store, entry, width, qty, saved, actions, first = false }: {
  store: OpenStore; entry: Entry; width: number; /** Pieces of it in her cart, every option together. */ qty: number; saved: boolean;
  actions: CardActions; first?: boolean;
}) {
  const theme = useUITheme();
  const { product: p, parts } = entry;
  const picture = useRef<ViewNode>(null);
  const { price, was } = cardPrice(store, p);
  const offer = productOffers(store, p)[0];
  const options = p.options.length > 0;
  // Back from its page: the picture returns to its card.
  const reduced = useReduceMotion(), id = p.id, uri = pictureOf(p);
  useLayoutEffect(() => { if (hasPicture(id)) arrivePicture(id, picture.current, uri, reduced); }, [id, uri, reduced]);
  const open = () => { leavePicture(p.id, picture.current); actions.open(p.id); };
  const said = [parts.short, entry.brand, parts.size, price != null ? `${options ? "من " : ""}${money(price)}` : null, was != null ? `بدلاً من ${money(was)}` : null,
    offer?.spoken, p.available ? null : "نفد حالياً", parts.place ? `يوزَّع في ${parts.place}` : null].filter(Boolean).join("، ");
  return (
    <View style={{ width, height: cardHeight(width) }} testID={`card-${p.id}`}>
      <Pressable onPress={open} accessibilityRole="link" accessibilityLabel={said} accessibilityHint="يفتح صفحة المنتج" testID={`tile-${p.id}`}>
        <View ref={picture}>
          <Photo uri={uri} first={first} style={{ width, height: width, ...leaf(round.picture), borderWidth: 1, borderColor: theme.line, opacity: p.available ? 1 : 0.55 }} />
        {!!offer && <View style={{ position: "absolute", top: 8, right: 8, maxWidth: width - 56, ...rtlRow, gap: 4, height: 24, paddingHorizontal: 8, borderRadius: 12,
          backgroundColor: offer.tone === "brand" ? theme.brandSoft : theme.goldSoft }} testID={`offer-of-tile-${p.id}`}>
          <OfferMark icon={offer.icon} size={12} color={offerInk(theme, offer.tone)} />
          <T size={12} bold numberOfLines={1} color={offerInk(theme, offer.tone)}>{offer.label}</T>
        </View>}
        {/* The catalogue's own words on where it is distributed: a fact to read before choosing, never a badge. */}
        {(!!parts.place || !p.available) && <View style={{ position: "absolute", bottom: 8, right: 8, maxWidth: width - 60,
          height: 24, justifyContent: "center", paddingHorizontal: 8, borderRadius: 11, backgroundColor: "rgba(255,255,255,0.94)", borderWidth: 1, borderColor: theme.line }}>
          <T size={12} numberOfLines={1} bold={!p.available} color={p.available ? theme.ink : theme.warning}>{p.available ? parts.place : "نفد حالياً"}</T>
        </View>}
        </View>
        <View style={{ paddingTop: 8 }}>
          {/* The name, then its brand and size right under it: a one-line name leaves its room above the price, not above itself. */}
          <View style={{ height: TEXT }}>
            <T size={type.name} bold numberOfLines={2} style={{ lineHeight: 21 }}>{arDigits(parts.short)}</T>
            <View style={[rtlRow, { height: 18, gap: 6 }]}>
              {!!(entry.brand ?? entry.type) && <T size={12} numberOfLines={1} color={theme.inkSoft} style={{ flexShrink: 1, lineHeight: 18, ...(entry.brand ? { fontFamily: latinFace, fontWeight: "600", writingDirection: "ltr" } : {}) }}>
                {entry.brand ?? entry.type}</T>}
              {!!parts.size && <T size={12} numberOfLines={1} color={theme.inkSoft} style={{ flexShrink: 0, lineHeight: 18 }}>{(entry.brand ?? entry.type) ? "· " : ""}{arDigits(parts.size)}</T>}
            </View>
          </View>
          <View style={[rtlRow, { height: 28, gap: 6 }]}>
            {price == null ? <T size={13} color={theme.inkSoft}>غير متاح الآن</T> : <>
              {options && <T size={12} color={theme.inkSoft}>من</T>}
              <T size={type.price} bold color={theme.brand} numberOfLines={1} style={{ lineHeight: 28 }}>{money(price)}</T>
              {was != null && <WasPrice text={money(was)} />}
            </>}
          </View>
        </View>
      </Pressable>
      <Corner top={4} onPress={() => actions.save(p.id)} label={saved ? `أزل ${parts.short} من المحفوظات` : `احفظ ${parts.short}`} selected={saved} testID={`save-${p.id}`}>
        <SaveHeart saved={saved} size={18} idle={theme.inkSoft} />
      </Corner>
      <View style={[rtlRow, { marginTop: 6, gap: 8 }]}>
        <AddAct store={store} entry={entry} qty={qty} actions={actions} style={{ flex: 1 }} />
        {!!actions.ask && <Press onPress={() => actions.ask!(p.id)} label={`اسأل عن ${parts.short}`} testID={`ask-${p.id}`}
          style={{ flex: qty && !p.options.length ? 0 : 1, minWidth: ACT, height: ACT, ...leaf(round.button), backgroundColor: theme.brandSoft }}>
          <View style={[rtlRow, { gap: 3, alignItems: "center", justifyContent: "center" }]}>
            <MessageCircle size={18} color={theme.brand} />
            {(!qty || !!p.options.length) && <T size={12} bold color={theme.brand}>اسأل</T>}
          </View>
        </Press>}
      </View>
    </View>
  );
});

/** What buys it, the same on a card and beside her word about it: «أضف», the counter once it is in the cart, or «اختر …». */
export function AddAct({ store, entry, qty, actions, style }: { store: OpenStore; entry: Entry; qty: number; actions: CardActions; style?: StyleProp<ViewStyle> }) {
  const theme = useUITheme();
  const act = useRef<ViewNode>(null);
  const { product: p, parts } = entry, options = p.options.length > 0, sells = p.available && cardPrice(store, p).price != null;
  return (
    <View ref={act} style={style}>
      {!options && qty > 0 ? <QtyStepper qty={qty} min={0} max={maxQty(p)} name={parts.short} set={(n) => actions.set(p.id, n)} testID={`card-qty-${p.id}`} />
        : <Press onPress={() => (options ? actions.choose(p.id) : actions.add(p.id, act.current))} disabled={!sells} testID={`add-${p.id}`}
          label={!sells ? `${parts.short}: نفد حالياً` : options ? `اختر ${p.option_name ?? "الخيار"} من ${parts.short}${qty ? `، في السلة ${qty}` : ""}` : `أضف ${parts.short} إلى السلة`}
          style={{ height: ACT, ...leaf(round.button), backgroundColor: sells && !options ? theme.brand : sells ? theme.brandSoft : theme.surfaceAlt }}>
          <View style={[rtlRow, { justifyContent: "center", gap: 6, paddingHorizontal: 8 }]}>
            {sells && !options && <Plus size={18} strokeWidth={2.4} color={theme.onBrand} />}
            <T size={14} bold numberOfLines={1} color={!sells ? theme.inkSoft : options ? theme.brand : theme.onBrand} style={{ flexShrink: 1 }}>
              {!sells ? "نفد حالياً" : options ? (qty ? `في السلة ${arDigits(String(qty))} · اختر` : `اختر ${p.option_name ?? "الخيار"}`) : "أضف"}</T>
          </View>
        </Press>}
    </View>
  );
}

/** A round answer on the picture's left edge: 36 to the eye, 44 to the finger. */
function Corner({ top, onPress, label, children, selected, testID, bubble }: {
  top: number; onPress: () => void; label: string; children: React.ReactNode; selected?: boolean; testID: string; bubble?: boolean;
}) {
  const theme = useUITheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} {...isOn(selected)} testID={testID}
      style={{ position: "absolute", left: 4, top, width: ACT, height: ACT, alignItems: "center", justifyContent: "center" }}>
      {({ pressed }) => (
        <PressIcon pressed={pressed} to={0.9}><View style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.94)", borderWidth: 1, borderColor: theme.line,
          ...(bubble ? leaf(17) : { borderRadius: 17 }) }}>{children}</View></PressIcon>
      )}
    </Pressable>
  );
}
