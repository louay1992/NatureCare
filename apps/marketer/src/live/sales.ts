import { useCallback, useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { checkoutCustomer, type Catalog, type Customer, type Item, type Quote, type Submission } from "./model";
import { newEntry, offlineEstimate, type OfflineEstimate, type OutboxEntry } from "./storefront/outboxModel";
import { service, ServerError } from "./api";
import { vault } from "./vault";
import { personalOrders, type PersonalPacket, type PersonalQuote } from "./personalOrders";
import { balanceShort } from "./balance";

export const blankCustomer = (): Customer => ({ name: "", phone: "", address: "", note: "" });
type Draft = { cart: Item[]; customer: Customer; province: string; area: string; quote?: Quote | null; fromBalance?: boolean; balanceQuote?: PersonalQuote | null; balanceTeam?: string };

// The marketer's order in progress. The draft (cart, customer, place) is stored encrypted per account. Once an order
// is sent, the exact packet — including its request id — is stored first, so a lost answer is verified by sending
// the same packet again and the server returns the same order instead of creating a second one.
export function useSales(owner: string) {
  const [cart, setCart] = useState<Item[]>([]);
  const [customer, setCustomer] = useState<Customer>(blankCustomer);
  const [province, setProvince] = useState("");
  const [area, setArea] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  // Without a connection the review shows what the order costs from the saved catalogue, and the order can be kept
  // on the phone to be sent later (see ../outbox.ts).
  const [estimate, setEstimate] = useState<OfflineEstimate | null>(null);
  const [pending, setPending] = useState<Submission | PersonalPacket | null>(null);
  // "اطلب وادفع من رصيدي": the same cart and customer, priced and settled through the personal-order functions.
  const [fromBalance, setFromBalanceState] = useState(false);
  const [balanceQuote, setBalanceQuote] = useState<PersonalQuote | null>(null);
  const [balanceTeam, setBalanceTeam] = useState("");
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const mounted = useRef(true);
  const saves = useRef(Promise.resolve());
  const sendKey = "send." + owner;
  const draftKey = "draft." + owner;

  useEffect(() => {
    mounted.current = true;
    Promise.all([vault.get<Submission | PersonalPacket>(sendKey), vault.get<Draft>(draftKey)])
      .then(([p, d]) => {
        if (!mounted.current) return;
        if (d) {
          setCart(d.cart);
          setCustomer(d.customer);
          setProvince(d.province);
          setArea(d.area);
          setQuote(d.quote ?? null);
          setFromBalanceState(d.fromBalance === true);
          setBalanceQuote(d.balanceQuote ?? null);
          setBalanceTeam(d.balanceTeam ?? "");
        }
        if (p) setPending(p);
        setReady(true);
      })
      .catch((e: Error) => mounted.current && setStorageError(e.message));
    return () => {
      mounted.current = false;
    };
  }, [sendKey, draftKey]);

  const saveDraft = useCallback((draft: Draft) => {
    const write = saves.current.then(() => vault.set(draftKey, draft));
    saves.current = write.catch(() => {});
    return write;
  }, [draftKey]);
  useEffect(() => {
    if (!ready || pending) return;
    void saveDraft({ cart, customer, province, area, quote, fromBalance, balanceQuote, balanceTeam }).then(() => {
      if (mounted.current) setStorageError("");
    }).catch(() => {
      if (mounted.current) setStorageError("تعذر حفظ مسودة الطلب على الجهاز.");
    });
  }, [ready, pending, cart, customer, province, area, quote, fromBalance, balanceQuote, balanceTeam, saveDraft]);

  async function flushDraft() {
    if (!ready || pending) {
      await saves.current;
      return;
    }
    await saveDraft({ cart, customer, province, area, quote, fromBalance, balanceQuote, balanceTeam });
  }

  const forget = useCallback(() => {
    setQuote(null);
    setBalanceQuote(null);
    setEstimate(null);
  }, []);
  const changeCart = useCallback((next: Item[]) => {
    setCart(next);
    forget();
  }, [forget]);
  const upsert = useCallback((line: Item) => {
    setCart((items) => items.some((item) => item.product_id === line.product_id)
      ? items.map((item) => item.product_id === line.product_id ? line : item)
      : [...items, line]);
    forget();
  }, [forget]);
  const remove = useCallback((id: string) => {
    setCart((items) => items.filter((item) => item.product_id !== id));
    forget();
  }, [forget]);
  const setPlace = (p: string, a: string) => {
    setProvince(p);
    setArea(a);
    forget();
  };
  const editCustomer = (c: Customer) => {
    setCustomer(c);
    forget();
  };
  const setFromBalance = (on: boolean) => {
    setFromBalanceState(on);
    forget();
  };
  const clearQuote = (q: Quote | null) => {
    setQuote(q);
    if (!q) { setBalanceQuote(null); setEstimate(null); }
  };

  async function review(catalog?: Catalog) {
    checkoutCustomer(customer);
    if (!area || !province || !cart.length) throw Error("اختاري المحافظة والمنطقة وأضيفي منتجاً.");
    if (fromBalance) {
      const context = await personalOrders.context();
      if (!context.enabled) throw Error("الشراء من الرصيد غير متاح حالياً.");
      if (!context.team_id) throw Error("لا يوجد فريق مرتبط بحسابك لإتمام الطلب من الرصيد.");
      const q = await personalOrders.quote(context.team_id, area, cart.map((item) => ({ product_id: item.product_id, qty: item.qty })));
      setBalanceTeam(context.team_id);
      setBalanceQuote(q);
      if (q.remaining < 0) throw Error(balanceShort);
      return q;
    }
    setEstimate(null);
    try {
      const q = await service.quote(province, area, cart);
      setQuote(q);
      return q;
    } catch (problem) {
      // No connection: price it from the catalogue saved on the phone, to be confirmed by the server when it is back.
      if (!catalog || !(problem instanceof ServerError) || !problem.connection) throw problem;
      const offline = offlineEstimate(catalog, cart, province, area);
      if (offline.missing.length) throw Error("بعض منتجات السلة غير موجودة في النسخة المحفوظة. اتصلي بالإنترنت لمراجعة الطلب.");
      setQuote(null);
      setEstimate(offline);
      return null;
    }
  }

  /** Keep the reviewed offline order on the phone (through `keep`), then start a fresh draft. */
  async function queue(keep: (entry: OutboxEntry) => Promise<void>): Promise<OutboxEntry> {
    if (!estimate || fromBalance || pending) throw Error("راجعي تفاصيل الطلب أولاً.");
    const entry = newEntry({ p_request: randomUUID(), p_revision: "", p_province: province, p_area: area,
      p_customer: checkoutCustomer(customer), p_items: cart }, estimate, Date.now());
    await keep(entry);
    await saves.current;
    await vault.remove(draftKey).catch(() => {});
    setEstimate(null);
    changeCart([]);
    setCustomer(blankCustomer());
    return entry;
  }

  /** Bring a saved order that needs her back into the cart, to change and send again. */
  function resume(entry: OutboxEntry) {
    if (pending) throw Error("أكملي التحقق من الطلب السابق أولاً.");
    if (cart.length) throw Error("في السلة طلب آخر. أرسليه أو أفرغي السلة أولاً.");
    setCart(entry.packet.p_items);
    setCustomer(entry.packet.p_customer);
    setProvince(entry.packet.p_province);
    setArea(entry.packet.p_area);
    setFromBalanceState(false);
    forget();
  }

  // Returns the new order id; throws with the server's message when it refused the order for good.
  async function send(): Promise<string> {
    let packet = pending;
    if (!packet) {
      if (fromBalance) {
        if (!balanceQuote || !balanceTeam) throw Error("راجعي تفاصيل الطلب أولاً.");
        if (balanceQuote.remaining < 0) throw Error(balanceShort);
        packet = {
          p_request: randomUUID(),
          p_revision: balanceQuote.revision,
          p_team: balanceTeam,
          p_area: area,
          p_customer: checkoutCustomer(customer),
          p_items: cart.map((item) => ({ product_id: item.product_id, qty: item.qty })),
        };
      } else {
        if (!quote) throw Error("راجعي تفاصيل الطلب أولاً.");
        packet = {
          p_request: randomUUID(),
          p_revision: quote.revision,
          p_province: province,
          p_area: area,
          p_customer: checkoutCustomer(customer),
          p_items: cart,
        };
      }
      await vault.set(sendKey, packet);
      setPending(packet);
    }
    let id: string;
    try {
      id = "p_team" in packet ? await personalOrders.submit(packet) : await service.submit(packet);
    } catch (e) {
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(sendKey);
        // The cart (with its profits) is still in memory; the wallet packet carries no profit, so it only restores the customer.
        if (!("p_team" in packet)) {
          setCart(packet.p_items);
          setProvince(packet.p_province);
          setArea(packet.p_area);
        }
        setCustomer(packet.p_customer);
        forget();
        setPending(null);
      }
      throw e;
    }
    if (!id) throw Error("تعذر تأكيد الاستلام. أعيدي التحقق من نفس الإرسال.");
    await saves.current;
    await vault.remove(draftKey);
    await vault.remove(sendKey);
    setPending(null);
    setFromBalanceState(false);
    changeCart([]);
    setCustomer(blankCustomer());
    return id;
  }

  return { cart, customer, province, area, quote, estimate, balanceQuote, fromBalance, setFromBalance, pending, ready, storageError, upsert, remove, changeCart, setPlace, editCustomer, setQuote: clearQuote, review, send, queue, resume, flushDraft };
}
export type Sales = ReturnType<typeof useSales>;
