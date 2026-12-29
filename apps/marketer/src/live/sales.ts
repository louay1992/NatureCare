import { sharedSalesWeb } from "./salesPlatform";
import { sellerStorage } from "./web/salesAccess";
import { supervisorApp } from "./variant";
import { voucherSelection, wheelSaleBonus } from "./plus/wheelStock";
import { receiptRef } from "./plus/rewardVoucherModel";
import { promiseProblem, matchDelivery, type AdvertisedOrder } from "./studio/price";
import { useCallback, useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { checkoutCustomer, type Catalog, type Customer, type Item, type Quote, type Submission } from "./model";
import { endedMessage, endedOffers } from "../../../../packages/naturecare-ui/src/offer.ts";
import { liveOffer } from "./storefront/offers";
import { newEntry, offlineEstimate, type OfflineEstimate, type OutboxEntry } from "./storefront/outboxModel";
import { client, rpc, service, ServerError } from "./api";
import { recoverSubmission } from "./submissionRecovery";
import { vault } from "./vault";
import { personalOrders, type PersonalPacket, type PersonalQuote } from "./personalOrders";
import { balanceShort } from "./balance";
import { allowedChoice, blankChoice, doorProblems, doorSentence, hasChoices, isShipping, optionsPacket, type CheckoutChoice, type CheckoutOptions } from "./storefront/checkoutOptions";
import { productIndex } from "./storefront/options";
import { discountLines, endedFree } from "./storefront/freeOffers";
import { basketDroppedText, readBasket } from "../../../../packages/naturecare-ui/src/basket.ts";
import { itemsWithConsent, readRefusal, type CheckLine, type WaitConsent } from "./storefront/availability";
import { expressRefused, type Service } from "./storefront/expressLive";
import { agreedPrice, cartNames, chosenExpress, orderWatch, priceChange, priceStamp, pricedAgain, quoteRefused, requestKey, type Held, type Seen } from "./storefront/reconfirm";

/** A cart line as the balance functions take it: no profit; a line sold without its offer says so. */
const personalItem = (item: Item) => ({ product_id: item.product_id, qty: item.qty, ...(item.offer === false ? { offer: false as const } : {}),
  ...(item.wait ? { wait: item.wait } : {}) });

export const blankCustomer = (): Customer => ({ name: "", phone: "", address: "", note: "" });
type Draft = { ad?: AdvertisedOrder | null; cart: Item[]; customer: Customer; province: string; area: string; quote?: Quote | null; fromBalance?: boolean; balanceQuote?: PersonalQuote | null; balanceTeam?: string; choice?: CheckoutChoice; basketGift?: string | null; rewardVoucher?: string | null; seen?: Seen | null; names?: Record<string, string> };

/** The basket gift a quote holds (the one she picked, when a reached tier still offers it). */
const quotedGift = (basket: unknown) => readBasket(basket)?.chosen ?? undefined;

// The marketer's order in progress. The draft (cart, customer, place) is stored encrypted per account. Once an order
// is sent, its exact packet and request id are stored first. A financial recovery reads the result before any retry.
export function useSales(owner: string, supervisorSale = supervisorApp, products?: Catalog) {
  const storage = sellerStorage(owner, sharedSalesWeb && supervisorSale);
  const [ad, setAd] = useState<AdvertisedOrder | null>(null);
  const [cart, setCart] = useState<Item[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [customer, setCustomer] = useState<Customer>(blankCustomer);
  const [province, setProvince] = useState("");
  const [area, setArea] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  // Offers phase 2: the last quote's lines (kept through «تعديل البيانات»), so a new quote can name the offers that
  // ended in between («انتهى عرض «…»؛ عاد السعر العادي.»), and that notice until the next quote or the order.
  const lastLines = useRef<Quote["items"] | null>(null);
  const [offerNotice, setOfferNotice] = useState("");
  // Without a connection the review shows what the order costs from the saved catalogue, and the order can be kept
  // on the phone to be sent later (see ../outbox.ts).
  const [estimate, setEstimate] = useState<OfflineEstimate | null>(null);
  const [pending, setPending] = useState<Submission | PersonalPacket | null>(null);
  // True only while this send's own new packet waits for its answer (see ./sendPhase.ts): the stored packet then is
  // not yet an unconfirmed earlier send.
  const [sending, setSending] = useState(false);
  // "اطلب وادفع من رصيدي": the same cart and customer, priced and settled through the personal-order functions.
  const [fromBalance, setFromBalanceState] = useState(false);
  const [balanceQuote, setBalanceQuote] = useState<PersonalQuote | null>(null);
  const [balanceTeam, setBalanceTeam] = useState("");
  // Door delivery and the payment method (20261202150000), kept with the draft.
  const [choice, setChoiceState] = useState<CheckoutChoice>(blankChoice);
  // The basket gift she picked in the review (20261207130000): only a suggestion until she picks it, sent with the items.
  // Kept with the draft; a quote that no longer offers it drops it and says so (giftNotice).
  const [basketGift, setBasketGift] = useState<string | null>(null);
  const [rewardVoucher, setRewardVoucherState] = useState<string | null>(null);
  const [giftNotice, setGiftNotice] = useState("");
  // The availability gate refused the send (server 20261213100000): the lines it named, shown beside each line until the
  // next check; the cart and the customer stay as they were.
  const [refusal, setRefusal] = useState<{ lines: CheckLine[]; at: number } | null>(null);
  // The price she agreed to last (storefront/reconfirm.ts): it stays the reference until she agrees to another, so a price
  // that moved is always shown beside it and confirmed again. Kept with the draft.
  const [seen, setSeen] = useState<Seen | null>(null);
  // Whether the quote on screen is the server's word now. A quote restored from the phone, refused at the send or touched
  // by a synced change (`uncheck`) is only the last price she reviewed: it is asked again, and nothing is sent on it.
  const [checked, setChecked] = useState(false);
  const [unchecks, setUnchecks] = useState(0);
  // Refused for its price or its Express terms and asked again: when nothing of hers moved she is told what did, or her
  // tap would seem to have done nothing.
  const [reviewedTotal, setReviewedTotal] = useState<number | null>(null);
  const [askedAgain, setAskedAgain] = useState(false);
  // The server refused the Express of this very order (its reason): until she changes something, it is not offered on it.
  const [expressOff, setExpressOff] = useState("");
  const refusedPrice = useRef(false);
  // A price on its way belongs to the order it was asked for: every change of hers below tells it so (forget).
  const [watch] = useState(orderWatch);
  // What the catalogue on the phone said about this order when it was priced (priceStamp).
  const [stamp, setStamp] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  // A failed restore can be tried again from the cart (owner's brief, 7 December 2026: the error stays until a result).
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const mounted = useRef(true);
  const saves = useRef(Promise.resolve());
  const sendKey = "send." + storage;
  const draftKey = "draft." + storage;

  useEffect(() => {
    mounted.current = true;
    Promise.all([vault.get<Submission | PersonalPacket>(sendKey), vault.get<Draft>(draftKey)])
      .then(([p, d]) => {
        if (!mounted.current) return;
        if (d) {
          setAd(d.cart?.length ? d.ad ?? null : null);
          setCart(d.cart);
          setNames(d.names ?? {});
          setCustomer(d.customer);
          setProvince(d.province);
          setArea(d.area);
          setQuote(d.quote ?? null);
          setFromBalanceState(d.fromBalance === true);
          setBalanceQuote(d.balanceQuote ?? null);
          setBalanceTeam(d.balanceTeam ?? "");
          if (d.choice) setChoiceState({ ...blankChoice(), ...d.choice, door: { ...blankChoice().door, ...d.choice.door } });
          setBasketGift(d.basketGift ?? null);
          setRewardVoucherState(d.rewardVoucher ?? null);
          // A draft of an earlier build holds the quote alone: that quote is the price she saw.
          const q = d.fromBalance ? d.balanceQuote : d.quote;
          const key = requestKey({ balance: d.fromBalance === true, province: d.province, area: d.area, items: d.cart ?? [],
            options: d.choice && d.quote?.payment_method ? optionsPacket(d.choice) : null, gift: d.basketGift ?? null, voucher: d.rewardVoucher ?? null });
          setSeen(d.seen ?? (q ? { keys: [key], quote: q } : null));
          setChecked(false);
        }
        if (p) setPending(p);
        setReady(true);
      })
      .catch((e: Error) => mounted.current && setStorageError(e.message));
    return () => {
      mounted.current = false;
    };
  }, [sendKey, draftKey, restoreAttempt]);
  const retryRestore = useCallback(() => { setStorageError(""); setRestoreAttempt((attempt) => attempt + 1); }, []);

  const saveDraft = useCallback((draft: Draft) => {
    const write = saves.current.then(() => vault.set(draftKey, draft));
    saves.current = write.catch(() => {});
    return write;
  }, [draftKey]);
  useEffect(() => {
    if (!ready || pending) return;
    void saveDraft({ ad, cart, customer, province, area, quote, fromBalance, balanceQuote, balanceTeam, choice, basketGift, rewardVoucher, seen, names }).then(() => {
      if (mounted.current) setStorageError("");
    }).catch(() => {
      if (mounted.current) setStorageError("تعذر حفظ مسودة الطلب على الجهاز.");
    });
  }, [ready, pending, ad, cart, customer, province, area, quote, fromBalance, balanceQuote, balanceTeam, choice, basketGift, rewardVoucher, seen, names, saveDraft]);
  // Before the catalogue on the phone forgets a product, her cart has its name.
  const known = ready && products ? cartNames(names, cart, products) : names;
  if (known !== names) setNames(known);

  async function flushDraft() {
    if (!ready || pending) {
      await saves.current;
      return;
    }
    await saveDraft({ ad, cart, customer, province, area, quote, fromBalance, balanceQuote, balanceTeam, choice, basketGift, rewardVoucher, seen, names });
  }

  /** The price on screen is not this order's any more. `order` false: she corrected the customer or the address, which moves
   *  no price, so one on its way still is. */
  const forget = useCallback((order = true) => {
    if (order) { watch.changed(); refusedPrice.current = false; }
    setQuote(null);
    setBalanceQuote(null);
    setEstimate(null);
    setAskedAgain(false);
    setExpressOff("");
  }, [watch]);
  /** The price on screen is no longer known to be the price: it is asked again before anything is sent on it. */
  const uncheck = useCallback(() => { setChecked(false); setUnchecks((n) => n + 1); }, []);
  /** A price the server just gave, for this request (`effective`: as its answer left the request; `onScreen`: the price on
   *  her screen, asked again). */
  const priced = (q: Quote | PersonalQuote, key: string, effective: string, onScreen: boolean, catalog?: Catalog, now?: number) => {
    const next = pricedAgain(seen, key, effective, q, onScreen);
    setSeen(next);
    setChecked(true);
    setAskedAgain(refusedPrice.current && !!agreedPrice(seen, key, onScreen));
    // Reviewed for another reason than that refusal: a captain may be there now, so Express may be offered again.
    if (!refusedPrice.current) setExpressOff("");
    refusedPrice.current = false;
    setStamp(catalog ? priceStamp(catalog, cart, area, now) : null);
  };
  const keyFor = (options: ReturnType<typeof optionsPacket> | null, gift: string | null, items: Item[] = cart) =>
    requestKey({ balance: fromBalance, province, area, items, options, gift, voucher: rewardVoucher });
  const shown = fromBalance ? balanceQuote : quote;
  /** What moved since the price she agreed to, with the Express on it now (`express`); null: nothing to agree to. */
  const changeFor = (express?: Omit<Service, "terms">) => (seen && shown
    ? priceChange({ ...seen.quote, express: seen.express ?? express as Service }, { ...shown, express: express as Service }) : null);
  /** Her yes to the new price: from here on it is the price she agreed to. */
  const acceptPrice = (express?: Service) => { if (seen && shown) setSeen({ keys: seen.keys, quote: shown, ...(express ? { express: { ...express, area } } : {}) }); setAskedAgain(false); };
  /** The delivery she chose, or confirmed the amount of: a later change of the area's Express is shown against it. */
  const agreeExpress = (express: Service) => { setSeen((held) => held && { ...held, express: { ...express, area } }); setAskedAgain(false); };
  const empty = !cart.length;
  /** Another order: what she agreed to on the one she emptied, her Express with it, is not hers (a line of it put back is). */
  const startOver = useCallback((next: Item[]) => setSeen((held) => (held?.quote.items.some((item) => next.some((line) => line.product_id === item.product_id)) ? held : null)), []);
  /** `other`: a whole other order takes the place of this one. */
  const changeCart = useCallback((next: Item[], other = false) => {
    setRefusal(null);
    if (!next.length) setAd(null);
    if (other) setSeen(null);
    else if (empty) startOver(next);
    setCart(next);
    forget();
  }, [forget, empty, startOver]);
  const upsert = useCallback((line: Item) => {
    setRefusal(null);
    setCart((items) => items.some((item) => item.product_id === line.product_id)
      ? items.map((item) => item.product_id === line.product_id ? line : item)
      : [...items, line]);
    if (empty) startOver([line]);
    forget();
  }, [forget, empty, startOver]);
  const remove = useCallback((id: string) => {
    setRefusal(null);
    if (cart.length === 1 && cart[0].product_id === id) setAd(null);
    setCart((items) => items.filter((item) => item.product_id !== id));
    forget();
  }, [forget, cart]);
  const setPlace = (p: string, a: string) => {
    setRefusal(null);
    setProvince(p);
    setArea(a);
    forget(p !== province || a !== area);
  };
  /** Her consent to wait for supply on one line (null withdraws it). It does not change the price: the quote stays. */
  const setLineWait = useCallback((id: string, wait: WaitConsent | null) => {
    setCart((items) => items.map((item) => {
      if (item.product_id !== id) return item;
      if (wait) return { ...item, wait };
      const { wait: _drop, ...rest } = item;
      return rest;
    }));
  }, []);
  // The next order starts with «اختاري المحافظة» and «اختاري المنطقة»: the last order's place is never carried over
  // (owner, 3 December 2026). Her recent areas and the customer's are offered in the picker instead.
  const clearPlace = () => {
    setProvince("");
    setArea("");
  };
  const editCustomer = (c: Customer) => {
    setCustomer(c);
    forget(false);
  };
  const setRewardVoucher = (id: string | null) => { setRewardVoucherState(id); forget(); };
  const setFromBalance = (on: boolean) => {
    setFromBalanceState(on);
    forget();
  };
  function startAdvertisedOrder(price: AdvertisedOrder) {
    if (!ready || pending || sending || storageError) throw Error("أكملي التحقق من طلبك الحالي أولاً.");
    if (cart.length) throw Error("سلّتك تحتوي منتجات. أكملي طلبك الحالي أو أفرغي السلة أولاً.");
    if (price.expires && !(Date.parse(price.expires)>Date.now())) throw Error("انتهت صلاحية هذا الإعلان.");
    setAd(price);
    setCart(price.items);
    setFromBalanceState(false);
    setChoiceState(blankChoice());
    setRewardVoucherState(null);
    setBasketGift(null);
    setRefusal(null);
    setGiftNotice("");
    setOfferNotice("");
    lastLines.current = null;
    forget();
  }
  async function matchAdvertisedOrder(catalog: Catalog, now?: number) {
    if (!ad || !quote || pending || fromBalance || rewardVoucher) throw Error("راجعي الطلب قبل تعديل الربح.");
    const products = productIndex(catalog);
    const proposal = matchDelivery(ad,quote,cart,(id)=>products.get(id)?.max_profit);
    if (!proposal) throw Error("لا يمكن مطابقة السعر ضمن حدود الربح المسموح بها.");
    const fresh = await watch.price((held) => held(service.quote(province,area,proposal.items,quote.payment_method?optionsPacket(choice):undefined,basketGift,null,supervisorSale)));
    if (!fresh) return;
    const problem = promiseProblem(ad,fresh);
    if (problem) throw Error(problem);
    if (!mounted.current) return;
    setCart(proposal.items);
    setQuote(fresh);
    // She agreed to this very change of her profit: its price is the one she agreed to.
    const key = keyFor(quote.payment_method ? optionsPacket(choice) : null, basketGift, proposal.items);
    setSeen({ keys: [key], quote: fresh });
    setChecked(true);
    setStamp(priceStamp(catalog, proposal.items, area, now));
    lastLines.current = fresh.items;
    checkGift(fresh.basket,basketGift);
  }
  const setChoice = (next: CheckoutChoice) => {
    setChoiceState(next);
    forget(next.mode !== choice.mode || next.payment !== choice.payment);
  };
  /** The customer as the server receives her: a door order carries the home address as one sentence, and a shipping order
   * none (the customer collects it from the shipping company's branch). */
  const orderCustomer = (c: Customer = customer, shipping = false) =>
    (shipping ? { ...c, address: "" } : choice.mode === "door" ? { ...c, address: doorSentence(choice.door) || c.address } : c);
  const choiceProblem = (options: CheckoutOptions | null | undefined) => {
    if (!hasChoices(options) || fromBalance) return "";
    if (choice.mode === "door" && !isShipping(options) && Object.keys(doorProblems(choice.door)).length) return "أكملي عنوان باب المنزل: الشارع والبناء والطابق.";
    return "";
  };
  const clearQuote = (q: Quote | null) => {
    setQuote(q);
    if (!q) { setBalanceQuote(null); setEstimate(null); }
  };

  /** A quote that dropped the gift she picked (no reached tier offers it any more, or the order now holds another offer):
   *  forget it and tell her why. */
  function checkGift(basket: unknown, gift: string | null) {
    if (!gift) { setGiftNotice(""); return; }
    if (quotedGift(basket) === gift) { setGiftNotice(""); return; }
    setBasketGift(null);
    setGiftNotice(basketDroppedText(readBasket(basket)));
  }

  /** Picks the basket gift (or removes it, null) and prices the order again with it. */
  async function pickBasketGift(gift: string | null, catalog?: Catalog, options?: CheckoutOptions | null, now?: number) {
    setBasketGift(gift);
    setGiftNotice("");
    return review(catalog, options, gift, now);
  }

  /** Price a proposed replacement with the same account, payment, gifts and voucher as review.
   * Neither quote changes the draft or consumes a reward. */
  async function previewCart(items: Item[], options?: CheckoutOptions | null) {
    if (!province || !area) throw Error("اختاري المنطقة لمقارنة إجمالي الطلب والتوصيل.");
    let q: Quote | PersonalQuote;
    let profit = 0;
    if (fromBalance) {
      const context = await personalOrders.access(supervisorSale);
      if (!context.enabled || !context.team_id) throw Error("تعذر تسعير طلب الرصيد حالياً.");
      q = await personalOrders.quote(context.team_id, area, items.map(personalItem), basketGift, rewardVoucher);
    } else {
      const available = options === undefined ? await service.checkoutOptions(area) : options;
      const chosen = hasChoices(available) || isShipping(available) ? allowedChoice(choice, available) : null;
      const sale = await service.quote(province, area, items, chosen ? optionsPacket(chosen) : undefined, basketGift, rewardVoucher, supervisorSale);
      profit = sale.items.reduce((sum, i) => sum + i.profit * i.qty, 0) + wheelSaleBonus(sale.reward_voucher);
      q = sale;
    }
    const units = new Map<string, number>();
    for (const i of q.items) {
      if (!i.product_id) throw Error("تعذر تحديد كميات المنتجات في التسعير.");
      units.set(i.product_id, (units.get(i.product_id) ?? 0) + i.qty);
    }
    return {
      total: q.total, profit, delivery: q.delivery_fee - (q.delivery_discount ?? 0),
      fees: "collection_fee" in q ? q.collection_fee ?? 0 : 0, discount: q.discount ?? 0,
      gift: quotedGift(q.basket), voucher: q.reward_voucher?.title, revision: q.revision,
      free: q.items.reduce((sum, i) => sum + (i.unit_price === 0 ? i.qty : 0), 0),
      units: Array.from(units, ([product_id, qty]) => ({ product_id, qty })),
    };
  }

  /** `now`: the clock the screen reads its offers by, so a price is asked again when one ends there (priceStamp). `terms`: the
   *  area's Express terms being read again beside the price, so both land on the screen together. Null: without a connection,
   *  an estimate. Undefined: she changed the order meanwhile, so nothing of the answer was used. */
  const review = (catalog?: Catalog, options?: CheckoutOptions | null, gift: string | null = basketGift, now?: number, terms?: Promise<void>) =>
    watch.price((held) => askPrice(held, catalog, options, gift, now, terms));
  async function askPrice(held: Held, catalog: Catalog | undefined, options: CheckoutOptions | null | undefined, gift: string | null, now?: number, terms?: Promise<void>) {
    // The price on her screen asked again (a gift she just picked is a change of hers).
    const onScreen = !!shown && gift === basketGift;
    const shipping = !fromBalance && isShipping(options);
    checkoutCustomer(orderCustomer(customer, shipping), shipping);
    if (!area || !province || !cart.length) throw Error("اختاري المحافظة والمنطقة وأضيفي منتجاً.");
    if (ad && fromBalance) throw Error("سعر الإعلان خاص بطلبات الزبائن.");
    if (fromBalance) {
      const context = await held(personalOrders.access(supervisorSale));
      if (!context.enabled) throw Error("الشراء من الرصيد غير متاح حالياً.");
      if (!context.team_id) throw Error("لا يوجد فريق مرتبط بحسابك لإتمام الطلب من الرصيد.");
      const q = await held(personalOrders.quote(context.team_id, area, cart.map(personalItem), gift, rewardVoucher));
      setBalanceTeam(context.team_id);
      setBalanceQuote(q);
      priced(q, keyFor(null, gift), keyFor(null, quotedGift(q.basket) ?? null), onScreen, catalog, now);
      checkGift(q.basket, gift);
      if (q.remaining < 0) throw Error(balanceShort);
      return q;
    }
    setEstimate(null);
    const problem = choiceProblem(options);
    if (problem) throw Error(problem);
    // A shipping area always goes through v2 (street, cash): only v2 takes a shipping order without a street address.
    const chosen = hasChoices(options) || shipping ? allowedChoice(choice, options) : null;
    const asked = keyFor(chosen ? optionsPacket(choice) : null, gift);
    if (chosen && (chosen.mode !== choice.mode || chosen.payment !== choice.payment)) setChoiceState(chosen);
    try {
      const [q] = await held(Promise.all([service.quote(province, area, cart, chosen ? optionsPacket(chosen) : undefined, gift, rewardVoucher, supervisorSale), terms]));
      // Before: the previous quote, else what the saved catalogue promised (an offer stopped since it was loaded). A free
      // offer below its condition or removed by her did not end; one the catalogue promised and the quote dropped did.
      const promised: { product_id?: string; name: string; offer?: unknown }[] | null = lastLines.current ?? (catalog ? predictedLines(catalog, cart) : null);
      const before = discountLines(promised, cart) as Parameters<typeof endedOffers>[0];
      setOfferNotice(endedMessage([...endedOffers(before, q.items ?? []), ...(catalog ? endedFree(cart, catalog, q.items ?? []) : [])]));
      lastLines.current = q.items ?? null;
      setQuote(q);
      priced(q, asked, keyFor(chosen ? optionsPacket(chosen) : null, quotedGift(q.basket) ?? null), onScreen, catalog, now);
      checkGift(q.basket, gift);
      return q;
    } catch (problem) {
      // No connection: price it from the catalogue saved on the phone, to be confirmed by the server when it is back.
      if (ad && problem instanceof ServerError && problem.connection) throw Error("يلزم اتصال لمطابقة سعر الإعلان. بقي الطلب محفوظاً على جهازك.");
      if (rewardVoucher || !catalog || !(problem instanceof ServerError) || !problem.connection) throw problem;
      const offline = offlineEstimate(catalog, cart, province, area, chosen?.mode === "door" ? options?.door_fee ?? null : 0);
      if (offline.missing.length) throw Error("بعض منتجات السلة غير موجودة في النسخة المحفوظة. اتصلي بالإنترنت لمراجعة الطلب.");
      setQuote(null);
      setEstimate(offline);
      setReviewedTotal(seen?.keys.includes(asked) && seen.quote.total != null ? seen.quote.total + (seen.express?.payer === "customer" ? seen.express.extra : 0) : null);
      return null;
    }
  }

  /** Keep the reviewed offline order on the phone (through `keep`), then start a fresh draft. */
  async function queue(keep: (entry: OutboxEntry) => Promise<void>, options?: CheckoutOptions | null): Promise<OutboxEntry> {
    if (ad) throw Error("يلزم الاتصال لمطابقة سعر الإعلان.");
    if (!estimate || fromBalance || pending) throw Error("راجعي تفاصيل الطلب أولاً.");
    // The prepaid code comes from the server: a prepaid order cannot wait on the phone.
    if (options && choice.payment === "shamcash_prepaid") throw Error("الدفع المسبق بشام كاش يحتاج اتصالاً لعرض رمز الدفع. اختاري الدفع عند الاستلام أو أعيدي المحاولة بالاتصال.");
    const shipping = isShipping(options);
    const entry = newEntry({ p_request: randomUUID(), p_revision: "", p_province: province, p_area: area,
      p_customer: checkoutCustomer(orderCustomer(customer, shipping), shipping), p_items: cart,
      ...(options ? { p_options: optionsPacket(shipping ? allowedChoice(choice, options) : choice) } : {}) }, estimate, Date.now(), shipping ? undefined : chosenExpress(seen, area));
    await keep(entry);
    await saves.current;
    await vault.remove(draftKey).catch(() => {});
    setEstimate(null);
    setSeen(null);
    changeCart([]);
    setCustomer(blankCustomer());
    clearPlace();
    setChoiceState(blankChoice());
    return entry;
  }

  /** Bring a saved order that needs her back into the cart, to change and send again. */
  function resume(entry: OutboxEntry) {
    if (pending) throw Error("أكملي التحقق من الطلب السابق أولاً.");
    if (cart.length) throw Error("في السلة طلب آخر. أرسليه أو أفرغي السلة أولاً.");
    setAd(null);
    setCart(entry.packet.p_items);
    setCustomer(entry.packet.p_customer);
    setProvince(entry.packet.p_province);
    setArea(entry.packet.p_area);
    setFromBalanceState(false);
    const o = entry.packet.p_options;
    setChoiceState(o ? { mode: o.delivery_mode, payment: o.payment_method, door: { ...blankChoice().door, ...(o.door_address ?? {}) } } : blankChoice());
    // What she kept, and the Express on it, stay what the next price is compared with.
    setSeen(entry.express && entry.priced ? { keys: [requestKey({ balance: false, province: entry.packet.p_province, area: entry.packet.p_area,
      items: entry.packet.p_items, options: o ?? null, gift: null, voucher: null })], quote: entry.priced as Quote, express: entry.express } : null);
    forget();
  }

  // Returns the new order id; throws with the server's message when it refused the order for good.
  async function send(selection?: Submission["p_service"], automatic = false): Promise<string> {
    if (automatic && !pending) throw Error("لا يوجد إرسال بانتظار التأكيد.");
    const fresh = !pending;
    if (fresh) setSending(true);
    try { return await deliver(selection, automatic); }
    finally { if (fresh && mounted.current) setSending(false); }
  }
  async function deliver(selection: Submission["p_service"], automatic: boolean): Promise<string> {
    let packet = pending;
    if (!packet) {
      if (shown && !checked) throw Error("نتحقق من السعر أولاً. راجعي الطلب ثم أرسليه.");
      if (changeFor(selection)) throw Error("تغيّر السعر منذ راجعتِه. راجعيه ووافقي عليه قبل الإرسال.");
      if (ad) {
        if (!quote || fromBalance) throw Error("راجعي سعر إعلان الزبونة أولاً.");
        const problem = promiseProblem(ad,quote);
        if (problem) throw Error(problem);
      }
      if (fromBalance) {
        if (!balanceQuote || !balanceTeam) throw Error("راجعي تفاصيل الطلب أولاً.");
        if (balanceQuote.remaining < 0) throw Error(balanceShort);
        packet = {
          p_request: randomUUID(),
          p_revision: balanceQuote.revision,
          p_team: balanceTeam,
          p_area: area,
          p_customer: checkoutCustomer(customer),
          p_items: itemsWithConsent(cart.map(personalItem), province, area),
          ...(balanceQuote.reward_voucher ? { reward_voucher: receiptRef(balanceQuote.reward_voucher) } : {}),
          // Only the gift the reviewed quote holds, so the order matches the price she saw.
          ...(quotedGift(balanceQuote.basket) ? { basket_gift: quotedGift(balanceQuote.basket) } : {}),
        };
      } else {
        if (!quote) throw Error("راجعي تفاصيل الطلب أولاً.");
        packet = {
          p_request: randomUUID(),
          p_revision: quote.revision,
          ...(selection ? { p_service: selection } : {}),
          p_province: province,
          p_area: area,
          p_customer: checkoutCustomer(orderCustomer(customer, quote.fulfillment === "shipping"), quote.fulfillment === "shipping"),
          // Her consent to wait goes with each line it still covers (storefront/availability.ts).
          p_items: itemsWithConsent(cart, province, area),
          ...(quote.reward_voucher ? { reward_voucher: voucherSelection(quote.reward_voucher) } : {}),
          // A v2 quote names its payment method: the same choice goes with the order.
          ...(quote.payment_method ? { p_options: optionsPacket(choice) } : {}),
          ...(quotedGift(quote.basket) ? { basket_gift: quotedGift(quote.basket) } : {}),
        };
      }
      await vault.set(sendKey, packet);
      setPending(packet);
    }
    const submit = async () => {
      if (pending) {
        const session = await client.auth.getSession();
        if (!mounted.current || session.data.session?.user.id !== owner) throw Error("تغيّر الحساب. افتحي الطلب بحساب صاحبته.");
      }
      return "p_team" in packet ? personalOrders.submit(packet) : service.submit(packet, supervisorSale);
    };
    let id: string;
    try {
      id = pending ? await recoverSubmission(packet, supervisorSale, automatic, rpc, submit) : await submit();
    } catch (e) {
      const refused = readRefusal(e);
      if (refused) setRefusal({ lines: refused, at: Date.now() });
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(sendKey);
        // The cart (with its profits) is still in memory; the wallet packet carries no profit, so it only restores the customer.
        if (!("p_team" in packet)) {
          setCart(packet.p_items);
          setProvince(packet.p_province);
          setArea(packet.p_area);
        }
        setCustomer(packet.p_customer);
        // Nothing was created. The price she reviewed stays on screen as the last one she saw, to be asked again: a new
        // price is then shown beside it, never put in its place silently.
        refusedPrice.current = quoteRefused(e.message);
        setAskedAgain(false);
        if (!("p_team" in packet) && packet.p_service && expressRefused(e.message)) setExpressOff(e.message);
        setEstimate(null);
        uncheck();
        setPending(null);
      }
      throw e;
    }
    if (!id) throw Error("تعذر تأكيد الاستلام. أعيدي التحقق من نفس الإرسال.");
    lastLines.current = null;
    setSeen(null);
    setOfferNotice("");
    setRefusal(null);
    await saves.current;
    await vault.remove(draftKey);
    await vault.remove(sendKey);
    setPending(null);
    setFromBalanceState(false);
    setRewardVoucherState(null);
    setBasketGift(null);
    setGiftNotice("");
    changeCart([]);
    setCustomer(blankCustomer());
    clearPlace();
    setChoiceState(blankChoice());
    return id;
  }

  return { ad, startAdvertisedOrder, matchAdvertisedOrder, owner, supervisorSale, offerNotice, names, cart, customer, province, area, quote, estimate, balanceQuote, fromBalance, setFromBalance, pending, sending, ready, storageError, retryRestore, upsert, remove, changeCart, setPlace, editCustomer, setQuote: clearQuote, previewCart, review, send, queue, resume, flushDraft,
    choice, setChoice, orderCustomer, basketGift, giftNotice, pickBasketGift, rewardVoucher, setRewardVoucher, setLineWait, refusal,
    checked, unchecks, uncheck, stamp, changeFor, acceptPrice, askedAgain, reviewedTotal, express: seen?.express, chosenExpress: chosenExpress(seen, area), agreeExpress, expressOff,
    clearRefusal: useCallback(() => setRefusal(null), []) };
}
export type Sales = ReturnType<typeof useSales>;

/** The cart's lines as the saved catalogue prices them: each product with the offer it showed when added. */
function predictedLines(catalog: Catalog, cart: Item[]) {
  const byId = productIndex(catalog);
  return cart.flatMap((item) => {
    const product = byId.get(item.product_id);
    return product ? [{ product_id: product.id, name: product.name, offer: item.offer === false ? null : liveOffer(product)?.offer ?? null }] : [];
  });
}
