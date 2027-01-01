// Confirming her order (phase 3; A01, A02, A05, A11–A13, A15, A24): where it goes (street, door or shipping, per area),
// who receives it and on which phones, and the price the server quotes for exactly this cart, line by line with the
// delivery split out. The confirm button names the amount and sits within thumb reach above the keyboard. A price that
// changed since the quote is shown before and after and needs a new yes; an attempt keeps its key until it gives an order,
// so a second tap never makes two. When the reply is lost she asks whether the order arrived: asking sends nothing, and an
// order that never arrived is placed only when she reviews and confirms it again (LostOrder). In a preview, every word
// says the order is a test.
// From «أعد الطلب» (`reorder`), it confirms that order's lines (not the cart) with the quote the comparison showed, its
// recipient and address filled from the old order; the same request is not priced again until she changes it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronRight, MapPin, TriangleAlert } from "lucide-react-native";
import { ChangesBar } from "@naturecare/ui/src/ChangesBar";
import { KeyboardRoom } from "@naturecare/ui/src/KeyboardRoom";
import { Landing } from "@naturecare/ui/src/Landing";
import { OfferSavingsMeter } from "@naturecare/ui/src/OfferPitch";
import { OfferPrice, WasPrice } from "@naturecare/ui/src/OfferPrice";
import { PlacePicker } from "@naturecare/ui/src/PlacePicker";
import { Segmented } from "@naturecare/ui/src/Segmented";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StateGlyph, glyphDraw } from "@naturecare/ui/src/StateGlyph";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { AccountError, newKey, orderAnswer, orderView, quoteOrder, sessionUser, storedUser, submitOrder, type QuoteReply, type SubmitReply } from "../account";
import { cartCount, changeText, lineKey, orderableTotal, readCart, type Cart, type CartLine } from "../cart";
import { attemptFor, checkContact, contactPayload, deliveryOptions, differences, draftStillFits, editedSince, heldOf, leftAfter, lostOrder, orderedOf, quoteDrifts, quoteKey, quoteSaving, reasonThen, sameLines,
  serverItems, sentLines, type Attempt, type ContactErrors, type ContactForm, type LostAttempt, type QuoteAnswer, type SentAttempt, type ServerItem } from "../checkout";
import { testOrders } from "../config";
import { orderLeaves } from "../cartSync";
import { alone, answerAttempt, cartKept, cartStorageKey, forgetAttempt, load, lostAttempt, saveAttempt } from "../storage";
import { GIFT_NOTE as prefix, NOTE_LIMIT } from "../checkout";
import { Field } from "../form";
import { segments, type ViewNode } from "../identity";
import { useArea, useLinkedPlaces } from "../area";
import { arDigits, money, piecesText } from "../format";
import type { OpenStore } from "../model";
import type { AccountApi } from "../useAccount";
import type { CartApi } from "../useCart";
import { Column, IconButton, PrimaryButton, Press, T, rtlRow } from "../ui";
import { THRESHOLD_EXCLUDED, thresholdNextText } from "../threshold";
import { RETURN_POLICY } from "../orders";
import { addToCart, draftForm, type ReorderDraft } from "../reorder";
import { forgetDraft, keepPlaced, readPlaced } from "../useReorder";
import { PushConsentCard } from "../PushNotice";
import { applyAddress, incompatibleProducts, type CheckoutDelivery } from "../cartDelivery";
import { CheckoutReview, GuestCheckout } from "./CheckoutReview";

type Ok = Extract<QuoteReply, { status: "ok" }>;
type Changed = Extract<SubmitReply, { status: "changed" }>;

const emptyForm = (name = "", phone = ""): ContactForm => ({ name, phone, contactPhone: "", backupPhone: "", address: "", note: "",
  door: { street: "", building: "", floor: "", apartment: "", landmark: "" } });

const REORDER_MOVED = "بعض منتجات هذا الطلب لم تعد متاحة كما سعّرناها. أعد تسعيره لترى ما بقي منها.";
/** A reorder gave its order: its comparison says so before a second one. */
const reordered = async (from: string, order: { id: string; order_no: number | string }) => { void forgetDraft(from); await keepPlaced(from, { id: order.id, order_no: order.order_no }); };

// The kit's place picker speaks to a woman (the marketer); the store speaks to its customer as a man.
export const placeWords = {
  chooseProvince: "اختر المحافظة", chooseArea: "اختر المنطقة", search: "ابحث عن منطقة أو محافظة",
  searchIn: (name: string) => name.length > 20 ? "ابحث في مناطق هذه المحافظة" : `ابحث في مناطق ${name}`,
  noAreasBody: "أعد المحاولة لاحقاً،\nأو تواصل مع الدعم.", moreLetters: "اكتب حروفاً أكثر لعرض البقية.",
  tryAnother: "جرّب اسماً آخر.", tryAnotherOrBrowse: "جرّب اسماً آخر أو تصفّح المحافظات.",
};

export function CheckoutScreen({ store, cart, account, back, openCart, openSignIn, goToStore, openOrder, refreshStore, reorder, toCart, leave, arrived, unplaced, delivery, firstAddress }: {
  firstAddress?: React.ReactNode;
  delivery?: CheckoutDelivery;
  store: OpenStore; cart: CartApi; account: AccountApi; back: () => void; openCart: () => void; openSignIn: () => void; goToStore: (code: string) => void;
  /** «تابع طلبك»: from «استلمنا طلبك» into the order itself. */
  openOrder: (id: string) => void;
  /** Read the store again: what it sells moved under her cart. */
  refreshStore: () => void;
  /** «أعد الطلب»: the order she confirms again, and what its comparison kept (null: nothing kept on this device). */
  reorder?: { order: string; draft: ReorderDraft | null };
  /** A reorder's lines into her cart, to change them there (a line short in her area). */
  toCart?: (items: ServerItem[]) => void;
  /** «العودة إلى المتجر» once the order is in (the store, in place of this page); `back` otherwise. */
  leave?: () => void;
  /** An order that landed after she left this page, told where she is now. False: there was nowhere to tell her. */
  arrived: (sent: SentAttempt, user: string, order: { order_no: number | string }) => Promise<boolean>;
  /** One that was not placed, or whose answer was lost, after she left: said wherever she is, with the way back here. */
  unplaced: (sent: SentAttempt, title: string, message: string) => Promise<void>;
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const code = store.store.code;
  const state = account.state;
  const session = state.phase === "ready" ? state.session : null;
  const linked = session?.relation === "linked" && session.link?.status === "open";
  const fixed = reorder?.draft ?? null;
  // A repeat keeps the old order's destination until she explicitly chooses a saved address.
  const selected = delivery?.selected ?? null;
  const managed = !!delivery && (!fixed || !!selected);
  const [picked, setPicked] = useState(fixed ? { province: fixed.province, area: fixed.area } : null);
  const destinationScope = selected ?? picked;
  const { state: coverage, retry: retryPlaces } = useLinkedPlaces(code, linked && state.phase === "ready" ? state.user : null,
    JSON.stringify(["checkout", destinationScope?.province, destinationScope?.area]));
  const places = coverage.phase === "ready" ? coverage.value : null;
  const placesError = coverage.phase === "failed" || (coverage.phase === "ready" && coverage.stale) ? "تعذّر تحديث مناطق التوصيل والأجرة." : null;
  // The area she already gave in the store or the cart is not asked for twice, while the server still lists it.
  const { chosen } = useArea(code);
  const known = chosen && !!places?.provinces.find((p) => p.id === chosen.province)?.areas.some((a) => a.id === chosen.area && a.served);
  const { province, area } = managed && !selected ? { province: "", area: "" } : picked ?? (known ? chosen : { province: "", area: "" });
  const [door, setDoor] = useState(!!fixed?.door);
  const [form, setForm] = useState<ContactForm>(() => (fixed ? draftForm(fixed) : emptyForm()));
  const [errors, setErrors] = useState<ContactErrors>({});
  // The quote of one request (cart, area, delivery): a different request has none until the server answers it. A
  // reorder starts with the quote its comparison showed, for exactly the request it answered.
  const [priced, setPriced] = useState<{ key: string; reply: QuoteReply | null; error: string | null } | null>(() => (fixed
    ? { key: quoteKey(fixed.province, fixed.area, fixed.items, !!fixed.door, draftForm(fixed).door), reply: fixed.quote, error: null } : null));
  const [changedFor, setChanged] = useState<{ key: string; reply: Changed } | null>(null);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<{ tone: "danger" | "info"; text: string; again?: boolean } | null>(null);
  const [placed, setPlaced] = useState<Extract<SubmitReply, { status: "ok" }> | null>(null);
  /** Signing out is under way (the sign-out button waits and cannot be pressed twice). */
  const [leaving, setLeaving] = useState(false);
  // What her offers saved her, from the quote she confirmed, for the order-placed screen.
  const [saved, setSaved] = useState(0);
  // The sticky bar grows with a notice; the form scrolls clear of it.
  const [bar, setBar] = useState(140);
  const attempt = useRef<Attempt | null>(null);
  // An order sent whose answer never came, from this visit or an earlier one: whether it arrived is asked before anything
  // else can be ordered, so a lost answer never becomes a second order. `undefined` while it is read.
  const [sent, setSent] = useState<LostAttempt | null | undefined>(undefined);
  // The server says it holds no such order: what to order now is her choice.
  const [missing, setMissing] = useState(false);
  // Pieces she put in her cart after that order went out: they are not in it.
  const [left, setLeft] = useState(0);
  // Each fresh start asks for a fresh quote, even for the same cart and area.
  const [round, setRound] = useState(0);
  // The store that follows an order found to have arrived, when it is not this one.
  const [follower, setFollower] = useState<string | null>(null);
  const user = state.phase === "ready" ? state.user : null, told = fixed?.after;
  const lost = useCallback(async () => (user ? lostAttempt(code, user, told) : null), [user, code, told]);
  useEffect(() => {
    if (!user) return;
    let alive = true;
    void lost().then((found) => { if (alive) setSent(found); });
    return () => { alive = false; };
  }, [user, lost]);
  // Whether this page is still open: an answer that comes after she left it is not hers to miss.
  const open = useRef(true);
  // It closes when she goes back, not when the page has finished stepping aside. A Back that leads to this same address (the
  // checkout twice in the history) leaves it open.
  useEffect(() => {
    const web = Platform.OS === "web", at = () => (web ? window.location.pathname + window.location.search : ""), here = at();
    let left = false;
    const moved = () => { left ||= at() !== here; open.current = !left; };
    moved();
    if (web) window.addEventListener("popstate", moved);
    return () => { open.current = false; if (web) window.removeEventListener("popstate", moved); };
  }, []);
  // Her name and phone fill the recipient once her account is read; she may change them for someone else.
  const [prefilled, setPrefilled] = useState(false);
  if (session && !prefilled) { setPrefilled(true); setForm((f) => (f.name || f.phone ? f : { ...f, name: session.me.name, phone: session.me.phone })); }
  // Sync before rendering a price or enabling confirmation. Editing a saved address keeps its ID, so compare its fields.
  const destination = selected ? JSON.stringify([selected, delivery?.door]) : "";
  const [applied, setApplied] = useState("");
  if (destination !== applied) {
    setApplied(destination);
    setPicked(selected ? { province: selected.province, area: selected.area } : null);
    setDoor(!!selected && !!delivery?.door);
    setForm((f) => selected ? applyAddress(f, selected) : { ...f, address: "", door: emptyForm().door });
    setNotice(null);
    setChanged(null);
  }

  const provinceInfo = places?.provinces.find((p) => p.id === province);
  const areaInfo = provinceInfo?.areas.find((a) => a.id === area) ?? null;
  const shipping = areaInfo?.fulfillment === "shipping";
  const doorOn = door && !!areaInfo?.door;
  const doorReady = !doorOn || (form.door.street.trim().length >= 3 && !!form.door.building.trim() && !!form.door.floor.trim());
  const items = useMemo(() => fixed ? fixed.items : serverItems(cart.cart, cart.soldOut, false), [fixed, cart.cart, cart.soldOut]);

  const restricted = incompatibleProducts(store, items, area ?? undefined);
  const destinationValid = (!managed || (!!selected && form.address.trim().length >= 3 && (!delivery.door || doorOn))) && !restricted.length;

  // A quote for exactly this cart, area and delivery: again whenever one of them changes (not when a name is typed).
  const eligible = !placesError && linked && !!area && !!province && items.length > 0 && !!areaInfo?.served && doorReady && destinationValid;
  const request = eligible ? quoteKey(province, area, items, doorOn, form.door, round) : "";
  const current = priced && priced.key === request ? priced : null;
  const quote = current?.reply ?? null;
  const quoteError = current?.error ?? null;
  const quoting = eligible && !current;
  const changed = changedFor && changedFor.key === request ? changedFor.reply : null;
  // While a new quote is on its way, the invoice she was reading stays in place, dimmed (Summary), so her eye keeps its
  // place and the total settles when the answer lands. It is only shown: `ok` and the confirm button read `quote`.
  const shownQuote = quote ?? (quoting && priced?.reply?.status === "ok" ? priced.reply : null);
  // A price she was already given for this request (the comparison's) is not asked again on opening: a silent second price
  // could differ from the one she chose. What moved since is shown to her, before and after, when she confirms.
  const given = !!current;
  useEffect(() => {
    if (!request || given) return;
    let alive = true;
    const timer = setTimeout(() => {
      quoteOrder(code, province, area, items, deliveryOptions(doorOn, form))
        .then((reply) => { if (alive) setPriced({ key: request, reply, error: null }); })
        .catch((e) => { if (alive) setPriced({ key: request, reply: null, error: e instanceof Error ? e.message : String(e) }); });
    }, 350);
    return () => { alive = false; clearTimeout(timer); };
    // The request key stands for everything the quote reads (the door address of the form included).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  // Something in her cart left the store since it was read: read it again once for this request. The cart then sets the
  // line aside, says so, and the rest is quoted on its own.
  // The same when it is priced otherwise than she saw it: the cart then names the price or the offer that moved.
  const gone = !fixed && (quote?.status === "unavailable" || (quote?.status === "ok" && quoteDrifts(cart.cart.lines.filter((l) => !cart.soldOut.includes(lineKey(l))), quote.lines)));
  const refreshedFor = useRef("");
  useEffect(() => {
    if (!gone || refreshedFor.current === request) return;
    refreshedFor.current = request;
    refreshStore();
  }, [gone, request, refreshStore]);

  const ok: Ok | null = quote?.status === "ok" ? quote : null;
  // A line her area's stock cannot cover holds the confirm button, with the reason beside it and the way back to the cart.
  const short = ok ? ok.availability.filter((a) => a.state === "unavailable") : [];
  /** Sends one attempt, already written on the device (confirm): forgotten once its answer has reached her. */
  const send = useCallback(async (going: SentAttempt) => {
    setSending(true); setNotice(null);
    const sender = user ?? "";
    try {
      const reply = await submitOrder(going.key, going.quote, going.payload);
      let told = false;
      // She went back while it was on its way: she is told where she is.
      const tell = async () => {
        told = reply.status === "ok" ? await arrived(going, sender, reply.order) : true;
        if (reply.status !== "ok" && await storedUser() === sender) await unplaced(going, "لم نسجّل طلبك", reply.status === "changed" ? "تغيّر السعر قبل تسجيله. راجعه وأكّد من جديد." : "راجعه وأكّد من جديد.");
        return told;
      };
      if (reply.status === "ok") {
        if (going.reorder) await reordered(going.reorder, reply.order);
        // Another tab still showing this cart finds it ordered before the attempt is gone.
        else if (open.current) await alone(() => orderLeaves(cartKept(code, sender), going));
      }
      // Nowhere to tell her: it is kept, to be shown before another order.
      if (!open.current && !await tell() && reply.status === "ok") { await answerAttempt(code, sender, going.key, reply.order.id); return null; }
      await forgetAttempt(code, sender, going.key);
      if (!open.current) { if (!told) await tell(); return null; }
      setSent(null);
      return reply;
    } catch (e) {
      const refused = e instanceof AccountError && e.extra.refused === true;
      if (!open.current) {
        if (await storedUser() === sender) await unplaced(going, refused ? "لم نسجّل طلبك" : "لم يصلنا تأكيد طلبك", refused ? e.message : "تحقق منه قبل أن تطلب من جديد.");
        if (refused) await forgetAttempt(code, sender, going.key);
      } else if (refused) {
        await forgetAttempt(code, sender, going.key);
        setSent(null); attempt.current = null;
        setNotice({ tone: "danger", text: `${e.message} لم يُسجَّل الطلب.` });
      } else {
        setSent({ ...going, code });
      }
      return null;
    } finally { setSending(false); }
  }, [code, user, arrived, unplaced]);
  const orderable = useMemo(() => ({ ...cart.cart, lines: cart.cart.lines.filter((l) => !cart.soldOut.includes(lineKey(l))) }), [cart.cart, cart.soldOut]);
  const settled = async (of: LostAttempt) => {
    await forgetAttempt(of.code, user ?? "", of.key);
    attempt.current = null;
    setSent(await lost()); setMissing(false);
  };
  /** Did it arrive? Asking sends no order; `close` also shuts the attempt, before she starts another. True: nothing came. */
  const askLost = async (close: boolean) => {
    if (!sent) return false;
    setSending(true); setNotice(null);
    try {
      const reply = await orderAnswer(sent.key, close);
      if (reply.status === "placed") {
        // A reorder never came from her cart: what she ordered leaves it, as on the server, and the rest is untouched.
        const here = sent.code === code;
        // Kept over a sign-out it has no lines of its own: the order itself says what it held.
        const lines = sent.lines ?? (here ? await orderView(reply.order.id).then((v) => (v.status === "ok" ? orderedOf(cart.cart, v.order.lines) : undefined)).catch(() => undefined) : undefined);
        const kept = lines && leftAfter(cart.cart, { ...sent, lines });
        // Sent from another store, it leaves that store's cart on this device, never this one's.
        if (!here && lines) await orderLeaves(cartKept(sent.code, user ?? ""), { ...sent, lines });
        if (sent.reorder) await reordered(sent.reorder, reply.order);
        await settled(sent);
        // What she put in her cart since is told; after a reorder, only its own products are in question.
        const asked = new Set(sent.reorder ? lines?.map(lineKey) : []);
        setLeft(kept && here ? cartCount(sent.reorder ? { ...kept, lines: kept.lines.filter((l) => asked.has(lineKey(l))) } : kept) : 0);
        setFollower(here ? null : sent.seller ?? "المتجر الذي أرسلته إليه");
        setPlaced({ status: "ok", replayed: true, order: reply.order });
        if (here) void account.ordered(user ?? "", { ...sent, lines });
        return false;
      }
      if (reply.status === "gone") {
        await settled(sent);
        setNotice({ tone: "info", text: "كنا استلمنا طلبك السابق ثم أُلغي، ولم يعد قائماً. سلتك كما هي." });
        return false;
      }
      return true;
    } catch (e) {
      setNotice({ tone: "danger", text: e instanceof AccountError && e.extra.refused === true ? `${e.message} لم نرسل أي طلب.`
        : "تعذّر التحقق الآن، ولم نرسل أي طلب. أعد المحاولة حين يعود الاتصال." });
      return false;
    } finally { setSending(false); }
  };
  /** She goes on with one of the two carts: a new order, reviewed and confirmed at the price of now. */
  const startAgain = async (lines?: CartLine[]) => {
    const draft = sent?.draft;
    if (!await askLost(true) || !sent) return;
    // Her own cart takes back what it held; a reorder's lines, never hers there, join it.
    if (lines) cart.dispatch({ type: "replace", cart: sent.reorder ? addToCart(cart.cart, store, lines).cart : { ...cart.cart, lines, updated_at: Date.now() } });
    // The form she had filled in comes back to the page it was for: not to another store's, another order's «أعد الطلب», or
    // this one's for an area she chose since.
    if (draft && sent.code === code && (!fixed || (sent.reorder === fixed.order && draftStillFits(sent, { area: fixed.area, base: fixed.quote.quote.id })))) {
      if (selected) setForm(applyAddress(draft.form, selected));
      else if (managed && !fixed && !sent.reorder) {
        if (delivery?.resume?.(draft)) setForm(draft.form);
        else delivery?.choose();
      }
      else if (!managed) { setPicked({ province: draft.province, area: draft.area }); setDoor(draft.door); setForm(draft.form); }
    }
    await settled(sent);
    setRound((n) => n + 1);
    if (lines) refreshStore();
    setNotice({ tone: "info", text: "لم يُسجَّل أي طلب بعد. راجع السعر الحالي ثم أكّد." });
  };

  // A second tap while the first is on its way does nothing.
  const going = useRef(false);
  const confirm = useCallback(async () => {
    if (!ok || !eligible || going.current || short.length || changed || quoting) return;
    const found = checkContact(form, { door: doorOn, shipping });
    setErrors(found);
    if (Object.keys(found).length) { setNotice({ tone: "danger", text: "أكمل ما هو مطلوب في الحقول المعلَّمة." }); return; }
    // Nothing leaves until what this page shows is still hers and still so: other tabs share the device.
    const stop = (text?: string, again = false) => { going.current = false; setSending(false); setNotice(text ? { tone: "info", text, again } : null); };
    const payload = contactPayload(form);
    going.current = true; setSending(true);
    // Signed out, or her session ended: this page asks her to sign in. Someone else's sign-in reloads it (account.ts, followPerson).
    const now = await sessionUser() ?? await storedUser();
    if (now !== user) { stop(); if (!now) void account.reload(); return; }
    const lines = fixed && sentLines(store, fixed.items, ok.lines);
    // Checked and written as one step, so of two tabs confirming together the second finds the first one's order.
    const leaving = await alone(async (): Promise<SentAttempt | null> => {
      // One sent since this page opened is asked about first, never overwritten; what she filled in here stays.
      const other = await lost(), gave = fixed && await readPlaced(fixed.order);
      if (gave && gave.id !== fixed.after) {
        stop(`أكّدتَ إعادة هذا الطلب من قبل، وهو طلبك رقم ${arDigits(String(gave.order_no))}. لم نرسل طلباً ثانياً.`, true);
        return null;
      }
      if (other && other.key !== attempt.current?.key) { stop(); setSent({ ...other, draft: undefined }); return null; }
      // Her cart as the device holds it: another tab may have ordered it, or changed it, meanwhile.
      const raw = fixed ? null : await load(cartStorageKey(code)), stored = raw ? readCart(raw, code) : null;
      if (stored && !sameLines(stored, cart.cart)) {
        cart.dispatch({ type: "replace", cart: stored });
        stop("تغيّرت سلتك في نافذة أخرى، فلم نرسل الطلب. راجعها ثم أكّد.");
        return null;
      }
      attempt.current = attemptFor(attempt.current, `${ok.quote.id}|${JSON.stringify(payload)}`, newKey);
      const next = { ...attempt.current, quote: ok.quote.id, payload, total: ok.total, draft: { province, area, door: doorOn, form }, seller: store.store.display_name,
        ...(lines ? { lines, reorder: fixed.order, base: fixed.quote.quote.id, held: heldOf(cart.cart, lines) } : { lines: orderable.lines }) };
      await saveAttempt(code, user ?? "", next);
      return next;
    });
    if (!leaving) return;
    const reply = await send(leaving);
    going.current = false;
    if (!reply) return;
    if (reply.status === "ok") { attempt.current = null; setSaved(quoteSaving(ok)); setPlaced(reply); void account.ordered(user ?? "", leaving); return; }
    if (reply.status === "changed") { setChanged({ key: request, reply }); return; }
    attempt.current = null;
    // A reorder's lines stay as its comparison gave them: that comparison, asked again, names what cannot come now.
    if (reply.status === "unavailable" && fixed) {
      setNotice({ tone: "danger", again: true, text: `لم نسجّل الطلب. ${REORDER_MOVED}` });
      return;
    }
    // The store on this device is older than the refusal: read it again, so the cart names what changed.
    if (reply.status === "unavailable") refreshStore();
    if (reply.status === "unavailable" && reply.lines) {
      setNotice({ tone: "info", text: "لم نسجّل الطلب: تغيّر ما في سلتك. راجع الإجمالي الجديد وأكّد." });
      return;
    }
    const text = reply.status === "needs_order_profit" ? "عرض البائعة على هذه السلة يحتاج منتجات أكثر من متجرها. أضف منتجاً آخر أو عدّل الكمية."
      : reply.status === "unavailable" ? reasonThen(reply.reason ?? "بعض المنتجات لم تعد متاحة بهذه الكمية", "راجع السلة.")
      : reply.status === "intake_paused" ? "استقبال الطلبات الجديدة متوقف مؤقتاً. سلتك محفوظة، وأعد المحاولة لاحقاً."
      : reply.status === "conflict" ? "تغيّرت تفاصيل الطلب أثناء الإرسال. راجعها وأكّد من جديد."
      : "المتجر لا يستقبل طلبات الآن.";
    setNotice({ tone: "danger", text });
  }, [ok, eligible, short.length, changed, quoting, form, doorOn, shipping, account, request, send, lost, user, code, refreshStore, orderable, province, area, fixed, store, cart]);

  const page = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const reducedMotion = useReduceMotion();
  const showChange = () => {
    if (Platform.OS === "web" && managed) document.querySelector('[data-testid="checkout-changed"]')?.scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });
    else page.current?.scrollToEnd({ animated: !reducedMotion });
  };
  const place = useRef<ViewNode>(null);
  const showPlace = () => {
    if (managed) { delivery.choose(); return; }
    if (Platform.OS === "web") (place.current as unknown as HTMLElement | null)?.scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });
    else page.current?.scrollTo({ y: 0, animated: !reducedMotion });
  };
  const acceptChange = () => {
    if (!changed || !ok) return;
    setPriced({ key: request, error: null, reply: { ...ok, ...(changed.after as QuoteAnswer), status: "ok",
      quote: { ...changed.quote, issued_at: new Date().toISOString() } } });
    setChanged(null);
    setNotice({ tone: "info", text: "اعتمدنا السعر الجديد. راجع الإجمالي واضغط التأكيد." });
  };

  // What the screen shows before the form: her account, and the store it follows.
  const header = (
    <View style={[rtlRow, { gap: 8, paddingVertical: 8, alignItems: "center" }]}>
      <IconButton label="رجوع" onPress={() => { open.current = false; back(); }} testID="checkout-back"><ChevronRight size={22} color={theme.ink} /></IconButton>
      <T size={20} bold accessibilityRole="header" style={{ flex: 1 }}>{reorder ? "تأكيد الطلب بأسعار اليوم" : "تأكيد الطلب"}</T>
      {testOrders() && <View style={{ backgroundColor: theme.goldSoft, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }} testID="checkout-test">
        <T size={12} bold color={theme.goldInk}>طلب تجريبي</T>
      </View>}
    </View>
  );

  if (placed) return <Placed placed={placed} saved={saved} left={left} seller={follower ?? store.store.display_name} back={leave ?? back} follow={() => openOrder(placed.order.id)} />;

  if (Platform.OS === "web" && (state.phase === "guest" || state.phase === "off")) {
    return <GuestCheckout back={() => { open.current = false; back(); }} signIn={openSignIn}
      count={cartCount(cart.cart)} total={orderableTotal(cart.cart, cart.soldOut)}
      notice={notice && <Message tone={notice.tone} text={notice.text} />} />;
  }

  const gate = (() => {
    if (state.phase === "checking") return <T size={15} center color={theme.inkSoft}>نتحقق من حسابك…</T>;
    if (state.phase === "failed") return <Message tone="danger" text={state.message} action={{ label: "أعد المحاولة", onPress: () => void account.reload() }} />;
    if (state.phase === "guest" || state.phase === "off") return (
      <View style={{ gap: 12 }} testID="checkout-sign-in">
        {/* What she is about to order stays in sight while she signs in. */}
        {cartCount(cart.cart) > 0 && <Section title="سلتك"><Row label={piecesText(cartCount(cart.cart))} value={money(orderableTotal(cart.cart, cart.soldOut))} strong testID="checkout-guest-cart" /></Section>}
        <T size={15}>ادخل برقم موبايلك لتأكيد الطلب. تبقى سلتك كما هي، وتجدها على أي جهاز تدخل منه.</T>
        <PrimaryButton label="الدخول برقم الموبايل" onPress={openSignIn} testID="checkout-open-sign-in" />
      </View>
    );
    if (!session) return null;
    // Nothing can leave from a store her account does not follow, so an unseen order is asked about at hers.
    if (session.relation === "other" && session.link) return (
      <View style={{ gap: 12 }} testID="checkout-linked-elsewhere">
        <Message tone="info" text={`حسابك يتابع ${session.link.display_name}. لم ننقل حسابك ولا سلتك إلى هذا المتجر.`} />
        <PrimaryButton label={`اذهب إلى ${session.link.display_name}`} onPress={() => goToStore(session.link!.code)} testID="checkout-my-store" />
        <PrimaryButton tone="soft" label={`انقل حسابي إلى ${store.store.display_name}`} testID="checkout-switch"
          onPress={() => void account.switchHere().catch((e) => setNotice({ tone: "danger", text: e instanceof Error ? e.message : String(e) }))} />
        <T size={12} color={theme.inkSoft}>النقل اختيارك وحدك. سلتك في المتجر الآخر تبقى هناك.</T>
      </View>
    );
    if (sent === undefined) return <T size={15} center color={theme.inkSoft}>نتحقق من طلباتك…</T>;
    // A reorder goes on with its own lines, so there her cart is no second choice.
    if (sent) return <LostOrder sent={sent} elsewhere={sent.code !== code} cart={fixed ? sent.lines ?? [] : orderable.lines} whole={cart.cart} soldOut={cart.soldOut} missing={missing} busy={sending}
      check={() => void askLost(false).then((none) => { if (none) setMissing(true); })} again={(lines) => void startAgain(lines)} />;
    if (session.link?.status !== "open") return <Message tone="danger" text="المتجر الذي يتابعه حسابك لا يستقبل طلبات الآن. سلتك محفوظة." />;
    if (reorder && !fixed) return (
      <View style={{ gap: 12 }} testID="checkout-reorder-gone">
        <Message tone="info" text="لم نعد نجد أسعار هذا الطلب على هذا الجهاز. ارجع إليه لنسعّره لك بأسعار اليوم من جديد." />
        <PrimaryButton label="أعد تسعير الطلب" onPress={back} testID="checkout-reorder-again" />
      </View>
    );
    if (!fixed && cartCount(cart.cart) === 0) return <Message tone="info" text="السلة فارغة. أضف ما يعجبك من المتجر ثم عُد إلى هنا." />;
    return null;
  })();

  const accountInfo = session && <View style={[rtlRow, { justifyContent: "space-between", gap: 8 }]}>
    <T size={13} color={theme.inkSoft} testID="checkout-account" style={{ flex: 1 }}>
      {session.me.name} · {session.me.phone}{session.points.balance > 0
        ? ` · نقاطك ${arDigits(String(session.points.balance))}${session.points.entries.some((e) => e.test) ? " (قيمة تجريبية)" : ""}` : ""}
    </T>
    {/* Signing out first takes this browser's notifications off her account (up to a few seconds offline). */}
    <Press label={leaving ? "نخرجك من حسابك" : "الخروج من حسابي"} disabled={sending || leaving} testID="checkout-sign-out"
      onPress={() => { setLeaving(true); void account.signOut().finally(() => setLeaving(false)); }}>
      <T size={13} bold color={leaving ? theme.inkSoft : theme.brand} accessibilityLiveRegion="polite">{leaving ? "نخرج…" : "خروج"}</T>
    </Press>
  </View>;
  // The server accepts one 500-character note. Keep the gift with the very same
  // recovery payload. No second address, payment method or fulfilment promise.
  const gift = managed && Platform.OS === "web" && form.note.startsWith(prefix);
  const recipient = <>
    <Field label="الاسم" value={form.name} onChange={(name) => setForm({ ...form, name })} error={errors.name} testID="checkout-name" autoComplete="name" />
    <Field label="رقم المستلم" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} error={errors.phone} testID="checkout-phone"
      keyboardType="phone-pad" inputMode="tel" autoComplete="tel" hint="يتصل به مسؤول التوصيل." />
    <Field label="رقم للتواصل بخصوص هذا الطلب (اختياري)" value={form.contactPhone} onChange={(contactPhone) => setForm({ ...form, contactPhone })}
      error={errors.contactPhone} testID="checkout-contact" keyboardType="phone-pad" inputMode="tel" hint={session ? `رقمك ${session.me.phone} إن تركته فارغاً.` : undefined} />
    <Field label="رقم احتياطي (اختياري)" value={form.backupPhone} onChange={(backupPhone) => setForm({ ...form, backupPhone })}
      error={errors.backupPhone} testID="checkout-backup" keyboardType="phone-pad" inputMode="tel" hint="للتواصل فقط؛ لا يفتح حسابك." />
    {!managed && !shipping && <Field label="العنوان" value={form.address} onChange={(address) => setForm({ ...form, address })} error={errors.address}
      testID="checkout-address" multiline placeholder="الحي، الشارع، أقرب معلم" autoComplete="street-address" />}
    {!managed && doorOn && <View style={{ gap: 10 }} testID="checkout-door">
      <Field label="الشارع" value={form.door.street} onChange={(street) => setForm({ ...form, door: { ...form.door, street } })} error={errors.street} testID="checkout-door-street" />
      <View style={[rtlRow, { gap: 10 }]}>
        <View style={{ flex: 1 }}><Field label="البناء" value={form.door.building} onChange={(building) => setForm({ ...form, door: { ...form.door, building } })} error={errors.building} testID="checkout-door-building" /></View>
        <View style={{ flex: 1 }}><Field label="الطابق" value={form.door.floor} onChange={(floor) => setForm({ ...form, door: { ...form.door, floor } })} error={errors.floor} testID="checkout-door-floor" /></View>
      </View>
      <Field label="الشقة (اختياري)" value={form.door.apartment} onChange={(apartment) => setForm({ ...form, door: { ...form.door, apartment } })} testID="checkout-door-apartment" />
    </View>}
    <Field label={gift ? "رسالة الإهداء (اختياري)" : "ملاحظة (اختياري)"} value={gift ? form.note.slice(prefix.length) : form.note}
      maxLength={gift ? NOTE_LIMIT-prefix.length : NOTE_LIMIT}
      onChange={(note) => setForm({ ...form, note:gift ? prefix+note : note })} testID="checkout-note" />
  </>;
  const summary = <Summary quote={changed && ok ? { ...ok, ...changed.after, status: "ok" } : shownQuote} quoting={quoting} error={quoteError} needArea={!area} needDoor={doorOn && !doorReady} again={fixed ? back : undefined} />;
  const priceChange = changed && <View onLayout={showChange}><ChangedPanel changed={changed} accept={acceptChange} /></View>;
  const warnings = <>
    {/* What happened to her last tap, and what holds the button, sit by the button she is looking at. */}
    {notice && <Message tone={notice.tone} text={notice.text} action={notice.again ? { label: "أعد تسعير الطلب", onPress: back } : undefined} />}
    {/* What left her cart or came back to it, beside the total it moved. */}
    {!fixed && cart.changes.length > 0 && <View testID="checkout-cart-changes" accessibilityLiveRegion="polite"
      style={[rtlRow, { backgroundColor: theme.infoSoft, borderRadius: theme.radius.md, paddingHorizontal: 12, paddingVertical: 8, gap: 8 }]}>
      <View style={{ flex: 1, gap: 4 }}>
        {cart.changes.slice(0, 2).map((c) => <T key={c.key + c.kind} size={13} color={theme.ink}>{changeText(c, money)}</T>)}
        {cart.changes.length > 2 && <T size={12} color={theme.inkSoft}>وتغييرات أخرى تجدها في السلة.</T>}
      </View>
      <Press onPress={cart.dismissChanges} label="فهمت" style={{ minHeight: 44, justifyContent: "center" }}><T size={13} bold color={theme.info}>فهمت</T></Press>
    </View>}
    {short.length > 0 && <View testID="checkout-blocked">
      <Message tone="danger" text={`${short.map((a) => `${a.name}: لا يتوفر بالكمية كاملة في منطقتك الآن${a.short ? ` (ينقص ${piecesText(a.short)})` : ""}.`).join(" ")} عدّل الكمية لتتمكن من التأكيد.`}
        action={{ label: fixed ? "عدّلها في السلة" : "عدّل السلة", onPress: fixed && toCart ? () => toCart(fixed.items) : openCart }} />
    </View>}
    {restricted.length > 0 && <View testID="checkout-address-blocked">
      <Message tone="danger" text={restricted.join("، ") + " · راجع الكمية المتاحة لهذا العنوان."}
        action={{ label: fixed ? "عدّلها في السلة" : "عدّل السلة", onPress: fixed && toCart ? () => toCart(fixed.items) : openCart }} />
    </View>}
  </>;
  if (Platform.OS === "web" && !gate && managed) {
    return <>{firstAddress}<CheckoutReview gift={!!gift} toggleGift={on=>setForm(previous=>({...previous,
        note:on ? prefix+previous.note : previous.note.slice(prefix.length)}))} store={store} items={items} delivery={delivery} area={areaInfo} placesError={placesError} retryPlaces={retryPlaces}
      needsAddress={!destinationValid || !doorReady || !!places && !areaInfo?.served}
      back={() => { open.current = false; back(); }} edit={fixed ? back : openCart} form={form}
      invalid={!!Object.keys(errors).length} recipient={recipient} account={accountInfo} warnings={warnings}
      invoice={summary} quote={changed && ok ? { ...ok, ...changed.after } : shownQuote?.status === "ok" ? shownQuote : null}
      priceChange={priceChange} showChange={showChange} sending={sending} quoting={quoting}
      enabled={!!ok && !sending && !quoting && !short.length && !changed && eligible}
      confirm={() => { void confirm(); }} /></>;
  }

  return (
    <KeyboardRoom reveal style={{ flex: 1 }}>
      <ScrollView ref={page} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: bar + 16 }} testID="checkout">
        <Column style={{ maxWidth: 640, gap: 16 }}>
          {header}
          {accountInfo}
          {gate ?? <>
            <Section title="إلى أين يصل الطلب؟" icon={<MapPin size={18} color={theme.brand} />}>
              {delivery && <PrimaryButton label={selected ? selected.label + " · " + selected.detail + " · تغيير" : "اختيار عنوان من عناويني"}
                onPress={delivery.choose} tone="soft" testID="checkout-select-address" />}
              {placesError && <Message tone="danger" text={placesError} action={{ label: "أعد المحاولة", onPress: retryPlaces }} />}
              {!managed && (!places ? !placesError && <T size={14} color={theme.inkSoft}>نحمّل مناطق التوصيل…</T> : <>
                <View ref={place}><PlacePicker testID="checkout-place" province={province} area={area} labels={placeWords}
                  provinces={places.provinces.map((p) => ({ id: p.id, name: p.name }))}
                  areas={places.provinces.flatMap((p) => p.areas.map((a) => ({ id: a.id, name: a.name, province_id: p.id })))}
                  onChange={(p, a) => { setPicked({ province: p, area: a }); setNotice(null); }} bottomInset={insets.bottom} /></View>
                {areaInfo && !areaInfo.served && <Message tone="danger" text={`لا يصل التوصيل إلى ${areaInfo.name} الآن. اختر منطقة أخرى.`} />}
                {!placesError && areaInfo?.served && <T size={13} color={theme.inkSoft}>
                  {shipping ? `يُشحن عبر ${areaInfo.shipping_company ?? "شركة الشحن"} · أجرة ${money(areaInfo.fee)}` : `أجرة المنطقة ${money(areaInfo.fee)}`}
                </T>}
                {!placesError && areaInfo?.served && areaInfo.door && <Segmented label="طريقة التسليم" value={doorOn ? "door" : "street"} testID="checkout-mode" shape={segments}
                  onChange={(k) => setDoor(k === "door")}
                  options={[{ key: "street", label: "في الشارع" }, { key: "door", label: `إلى باب البيت +${money(places.door_fee)}` }]} />}
              </>)}
            </Section>
            <Section title="المستلم">
              {recipient}
            </Section>
            <Section title="الفاتورة">
              {/* A price that moved: the invoice is the new one, and the panel under it says what it was. */}
              {summary}
            </Section>
            {/* It arrives under the invoice, far below the button she just pressed on a phone: the page goes to it. */}
            {priceChange}
          </>}
          {gate && notice && <Message tone={notice.tone} text={notice.text} />}
        </Column>
      </ScrollView>
      {!gate && <View onLayout={(e) => setBar(e.nativeEvent.layout.height)} style={{ position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.line,
        paddingTop: 12, paddingBottom: 12 + insets.bottom }}>
        <Column style={{ maxWidth: 640, gap: 6 }}>
          {warnings}
          {ok && <T size={12} color={theme.inkSoft} center testID="checkout-validity">
            نتحقق من السعر مرة أخيرة حين تؤكد، ولا نغيّره دون موافقتك · الدفع عند الاستلام
          </T>}
          {changed ? <ChangesBar count={differences(changed.before, changed.after).length} numerals="arabic" changes={priceMoves(changed)}
              action={{ label: "راجع السعر الجديد", onPress: showChange, testID: "checkout-see-change" }} />
          : places && (!area || restricted.length > 0) ? <PrimaryButton testID="checkout-choose-area" label={area ? "تغيير العنوان" : "اختر المنطقة أولاً"} onPress={showPlace} />
          : <PrimaryButton testID="checkout-confirm" disabled={!ok || sending || quoting || short.length > 0}
            label={sending ? "نرسل طلبك…" : ok ? `${testOrders() ? "أكّد الطلب التجريبي" : "أكّد الطلب"} · ${money(ok.total)}` : "أكّد الطلب"} onPress={() => void confirm()} />}
        </Column>
      </View>}
    </KeyboardRoom>
  );
}

// The words of the order-placed screen wait one beat after the check starts drawing, the same 120ms beat the kit's strike
// line waits before it draws (OfferPrice's `withDelay(120, …)`), so the check leads.
const PLACED_BEAT = 120;

/** Her order is in. The check draws itself (the kit's StateGlyph: its ring, then its mark); a beat after it starts, the
 *  words rise into place as one group; once the check has landed, what her offers saved rolls up from zero. This happens
 *  once per order, so it may take its time; the way back is in place from the first frame. Reduced motion: the check is
 *  drawn and still, the words only fade in, and the saving shows its figure at once. */
function Placed({ placed, saved, left, seller, back, follow }: {
  placed: Extract<SubmitReply, { status: "ok" }>; saved: number; left: number; seller: string; back: () => void; follow: () => void;
}) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const reduced = useReduceMotion();
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLanded(true), glyphDraw.ring + glyphDraw.mark);
    return () => clearTimeout(timer);
  }, []);
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32 + insets.bottom }} testID="checkout-done">
      <Column style={{ maxWidth: 560, gap: 16, paddingTop: 32, alignItems: "center" }}>
        <StateGlyph meaning="done" size={64} />
        <Landing from={{ y: 8 }} ms={duration.enter} delay={reduced ? 0 : PLACED_BEAT} gentle style={{ alignSelf: "stretch", alignItems: "center", gap: 16 }}>
          <T size={22} bold center accessibilityRole="header">استلمنا طلبك</T>
          {/* Words, not a middle dot, between the two figures: in Arabic digits «·» reads as a zero (١ · ١٢٢ looks like ١٠١٢٢). */}
          <T size={16} center>رقم الطلب {arDigits(String(placed.order.order_no))}، والمجموع {money(placed.order.total)}</T>
          {saved > 0 && <OfferSavingsMeter amount={reduced || landed ? saved : 0} reserve label="وفّرت بالعروض في هذا الطلب" numerals="arabic" testID="checkout-done-saving" />}
          {/* The verb before the name, so it reads for a seller's name («سارة») and a store's («متجر سارة») alike. */}
          <T size={14} center color={theme.inkSoft} testID="checkout-done-follows">يتابع طلبك {seller}، ويتصل بك مسؤول التوصيل قبل الوصول. الدفع عند الاستلام.</T>
          {left > 0 && <T size={14} bold center testID="checkout-done-left">بقي في سلتك {piecesText(left)} خارج هذا الطلب.</T>}
          {testOrders() && <T size={13} bold center color={theme.goldInk}>هذا طلب تجريبي على بيانات المعاينة، ولن يُسلَّم.</T>}
        </Landing>
        {/* On into the order she just placed: its state, its window once the captain calls, and its receipt later. */}
        <View style={{ alignSelf: "stretch", gap: 10 }}>
          <PrimaryButton label="تابع طلبك" onPress={follow} testID="checkout-done-follow" />
          <PrimaryButton tone="soft" label="العودة إلى المتجر" onPress={back} testID="checkout-done-back" />
        </View>
        {/* Her order notifications, asked here after her order and never at a first visit: under the order's own buttons,
            which stay on screen at 320 px; it lands after the words, and gives the focus to «تابع طلبك» when it goes. */}
        <PushConsentCard delay={reduced ? 0 : PLACED_BEAT + duration.enter} focusAfter="checkout-done-follow" />
      </Column>
    </ScrollView>
  );
}

/** An order whose answer was lost. First the question, with what the order held: asking it sends nothing. When nothing
 *  arrived, she chooses what to order now: her cart as it is, or the contents of that order, which take its place. `cart`:
 *  the lines of `whole` that can be ordered; the sold-out ones are listed too, since the old contents would replace them. */
function LostOrder({ sent, elsewhere, cart, whole, soldOut, missing, busy, check, again }: {
  /** Sent from another store: its contents are not this one's to bring back. */
  elsewhere: boolean;
  sent: SentAttempt; cart: CartLine[]; whole: Cart; soldOut: string[]; missing: boolean; busy: boolean; check: () => void; again: (lines?: CartLine[]) => void;
}) {
  const { lines, edited } = lostOrder({ v: 1, code: "", lines: cart, updated_at: 0 }, sent);
  const list = (of: CartLine[], out: string[] = []) => of.map((l) => <Row key={lineKey(l)} label={arDigits(l.option ? `${l.name} (${l.option})` : l.name)}
    value={`${piecesText(l.qty)}${out.includes(lineKey(l)) ? "، نفد حالياً" : ""}`} />);
  const choose = edited && cart.length > 0;
  return (
    <View style={{ gap: 12 }} testID="checkout-sent">
      <Message tone="info" text={missing ? "لم يصل طلبك السابق إلى المتجر، ولم يُسجَّل أي طلب. لن نرسل شيئاً حتى تراجع السعر الحالي وتؤكد."
        : sent.answered ? `سجّلنا طلبك السابق بقيمة ${money(sent.total)} بعد أن غادرت صفحته. افتحه أولاً حتى لا يتكرر.`
        : `أرسلنا طلباً بقيمة ${money(sent.total)}${elsewhere && sent.seller ? ` إلى ${sent.seller}` : ""} ولم يصلنا تأكيده بسبب الاتصال. تحقق أولاً هل وصل: التحقق لا يرسل أي طلب.`} />
      {lines && <View testID="checkout-lost-lines"><Section title={missing ? "الطلب الذي لم يصل" : "ما أرسلته"}>
        {list(lines)}
        <Row label={missing ? "الإجمالي وقتها" : "الإجمالي"} value={money(sent.total)} strong />
      </Section></View>}
      {missing && edited && whole.lines.length > 0 && <View testID="checkout-lost-cart">
        <Section title={!sent.reorder && editedSince(whole, sent, soldOut) ? "سلتك الآن، بعد تعديلك" : "سلتك الآن"}>{list(whole.lines, soldOut)}</Section></View>}
      {!missing ? <PrimaryButton label={busy ? "نتحقق من طلبك…" : sent.answered ? "اعرض طلبي" : "تحقق من طلبي"} disabled={busy} onPress={check} testID="checkout-recover" />
        : <>
          {(choose || !edited || elsewhere) && <PrimaryButton label={busy ? "لحظة…" : choose ? "أكمل بسلتي الحالية" : "راجع السعر وأكّد من جديد"} disabled={busy} onPress={() => again()} testID="checkout-lost-continue" />}
          {edited && lines && !elsewhere && <PrimaryButton tone={choose ? "soft" : undefined} label={sent.reorder ? "أضف محتوى الطلب السابق إلى السلة" : "أعد محتوى الطلب السابق إلى السلة"} disabled={busy} onPress={() => again(lines)} testID="checkout-lost-restore" />}
        </>}
    </View>
  );
}

function Section({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  const theme = useUITheme();
  return (
    <View style={{ gap: 12, backgroundColor: theme.surface, borderRadius: theme.radius.lg, padding: 16, borderWidth: 1, borderColor: theme.line }}>
      <View style={[rtlRow, { gap: 8 }]}>{icon}<T size={16} bold accessibilityRole="header">{title}</T></View>
      {children}
    </View>
  );
}

function Message({ tone, text, action }: { tone: "danger" | "info"; text: string; action?: { label: string; onPress: () => void } }) {
  const theme = useUITheme();
  return (
    <View accessibilityLiveRegion="polite" testID={`checkout-message-${tone}`}
      style={{ backgroundColor: tone === "danger" ? theme.dangerSoft : theme.infoSoft, borderRadius: theme.radius.md, padding: 12, gap: 8 }}>
      <View style={[rtlRow, { gap: 8, alignItems: "flex-start" }]}>
        {tone === "danger" && <TriangleAlert size={18} color={theme.danger} />}
        <T size={14} color={tone === "danger" ? theme.danger : theme.info} style={{ flex: 1 }}>{text}</T>
      </View>
      {action && <PrimaryButton tone="soft" label={action.label} onPress={action.onPress} />}
    </View>
  );
}

/** One line of the invoice. `settle` (the total) draws its amount with the kit's OfferPrice, which settles a changed amount
 *  once; the row then speaks label and amount as one element, so the price inside stays silent. */
function Row({ label, value, strong, strike, settle, testID }: { label: string; value: string; strong?: boolean; strike?: string; settle?: boolean; testID?: string }) {
  const theme = useUITheme();
  return (
    <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]} testID={testID}
      accessible={settle} accessibilityLabel={settle ? `${label} ${value}` : undefined}>
      <T size={strong ? 16 : 14} bold={strong} style={{ flex: 1 }}>{label}</T>
      <View style={[rtlRow, { gap: 6 }]}>
        {!!strike && <WasPrice text={strike} />}
        {settle ? <OfferPrice amount={value} size="regular" emphasize accessible={false} />
          : <T size={strong ? 18 : 14} bold={strong} color={strong ? theme.brand : theme.ink}>{value}</T>}
      </View>
    </View>
  );
}

function Summary({ quote, quoting, error, needArea, needDoor, again }: {
  quote: QuoteReply | null; quoting: boolean; error: string | null; needArea: boolean; needDoor: boolean;
  /** A reorder: back to its comparison, which names what can no longer be ordered. */
  again?: () => void;
}) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  // A new quote on its way dims the invoice she is reading (1 → 0.6) and the answer lifts it back, over 180ms with
  // ease.inOut (a two-way state change), opacity only. Under reduced motion it fades over 120ms instead (gentler, not
  // none, as the toast and the product picture do): the busy state still shows.
  const [dim] = useState(() => new Animated.Value(quoting ? 0.6 : 1));
  useEffect(() => {
    const to = quoting ? 0.6 : 1;
    Animated.timing(dim, { toValue: to, duration: reduced ? duration.press : duration.feedback, easing: ease.inOut, useNativeDriver: native }).start();
  }, [quoting, reduced, dim]);
  if (needArea) return <T size={14} color={theme.inkSoft}>اختر المنطقة لنحسب الأجرة والإجمالي.</T>;
  if (needDoor) return <T size={14} color={theme.inkSoft}>أكمل عنوان باب البيت (الشارع والبناء والطابق) لنحسب الإجمالي.</T>;
  if (error) return <Message tone="danger" text={error} />;
  // The first quote waits in the invoice's own shape: three rows and the total, from the right edge (the reading start).
  if (!quote) return quoting ? (
    <SkeletonRegion label="نحسب السعر" style={{ gap: 10, alignItems: "flex-end" }} testID="checkout-summary-loading">
      <SkeletonBlock height={14} width="100%" />
      <SkeletonBlock height={14} width="80%" />
      <SkeletonBlock height={14} width="60%" />
      <SkeletonBlock height={18} width="40%" />
    </SkeletonRegion>
  ) : <T size={14} color={theme.inkSoft}>…</T>;
  if (quote.status === "needs_order_profit") return <Message tone="danger" text="عرض البائعة على هذه السلة يحتاج منتجات أكثر من متجرها. أضف منتجاً آخر أو عدّل الكمية." />;
  if (quote.status === "unavailable" && again) return <Message tone="danger" text={REORDER_MOVED} action={{ label: "أعد تسعير الطلب", onPress: again }} />;
  if (quote.status === "unavailable") return <Message tone="danger" text="بعض ما في السلة لم يعد في المتجر. ارجع إلى السلة لتراه." />;
  if (quote.status !== "ok") return <Message tone="danger" text="المتجر لا يستقبل طلبات الآن." />;
  const d = quote.delivery;
  const short = quote.availability.filter((a) => a.state !== "immediate");
  return (
    <Animated.View style={{ gap: 10, opacity: dim }} accessibilityState={{ busy: quoting }} aria-busy={quoting} testID="checkout-summary">
      {quote.lines.map((l, i) => (
        <View key={`${l.product_id}-${i}`} style={{ gap: 2 }}>
          <Row label={`${l.name} × ${l.qty}`} value={l.free ? "مجاناً" : money(l.line_total)}
            strike={l.regular_unit_price && l.regular_unit_price > l.unit_price ? money(l.regular_unit_price * l.qty) : undefined} />
          {!!l.offer?.title && <T size={12} color={theme.success}>{l.free ? `هدية من ${l.offer.title}` : l.offer.title}{l.company_offer?.title ? ` + ${l.company_offer.title}` : ""}</T>}
        </View>
      ))}
      <View style={{ height: 1, backgroundColor: theme.line }} />
      <Row label="المنتجات" value={money(quote.items_total)} testID="checkout-items-total" />
      <Row label={d.fulfillment === "shipping" ? "أجرة الشحن" : "أجرة المنطقة"} value={money(d.area_fee + d.officer_fee)} testID="checkout-area-fee" />
      {d.door_fee > 0 && <Row label="التوصيل إلى باب البيت" value={money(d.door_fee)} testID="checkout-door-fee" />}
      {d.collection_fee > 0 && <Row label="رسم التحصيل" value={money(d.collection_fee)} />}
      {d.discount > 0 && <Row label={quote.delivery_offer?.title ?? (quote.offer?.delivery_discount ? quote.offer.title : "خصم التوصيل")}
        value={`− ${money(d.discount)}`} testID="checkout-delivery-discount" />}
      {quote.discount > 0 && <Row label={quote.offer?.title ?? "الخصم"} value={`− ${money(quote.discount)}`} testID="checkout-discount" />}
      <Row label="الإجمالي" value={money(quote.total)} strong settle testID="checkout-total" />
      <OfferSavingsMeter amount={quoteSaving(quote)} label="وفّرت بالعروض" numerals="arabic" testID="checkout-saving" />
      {/* The return policy before she buys, in one plain line under the total (owner's decision, 22 December 2026). */}
      <T size={12} color={theme.inkSoft} testID="checkout-return-policy">{RETURN_POLICY}</T>
      {!!quote.offer_next?.missing && <T size={12} color={theme.inkSoft} testID="checkout-threshold-next">
        {thresholdNextText({ threshold: quote.offer_next, missing: quote.offer_next.missing })} {THRESHOLD_EXCLUDED}
      </T>}
      {short.map((a) => <T key={a.product_id} size={12} color={theme.danger}>
        {a.name}: {a.state === "unavailable" ? `لا يتوفر بالكمية كاملة في منطقتك الآن${a.short ? ` (ينقص ${piecesText(a.short)})` : ""}.` : "يُجلب من المستودع الرئيسي، فيتأخر قليلاً."}
      </T>)}
    </Animated.View>
  );
}

/** What moved since her quote, as the bar lists it: hers to read, not to take back. */
const priceMoves = (changed: Changed) => differences(changed.before, changed.after).map((d, i) => ({ key: `${i}`, label: d.label, before: d.before == null ? "—" : money(d.before), after: d.after == null ? "أُزيل" : money(d.after) }));

function ChangedPanel({ changed, accept }: { changed: Changed; accept: () => void }) {
  const theme = useUITheme();
  const rows = differences(changed.before, changed.after);
  return (
    <View style={{ gap: 10, backgroundColor: theme.goldSoft, borderRadius: theme.radius.lg, padding: 16 }} testID="checkout-changed" accessibilityLiveRegion="polite">
      <T size={16} bold color={theme.goldInk}>تغيّر السعر منذ عرضناه عليك</T>
      <T size={13} color={theme.goldInk}>لم نسجّل الطلب. هذا ما تغيّر، ويلزم موافقتك قبل التأكيد:</T>
      {rows.map((r) => <View key={r.label} style={[rtlRow, { justifyContent: "space-between", gap: 8 }]}>
        <T size={14} style={{ flex: 1 }}>{r.label}</T>
        <T size={14} color={theme.inkSoft}>{r.before == null ? "—" : money(r.before)} ← {r.after == null ? "أُزيل" : money(r.after)}</T>
      </View>)}
      <PrimaryButton label={`أوافق على السعر الجديد · ${money(changed.after.total)}`} onPress={accept} testID="checkout-accept-change" />
    </View>
  );
}

