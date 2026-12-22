// The storefront's free-piece offer pieces (phase 5), built on the kit's FreeLine, FreeHint and FreeLineTag:
// - FreeOfferBlock: under a cart line or the product page's quantity: the predicted free line («هدية», 0) with the
//   message that it was added, the hint below the condition, the offer's limit, and «إزالة العرض» / «إعادة العرض».
// - freeNotes: the product page's lines under the offer's terms (her profit, the points).
// - QuoteFreeLines: the free lines the server added to a quote or an order, each with its message (a basket gift with
//   its picture from the catalogue's tiers).
// - QuoteBasket (phase 6): the kit's BasketBar on a quote's `basket`, in the server's console-price amounts; on an order
//   with other offers the kit's BasketBlocked instead (the gift is for orders without offers, owner 8 December 2026).
// - QuoteBasketGift (owner, 7 December 2026): the kit's BasketGiftOffer once the basket reaches a tier («قيمة السلة مؤهلة
//   للحصول على هدية مجانية مميزة», «أضيفي هدية»), and the sheet with the eligible gifts (BasketGiftList). The gift is
//   only a suggestion: nothing joins the order without her pick, and removing it changes no price.
// - CartBasketTiers (phase 6): the catalogue's gift tiers in the cart, before any quote.
// Motion: the kit's FreeLine arrival (rise, disc pop, gold wash) when the free pieces appear after her own change, and
// then it is the line's only entrance; otherwise, and with reduced motion (the kit's line is then still), its wrapper
// fades it in. The hint, the removed note and the tiers fade in over duration.feedback (180ms) and out over
// duration.exit (200ms), ease-out, and the rows around them glide to make room on the exit's clock (ease-in-out,
// they move on screen). With reduced motion the fades stay (opacity only) and the rows move at once. The toggle's
// haptic is a «selection»; the arrival's a «success».
import React, { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import Animated, { FadeOut, LinearTransition, ReduceMotion } from "react-native-reanimated";
import { Gift, RotateCcw, X } from "lucide-react-native";
import {
  Landing, BasketBar, BasketBlocked, BasketGiftList, BasketGiftOffer, BasketTiers, FreeHint, FreeLine, basketChosen, basketGiftImage, basketOfferCopy, freeLineNote, freeLinesOf, readBasket, basketNote, duration, useReduceMotion,
  type BasketChoice, type BasketStep, type BasketTier,
} from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { Sheet, useSheetClose } from "./controls";
import { space } from "../../design/tokens";
import { useKitHaptics } from "../../design/Feedback";
import { EASE_IN_OUT, EASE_OUT } from "../../design/motion";
import { formatMoney } from "../../design/format";
import type { CartFree } from "./freeOffers";
import type { FreeOffer } from "../../../../../packages/naturecare-ui/src/freeOffer.ts";

// Opacity fades play under reduced motion too (gentler, not none); the rows making room (on-screen movement,
// ease-in-out) do not.
const fadeIn = { ms: duration.feedback, gentle: true } as const;
const fade = {
  exiting: FadeOut.duration(duration.exit).easing(EASE_OUT).reduceMotion(ReduceMotion.Never),
  layout: LinearTransition.duration(duration.exit).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System),
};
function giftIcon(size: number) {
  return function drawGift(color: string) { return <Gift size={size} color={color} strokeWidth={2} aria-hidden />; };
}

/** The free offer of one line, as the cart predicts it. `arrive`: the free pieces appear because of her own change. */
export function FreeOfferBlock({ free, arrive = false, toggle, testID }: {
  free: CartFree; arrive?: boolean;
  /** «إزالة العرض» / «إعادة العرض» (the cart only; the product page leaves the choice to the cart). */
  toggle?: (remove: boolean) => void;
  testID?: string;
}) {
  const haptic = useKitHaptics();
  const reduced = useReduceMotion();
  const id = testID ?? "free-offer";
  const press = (remove: boolean) => { haptic("selection"); toggle?.(remove); };
  return (
    <View style={{ gap: space.sm }} testID={id}>
      {free.line && <Animated.View exiting={fade.exiting} layout={fade.layout}><Landing {...fadeIn} play={!arrive || reduced}>
        <FreeLine name={free.line.name} qty={free.line.qty} message={free.message} arriveOnMount={arrive} icon={giftIcon(17)} onHaptic={haptic}
          note={freeLineNote(free.offer)} testID={`${id}-line`} />
      </Landing></Animated.View>}
      {!!free.hint && <Animated.View {...fade}><Landing {...fadeIn}><FreeHint text={free.hint} icon={giftIcon(16)} testID={`${id}-hint`} /></Landing></Animated.View>}
      {!!free.limit && <Txt kind="caption" tone="warning" testID={`${id}-limit`}>{free.limit}</Txt>}
      {free.removed && <Animated.View {...fade}><Landing {...fadeIn}>
        <Txt kind="small" tone="soft" testID={`${id}-removed`} accessibilityLiveRegion="polite">
          أزلتِ عرض «{free.offer.title}» من هذا البند: يُباع بسعره العادي مع ربحك، بلا قطع مجانية.
        </Txt>
      </Landing></Animated.View>}
      {!!toggle && (free.removed
        ? <Button small variant="secondary" icon={RotateCcw} title="إعادة العرض" onPress={() => press(false)} testID={`${id}-restore`} />
        : (free.free > 0 || !!free.hint) && <Button small variant="ghost" icon={X} title="إزالة العرض" onPress={() => press(true)} testID={`${id}-remove`} />)}
    </View>
  );
}

/** The product page's notes under the terms: the paid pieces are a normal sale (owner, 7 December 2026), only the free
 *  piece earns nothing, and the discount below the condition. */
export function freeNotes(offer: FreeOffer, discount: boolean) {
  const notes = offer.kind === "bundle"
    ? ["القطع المدفوعة تُباع بسعرها العادي مع ربحك ونقاطها.", "القطع المجانية بلا ربح ولا نقاط."]
    : ["ربحك ونقاطك على هذا المنتج كالمعتاد.", "الهدية مجانية بلا ربح ولا نقاط."];
  if (discount && offer.kind === "bundle") notes.push("تحت شرط العرض يبقى الخصم على سعر القطعة.");
  return notes;
}

/** The free lines a quote or an order carries (the server's, never sent back), each with its message. `arrive`: a new
 *  quote brought them. */
export function QuoteFreeLines<T extends { product_id?: string; name: string; qty: number; offer?: unknown }>({ lines, arrive = false, tiers = [], testID }: {
  lines: readonly T[]; arrive?: boolean;
  /** The catalogue's basket tiers: a basket gift's picture (the quote sends none). */
  tiers?: readonly BasketTier[];
  testID?: string;
}) {
  const haptic = useKitHaptics();
  const free = freeLinesOf(lines);
  if (!free.length) return null;
  return (
    <View style={{ gap: space.sm }} testID={testID ?? "quote-free-lines"}>
      {free.map(({ line, offer, note, message }) => (
        <FreeLine key={`${offer.id}:${offer.for_product ?? line.product_id ?? line.name}`} name={line.name} qty={line.qty} note={note} message={message}
          arriveOnMount={arrive} icon={giftIcon(17)} testID={offer.kind === "basket" ? "quote-basket-gift" : `quote-free-${offer.for_product ?? line.product_id ?? "line"}`}
          // A basket gift's haptic is its bar's celebration: one «success» for one moment.
          onHaptic={offer.kind === "basket" ? undefined : haptic}
          image={offer.kind === "basket" ? basketGiftImage(tiers, { id: offer.id, gift_product_id: offer.gift_product_id ?? line.product_id ?? "" }) : undefined} />
      ))}
    </View>
  );
}

/** The bar toward the next basket gift on a quote (the server's `basket`; nothing on a quote without one). `arrive`: a new
 *  quote brought it, so it grows and a tier reached celebrates. */
export function QuoteBasket({ basket, tiers = [], arrive = false, hideAmounts = false, balance = false, testID }: {
  basket: unknown; tiers?: readonly BasketTier[]; arrive?: boolean; hideAmounts?: boolean;
  /** The balance purchase: its thresholds count her buying price, not the board's (20261207140000). */
  balance?: boolean; testID?: string;
}) {
  const haptic = useKitHaptics();
  const progress = readBasket(basket);
  if (!progress) return null;
  // An order with other offers is offered no gift (owner, 8 December 2026): the card says which offers keep it away.
  if (progress.blocked.length) return <BasketBlocked progress={progress} arriveOnMount={arrive} icon={giftIcon(18)} testID={`${testID ?? "quote-basket"}-blocked`} />;
  // A tier with several gifts shows the gift icon: its picture would name one gift of her choice.
  const picture = (step: BasketStep | null) => {
    const tier = step ? tiers.find((t) => t.id === step.id) : undefined;
    return tier && tier.gifts.length > 1 ? null : basketGiftImage(tiers, step);
  };
  return (
    <BasketBar progress={progress} money={hideAmounts ? () => "••••" : formatMoney} voice="her" basis={balance ? "buyer" : "board"} arriveOnMount={arrive} onHaptic={haptic} icon={giftIcon(20)}
      image={picture(progress.next ?? progress.reached)} reachedImage={picture(progress.reached)} testID={testID ?? "quote-basket"}
      note={progress.reached ? `${basketNote} الهدية سطر مجاني مع الطلب، بلا ربح ولا نقاط.` : undefined} />
  );
}

// The sheet's list: a pick closes the sheet with its own motion, and the order is priced once it has closed.
function GiftPicker({ gifts, chosen, onPick }: { gifts: readonly BasketChoice[]; chosen: string | null; onPick: (id: string) => void }) {
  const close = useSheetClose();
  const copy = useMemo(() => basketOfferCopy("her"), []);
  return <BasketGiftList gifts={gifts} chosen={chosen} copy={copy} zero={formatMoney(0)} money={formatMoney} icon={giftIcon(22)} testID="basket-gift-list"
    onPick={(id) => { onPick(id); close(); }} />;
}

/** Once the basket reaches a tier: the suggestion and, on «أضيفي هدية», the eligible gifts. `onPick` prices the order with
 *  the gift (null removes it). */
export function QuoteBasketGift({ basket, busy = false, onPick, testID = "basket-gift-offer" }: {
  basket: unknown; busy?: boolean; onPick: (gift: string | null) => void; testID?: string;
}) {
  const haptic = useKitHaptics();
  const progress = readBasket(basket);
  const [open, setOpen] = useState(false);
  const picked = useRef<string | null>(null);
  const copy = useMemo(() => basketOfferCopy("her"), []);
  if (!progress || (!progress.gifts.length && !progress.chosen)) return null;
  return (
    <>
      <BasketGiftOffer gifts={progress.gifts} chosen={basketChosen(progress)} copy={copy} zero={formatMoney(0)} icon={giftIcon(18)} busy={busy} arriveOnMount
        onAdd={() => { haptic("selection"); picked.current = null; setOpen(true); }} onRemove={() => { haptic("selection"); onPick(null); }} testID={testID} />
      {open && (
        <Sheet title={copy.pickerTitle} onClose={() => {
          setOpen(false);
          const id = picked.current;
          picked.current = null;
          if (id && id !== progress.chosen) onPick(id);
        }}>
          <GiftPicker gifts={progress.gifts} chosen={progress.chosen} onPick={(id) => { haptic("selection"); picked.current = id; }} />
        </Sheet>
      )}
    </>
  );
}

/** The catalogue's gift tiers in the cart: no quote yet, so the progress waits for the review. */
export function CartBasketTiers({ tiers, hideAmounts = false, balance = false }: { tiers: readonly BasketTier[]; hideAmounts?: boolean; balance?: boolean }) {
  if (!tiers.length) return null;
  return (
    <Animated.View {...fade}><Landing {...fadeIn}>
      <BasketTiers tiers={tiers} money={hideAmounts ? () => "••••" : formatMoney} basis={balance ? "buyer" : "board"} icon={giftIcon(17)} testID="cart-basket-tiers"
        note="يظهر تقدّمك نحو الهدية في مراجعة الطلب بعد اختيار المنطقة، وفيها تختارين الهدية." />
    </Landing></Animated.View>
  );
}
