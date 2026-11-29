import { useCallback, useEffect, useRef, useState } from "react";
import { randomUUID } from "expo-crypto";
import { checkoutCustomer, type Customer, type Item, type Quote, type Submission } from "./model";
import { service, ServerError } from "./api";
import { vault } from "./vault";

export const blankCustomer = (): Customer => ({ name: "", phone: "", address: "", note: "" });
type Draft = { cart: Item[]; customer: Customer; province: string; area: string; quote?: Quote | null };

// The marketer's order in progress. The draft (cart, customer, place) is stored encrypted per account. Once an order
// is sent, the exact packet — including its request id — is stored first, so a lost answer is verified by sending
// the same packet again and the server returns the same order instead of creating a second one.
export function useSales(owner: string) {
  const [cart, setCart] = useState<Item[]>([]);
  const [customer, setCustomer] = useState<Customer>(blankCustomer);
  const [province, setProvince] = useState("");
  const [area, setArea] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pending, setPending] = useState<Submission | null>(null);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState("");
  const mounted = useRef(true);
  const saves = useRef(Promise.resolve());
  const sendKey = "send." + owner;
  const draftKey = "draft." + owner;

  useEffect(() => {
    mounted.current = true;
    Promise.all([vault.get<Submission>(sendKey), vault.get<Draft>(draftKey)])
      .then(([p, d]) => {
        if (!mounted.current) return;
        if (d) {
          setCart(d.cart);
          setCustomer(d.customer);
          setProvince(d.province);
          setArea(d.area);
          setQuote(d.quote ?? null);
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
    void saveDraft({ cart, customer, province, area, quote }).then(() => {
      if (mounted.current) setStorageError("");
    }).catch(() => {
      if (mounted.current) setStorageError("تعذر حفظ مسودة الطلب على الجهاز.");
    });
  }, [ready, pending, cart, customer, province, area, quote, saveDraft]);

  async function flushDraft() {
    if (!ready || pending) {
      await saves.current;
      return;
    }
    await saveDraft({ cart, customer, province, area, quote });
  }

  const changeCart = useCallback((next: Item[]) => {
    setCart(next);
    setQuote(null);
  }, []);
  const upsert = useCallback((line: Item) => {
    setCart((items) => items.some((item) => item.product_id === line.product_id)
      ? items.map((item) => item.product_id === line.product_id ? line : item)
      : [...items, line]);
    setQuote(null);
  }, []);
  const remove = useCallback((id: string) => {
    setCart((items) => items.filter((item) => item.product_id !== id));
    setQuote(null);
  }, []);
  const setPlace = (p: string, a: string) => {
    setProvince(p);
    setArea(a);
    setQuote(null);
  };
  const editCustomer = (c: Customer) => {
    setCustomer(c);
    setQuote(null);
  };

  async function review() {
    checkoutCustomer(customer);
    if (!area || !province || !cart.length) throw Error("اختاري المحافظة والمنطقة وأضيفي منتجاً.");
    const q = await service.quote(province, area, cart);
    setQuote(q);
    return q;
  }

  // Returns the new order id; throws with the server's message when it refused the order for good.
  async function send(): Promise<string> {
    let packet = pending;
    if (!packet) {
      if (!quote) throw Error("راجعي تفاصيل الطلب أولاً.");
      packet = {
        p_request: randomUUID(),
        p_revision: quote.revision,
        p_province: province,
        p_area: area,
        p_customer: checkoutCustomer(customer),
        p_items: cart,
      };
      await vault.set(sendKey, packet);
      setPending(packet);
    }
    let id: string;
    try {
      id = await service.submit(packet);
    } catch (e) {
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(sendKey);
        setCart(packet.p_items);
        setCustomer(packet.p_customer);
        setProvince(packet.p_province);
        setArea(packet.p_area);
        setQuote(null);
        setPending(null);
      }
      throw e;
    }
    if (!id) throw Error("تعذر تأكيد الاستلام. أعيدي التحقق من نفس الإرسال.");
    await saves.current;
    await vault.remove(draftKey);
    await vault.remove(sendKey);
    setPending(null);
    changeCart([]);
    setCustomer(blankCustomer());
    return id;
  }

  return { cart, customer, province, area, quote, pending, ready, storageError, upsert, remove, changeCart, setPlace, editCustomer, setQuote, review, send, flushDraft };
}
export type Sales = ReturnType<typeof useSales>;
