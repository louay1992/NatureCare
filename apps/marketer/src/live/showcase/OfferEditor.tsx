// One offer, new or hers: its kind, its product (and gift), its terms and its end on one page, with «كم سيدفع الزبون؟» and
// «كم سيبقى لي؟» kept over the button as she writes. When her profit does not cover it, the page says so where it happens
// and offers what would work: a lighter discount, another number of paid pieces, a gift that fits. It never touches a
// price. What she wrote for one kind stays when she tries another, and only the chosen kind's fields are saved.
//
// Motion: choosing a kind swaps only its fields (180 ms, from below 6 points); the figures change in place.
import React, { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ChevronLeft, Gift, Lightbulb, Package } from "lucide-react-native";
import { Landing, Segmented, useReduceMotion } from "@naturecare/ui";
import { duration } from "@naturecare/ui/src/motion";
import { SHOWCASE_LIMITS, newOfferId, offersOf, saveOffer, type ShowcaseCompanyOffer, type ShowcaseLine, type ShowcaseOffer } from "@naturecare/ui/src/showcase";
import { ActionPressable } from "../../design/ActionPressable";
import { formatDay } from "../../design/format";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { RtlRail } from "../storefront/RtlRail";
import { latinDigits } from "../supervisor/register";
import { buysCovering, canGift, discountRoom, emptyForm, formOf, formProblem, giftIdeas, offerFigures, offerOf, whyNot, type OfferForm } from "./offersModel";
import { giftRow, giftRows, offerRow } from "./pickerModel";
import { PickPhoto, ProductPicker } from "./ProductPicker";
import { cardIn, lineIn, nameOf, placeNote, type StoreDesk } from "./storeDesk";
import { LeaveAsk, PageLayers, StorePage, useLeaveAsk } from "./StoreWindow";

const day = 86400000;
const KINDS: { key: OfferForm["kind"]; face: string; meaning: string; spoken: string }[] = [
  { key: "discount", face: "خصم", meaning: "سعر أقل", spoken: "خصم، سعر أقل" },
  { key: "gift", face: "هدية", meaning: "منتج آخر مجاناً", spoken: "هدية، منتج آخر مجاناً" },
  { key: "b1", face: "1+1", meaning: "الثانية مجاناً", spoken: "واحد زائد واحد، القطعة الثانية مجاناً" },
  { key: "b2", face: "2+1", meaning: "الثالثة مجاناً", spoken: "اثنان زائد واحد، القطعة الثالثة مجاناً" },
  { key: "b3", face: "3+1", meaning: "الرابعة مجاناً", spoken: "ثلاثة زائد واحد، القطعة الرابعة مجاناً" },
];
const ENDS: { key: string; label: string; days: number | null }[] = [
  { key: "7", label: "أسبوع", days: 7 }, { key: "14", label: "أسبوعان", days: 14 }, { key: "30", label: "شهر", days: 30 },
  { key: "90", label: "3 أشهر", days: SHOWCASE_LIMITS.offerDays }, { key: "none", label: "بلا نهاية", days: null },
];
const pieces = (n: number) => n === 1 ? "قطعة" : n === 2 ? "قطعتين" : `${n} قطع`;
const paidOf = (f: OfferForm) => f.kind === "gift" ? f.giftBuy : f.kind === "discount" ? 1 : Number(f.kind[1]);

export function OfferEditor({ desk, offer, company, live, now: openedAt, onClose }: {
  desk: StoreDesk; offer: ShowcaseOffer | null; company: ShowcaseCompanyOffer[];
  /** What her customers have of it now. */
  live?: ShowcaseOffer; now: number; onClose: () => void;
}) {
  const reduced = useReduceMotion();
  const [now] = useState(openedAt);
  const [start] = useState<OfferForm>(() => offer ? formOf(offer) : emptyForm(new Date(now + 30 * day).toISOString()));
  const [form, setForm] = useState(start);
  const [end, setEnd] = useState(offer ? offer.ends_at && Date.parse(offer.ends_at) > now ? "keep" : offer.ends_at ? "" : "none" : "30");
  const [picking, setPicking] = useState<"product" | "gift">();
  const [touched, setTouched] = useState(false);
  const set = (next: Partial<OfferForm>) => setForm(f => ({ ...f, ...next }));
  const [id] = useState(() => offer?.id ?? newOfferId(offersOf(desk.draft).map(o => o.id), now));
  const line = lineIn(desk, form.product), gift = lineIn(desk, form.gift);
  const lines = useMemo(() => desk.rows.map(r => r.line), [desk.rows]);
  const inStock = (x: string) => !!desk.byId.get(x)?.inStock;
  const taken = useMemo(() => new Set(offersOf(desk.draft).filter(o => o.id !== offer?.id && !o.draft).map(o => o.product_id)), [desk.draft, offer]);

  const missing = formProblem(form), built = offerOf(form, id);
  const f = built && line ? offerFigures(built, line, gift, now) : null;
  const status = f?.check.status, ended = status === "ended";
  const giftOff = form.kind === "gift" && gift && !canGift(gift, form.product, inStock);
  const clash = !!form.product && taken.has(form.product);
  const problem = missing?.text ?? (clash ? "على هذا المنتج عرض آخر منكِ. اختاري غيره، أو احفظي هذا كمسوّدة." : (!line ? "المنتج لم يعد في الكتالوج. اختاري غيره." : giftOff ? whyNot("not_visible", inStock(form.gift) ? "gift_not_visible" : "gift_out")
    : status && status !== "ok" && status !== "needs_order_profit" ? whyNot(status) : ""));
  const dirty = JSON.stringify(form) !== JSON.stringify(start);
  const other = company.find(o => o.product_ids.includes(form.product));

  const save = (draft: boolean) => {
    if (!built) { setTouched(true); return; }
    const next: ShowcaseOffer = { ...built, ...(offer?.paused && !ended && { paused: true as const }), ...(draft && { draft: true as const }) };
    const result = saveOffer(desk.draft, next);
    if (result.refused) { desk.say({ ok: false, title: "لم يُحفظ العرض", message: result.refused }); return; }
    desk.commit(result.draft);
    desk.say(draft ? { ok: true, title: "حُفظ كمسوّدة", message: "أكمليه متى شئتِ. لا يُنشر قبل أن تحفظيه كعرض." }
      : { ok: true, title: "حُفظ العرض", message: live ? "زبائنكِ يرون العرض السابق حتى «نشر التغييرات»." : "يظهر لزبائنكِ بعد «نشر التغييرات»." });
    onClose();
  };
  const leave = useLeaveAsk(dirty && !picking);
  const canSave = !problem && (dirty || !!offer?.draft || !offer), canDraft = !!built && !live && !offer?.draft;

  const footer = leave.asking
    ? <LeaveAsk title={problem ? "" : "حفظ العرض"} problem={problem || undefined} onSave={() => save(false)} onDraft={canDraft || (offer?.draft && !!built) ? () => save(true) : undefined} onLeave={onClose} onStay={leave.stay} />
    : <>
      {f && f.pays != null && !missing && <Figures f={f} desk={desk} bad={!!problem} />}
      <View style={[rtlRow, { gap: space.sm, alignItems: "stretch" }]}>
        <Button title="حفظ العرض" disabled={!canSave} onPress={() => save(false)} testID="showcase-offer-save" style={styles.fill} hint={problem || undefined} />
        {(canDraft || (offer?.draft && dirty && !!built)) && <Button small variant="secondary" title="حفظ مسوّدة" onPress={() => save(true)} testID="showcase-offer-save-draft" />}
      </View>
      {!!missing && <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{missing.text} لحفظ العرض</Txt>}
    </>;

  const picker = picking === "product" ? (
    <ProductPicker title="منتج العرض" rows={desk.rows} categories={desk.categories} chosen={form.product} stateOf={r => offerRow(r, taken)}
      empty={{ title: "لا منتجات بعد", body: "تظهر هنا منتجات متجركِ حين تُسعّر من معرض المنتجات." }}
      onChoose={x => { set({ product: x, ...(form.gift === x && { gift: "" }) }); setPicking(undefined); }} />
  ) : picking === "gift" && line ? (
    <ProductPicker title="الهدية" note={desk.hideAmounts ? undefined : `ربحكِ على ${pieces(form.giftBuy)}: ${desk.money((line.profit ?? 0) * form.giftBuy)}`} rows={giftRows(desk.rows, line, form.giftBuy)}
      categories={desk.categories} chosen={form.gift} stateOf={r => giftRow(r, line, form.giftBuy)} amountOf={r => desk.hideAmounts ? "" : `ثمنها ${desk.money(r.line.price)}`}
      onChoose={x => { set({ gift: x }); setPicking(undefined); }} />
  ) : null;

  return (
    <PageLayers onBack={() => setPicking(undefined)} over={picker ? { key: picking!, node: picker } : null}>
      <StorePage title={offer ? "تعديل العرض" : "عرض جديد"} testID="showcase-offer-editor" footer={footer}>
        <Group label="نوع العرض">
          <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap", alignItems: "stretch" }]} accessibilityRole="radiogroup" accessibilityLabel="نوع العرض">
            {KINDS.map(k => <KindCard key={k.key} id={k.key} face={k.face} meaning={k.meaning} spoken={k.spoken} on={form.kind === k.key} wide={k.key === "discount" || k.key === "gift"} onPress={() => { setTouched(false); set({ kind: k.key }); }} />)}
          </View>
        </Group>

        <Group label={form.kind === "gift" ? "المنتج المدفوع" : "المنتج"}>
          <Slot desk={desk} id={form.product} empty="اختيار المنتج" testID="showcase-offer-product" onPress={() => setPicking("product")}
            sub={line && line.customer_price != null ? `سعره لزبائنكِ ${desk.money(line.customer_price)}` : undefined} />
          {!!form.product && status === "not_visible" && <Fix text={whyNot("not_visible")} actions={!line || dirty && !canDraft && !offer?.draft ? [] : [{ title: dirty ? "حفظ المسوّدة وتسعير المنتج" : "تسعير المنتج", testID: "showcase-offer-fix-price", onPress: () => { if (dirty) save(true); desk.onPrice(form.product); } }]} />}
          {clash && <Fix text="على هذا المنتج عرض آخر منكِ. اختاري غيره، أو احفظي هذا كمسوّدة." actions={[]} />}
          {other && <Txt kind="small" tone="soft">{form.kind === "discount" ? `عليه عرض «${other.title}» من NatureCare. يرى زبائنكِ خصمكِ مكانه إن كان خصماً.` : `عليه عرض «${other.title}» من NatureCare، ويبقى إلى جانب عرضكِ.`}</Txt>}
        </Group>

        <Landing key={form.kind} from={reduced ? "fade" : { y: 6 }} ms={duration.feedback} gentle style={{ gap: space.lg }}>
          {form.kind === "discount" ? <Discount form={form} set={set} line={line} desk={desk} bad={status === "too_deep"} error={touched && missing?.field === "value" ? missing.text : undefined} onTouch={() => setTouched(true)} />
            : form.kind === "gift" ? (line
              ? <GiftFields form={form} set={set} line={line} gift={gift} lines={lines} inStock={inStock} desk={desk} over={status === "gift_over_profit"} off={giftOff ? problem : ""} onPick={() => setPicking("gift")} />
              : <Txt kind="small" tone="soft">اختاري المنتج المدفوع أولاً. الهدية من ربحكِ عليه.</Txt>)
            : line && <Bundle form={form} set={set} line={line} desk={desk} over={status === "free_over_profit"} ideas={giftIdeas(lines, line, 1, inStock).length > 0} />}
        </Landing>

        <Group label="مدة العرض" note="تُحسب من الآن. العرض المنشور يتوقف وحده عند انتهائها.">
          <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]} accessibilityRole="radiogroup" accessibilityLabel="مدة العرض">
            {end !== "keep" && !(offer?.ends_at && Date.parse(offer.ends_at) > now) ? null
              : <Chip radio title={`كما هي، حتى ${formatDay(offer!.ends_at!)}`} active={end === "keep"} onPress={() => { setEnd("keep"); set({ ends: offer!.ends_at }); }} />}
            {ENDS.map(e => <Chip key={e.key} radio title={e.label} active={end === e.key} testID={"showcase-offer-end-" + e.key}
              onPress={() => { setEnd(e.key); set({ ends: e.days === null ? null : new Date(now + e.days * day).toISOString() }); }} />)}
          </View>
          {ended && <Txt kind="small" tone="warning">{whyNot("ended")}</Txt>}
        </Group>

        {live && <Banner tone="info" message="العرض منشور. زبائنكِ يرونه كما هو حتى «نشر التغييرات»، والطلبات المؤكدة لا تتغيّر." />}
      </StorePage>
    </PageLayers>
  );
}

/** «كم سيدفع الزبون؟» and «كم سيبقى لي؟», over the button at every step. */
function Figures({ f, desk, bad }: { f: ReturnType<typeof offerFigures>; desk: StoreDesk; bad: boolean }) {
  const short = f.left != null && f.left < 0;
  return (
    <View style={[rtlRow, { gap: space.md, alignItems: "flex-start" }]} testID="showcase-offer-preview" accessibilityLiveRegion="polite">
      <View style={styles.fill}>
        <Txt kind="caption" tone="soft">كم سيدفع الزبون؟</Txt>
        <Txt numeric style={styles.bold} testID="showcase-offer-pays">{desk.money(f.pays!)}</Txt>
        <Txt kind="caption" tone="faint">{f.per === "piece" ? "للقطعة" : f.check.kind === "gift" ? `ل${pieces(f.paid)} والهدية` : `ل${pieces(f.paid + 1)}`}</Txt>
      </View>
      <View style={styles.fill}>
        <Txt kind="caption" tone="soft">كم سيبقى لي؟</Txt>
        <Txt numeric tone={bad ? "danger" : "success"} style={styles.bold} testID="showcase-offer-left">{f.left == null ? "—" : short ? `ينقص ${desk.money(-f.left)}` : desk.money(f.left)}</Txt>
        <Txt kind="caption" tone="faint">{f.free != null && !desk.hideAmounts ? `بعد ثمن ${f.check.kind === "gift" ? "الهدية" : "القطعة المجانية"} ${desk.money(f.free)}` : f.per === "piece" ? "ربحكِ في القطعة" : "ربحكِ في العرض كله"}</Txt>
      </View>
    </View>
  );
}

function KindCard({ id, face, meaning, spoken, on, wide, onPress }: { id: string; face: string; meaning: string; spoken: string; on: boolean; wide: boolean; onPress: () => void }) {
  const c = usePalette(), corners = useCorners();
  return (
    <ActionPressable accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={spoken} testID={"showcase-offer-kind-" + id} onPress={onPress}
      style={({ pressed }) => [styles.kind, { flexBasis: wide ? "46%" : "29%", backgroundColor: on ? c.brandSoft : c.surface, borderColor: on ? c.brand : c.line, borderRadius: corners.md, opacity: pressed ? 0.75 : 1 }]}>
      <Txt kind="heading" tone={on ? "brand" : "ink"} style={{ writingDirection: /\d/.test(face) ? "ltr" : "rtl", textAlign: "center" }}>{face}</Txt>
      <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{meaning}</Txt>
    </ActionPressable>
  );
}

/** A chosen product (its photo, its name) or the place of one; a tap opens the picker. */
export function Slot({ desk, id, empty, sub, gift, testID, onPress }: { desk: StoreDesk; id: string; empty: string; sub?: string; gift?: boolean; testID: string; onPress: () => void }) {
  const c = usePalette(), corners = useCorners();
  const Icon = gift ? Gift : Package;
  const note = id ? placeNote(desk, id) : "";
  return (
    <ActionPressable testID={testID} accessibilityRole="button" accessibilityLabel={id ? `${nameOf(desk, id)}، تغيير` : empty} onPress={onPress}
      style={({ pressed }) => [styles.slot, { backgroundColor: pressed ? c.brandSoft : c.surface, borderColor: id ? c.line : c.brand, borderStyle: id ? "solid" : "dashed", borderRadius: corners.md }]}>
      {id ? <PickPhoto card={cardIn(desk, id)} /> : <View style={[styles.blank, { backgroundColor: c.brandSoft }]}><Icon size={24} color={c.brand} aria-hidden /></View>}
      <View style={[styles.fill, { gap: 2 }]}>
        <Txt tone={id ? "ink" : "brand"} numberOfLines={2} style={styles.bold}>{id ? nameOf(desk, id) : empty}</Txt>
        {!!(note || sub) && <Txt kind="caption" tone={note ? "warning" : "soft"}>{note || sub}</Txt>}
      </View>
      {id ? <Txt kind="small" tone="brand" style={styles.bold}>تغيير</Txt> : <ChevronLeft size={20} color={c.brand} aria-hidden />}
    </ActionPressable>
  );
}

/** What went wrong and what would work, right where it happened. */
function Fix({ text, actions }: { text: string; actions: { title: string; onPress: () => void; testID?: string }[] }) {
  const c = usePalette(), corners = useCorners();
  return (
    <View accessibilityLiveRegion="polite" testID="showcase-offer-fix" style={[styles.fix, { backgroundColor: c.warningSoft, borderRadius: corners.md }]}>
      <View style={[rtlRow, { gap: space.sm, alignItems: "flex-start" }]}>
        <Lightbulb size={18} color={c.warning} aria-hidden style={{ marginTop: 2 }} />
        <Txt kind="small" tone="warning" style={styles.fill}>{text}</Txt>
      </View>
      {actions.length > 0 && <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        {actions.map(a => <Button key={a.title} small variant="secondary" title={a.title} onPress={a.onPress} testID={a.testID} />)}
      </View>}
    </View>
  );
}

function Discount({ form, set, line, desk, bad, error, onTouch }: { form: OfferForm; set: (n: Partial<OfferForm>) => void; line?: ShowcaseLine; desk: StoreDesk; bad: boolean; error?: string; onTouch: () => void }) {
  const room = line && discountRoom(line), percent = form.type === "percent";
  const most = room ? (percent ? room.percent : Math.floor(room.amount)) : 0;
  const quick = percent ? [5, 10, 15, 20, 25, 30].filter(n => n <= most).slice(-3) : [];
  return (
    <Group label="الخصم">
      <Segmented label="طريقة الخصم" value={form.type} onChange={type => set({ type })} testID="showcase-offer-discount-type"
        options={[{ key: "percent", label: "نسبة", testID: "showcase-offer-percent" }, { key: "amount", label: "مبلغ", testID: "showcase-offer-amount" }]} />
      <Field label={percent ? "نسبة الخصم" : "مبلغ الخصم"} ltr keyboardType="number-pad" value={form[form.type]} maxLength={percent ? 2 : 9} suffix={percent ? "%" : "ل.س"} error={error} onBlur={onTouch}
        testID="showcase-offer-value" onChangeText={t => set({ [form.type]: latinDigits(t).replace(/[^0-9]/g, "") })}
        hint={!room || desk.hideAmounts && !percent ? undefined : most > 0 ? `ربحكِ يغطي حتى ${percent ? `${most}%` : desk.money(most)}` : undefined} />
      {quick.length > 0 && <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        {quick.map(n => <Chip key={n} title={`${n}%`} active={form.percent === String(n)} onPress={() => set({ percent: String(n) })} testID={"showcase-offer-quick-" + n} />)}
      </View>}
      {bad && <Fix text={whyNot("too_deep")} actions={most > 0 && !(desk.hideAmounts && !percent) ? [{ title: `اجعليه ${percent ? `${most}%` : desk.money(most)}`, testID: "showcase-offer-fix-value", onPress: () => set({ [form.type]: String(most) }) }] : []} />}
    </Group>
  );
}

function Bundle({ form, set, line, desk, over, ideas }: { form: OfferForm; set: (n: Partial<OfferForm>) => void; line: ShowcaseLine; desk: StoreDesk; over: boolean; ideas: boolean }) {
  const buy = paidOf(form), works = buysCovering(line, line.price).filter(n => n !== buy);
  return (
    <View style={{ gap: space.sm }}>
      <Txt kind="small" tone="soft">{desk.hideAmounts ? `الزبون يدفع ثمن ${pieces(buy)} ويأخذ ${pieces(buy + 1)}. ثمن القطعة المجانية من ربحكِ.`
        : `الزبون يدفع ثمن ${pieces(buy)} ويأخذ ${pieces(buy + 1)}. ثمن القطعة المجانية ${desk.money(line.price)} من ربحكِ.`}</Txt>
      {over && <Fix text={works.length || !ideas ? whyNot("free_over_profit") : "ثمن القطعة المجانية أكبر من ربحكِ حتى مع 3 قطع مدفوعة. هدية أرخص أو خصم يناسبان هذا المنتج."}
        actions={[...works.slice(0, 1).map(n => ({ title: `اجعليه ${n}+1`, testID: "showcase-offer-fix-buy", onPress: () => set({ kind: ("b" + n) as OfferForm["kind"] }) })),
          ...(works.length ? [] : [...(ideas ? [{ title: "هدية بدلاً منها", onPress: () => set({ kind: "gift" as const }) }] : []), { title: "خصم بدلاً منها", onPress: () => set({ kind: "discount" as const }) }])]} />}
    </View>
  );
}

function GiftFields({ form, set, line, gift, lines, inStock, desk, over, off, onPick }: {
  form: OfferForm; set: (n: Partial<OfferForm>) => void; line: ShowcaseLine; gift?: ShowcaseLine; lines: ShowcaseLine[]; inStock: (id: string) => boolean; desk: StoreDesk; over: boolean; off: string; onPick: () => void;
}) {
  const ideas = giftIdeas(lines, line, form.giftBuy, inStock).filter(l => l.id !== form.gift).slice(0, 8);
  const more = gift ? buysCovering(line, gift.price)[0] : undefined;
  const reach = ideas.length ? 0 : [1, 2, 3].find(n => n > form.giftBuy && giftIdeas(lines, line, n, inStock).length) ?? 0;
  const help = over || !!off || !form.gift;
  return <>
    <Group label="مع كم قطعة مدفوعة؟">
      <Segmented label="القطع المدفوعة" value={String(form.giftBuy) as "1" | "2" | "3"} onChange={n => set({ giftBuy: Number(n) })} testID="showcase-gift-buy"
        options={(["1", "2", "3"] as const).map(n => ({ key: n, label: pieces(Number(n)), testID: "showcase-gift-buy-" + n }))} />
    </Group>
    <Group label="الهدية">
      <Slot desk={desk} id={form.gift} gift empty="اختيار الهدية" testID="showcase-offer-gift" onPress={onPick} sub={gift && !desk.hideAmounts ? `ثمنها ${desk.money(gift.price)} من ربحكِ` : undefined} />
      {(over || !!off) && <Fix text={off || whyNot("gift_over_profit")} actions={over && more ? [{ title: `اجعليها مع ${pieces(more)}`, testID: "showcase-offer-fix-buy", onPress: () => set({ giftBuy: more }) }] : []} />}
      {help && ideas.length > 0 && <View style={{ gap: space.sm }} testID="showcase-gift-ideas">
        <Txt kind="small" tone="soft">هدايا يغطيها ربحكِ على {pieces(form.giftBuy)}</Txt>
        <RtlRail accessibilityLabel="هدايا مقترحة" keyboardShouldPersistTaps="handled" style={{ marginHorizontal: -space.lg }} contentContainerStyle={styles.ideas}>
          {ideas.map(l => <Idea key={l.id} desk={desk} line={l} onPress={() => set({ gift: l.id })} />)}
        </RtlRail>
      </View>}
      {help && !ideas.length && <Fix text={reach ? `ربحكِ على ${pieces(form.giftBuy)} لا يغطي هدية متاحة. مع ${pieces(reach)} يغطيها.` : "ربحكِ على هذا المنتج لا يغطي أي هدية متاحة. خصم صغير يناسبه أكثر."}
        actions={reach ? [{ title: `اجعليها مع ${pieces(reach)}`, onPress: () => set({ giftBuy: reach }) }] : [{ title: "خصم بدلاً منها", onPress: () => set({ kind: "discount" }) }]} />}
    </Group>
  </>;
}

function Idea({ desk, line, onPress }: { desk: StoreDesk; line: ShowcaseLine; onPress: () => void }) {
  const c = usePalette(), corners = useCorners();
  return (
    <ActionPressable testID={"showcase-gift-idea-" + line.id} accessibilityRole="button" accessibilityLabel={`اختيار ${nameOf(desk, line.id)} هدية`} onPress={onPress}
      style={({ pressed }) => [styles.idea, { backgroundColor: c.surface, borderColor: c.line, borderRadius: corners.md, opacity: pressed ? 0.75 : 1 }]}>
      <PickPhoto card={cardIn(desk, line.id)} size={88} />
      <Txt kind="caption" numberOfLines={2} style={{ minHeight: 42 }}>{nameOf(desk, line.id)}</Txt>
      {!desk.hideAmounts && <Txt kind="caption" tone="soft" numeric>{desk.money(line.price)}</Txt>}
    </ActionPressable>
  );
}

export function Group({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <View><Txt style={styles.bold} accessibilityRole="header">{label}</Txt>{!!note && <Txt kind="small" tone="soft">{note}</Txt>}</View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  kind: { flexGrow: 1, minHeight: 72, paddingHorizontal: space.xs, paddingVertical: space.sm, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderCurve: "continuous" },
  slot: { ...rtlRow, gap: space.md, padding: space.sm, paddingLeft: space.md, minHeight: touch + 28, borderWidth: 1.5, borderCurve: "continuous" },
  blank: { width: 60, height: 60, borderRadius: radius.sm, alignItems: "center", justifyContent: "center" },
  fix: { padding: space.md, gap: space.sm, borderCurve: "continuous" },
  ideas: { gap: space.sm, paddingHorizontal: space.lg },
  idea: { width: 106, padding: space.sm, gap: space.xs, borderWidth: 1, borderCurve: "continuous" },
});
