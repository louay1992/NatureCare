// The gift window in the storefront (owner, 7 December 2026; the kit's GiftPrompt). When the product that brings a gift
// first reaches the cart (giftToAsk), the window asks «منتج «…» الذي أضفتِه للسلة مؤهل للحصول على منتج «…» بشكل مجاني»:
//  - «إضافة للسلة» keeps the offer, so the server adds the gift at zero (the cart already predicts its line); a short
//    toast confirms it.
//  - «تجاهل العرض» saves the line with `offer: false` (removeOffer): it sells at its regular price with her profit, and
//    the toast offers «تراجع» for 6 seconds (as the cart's undo); the cart's «إعادة العرض» brings it back later too.
//  - closing the window (X, Back, a tap outside) keeps the gift, as the offer applies by itself.
// It opens once the product has landed in the cart: after its flight from the product page or the quick sheet, after the
// entry's sheet closes and the card flies, or a beat after a tap in the cart. Before opening it checks the cart again, so
// a line changed meanwhile (fewer pieces, removed) asks nothing. Reduced motion: at once (once the cart has the line).
// Like the cart's flight (cartFlight.ts), the window is not Shell state: Shell sends each save to `giftAsks`, and only
// GiftAskLayer re-renders to open or close it.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Gift } from "lucide-react-native";
import { GiftPrompt, giftPromptCopy, useReduceMotion, useToast } from "@naturecare/ui";
import type { Catalog, Item } from "../model";
import { coverOf } from "../parts";
import { useKitHaptics } from "../../design/Feedback";
import { productIndex } from "./options";
import { giftToAsk, removeOffer, restoreOffer, type GiftAsk } from "./freeOffers";

/** ms after the save: the cart flight (420ms) and a beat; the entry's sheet closing then its card's flight; a tap. */
export const giftAskDelay = { flight: 480, landing: 560, tap: 240 } as const;
/** "later": the entry's quick sheet is closing; `release` opens the window once it has. */
export type GiftWhen = keyof typeof giftAskDelay | "later";

const giftIcon = (color: string) => <Gift size={30} color={color} strokeWidth={1.8} aria-hidden />;

type Request = { before: Item | undefined; after: Item; when: GiftWhen } | "release";
const listeners = new Set<(request: Request) => void>();
export const giftAsks = {
  /** After a line is saved: `before` is the cart's line before this save (none for a new product). */
  check(before: Item | undefined, after: Item, when: GiftWhen) { for (const listener of [...listeners]) listener({ before, after, when }); },
  /** The entry's quick sheet has closed: the window waits for the card's flight, then opens. */
  release() { for (const listener of [...listeners]) listener("release"); },
};

export function GiftAskLayer({ catalog, cart, upsert }: { catalog: Catalog; cart: Item[]; upsert: (line: Item) => void }) {
  const reduced = useReduceMotion();
  const haptic = useKitHaptics();
  const toast = useToast();
  const [ask, setAsk] = useState<GiftAsk | null>(null);
  const [visible, setVisible] = useState(false);
  const pending = useRef<GiftAsk | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // The listener and the timer read the latest catalogue and cart, kept after each commit (never written during render).
  const latest = useRef({ catalog, cart });
  useEffect(() => { latest.current = { catalog, cart }; }, [catalog, cart]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const lineOf = (id: string) => latest.current.cart.find((item) => item.product_id === id);
  const open = useCallback((asked: GiftAsk, delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const line = latest.current.cart.find((item) => item.product_id === asked.line.product_id);
      const product = productIndex(latest.current.catalog).get(asked.line.product_id);
      const still = line && product ? giftToAsk(product, undefined, line) : null;
      if (!still) return;
      setAsk(still);
      setVisible(true);
    }, reduced ? 60 : delay);
  }, [reduced]);

  useEffect(() => {
    const listener = (request: Request) => {
      if (request === "release") {
        const asked = pending.current;
        pending.current = null;
        if (asked) open(asked, giftAskDelay.landing);
        return;
      }
      const product = productIndex(latest.current.catalog).get(request.after.product_id);
      const asked = product ? giftToAsk(product, request.before, request.after) : null;
      if (!asked) return;
      if (request.when === "later") { pending.current = asked; return; }
      pending.current = null;
      open(asked, giftAskDelay[request.when]);
    };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [open]);

  const copy = ask ? giftPromptCopy(ask.offer, ask.paidName, ask.pieces) : null;
  const gift = ask?.offer.gift_product_id ? productIndex(catalog).get(ask.offer.gift_product_id) : undefined;
  function add() {
    if (!copy) return;
    setVisible(false);
    toast.show({ title: copy.added, meaning: "done" });
  }
  function ignore() {
    if (!ask || !copy) return;
    setVisible(false);
    const line = lineOf(ask.line.product_id);
    if (!line) return;
    upsert(removeOffer(line));
    toast.show({ title: copy.ignored, message: copy.ignoredBody, meaning: "info", durationMs: 6000, action: { label: "تراجع", onPress: () => {
      const now = lineOf(line.product_id);
      if (now?.offer === false) upsert(restoreOffer(now));
    } } });
  }
  if (!ask || !copy) return null;
  return (
    <GiftPrompt visible={visible} copy={copy} image={gift ? coverOf(gift) : null} fallback={giftIcon}
      onAdd={add} onIgnore={ignore} onClose={() => setVisible(false)} onShown={() => haptic("success")} onHidden={() => setAsk(null)} />
  );
}
