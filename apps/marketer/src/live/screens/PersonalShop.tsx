import { ImageWindow } from "@naturecare/ui/src/ImageWindow";
import { TeamPicker } from "../supervisor/TeamPicker";
import { RewardAdvice, RewardVoucherEntry } from "../plus/RewardVoucherEntry";
import { RewardVoucherReceipt } from "../plus/RewardVoucherReceipt";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { randomUUID } from "expo-crypto";
import { FlashList } from "@shopify/flash-list";
import { ShoppingBag, WalletCards } from "lucide-react-native";
import {
  Banner,
  Button,
  Card,
  Chip,
  Empty,
  Field,
  Row,
  Txt,
} from "../../design/kit";
import { Receipt } from "../../design/Receipt";
import { formatAmount, formatDate, formatMoney } from "../../design/format";
import { Landing, DiscountTag, FreeLineTag, KeyboardRoom, OfferLineTag, OfferPrice, SkeletonBlock, SkeletonList, basketDroppedText, offerQtyLimit, readBasket, readBasketTiers, readFreeLineOffer, readLineOffer, revealFocusedField, soldLines, useReduceMotion } from "@naturecare/ui";
import { KeyboardFocus } from "../../design/KeyboardFocus";
import { useKeyboardReveal } from "../storefront/useKeyboardReveal";
import { CartBasketTiers, QuoteBasket, QuoteBasketGift, QuoteFreeLines } from "../storefront/FreeOfferParts";
import { liveOffer } from "../storefront/offers";
import { personalProductsEmpty } from "../storefront/listStates";
import { radius, space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";
import { Sheet } from "../storefront/controls";
import { Photo, StatusBadge, Stepper } from "../parts";
import { confirmOnDevice } from "../authProtection";
import { checkoutCustomer, type Customer } from "../model";
import { SyrianMobileField } from "../SyrianMobileField";
import { getSyrianMobileError } from "../syrianMobile";
import { client, rpc, ServerError } from "../api";
import { recoverSubmission, UnconfirmedPayment } from "../submissionRecovery";
import { supervisorApp } from "../variant";
import { vault } from "../vault";
import { OffersCard } from "./PersonalOffers";
import { applyOffers, offerLines } from "../balance";
import { PriceChangeCard } from "../storefront/PriceChange";
import { priceChange, pricedAgain, quoteRefused, requestKey, type Seen } from "../storefront/reconfirm";
import {
  personalOrders,
  personalOrderState,
  type PersonalContext,
  type PersonalItem,
  type PersonalOrder,
  type PersonalPacket,
  type PersonalQuote,
} from "../personalOrders";

type Draft = {
  rewardVoucher?: string | null;
  items: PersonalItem[];
  team: string;
  area: string;
  customer: Customer;
};
/** Where a failure is shown: the page's banner, right above the checkout's buttons, or inside the cancel sheet. */
type ErrorAt = "page" | "checkout" | "cancel";
type PersonalProduct = PersonalContext["products"][number];
/** One row of the list: a product of the shop, or a past personal order. */
type Entry = { kind: "product"; product: PersonalProduct; index: number } | { kind: "order"; order: PersonalOrder };
export function PersonalShop({
  initialView,
  owner,
  hidden = false,
  walletLock = false,
  requireVerification = false,
  onChanged,
  onClose,
}: {
  initialView?: "shop" | "history";
  owner: string;
  hidden?: boolean;
  walletLock?: boolean;
  requireVerification?: boolean;
  onChanged?: () => void;
  onClose?: () => void;
}) {
  const color = usePalette(),
    key = "personal-order." + owner;
  const [context, setContext] = useState<PersonalContext>(),
    [orders, setOrders] = useState<PersonalOrder[]>([]);
  const [items, setItems] = useState<PersonalItem[]>([]),
    [team, setTeam] = useState(""),
    [area, setArea] = useState("");
  const [customer, setCustomer] = useState<Customer>(() => ({
      name: "",
      phone: "",
      address: "",
      note: "",
    })),
    [ready, setReady] = useState(false);
  const [quote, setQuote] = useState<PersonalQuote>(),
    [pending, setPending] = useState<PersonalPacket | null>(null);
  // The basket gift she picked (20261207130000): only a suggestion until she picks it; a quote that no longer offers it
  // drops it and says so.
  const [rewardVoucher, setRewardVoucher] = useState<string | null>(null);
  const [basketGift, setBasketGift] = useState<string | null>(null),
    [giftNotice, setGiftNotice] = useState("");
  // The price she agreed to last: a new one is shown beside it and confirmed again (storefront/reconfirm.ts).
  const [seen, setSeen] = useState<Seen<PersonalQuote> | null>(null),
    [sameAgain, setSameAgain] = useState(false),
    // Refused for its price: the last one she reviewed stays on screen, and says so, until the new one is here.
    [checking, setChecking] = useState(false);
  const priceMove = seen && quote ? priceChange(seen.quote, quote) : null;
  const [view, setView] = useState<"shop" | "checkout" | "history">(initialView ?? "shop"),
    [confirmation, setConfirmation] = useState<string>();
  const [retryPayment, setRetryPayment] = useState<PersonalPacket | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [errorAt, setErrorAt] = useState<ErrorAt>("page"),
    [unlocked, setUnlocked] = useState(!walletLock);
  // A draft that cannot be read is kept (never written over by an empty one) and the screen says so with a retry.
  const [restoreFailed, setRestoreFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState(""),
    [cancel, setCancel] = useState<PersonalOrder>();
  const [returnDetails, setReturnDetails] = useState<string>();
  const running = useRef(false),
    mounted = useRef(true),
    writes = useRef(Promise.resolve()),
    request = useRef(0);
  // The checkout's form on the phones: the field being typed in and, when both fit, the step's button under it (review or
  // confirm, wrapped in keyboardAction) above the keyboard, as the cart's checkout does. The web's is KeyboardRoom's.
  const reducedMotion = useReduceMotion();
  const { frame: keyboardFrame, scroll: keyboardList, action: keyboardAction, inset: keyboardInset, reveal, onScroll: keyboardScrolled, settle: keyboardSettle } = useKeyboardReveal(reducedMotion);
  const money = (n: number) => (hidden ? "••••" : formatMoney(n));
  const fail = (message: string, at: ErrorAt = "page") => {
    setError(message);
    setErrorAt(at);
  };
  /** Clears a failure shown in one place (the cancel sheet opening again starts clean). */
  const clearError = (at: ErrorAt) => {
    if (errorAt === at) setError("");
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const refresh = useCallback(async (selected?: string) => {
    const sequence = ++request.current;
    const [c, history] = await Promise.all([
      personalOrders.context(selected),
      personalOrders.list(),
    ]);
    if (!mounted.current || sequence !== request.current) return;
    setContext(c);
    setTeam(c.team_id ?? "");
    setOrders(history);
    setCustomer((current) => ({
      ...current,
      name: current.name || c.name,
      phone: current.phone || c.phone,
    }));
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([
      vault.get<Draft>(key + ".draft"),
      vault.get<PersonalPacket>(key + ".pending"),
    ])
      .then(([d, p]) => {
        if (!active) return;
        if (d) {
          setItems(d.items);
          setRewardVoucher(d.rewardVoucher ?? null);
          setTeam(d.team);
          setArea(d.area);
          setCustomer(d.customer);
        }
        if (p) {
          setPending(p);
          setView("checkout");
        }
        setReady(true);
      })
      .catch(() => {
        // Never `ready` here: the draft-save effect below would then write an empty draft over the stored one.
        if (active) setRestoreFailed(true);
      });
    return () => {
      active = false;
    };
  }, [key, attempt]);
  useEffect(() => {
    if (!ready || !unlocked) return;
    void refresh(team || undefined).catch((e) => {
      if (mounted.current) fail((e as Error).message);
    });
    // Draft team is restored before this request; changing teams uses the explicit action below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, unlocked, refresh]);
  useEffect(() => {
    if (!ready || pending) return;
    const draft = { items, team, area, customer, rewardVoucher };
    const write = writes.current.then(() => vault.set(key + ".draft", draft));
    writes.current = write.catch(() => {});
    void write.catch(() => {
      if (mounted.current) fail("تعذّر حفظ المسودة. تحققي من مساحة الجهاز.");
    });
  }, [items, team, area, customer, rewardVoucher, ready, pending, key]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && walletLock) {
        request.current++;
        setUnlocked(false);
        setContext(undefined);
        setQuote(undefined);
      }
    });
    return () => sub.remove();
  }, [walletLock]);
  /** Runs one action at a time; its failure is shown `at` the place that asked for it (the page by default). */
  async function run(task: () => Promise<unknown>, at: ErrorAt = "page") {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      if (mounted.current)
        fail((e as Error).message || "تعذّرت العملية. أعيدي المحاولة.", at);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function change(product: string, qty: number) {
    setQuote(undefined);
    setItems((current) =>
      qty === 0
        ? current.filter((i) => i.product_id !== product)
        : current.some((i) => i.product_id === product)
          ? current.map((i) => (i.product_id === product ? { ...i, qty } : i))
          : [...current, { product_id: product, qty }],
    );
  }
  async function review(gift: string | null = basketGift) {
    checkoutCustomer(customer);
    if (!team || !area || !items.length)
      throw Error("اختاري المنتجات والفريق ومنطقة التوصيل.");
    const q = await personalOrders.quote(team, area, items, gift, rewardVoucher);
    setQuote(q);
    const kept = readBasket(q.basket)?.chosen ?? null;
    const key = (chosen: string | null) => requestKey({ balance: true, province: team, area, items: items.map((i) => ({ ...i, profit: 0 })), options: null, gift: chosen, voucher: rewardVoucher });
    const next = pricedAgain(seen, key(gift), key(kept), q);
    setSeen(next);
    setSameAgain(false);
    if (gift && kept !== gift) {
      setBasketGift(null);
      setGiftNotice(basketDroppedText(readBasket(q.basket)));
    } else setGiftNotice("");
    return q;
  }
  function pickGift(gift: string | null) {
    setBasketGift(gift);
    setGiftNotice("");
    void run(() => review(gift), "checkout");
  }
  async function send() {
    if (
      requireVerification &&
      !(await confirmOnDevice("تأكيد الدفع من رصيدك المالي"))
    )
      throw Error("أُلغي التحقق؛ لم يُرسل الطلب.");
    let packet = pending;
    if (!packet) {
      if (!quote) throw Error("راجعي السعر والرصيد أولاً.");
      if (quote.remaining < 0)
        throw Error("الرصيد المتاح لا يكفي للطلب والتوصيل.");
      if (priceMove) throw Error("تغيّر السعر منذ راجعتِه. راجعيه ووافقي عليه قبل الإرسال.");
      packet = {
        p_request: randomUUID(),
        p_revision: quote.revision,
        p_team: team,
        p_area: area,
        p_customer: checkoutCustomer(customer),
        p_items: items,
        ...(quote.reward_voucher ? { reward_voucher: quote.reward_voucher.id } : {}),
        // Only the gift the reviewed quote holds, so the order matches the price she saw.
        ...(readBasket(quote.basket)?.chosen ? { basket_gift: readBasket(quote.basket)!.chosen! } : {}),
      };
      await writes.current;
      await vault.set(key + ".pending", packet);
      setPending(packet);
    }
    const auth = await client.auth.getSession();
    if (!mounted.current || auth.data.session?.user.id !== owner)
      throw Error("تغيّر الحساب. افتحي الطلب بحساب صاحبته.");
    let id: string;
    try {
      id = pending ? await recoverSubmission(packet, supervisorApp, retryPayment !== packet, rpc, async () => {
        const session = await client.auth.getSession();
        if (!mounted.current || session.data.session?.user.id !== owner) throw Error("تغيّر الحساب. افتحي الطلب بحساب صاحبته.");
        return personalOrders.submit(packet);
      }) : await personalOrders.submit(packet);
    } catch (e) {
      if (e instanceof UnconfirmedPayment) {
        setRetryPayment(packet);
        throw Error("لم نجد طلباً مؤكداً. إذا اخترتِ إعادة الإرسال سنتحقّق مجدداً قبل الدفع بالمعرّف نفسه.");
      }
      if (e instanceof ServerError && e.definitive) {
        await vault.remove(key + ".pending");
        setPending(null);
        // The price moved: nothing was created, and the new one is shown beside the one she agreed to.
        if (quoteRefused(e.message)) {
          setChecking(true);
          try {
            const fresh = await review();
            setSameAgain(!!quote && !priceChange(quote, fresh));
          } catch (problem) { setQuote(undefined); throw problem; } finally { setChecking(false); }
          return;
        }
        setQuote(undefined);
      }
      throw e;
    }
    if (!id) throw Error("لم يصل تأكيد الطلب. تحققي من الإرسال نفسه.");
    // The server accepted. Keep the exact packet until local cleanup succeeds; retry still returns this ID.
    await writes.current;
    await vault.remove(key + ".draft");
    await vault.remove(key + ".pending");
    setConfirmation(id);
    setPending(null);
    setItems([]);
    setRewardVoucher(null);
    setBasketGift(null);
    setQuote(undefined);
    setSeen(null);
    setView("history");
    onChanged?.();
    await refresh(team || undefined);
  }
  // The page's own failures (a refresh, a draft that could not be saved, the wallet lock); a review, a payment and a
  // cancel show theirs where she pressed (checkoutError, the cancel sheet).
  const pageError = errorAt === "page" ? error : "";
  if (!unlocked)
    return (
      <View style={{ padding: space.lg, gap: space.md }}>
        <Txt kind="title">طلباتي الشخصية</Txt>
        <Txt>افتحي المحفظة لمراجعة الرصيد والشراء.</Txt>
        <Button
          title="فتح المحفظة"
          loading={busy}
          onPress={() =>
            void run(async () => {
              if (await confirmOnDevice("فتح الرصيد للشراء")) setUnlocked(true);
              else throw Error("أُلغي التحقق.");
            })
          }
        />
        {!!pageError && <Banner tone="danger" message={pageError} />}
      </View>
    );
  if (restoreFailed)
    return (
      <View style={{ padding: space.lg, gap: space.md }} testID="personal-shop-restore-failed">
        <Txt kind="title" accessibilityRole="header">
          طلب لنفسي
        </Txt>
        <Banner tone="danger" message="تعذّرت قراءة مسودة الشراء المحفوظة. بقيت كما هي ولن تُستبدل بمسودة فارغة؛ أعيدي المحاولة." />
        <Button
          title="إعادة المحاولة"
          onPress={() => {
            setRestoreFailed(false);
            setAttempt((n) => n + 1);
          }}
        />
        {onClose && <Button title="رجوع" variant="ghost" onPress={onClose} />}
      </View>
    );
  if (!ready || (!context && !pageError)) return <PersonalShopSkeleton />;
  if (!context)
    return (
      <View style={{ padding: space.lg, gap: space.md }}>
        <Banner
          tone="warning"
          message={pageError || "تعذّر تحميل متجر الطلبات الشخصية"}
        />
        <Button
          title="إعادة المحاولة"
          loading={busy}
          onPress={() => void run(() => refresh(team || undefined))}
        />
        {onClose && <Button title="رجوع" variant="ghost" onPress={onClose} />}
      </View>
    );
  const estimate = items.reduce(
    (n, i) =>
      n +
      i.qty * (context.products.find((p) => p.id === i.product_id)?.price ?? 0),
    0,
  );
  const receipt = orders.find((o) => o.id === confirmation);
  // Filtered once with the same matching as before, so the empty state can tell "no products" from "no match": a
  // search that hid every product used to leave a blank list under the field, with no message and no way back.
  // Computed for every view, the history included, so a context without the shop's lists (the history needs neither,
  // and an answer may leave them out) must not throw here: before, they were read only inside the shop view.
  const products = context.products ?? [];
  const shownProducts = products.filter((p) => p.name.includes(search.trim()));
  const noProducts = personalProductsEmpty({
    total: products.length,
    shown: shownProducts.length,
    query: search,
    hasTeams: (context.teams ?? []).length > 0,
  });
  // The shop's products and her past orders are the rows of one virtualised list (they grow with the catalogue and her
  // history); the title, the balance, the chips and each view's controls are its header, the shop's total its footer.
  const entries: Entry[] =
    view === "shop"
      ? shownProducts.map((product, index) => ({ kind: "product" as const, product, index }))
      : view === "history"
        ? orders.map((order) => ({ kind: "order" as const, order }))
        : [];
  // A failed review or payment, right above the button that asked for it: at the top of the page it was out of sight.
  const checkoutError = !!error && errorAt === "checkout" && <Banner tone="danger" message={error} />;
  const header = (
    <View style={{ gap: space.md, paddingBottom: space.md }}>
      <View
        style={{
          flexDirection: "row-reverse",
          gap: space.sm,
          alignItems: "center",
        }}
      >
        <ShoppingBag size={25} color={color.brand} />
        <Txt kind="title" style={{ flex: 1 }}>
          طلب لنفسي
        </Txt>
        {onClose && (
          <Button
            small
            variant="ghost"
            title="رجوع"
            disabled={busy}
            onPress={onClose}
          />
        )}
      </View>
      <Card tone="gold">
        <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
          <WalletCards color={color.brand} size={22} />
          <View style={{ flex: 1 }}>
            <Txt kind="small">المتاح للشراء من رصيدك</Txt>
            <Txt kind="title">{money(context.available)}</Txt>
          </View>
        </View>
        {Number(context.held) > 0 && (
          <Row label="محجوز لطلباتك الشخصية" value={money(context.held)} />
        )}
        <Txt kind="small" tone="soft">
          {context.role === "marketer"
            ? "سعر مشرفتك، دون إضافة ربحك الشخصي."
            : "سعر الإدارة، دون إضافة هامش لنفسك."}{" "}
          تبقى حصص بقية المستحقين وفق النظام.
        </Txt>
      </Card>
      {!!error && errorAt === "page" && <Banner tone="danger" message={error} />}
      {context.enabled === false && (
        <Banner
          tone="info"
          message="الشراء من الرصيد غير مفعّل حالياً. طلباتك السابقة وسجلها متاحان."
        />
      )}
      {pending && (
        <Banner
          tone="warning"
          message="إرسال سابق بانتظار التأكيد. تحققي من العملية نفسها لمنع خصم مكرر."
        />
      )}
      <View
        style={{
          flexDirection: "row-reverse",
          gap: space.sm,
          flexWrap: "wrap",
        }}
      >
        {(
          [
            ["shop", "المنتجات"],
            ["checkout", `السلة (${items.reduce((n, i) => n + i.qty, 0)})`],
            ["history", "طلباتي الشخصية"],
          ] as const
        ).map(([v, label]) => (
          <Chip
            key={v}
            title={label}
            active={view === v}
            onPress={() => {
              if (!busy && !pending) {
                setView(v);
                setConfirmation(undefined);
              }
            }}
          />
        ))}
      </View>
      {view === "shop" && (
        <>
          {(() => {
            const offered = applyOffers(context.offers, offerLines(context.products, items), null);
            return <OffersCard offers={context.offers} hidden={hidden} items={offered.counted} applied={offered.applied} />;
          })()}
          {context.teams.length > 1 && (
            <Card>
              <Txt kind="heading">الفريق المرتبط بالطلب</Txt>
              <Txt kind="small" tone="soft">
                تُحفظ الحصص حسب هذا الفريق.
              </Txt>
              <TeamPicker label="الفريق المرتبط بالطلب" testID="purchase-team" value={team} teams={context.teams}
                disabled={busy || !!pending} onChange={id => void run(async () => {
                  setQuote(undefined);
                  await refresh(id);
                })} />
            </Card>
          )}
          <Field
            label="البحث عن منتج"
            value={search}
            onChangeText={setSearch}
          />
        </>
      )}
      {view === "checkout" && (
        <Card>
          <Txt kind="heading">المستلمة والتوصيل</Txt>
          {pending ? (
            <>
              {checkoutError}
              {retryPayment === pending ? (
                <Button title="إعادة الإرسال والدفع" send loading={busy} onPress={() => void run(send, "checkout")} />
              ) : (
                <Button title="التحقق من الإرسال نفسه" send loading={busy} onPress={() => void run(send, "checkout")} />
              )}
            </>
          ) : (
            <>
              {!quote && items.length > 0 && <RewardAdvice key={owner} channel="personal" items={items} team={team} area={area}
                selected={rewardVoucher} gift={basketGift} choose={(id) => { setRewardVoucher(id); setQuote(undefined); }}
                browse={() => { setSearch(""); setView("shop"); }} hidden={hidden} disabled={busy} />}
              <RewardVoucherEntry key={owner} channel="personal" selected={rewardVoucher} onSelect={(id) => { setRewardVoucher(id); setQuote(undefined); }} disabled={busy || !!pending} hidden={hidden} />
              <Field
                label="اسم المستلمة"
                value={customer.name}
                editable={!busy}
                maxLength={120}
                onChangeText={(name) => {
                  setCustomer({ ...customer, name });
                  setQuote(undefined);
                }}
              />
              <SyrianMobileField
                label="الموبايل"
                value={customer.phone}
                error={errorAt === "checkout" && error ? getSyrianMobileError(customer.phone) ?? undefined : undefined}
                editable={!busy}
                onChangeText={(phone) => {
                  setCustomer({ ...customer, phone });
                  setQuote(undefined);
                }}
              />
              <Txt kind="small">منطقة التوصيل</Txt>
              <ScrollView
                horizontal
                contentContainerStyle={{
                  flexDirection: "row-reverse",
                  gap: space.sm,
                }}
              >
                {context.areas.map((a) => (
                  <Chip
                    key={a.id}
                    title={a.name}
                    active={area === a.id}
                    onPress={() => {
                      if (!busy) {
                        setArea(a.id);
                        setQuote(undefined);
                      }
                    }}
                  />
                ))}
              </ScrollView>
              <Field
                label="العنوان التفصيلي"
                value={customer.address}
                editable={!busy}
                multiline
                maxLength={1000}
                onChangeText={(address) => {
                  setCustomer({ ...customer, address });
                  setQuote(undefined);
                }}
              />
              <Field
                label="ملاحظة للكابتن (اختياري)"
                value={customer.note}
                editable={!busy}
                multiline
                maxLength={1000}
                onChangeText={(note) => {
                  setCustomer({ ...customer, note });
                  setQuote(undefined);
                }}
              />
              {!quote && items.length > 0 && <CartBasketTiers tiers={readBasketTiers(context.basket_offers)} balance />}
              {!quote ? (
                // The keyboard reveal's action (the phones): the address or the note above the keyboard with this button
                // and its failure under it, when both fit.
                <View ref={keyboardAction} collapsable={false} style={{ gap: space.sm }}>
                  {checkoutError}
                  <Button
                    title="مراجعة السعر والرصيد"
                    disabled={!items.length || context.enabled === false}
                    loading={busy}
                    onPress={() => void run(() => review(), "checkout")}
                  />
                </View>
              ) : (
                <Landing
                  from="above"
                  style={{ gap: space.sm }}
                >
                  {soldLines(quote.items).map((i) => (
                    <PersonalQuoteLine key={i.product_id} line={i} />
                  ))}
                  <QuoteFreeLines lines={quote.items} arrive tiers={readBasketTiers(context.basket_offers)} testID="personal-free-lines" />
                  <Row
                    label="قيمة المنتجات"
                    value={formatMoney(quote.items_total)}
                  />
                  <Row
                    label="أجرة التوصيل"
                    value={formatMoney(quote.delivery_fee)}
                  />
                  <RewardVoucherReceipt value={quote.reward_voucher} money={money} />
                  {(quote.offers_applied ?? [])
                    .filter((a) => Number(a.discount) > 0)
                    .map((a, n) => (
                      <Row
                        key={n}
                        tone="success"
                        label={a.scope === "product" ? `عرض ${a.product_name ?? "المنتج"}` : `عرض الإدارة${a.label ? " · " + a.label : ""}`}
                        value={money(-Number(a.discount))}
                      />
                    ))}
                  {!!quote.delivery_discount && !quote.reward_voucher && (
                    <Row
                      tone="success"
                      label="توصيل مجاني (عرض الإدارة)"
                      value={money(-quote.delivery_discount)}
                    />
                  )}
                  <Row
                    strong
                    label="يُحجز من رصيدك"
                    value={money(quote.total)}
                  />
                  <Row label="المتاح الآن" value={money(quote.available)} />
                  <Row
                    label="المتبقي بعد الطلب"
                    value={money(quote.remaining)}
                    tone={quote.remaining < 0 ? "danger" : "brand"}
                  />
                  {quote.remaining < 0 && (
                    <Banner
                      tone="warning"
                      message={`ينقص رصيدك ${hidden ? "مبلغ لتغطية الطلب" : formatMoney(-quote.remaining)}. خفّضي الكميات أو انتظري توفر الرصيد.`}
                    />
                  )}
                  <Txt kind="small" tone="soft">
                    لا تدفعي أي مبلغ للكابتن؛ المنتجات والتوصيل من رصيدك. يُحجز
                    الإجمالي الآن ويُثبت الدفع عند التسليم.
                  </Txt>
                  {/* Basket gifts, just before she confirms (owner, 7 December 2026). */}
                  <QuoteBasket basket={quote.basket} tiers={readBasketTiers(context.basket_offers)} arrive balance testID="personal-basket" />
                  <QuoteBasketGift basket={quote.basket} busy={busy || !!priceMove} testID="personal-basket-gift" onPick={pickGift} />
                  {!!giftNotice && <Banner tone="warning" message={giftNotice} />}
                  {checking && <Banner tone="info" message="نتحقق من السعر الآن. الأرقام أعلاه هي آخر سعر راجعتِه، ولن يُرسل الطلب قبل التأكد منها." />}
                  {sameAgain && !priceMove && !checking && <Banner tone="info" message="تحققنا من السعر من جديد ولم يتغيّر عليكِ شيء. أكّدي الطلب." />}
                  {priceMove && <PriceChangeCard change={priceMove} total="يُحجز من رصيدك" money={money} busy={busy}
                    accept={() => { if (seen) setSeen({ keys: seen.keys, quote }); }} testID="personal-price-change" />}
                  <View ref={keyboardAction} collapsable={false} style={{ gap: space.sm }}>
                    {checkoutError}
                    <Button
                      title="تأكيد الطلب والدفع من رصيدي"
                      send
                      loading={busy}
                      disabled={
                        quote.remaining < 0 || context.enabled === false || !!priceMove
                      }
                      onPress={() => void run(send, "checkout")}
                    />
                  </View>
                  <Button
                    title="تعديل المنتجات"
                    variant="ghost"
                    disabled={busy}
                    onPress={() => {
                      setQuote(undefined);
                      setView("shop");
                    }}
                  />
                </Landing>
              )}
            </>
          )}
        </Card>
      )}
      {view === "history" && (
        <>
          {confirmation &&
            (receipt ? (
              <Receipt
                title="تأكد طلبك وحُجز المبلغ من رصيدك"
                number={receipt.order_no}
                rows={[
                  {
                    label: "الإجمالي",
                    value: money(receipt.total),
                    strong: true,
                  },
                  { label: "التوصيل", value: money(receipt.delivery_fee) },
                  { label: "المطلوب منك نقداً", value: formatMoney(0) },
                  {
                    label: "الحالة المالية",
                    value: personalOrderState(receipt.state),
                  },
                ]}
              />
            ) : (
              <Banner
                tone="success"
                message="تأكد استلام طلبك. حدّثي القائمة لعرض رقمه."
              />
            ))}
          <Button
            small
            variant="ghost"
            title="تحديث الطلبات والرصيد"
            loading={busy}
            onPress={() => void run(() => refresh(team || undefined))}
          />
        </>
      )}
    </View>
  );
  // The shop's total and the way to the checkout, under the last product.
  const footer =
    view === "shop" && !!items.length ? (
      <View style={{ paddingTop: space.md }}>
        <Card>
          <Row label="مجموع المنتجات" value={formatMoney(estimate)} />
          <Txt kind="small" tone="soft">
            تُضاف أجرة منطقتك في المراجعة.
          </Txt>
          <Button
            title="متابعة إلى العنوان والدفع"
            disabled={busy}
            onPress={() => setView("checkout")}
          />
        </Card>
      </View>
    ) : null;
  const empty =
    view === "shop" && noProducts ? (
      <Empty
        title={noProducts.title}
        body={noProducts.body}
        action={
          noProducts.clear
            ? { title: "مسح البحث", onPress: () => setSearch("") }
            : undefined
        }
      />
    ) : view === "history" ? (
      <Empty
        title="لا طلبات شخصية بعد"
        body="اختاري منتجاتك وادفعي من رصيدك من هذه الصفحة."
      />
    ) : null;
  function renderEntry({ item: entry }: { item: Entry }) {
    if (entry.kind === "product") {
      const p = entry.product;
      const qty = items.find((i) => i.product_id === p.id)?.qty ?? 0;
      return (
        // The first cards rise in as the shop opens; a card scrolled to later (or a recycled row) simply is there.
        <Landing
          from="above" ms={160} delay={Math.min(entry.index, 4) * 25} play={entry.index < 6}
        >
          <Card>
            <View
              style={{
                flexDirection: "row-reverse",
                gap: space.md,
                alignItems: "center",
              }}
            >
              <View style={{ width: 64 }}>
                {p.image ? (
                  <Photo uri={p.image} label={p.name} height={64} />
                ) : (
                  <View
                    accessibilityLabel="صورة المنتج غير متاحة"
                    style={{
                      height: 64,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 12,
                      borderCurve: "continuous",
                      backgroundColor: color.brandSoft,
                    }}
                  >
                    <ShoppingBag size={26} color={color.brand} />
                  </View>
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Txt kind="heading">{p.name}</Txt>
                <PersonalPrice product={p} />
              </View>
            </View>
            {qty ? (
              <>
                <Stepper
                  label={p.name}
                  value={qty}
                  min={1}
                  max={personalLimit(p)}
                  onChange={(q) => {
                    if (!busy) change(p.id, q);
                  }}
                />
                <Button
                  small
                  variant="ghost"
                  title="إزالة من الطلب الشخصي"
                  disabled={busy}
                  onPress={() => change(p.id, 0)}
                />
              </>
            ) : (
              <Button
                small
                variant="secondary"
                title="أضيفي لطلبك الشخصي"
                disabled={busy || context!.enabled === false}
                onPress={() => change(p.id, 1)}
              />
            )}
          </Card>
        </Landing>
      );
    }
    const o = entry.order;
    return (
      <Card>
        <Txt kind="heading" selectable>طلب شخصي {o.order_no}</Txt>
        <Txt kind="small" tone="soft">
          {formatDate(o.created_at)} · {personalOrderState(o.state)}
        </Txt>
        <StatusBadge status={o.status} align="end" />
        {(o.discount ?? 0) + (o.delivery_discount ?? 0) > 0 && (
          <Row tone="success" label="وفّرتِ بعرض الإدارة" value={money((o.discount ?? 0) + (o.delivery_discount ?? 0))} />
        )}
        <Row label="إجمالي الطلب" value={money(o.total)} />
        {o.returns && (o.returns.history.length > 0 || o.state === "refunded") && (
          <>
            <Row strong label="أُعيد إلى رصيدك" value={money(o.returns.refunded)} />
            <Row label="صافي المنتجات الباقية" value={money(o.returns.net_products)} />
            <Txt kind="small" tone="soft">أجرة التوصيل المنفّذ {money(o.returns.fee_retained)} باقية للكابتن.</Txt>
            {!!o.returns.history.length && <Button small variant="ghost"
              title={returnDetails === o.id ? "إخفاء إيصالات المرتجع" : "عرض إيصالات المرتجع"}
              onPress={() => setReturnDetails(returnDetails === o.id ? undefined : o.id)} />}
            {returnDetails === o.id && o.returns.history.map(r => (
              <Landing key={r.id} from="above">
                <Row label={formatDate(r.at)} value={money(r.amount)} />
                <Txt kind="small">{r.items.map(i => `${i.name} × ${i.qty}`).join("، ")}</Txt>
                <Txt kind="small" tone="soft">{r.note}</Txt>
              </Landing>
            ))}
          </>
        )}
        <Txt kind="small">
          {o.items.map((i) => `${i.name} × ${i.qty}`).join("، ")}
        </Txt>
        {o.items.some(i => Number(i.returned_qty) > 0) && <Txt kind="small" tone="soft">
          المرتجع: {o.items.filter(i => Number(i.returned_qty) > 0).map(i => `${i.name} × ${i.returned_qty}`).join("، ")}
        </Txt>}
        <Txt kind="small" tone="soft">
          {o.customer_address}
        </Txt>
        {o.state === "held" &&
          ["new", "assigned"].includes(o.status) && (
            <Button
              small
              variant="ghost"
              title="إلغاء الطلب وفك حجز المبلغ"
              disabled={busy}
              onPress={() => { setCancel(o); clearError("cancel"); }}
            />
          )}
        {o.state === "refunded" && (
          <Txt kind="small" tone="soft">
            أُعيد ثمن المنتجات؛ أجرة التوصيل المنفذ باقية.
          </Txt>
        )}
      </Card>
    );
  }
  // The checkout has no rows: its form scrolls in a plain ScrollView that follows the window. Held as an empty FlashList's
  // header, the list kept the height it had while Android Chrome's keyboard was up after it closed, and cut the review
  // off under a blank band. Its frame on the phones is useKeyboardReveal's (the field and its button above the keyboard),
  // on the web KeyboardRoom's, as in the cart's checkout.
  const checkoutFrame = (children: React.ReactNode) => Platform.OS === "web"
    ? <KeyboardRoom reveal style={{ flex: 1 }}>{children}</KeyboardRoom>
    : <View ref={keyboardFrame} collapsable={false} style={{ flex: 1, paddingBottom: keyboardInset }}>{children}</View>;
  return (
    <View style={{ flex: 1 }}>
      {view === "checkout" ? (
        checkoutFrame(
          <ScrollView ref={keyboardList} style={{ flex: 1 }} contentContainerStyle={{ padding: space.md }} keyboardShouldPersistTaps="handled"
            scrollEventThrottle={32} onScroll={keyboardScrolled} onScrollEndDrag={keyboardScrolled} onMomentumScrollEnd={keyboardScrolled}
            onLayout={(event) => {
              keyboardSettle(event.nativeEvent.layout.height);
              // The web: the list changes height after the keyboard opened (the bottom bar steps aside a moment later):
              // the field being typed in, and its button when both fit, are placed again in the new room.
              if (Platform.OS === "web") {
                const node = (keyboardList.current as unknown as { getScrollableNode?: () => Element } | null)?.getScrollableNode?.();
                requestAnimationFrame(() => revealFocusedField(node, { smooth: !reducedMotion }));
              }
            }}>
            <KeyboardFocus.Provider value={reveal}>{header}</KeyboardFocus.Provider>
          </ScrollView>,
        )
      ) : (
    <KeyboardRoom
      reveal
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ImageWindow>{imageScroll => <FlashList onScroll={imageScroll} scrollEventThrottle={64}
        data={entries}
        keyExtractor={(entry) => (entry.kind === "product" ? "p:" + entry.product.id : "o:" + entry.order.id)}
        getItemType={(entry) => entry.kind}
        renderItem={renderEntry}
        // The rows read the cart, the busy state and the hidden amounts as well as their own entry.
        extraData={{ items, busy, hidden, returnDetails, enabled: context.enabled }}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ListEmptyComponent={empty}
        ItemSeparatorComponent={RowGap}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.md }}
        // Not a chat: a search or a change of view keeps her where the list puts her, never an anchor of its own.
        maintainVisibleContentPosition={{ disabled: true }}
      />}</ImageWindow>
    </KeyboardRoom>
      )}
      {cancel && (
        <Sheet
          title="إلغاء الطلب الشخصي"
          busy={busy}
          onClose={() => {
            if (!busy) setCancel(undefined);
          }}
          footer={
            <View style={{ gap: space.sm }}>
              {/* A cancel that failed says so here, above the buttons: behind the sheet's scrim the page's banner is
                  hidden, and a held amount must never look released. */}
              {!!error && errorAt === "cancel" && <Banner tone="danger" message={error} />}
              <Button
                title="تأكيد الإلغاء وفك الحجز"
                variant="danger"
                loading={busy}
                onPress={() =>
                  void run(async () => {
                    await personalOrders.cancel(cancel.id);
                    setCancel(undefined);
                    onChanged?.();
                    // Cancelled: a failed refresh after it is the page's, not the closed sheet's.
                    await refresh(team || undefined).catch((e) => fail((e as Error).message));
                  }, "cancel")
                }
              />
              <Button
                title="الاحتفاظ بالطلب"
                variant="ghost"
                disabled={busy}
                onPress={() => setCancel(undefined)}
              />
            </View>
          }
        >
          <Txt>
            سيُلغى الطلب {cancel.order_no} ويُفك حجز {money(cancel.total)} ليعود
            للرصيد المتاح.
          </Txt>
        </Sheet>
      )}
    </View>
  );
}

/** The space between two rows of the personal shop's list (the cards' gap in the page before it became a list). */
function RowGap() {
  return <View style={{ height: space.md }} />;
}

/** The personal shop while its draft and prices load: its own shape (the title, the balance card, the chips and the
 *  product cards), so nothing jumps when they arrive. The kit's sweep stops under reduced motion. */
function PersonalShopSkeleton() {
  return (
    <View accessible accessibilityLabel="جارٍ تحميل متجر الطلبات الشخصية" style={{ padding: space.md, gap: space.md }} testID="personal-shop-loading">
      <SkeletonBlock width="46%" height={30} style={{ alignSelf: "flex-end" }} />
      <SkeletonBlock height={112} radius={radius.lg} style={{ borderCurve: "continuous" }} />
      <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
        {[86, 72, 118].map((width) => <SkeletonBlock key={width} width={width} height={40} radius={radius.pill} />)}
      </View>
      <SkeletonList count={3} lines={2} amount={false} />
    </View>
  );
}

/** The most one order may take of a product: its own limit, and an offer's per-order limit and pieces left. */
const personalLimit = (product: PersonalProduct) => offerQtyLimit({ max_order_qty: product.max_order_qty, offer: liveOffer(product)?.offer }).max;

/** A product's price in the personal shop: on an offer, the offer's price with the regular price struck and the tag. */
function PersonalPrice({ product }: { product: PersonalProduct }) {
  const color = usePalette();
  const deal = liveOffer(product);
  if (!deal) return <Txt tone="brand">{formatMoney(product.price)}</Txt>;
  return (
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
      <OfferPrice size="compact" color={color.brand} amount={formatMoney(product.price)} drawKey={`personal:${product.id}:${deal.offer.id}`}
        regular={deal.regular == null ? undefined : formatAmount(deal.regular)} />
      <DiscountTag offer={deal.offer} size="small" />
    </View>
  );
}

/** A quoted line of the personal shop, with its offer's tag and the regular unit price struck when it has one. */
function PersonalQuoteLine({ line }: { line: PersonalQuote["items"][number] }) {
  const color = usePalette();
  const offer = readLineOffer(line.offer);
  // The paid pieces of a bundle (at her buying price, owner 7 December 2026) or the product that brings a gift (phase 5).
  const free = offer ? undefined : readFreeLineOffer(line.offer);
  const regular = (offer ?? free)?.regular_unit_price;
  return (
    <View style={{ gap: 2 }}>
      <Row label={`${line.name} × ${line.qty}`} value={formatMoney(line.unit_price * line.qty)} />
      {(offer || free) && <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
        {offer ? <OfferLineTag offer={offer} /> : free && <FreeLineTag offer={free} />}
        <OfferPrice size="compact" label="للقطعة" color={color.brand} amount={formatAmount(line.unit_price)}
          regular={regular != null && regular > line.unit_price ? formatAmount(regular) : undefined} />
      </View>}
    </View>
  );
}
