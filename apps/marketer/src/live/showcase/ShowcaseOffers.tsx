import { usePriceRules, usePriceCheck } from "../storefront/PriceAdvice";
import { assess } from "../storefront/priceGuidance";
// «عروضي» in «معرض الزبائن» (docs/customer-app-plan.ar.md §5.2.1, decisions ق16–ق20): her own offers (a discount, 1+1 to
// 3+1, or another product as a gift) and NatureCare's offers in her showcase. One sheet with two faces: the list (her
// offers with what each one does now, NatureCare's with a switch to hide each one unless the administration shows it
// everywhere) and the editor (kind, product, value, end, then a live preview of what the offer leaves her). Every change
// saves the draft; nothing reaches a customer before «نشر», and only an offer that holds then is published.
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeInDown, ReduceMotion } from "react-native-reanimated";
import { BadgePercent, CalendarClock, Gift, Lock, Plus } from "lucide-react-native";
import { MeaningBadge, useReduceMotion } from "@naturecare/ui";
import {
  OFFER_NOTES, SHOWCASE_LIMITS, budgetProblem, freePieceNeed, giftBudget, giftChoices, hiddenOffersOf, newOfferId, offerLine, offerStatus, offerTitle,
  offersOf, previewOffer, profitProblem, removeOffer, saveOffer, toggleCompanyOffer, visibleInDraft,
  type ShowcaseCompanyOffer, type ShowcaseDraft, type ShowcaseLine, type ShowcaseOffer, type ShowcaseOfferCheck, type ShowcaseOfferKind,
} from "@naturecare/ui/src/showcase";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { FlexSwitch } from "../../design/FlexSwitch";
import { formatDay, formatMoney } from "../../design/format";
import { EASE_OUT } from "../../design/motion";
import { continuous, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { Sheet, rtlRow } from "../storefront/controls";
import { LeavePrompt } from "../storefront/DraftSheet";
import { latinDigits } from "../supervisor/register";

const day = 86400000;
const problemText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
// Each face of the sheet (the list, the editor) and a chosen product's card rise 6pt as they fade in (200ms, ease-out),
// the shape of the product page's «عرض السلة»; with reduced motion they only fade.
const appear = FadeInDown.duration(200).easing(EASE_OUT).withInitialValues({ opacity: 0, transform: [{ translateY: 6 }] }).reduceMotion(ReduceMotion.System);
const appearQuiet = FadeIn.duration(200).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
/** The kinds she chooses from, with the free pieces as she says them («1+1»). */
const KINDS: { key: string; label: string; kind: ShowcaseOfferKind; buy?: number }[] = [
  { key: "discount", label: "خصم", kind: "discount" },
  { key: "b1", label: "1+1", kind: "bundle", buy: 1 },
  { key: "b2", label: "2+1", kind: "bundle", buy: 2 },
  { key: "b3", label: "3+1", kind: "bundle", buy: 3 },
  { key: "gift", label: "هدية", kind: "gift" },
];
/** Ends she picks with one tap; the server allows ninety days at most. */
const ENDS: { key: string; label: string; days: number | null }[] = [
  { key: "none", label: "بلا نهاية", days: null }, { key: "7", label: "أسبوع", days: 7 }, { key: "14", label: "أسبوعان", days: 14 },
  { key: "30", label: "شهر", days: 30 }, { key: "90", label: "3 أشهر", days: SHOWCASE_LIMITS.offerDays },
];
const kindKey = (offer: ShowcaseOffer) => (offer.kind === "bundle" ? "b" + (offer.buy_qty ?? 1) : offer.kind);

export function OffersSheet({ draft, lines, checks, company, name, hideAmounts, onClose, commit, refused, saveProfit, offline }: {
  draft: ShowcaseDraft; lines: ShowcaseLine[]; checks: ShowcaseOfferCheck[]; company: ShowcaseCompanyOffer[];
  name: (id: string) => string; hideAmounts: boolean; onClose: () => void;
  commit: (draft: ShowcaseDraft) => void; refused: (title: string, message: string) => void;
  /** Saves her profit on a product (as the product sheet does) and refreshes her lines. */
  saveProfit?: (id: string, amount: number) => Promise<void>; offline?: boolean;
}) {
  const [editing, setEditing] = useState<ShowcaseOffer | "new" | null>(null);
  if (editing) {
    return <OfferEditor draft={draft} lines={lines} name={name} hideAmounts={hideAmounts} offer={editing === "new" ? null : editing}
      saveProfit={saveProfit} offline={offline}
      onClose={onClose} back={() => setEditing(null)}
      save={(offer) => {
        const result = saveOffer(draft, offer);
        if (result.refused) { refused("لم يُحفظ العرض", result.refused); return; }
        commit(result.draft); setEditing(null);
      }}
      remove={(id) => { commit(removeOffer(draft, id)); setEditing(null); }} />;
  }
  return <OffersList draft={draft} checks={checks} company={company} name={name} hideAmounts={hideAmounts} onClose={onClose}
    open={setEditing} toggle={(offer) => {
      const result = toggleCompanyOffer(draft, offer);
      if (result.refused) refused("عرض للجميع", result.refused); else commit(result.draft);
    }} />;
}

function OffersList({ draft, checks, company, name, hideAmounts, onClose, open, toggle }: {
  draft: ShowcaseDraft; checks: ShowcaseOfferCheck[]; company: ShowcaseCompanyOffer[]; name: (id: string) => string; hideAmounts: boolean;
  onClose: () => void; open: (offer: ShowcaseOffer | "new") => void; toggle: (offer: ShowcaseCompanyOffer) => void;
}) {
  const styles = useStyles();
  const colors = usePalette();
  const reduced = useReduceMotion();
  const offers = offersOf(draft);
  const hidden = new Set(hiddenOffersOf(draft));
  const full = offers.length >= SHOWCASE_LIMITS.offers;
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  return (
    <Sheet title="عروضي" onClose={onClose} expanded
      footer={<Button title="عرض جديد" icon={Plus} disabled={full} onPress={() => open("new")} testID="showcase-offer-new"
        hint={full ? `${SHOWCASE_LIMITS.offers} عرضاً على الأكثر. احذفي واحداً أولاً.` : undefined} />}>
      <Animated.View entering={reduced ? appearQuiet : appear} style={{ gap: space.md }}>
        <Txt kind="small" tone="soft">عروضكِ من ربحكِ وحده: لا ينزل سعر الزبون تحت سعركِ أبداً. يظهر العرض لزبائنكِ بعد النشر، وما لا يصحّ منه يبقى في المسودة.</Txt>
        <Txt kind="heading" accessibilityRole="header">{`عروضي · ${offers.length}/${SHOWCASE_LIMITS.offers}`}</Txt>
        {!offers.length && (
          <View style={[styles.card, { alignItems: "center", gap: space.xs }]}>
            <BadgePercent size={26} color={colors.brand} />
            <Txt kind="body" style={{ fontWeight: "700" }}>لا عروض منكِ بعد</Txt>
            <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>خصم أو 1+1 أو هدية على منتج تختارينه، وترين ما يبقى لكِ قبل الحفظ.</Txt>
          </View>
        )}
        {offers.map((offer) => {
          const check = checks.find((c) => c.id === offer.id);
          const badge = offerStatus(check?.status ?? "ok");
          const left = check?.profit_after;
          return (
            <Pressable key={offer.id} onPress={() => open(offer)} accessibilityRole="button" testID={`showcase-offer-${offer.id}`}
              accessibilityLabel={`${offerTitle(offer, name, formatMoney)} على ${name(offer.product_id)}، ${badge.label}`}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
              <View style={[rtlRow, styles.row]}>
                {offer.kind === "gift" ? <Gift size={18} color={colors.brand} /> : <BadgePercent size={18} color={colors.brand} />}
                <Txt kind="body" numberOfLines={1} style={[styles.flex, { fontWeight: "700" }]}>{`${offerTitle(offer, name, money)} · ${name(offer.product_id)}`}</Txt>
                <MeaningBadge label={badge.label} meaning={badge.meaning} />
              </View>
              {offer.kind !== "discount" && <Txt kind="small" tone="soft">{offerLine(offer, name)}</Txt>}
              {check?.status !== "ok" && <Txt kind="small" tone={badge.meaning === "problem" ? "danger" : "soft"}>{badge.hint}</Txt>}
              {left != null && !hideAmounts && check?.status !== "not_visible" && (
                <Txt kind="small" tone={left < 0 ? "warning" : "success"}>
                  {left < 0 ? `أكثر من ربحكِ بـ ${formatMoney(-left)}` : `يبقى لكِ ${formatMoney(left)}${offer.kind === "discount" ? " في القطعة" : " في العرض"}`}
                </Txt>
              )}
              {!!offer.ends_at && <View style={[rtlRow, styles.row]}>
                <CalendarClock size={14} color={colors.inkSoft} />
                <Txt kind="small" tone="soft">{`ينتهي ${formatDay(offer.ends_at)}`}</Txt>
              </View>}
            </Pressable>
          );
        })}

        <Txt kind="heading" accessibilityRole="header" style={{ marginTop: space.md }}>عروض NatureCare</Txt>
        <Txt kind="small" tone="soft">تظهر في معرضكِ تلقائياً. إخفاء عرض يخفي شارته وشريطه عن زبائنكِ، ولا يغيّر سعراً.</Txt>
        {!company.length && <Txt kind="small" tone="soft">لا عروض من NatureCare على منتجاتكِ الآن.</Txt>}
        {company.map((offer) => {
          const off = !offer.everywhere && hidden.has(offer.id);
          return (
            <View key={offer.id} style={[styles.card, rtlRow, styles.row]} testID={`showcase-company-offer-${offer.id}`}>
              <View style={styles.flex}>
                <Txt kind="body" numberOfLines={2} style={{ fontWeight: "700" }}>{offer.title}</Txt>
                <Txt kind="small" tone="soft">{offer.product_ids.length === 1 ? name(offer.product_ids[0]) : `${offer.product_ids.length} منتجات`}</Txt>
                {off && <Txt kind="small" tone="warning">مخفي عن زبائنكِ</Txt>}
              </View>
              {offer.everywhere ? (
                <View style={[rtlRow, styles.row]} accessible accessibilityLabel="يظهر عند الجميع بقرار الإدارة">
                  <Lock size={14} color={colors.inkSoft} />
                  <Txt kind="small" tone="soft">عند الجميع</Txt>
                </View>
              ) : (
                <FlexSwitch value={!off} onValueChange={() => toggle(offer)} accessibilityLabel={`إظهار ${offer.title} لزبائنكِ`}
                  testID={`showcase-company-offer-toggle-${offer.id}`} />
              )}
            </View>
          );
        })}
        <View style={[styles.card, { gap: space.xs }]}>
          <Txt kind="small" tone="soft">{OFFER_NOTES.threshold}</Txt>
          <Txt kind="small" tone="soft">{OFFER_NOTES.points}</Txt>
        </View>
      </Animated.View>
    </Sheet>
  );
}

function OfferEditor({ draft, lines, name, hideAmounts, offer, onClose, back, save, remove, saveProfit, offline }: {
  draft: ShowcaseDraft; lines: ShowcaseLine[]; name: (id: string) => string; hideAmounts: boolean; offer: ShowcaseOffer | null;
  onClose: () => void; back: () => void; save: (offer: ShowcaseOffer) => void; remove: (id: string) => void;
  saveProfit?: (id: string, amount: number) => Promise<void>; offline?: boolean;
}) {
  const styles = useStyles();
  const reduced = useReduceMotion();
  const [kind, setKind] = useState(offer ? kindKey(offer) : "discount");
  const [product, setProduct] = useState(offer?.product_id ?? "");
  const [type, setType] = useState<"percent" | "amount">(offer?.discount_type ?? "percent");
  const [value, setValue] = useState(offer?.discount_value != null ? String(offer.discount_value) : "");
  const [gift, setGift] = useState(offer?.gift_product_id ?? "");
  const [giftBuy, setGiftBuy] = useState(offer?.kind === "gift" ? offer.buy_qty ?? 1 : 1);
  const [end, setEnd] = useState(offer ? (offer.ends_at ? "keep" : "none") : "30");
  const [leaving, setLeaving] = useState(false);
  // The end she picks counts from when she opened the editor, so the offer stays the same across renders.
  const [openedAt] = useState(() => Date.now());
  // Deleting asks once in the footer: an offer she built is not lost to one stray tap.
  const [deleting, setDeleting] = useState(false);
  const chosen = KINDS.find((k) => k.key === kind)!;
  // One already carrying another offer of hers cannot take a second.
  const taken = useMemo(() => new Set(offersOf(draft).filter((o) => o.id !== offer?.id).map((o) => o.product_id)), [draft, offer]);
  const byId = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const amount = Number(value);
  const endsAt = end === "keep" ? offer?.ends_at ?? null : ENDS.find((e) => e.key === end)?.days == null ? null
    : new Date(openedAt + (ENDS.find((e) => e.key === end)!.days as number) * day).toISOString();
  const built: ShowcaseOffer | null = !product ? null : chosen.kind === "discount"
    ? { id: offer?.id ?? newOfferId(offersOf(draft).map((o) => o.id)), kind: "discount", product_id: product, ends_at: endsAt, discount_type: type, discount_value: amount }
    : { id: offer?.id ?? newOfferId(offersOf(draft).map((o) => o.id)), kind: chosen.kind, product_id: product, ends_at: endsAt,
        buy_qty: chosen.kind === "gift" ? giftBuy : chosen.buy, ...(chosen.kind === "gift" ? { gift_product_id: gift } : {}) };
  const valueProblem = chosen.kind !== "discount" || !value ? "" : type === "percent"
    ? (!Number.isInteger(amount) || amount < 1 || amount > SHOWCASE_LIMITS.percent ? "نسبة الخصم بين 1 و90" : "")
    : amount <= 0 ? "مبلغ الخصم أكبر من صفر" : "";
  const missing = !product ? "اختاري المنتج" : chosen.kind === "discount" && !value ? "اكتبي قيمة الخصم"
    : chosen.kind === "gift" && !gift ? "اختاري الهدية" : valueProblem;
  const preview = built && !missing ? previewOffer(built, byId.get(product), gift ? byId.get(gift) : undefined) : null;
  const deep = preview?.status === "too_deep";
  // A gift dearer than her profit on the paid pieces is never offered (the owner, 17 December 2026).
  const overProfit = preview?.status === "gift_over_profit" || preview?.status === "free_over_profit";
  const blocked = deep || overProfit;
  const dirty = !offer || JSON.stringify({ ...built, id: offer.id }) !== JSON.stringify(offer);
  const money = (n: number) => (hideAmounts ? "••••" : formatMoney(n));

  return (
    <Sheet title={offer ? "تعديل العرض" : "عرض جديد"} onClose={onClose} expanded
      holdClose={(via) => {
        if (via === "back" && !dirty) { back(); return true; }
        if (!dirty) return false;
        setLeaving(true); return true;
      }}
      footer={deleting ? (
          <View style={{ gap: space.sm }} accessibilityLiveRegion="polite">
            <Txt kind="body" style={{ fontWeight: "700" }}>حذف هذا العرض من المسودة؟</Txt>
            <Txt kind="small" tone="soft">يبقى عند زبائنكِ كما نُشر حتى تنشري من جديد.</Txt>
            <View style={[rtlRow, { gap: space.sm }]}>
              <Button small variant="ghost" title="تراجع" onPress={() => setDeleting(false)} style={styles.flex} testID="showcase-offer-delete-cancel" />
              <Button small variant="danger" title="حذف" onPress={() => offer && remove(offer.id)} style={styles.flex} testID="showcase-offer-delete-confirm" />
            </View>
          </View>)
        : leaving ? <LeavePrompt busy={false} count={1} applyTitle="حفظ العرض" question="حفظ العرض قبل الخروج؟"
          apply={() => { if (built && !missing && !blocked) save(built); else setLeaving(false); }} stay={() => setLeaving(false)} />
        : <View style={{ gap: space.sm }}>
          <Button title="حفظ العرض" disabled={!!missing || blocked || !dirty} onPress={() => built && save(built)} testID="showcase-offer-save"
            hint={missing || (deep ? "الخصم أعمق من ربحكِ" : overProfit ? (chosen.kind === "gift" ? "الهدية أغلى من ربحكِ على القطع المدفوعة"
              : "القطعة المجانية أغلى من ربحكِ على القطع المدفوعة") : undefined)} />
          <View style={[rtlRow, { gap: space.sm }]}>
            <Button small variant="ghost" title="رجوع إلى عروضي" onPress={back} style={styles.flex} testID="showcase-offer-back" />
            {offer && <Button small variant="danger" title="حذف العرض" onPress={() => setDeleting(true)} style={styles.flex} testID="showcase-offer-delete" />}
          </View>
        </View>}>
      <Animated.View entering={reduced ? appearQuiet : appear} style={{ gap: space.md }}>
        <Group label="نوع العرض">
          {KINDS.map((k) => <Chip key={k.key} radio title={k.label} active={kind === k.key} onPress={() => setKind(k.key)} testID={`showcase-offer-kind-${k.key}`} />)}
        </Group>

        <ProductPicker label={chosen.kind === "gift" ? "المنتج المدفوع" : "المنتج"} lines={lines} name={name} chosen={product} skip={taken} testID="showcase-offer-product"
          pick={(id) => { setProduct(id); if (gift === id) setGift(""); }} />

        {chosen.kind === "discount" && <>
          <Group label="الخصم">
            <Chip radio title="نسبة %" active={type === "percent"} onPress={() => setType("percent")} testID="showcase-offer-percent" />
            <Chip radio title="مبلغ" active={type === "amount"} onPress={() => setType("amount")} testID="showcase-offer-amount" />
          </Group>
          <Field label={type === "percent" ? "نسبة الخصم" : "مبلغ الخصم"} ltr keyboardType="number-pad" value={value} maxLength={type === "percent" ? 2 : 9}
            suffix={type === "percent" ? "%" : "ل.س"} error={valueProblem || undefined} testID="showcase-offer-value"
            onChangeText={(t) => setValue(latinDigits(t).replace(/[^0-9]/g, ""))} />
        </>}

        {chosen.kind === "bundle" && product && byId.get(product) && (
          <PaidProfit line={byId.get(product)!} name={name} money={money} saveProfit={saveProfit} offline={offline}>
            <FreePieceNeed line={byId.get(product)!} buy={chosen.buy ?? 1} money={money} />
          </PaidProfit>
        )}
        {chosen.kind === "gift" && (product && byId.get(product) ? (
          <GiftBudget line={byId.get(product)!} lines={lines} name={name} money={money} buy={giftBuy} setBuy={setGiftBuy}
            gift={gift} setGift={setGift} saveProfit={saveProfit} offline={offline} />
        ) : <Txt kind="small" tone="soft">اختاري المنتج المدفوع أولاً، لنعرف ميزانية الهدية من ربحكِ عليه.</Txt>)}

        {preview && <Preview check={preview} offer={built!} name={name} money={money} />}
        <Group label="ينتهي">
          {offer?.ends_at && <Chip radio title={`كما هو · ${formatDay(offer.ends_at)}`} active={end === "keep"} onPress={() => setEnd("keep")} />}
          {ENDS.map((e) => <Chip key={e.key} radio title={e.label} active={end === e.key} onPress={() => setEnd(e.key)} testID={`showcase-offer-end-${e.key}`} />)}
        </Group>

        {chosen.kind !== "discount" && <Banner tone="info" message={OFFER_NOTES.free} />}
        <Txt kind="small" tone="soft">{OFFER_NOTES.threshold}</Txt>
      </Animated.View>
    </Sheet>
  );
}

/**
 * Her profit on the paid product, changed right in the offer (the owner, 17 December 2026): a free piece or a gift comes
 * out of it, so she sees it and raises it here, within her ceiling, without leaving the offer.
 */
function PaidProfit({ line, name, money, saveProfit, offline, saved: onSaved, children }: {
  line: ShowcaseLine; name: (id: string) => string; money: (n: number) => string;
  saveProfit?: (id: string, amount: number) => Promise<void>; offline?: boolean; saved?: () => void; children?: React.ReactNode;
}) {
  const styles = useStyles();
  const saved = line.profit != null ? String(line.profit) : "";
  const [profit, setProfit] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  // Her saved profit changed (here, or the product changed): the field starts from it again.
  const [savedOf, setSavedOf] = useState(`${line.id}:${saved}`);
  if (savedOf !== `${line.id}:${saved}`) { setSavedOf(`${line.id}:${saved}`); setProfit(saved); setFailed(""); }
  const options = line.skus.length > 1;
  const profitError = profit === saved ? "" : profitProblem(profit, line);
  const changed = profit !== saved;
  const rules = usePriceRules();
  const hidden = money(line.price) === "••••";
  const check = usePriceCheck([line.id, line.price, profit, offline].join("|"), hidden);
  const info = changed && !profitError ? assess(rules, line, Number(profit)) : null;
  const keep = async () => {
    if (!saveProfit || profitError || !changed) return;
    setBusy(true); setFailed("");
    try { await saveProfit(line.id, Number(profit)); onSaved?.(); }
    catch (error) { setFailed(problemText(error, "تعذّر حفظ الربح. أعيدي المحاولة.")); }
    finally { setBusy(false); }
  };
  return (
    <View style={[styles.card, { gap: space.sm }]} testID="showcase-gift-paid">
      {options ? <Txt kind="small" tone="soft">ربحكِ يختلف بين خيارات هذا المنتج؛ عدّليه من بطاقة المنتج.</Txt> : <>
        <Field label={`ربحكِ في القطعة من ${name(line.id)}`} ltr keyboardType="number-pad" value={profit} suffix="ل.س" maxLength={9}
          error={profitError || failed || undefined} hint={rules.open.has(line.id) ? "ربح مفتوح" : `أقصى ربح لكِ عليه ${money(line.max_profit)}`} testID="showcase-gift-profit"
          onChangeText={(t) => setProfit(latinDigits(t).replace(/[^0-9]/g, ""))} />
        {check.modal}
        {!hidden && info && info.grade !== "normal" && <Txt tone="warning">إضافة مرتفعة {info.rate}٪ · المقترح {money(info.proposed)}</Txt>}
        {changed && saveProfit && <Button small title="حفظ الربح" onPress={() => check.check([info], () => void keep())} loading={busy}
          disabled={!!profitError || offline} hint={offline ? "يلزم اتصال لحفظ الربح" : "يسري لزبائنكِ بعد النشر"} testID="showcase-gift-profit-save" />}
      </>}
      {children}
    </View>
  );
}

/** 1+1 to 3+1 within her profit: what the free piece costs her, the least profit per paid piece that covers it. */
function FreePieceNeed({ line, buy, money }: { line: ShowcaseLine; buy: number; money: (n: number) => string }) {
  const { need, possible } = freePieceNeed(line, buy);
  const pieces = buy === 1 ? "القطعة المدفوعة" : buy === 2 ? "القطعتين المدفوعتين" : `${buy} قطع مدفوعة`;
  return possible
    ? <Txt kind="small" tone="soft" testID="showcase-free-need">{`القطعة المجانية بسعر الشركة ${money(line.price)}، ويُخصم ثمنها من ربحكِ على ${pieces}. يلزم ربح ${money(need)} على الأقل في القطعة.`}</Txt>
    : <Txt kind="small" tone="danger" testID="showcase-free-need">{`لا يصلح هذا العرض على هذا المنتج: القطعة المجانية بسعر الشركة ${money(line.price)} تحتاج ربحاً ${money(need)} في القطعة، وأقصى ربحكِ عليه ${money(line.max_profit)}. اختاري هدية أرخص أو خصماً.`}</Txt>;
}

/**
 * The gift, within her profit (the owner, 17 December 2026). The paid product and her profit on it, which she may change
 * here without leaving the offer; then how many pieces the gift comes with, the budget she gives it out of her profit on
 * those pieces (at most all of it), and only the gifts whose company price fits that budget, dearest first.
 */
function GiftBudget({ line, lines, name, money, buy, setBuy, gift, setGift, saveProfit, offline }: {
  line: ShowcaseLine; lines: ShowcaseLine[]; name: (id: string) => string; money: (n: number) => string;
  buy: number; setBuy: (n: number) => void; gift: string; setGift: (id: string) => void;
  saveProfit?: (id: string, amount: number) => Promise<void>; offline?: boolean;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const max = giftBudget(line, buy);
  const budget = typed ?? (max != null ? String(max) : "");
  const budgetError = max == null ? "" : budgetProblem(budget, max);
  const choices = max == null || budgetError ? [] : giftChoices(lines, line.id, Number(budget));
  const pieces = buy === 1 ? "قطعة" : buy === 2 ? "قطعتين" : `${buy} قطع`;
  return <>
    <PaidProfit line={line} name={name} money={money} saveProfit={saveProfit} offline={offline} saved={() => setTyped(null)} />
    <Group label="مع كل">
      {[1, 2, 3].map((n) => <Chip key={n} radio title={n === 1 ? "قطعة" : n === 2 ? "قطعتين" : "3 قطع"} active={buy === n}
        onPress={() => { setBuy(n); setTyped(null); }} testID={`showcase-gift-buy-${n}`} />)}
    </Group>
    {max == null ? <Txt kind="small" tone="warning">أضيفي ربحاً على هذا المنتج أولاً؛ ثمن الهدية يُخصم من ربحكِ عليه.</Txt> : <>
      <Field label="ميزانية الهدية من ربحكِ" ltr keyboardType="number-pad" value={budget} suffix="ل.س" maxLength={9}
        error={budgetError || undefined} testID="showcase-gift-budget"
        hint={`ثمن الهدية بسعر الشركة يُخصم من ربحكِ. ربحكِ على ${pieces}: ${money(max)}، فلا تتجاوزه الهدية.`}
        onChangeText={(t) => setTyped(latinDigits(t).replace(/[^0-9]/g, ""))} />
      <ProductPicker label="الهدية" lines={choices} name={name} chosen={gift} skip={new Set()} keepOrder
        detail={(l) => money(l.price)} testID="showcase-offer-gift" pick={setGift}
        empty="لا هدية ضمن هذه الميزانية. ارفعي ربحكِ أو اجعلي الهدية مع قطع أكثر." />
    </>}
  </>;
}

/** A labelled set of choices: the label is what a screen reader announces for the group. */
function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles();
  return <>
    <Txt kind="small" tone="soft">{label}</Txt>
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[rtlRow, styles.wrap]}>{children}</View>
  </>;
}

/**
 * A product from her catalogue, by name. Products her customers see come first. Once she picks, the list folds into
 * one row so what follows (the value and what it leaves her) stays in view.
 */
function ProductPicker({ label, lines, name, chosen, skip, pick, testID, keepOrder, detail, empty }: {
  label: string; lines: ShowcaseLine[]; name: (id: string) => string; chosen: string; skip: Set<string>;
  pick: (id: string) => void; testID: string;
  /** Keep the order given (gifts, dearest first) instead of the products her customers see first. */
  keepOrder?: boolean; detail?: (line: ShowcaseLine) => string; empty?: string;
}) {
  const styles = useStyles();
  const reduced = useReduceMotion();
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState(!chosen);
  const choices = useMemo(() => {
    const q = query.trim();
    const found = lines.filter((l) => !skip.has(l.id) && (!q || name(l.id).includes(q)));
    return (keepOrder ? found : found.sort((a, b) => Number(visibleInDraft(b)) - Number(visibleInDraft(a)))).slice(0, 30);
  }, [lines, query, skip, name, keepOrder]);
  if (chosen && !picking) {
    return <>
      <Txt kind="small" tone="soft">{label}</Txt>
      <Animated.View entering={reduced ? appearQuiet : appear} style={[styles.card, rtlRow, styles.row]} testID={testID}>
        <Txt kind="body" numberOfLines={2} style={[styles.flex, { fontWeight: "700" }]}>{name(chosen)}</Txt>
        <Button small variant="ghost" title="تغيير" hint={`تغيير ${label}`} onPress={() => setPicking(true)} testID={`${testID}-change`} />
      </Animated.View>
    </>;
  }
  return <>
    <Field label={`ابحثي: ${label}`} hideLabel placeholder={label.startsWith("المنتج") ? "ابحثي عن منتج" : `ابحثي عن ${label}`} value={query}
      onChangeText={setQuery} testID={`${testID}-search`} />
    <Group label={label}>
      {choices.map((l) => (
        <Chip key={l.id} radio title={name(l.id) + (detail ? ` · ${detail(l)}` : visibleInDraft(l) ? "" : " · غير ظاهر")} active={chosen === l.id}
          onPress={() => { pick(l.id); setPicking(false); setQuery(""); }} testID={`${testID}-${l.id}`} />
      ))}
      {!choices.length && <Txt kind="small" tone="soft">{query.trim() ? "لا منتج بهذا الاسم." : empty ?? "لا منتج متاح هنا."}</Txt>}
    </Group>
  </>;
}

/** What the offer leaves her, before she saves it: the customer's price and her profit, before and after. */
function Preview({ check, offer, name, money }: {
  check: ShowcaseOfferCheck; offer: ShowcaseOffer; name: (id: string) => string; money: (n: number) => string;
}) {
  const styles = useStyles();
  const badge = offerStatus(check.status);
  const rows: [string, string][] = [];
  if (check.customer_price != null && check.profit != null) {
    if (offer.kind === "discount") {
      rows.push(["سعر الزبون", `${money(check.customer_price)} ← ${money(check.offer_price ?? check.customer_price)}`]);
      rows.push(["ربحكِ في القطعة", `${money(check.profit)} ← ${money(check.profit_after ?? check.profit)}`]);
    } else {
      rows.push([check.pieces === 2 ? "يدفع الزبون للقطعتين" : `يدفع الزبون لـ${check.pieces} قطع`, money(check.offer_price ?? 0)]);
      rows.push(["ربحكِ على المدفوعة", money(check.profit * (offer.buy_qty ?? 1))]);
      if (check.free_cost != null) rows.push([offer.kind === "gift" ? `ثمن ${name(offer.gift_product_id ?? "")} بسعر الشركة` : "ثمن القطعة المجانية بسعر الشركة", `− ${money(check.free_cost)}`]);
      if (check.profit_after != null) rows.push(["يبقى لكِ", money(check.profit_after)]);
    }
  }
  return (
    <View style={[styles.card, { gap: space.sm }]} testID="showcase-offer-preview" accessibilityLiveRegion="polite">
      <View style={[rtlRow, styles.row]}>
        <Txt kind="body" style={[styles.flex, { fontWeight: "700" }]}>ما يبقى لكِ</Txt>
        <MeaningBadge label={badge.label} meaning={badge.meaning} />
      </View>
      {rows.map(([label, figure]) => (
        <View key={label} style={[rtlRow, styles.row]}>
          <Txt kind="small" tone="soft" style={styles.flex}>{label}</Txt>
          <Txt kind="small" style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{figure}</Txt>
        </View>
      ))}
      {check.status !== "ok" && <Txt kind="small" tone={badge.meaning === "problem" ? "danger" : "soft"}>{badge.hint}</Txt>}
    </View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: { gap: space.sm, alignItems: "center" },
  wrap: { gap: space.sm, flexWrap: "wrap" },
  card: { gap: space.xs, padding: space.md, minHeight: touch, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line,
    borderRadius: corners.md, ...continuous },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
}));
