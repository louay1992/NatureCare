// «عروضي»: her offers as cards that say what each one really is for her customers now (published, stopped, ended, a
// draft), what they pay and what it leaves her, and how to fix the one that stopped. A tap edits; stopping, copying and
// deleting sit in one menu. NatureCare's offers are a list of their own: she may hide one, unless the administration
// shows it everywhere.
import React, { useEffect, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { CirclePause, CirclePlay, Copy, Gift, MoreHorizontal, Pencil, Plus, Tags, Trash2, type LucideIcon } from "lucide-react-native";
import { MeaningBadge, OfferTag, Segmented } from "@naturecare/ui";
import {
  OFFER_NOTES, SHOWCASE_LIMITS, hiddenOffersOf, offerLine, offersCount, offersOf, productsCount, saveOffer, toggleCompanyOffer,
  type ShowcaseArrangement, type ShowcaseCompanyOffer, type ShowcaseOffer, type ShowcaseOfferCheck,
} from "@naturecare/ui/src/showcase";
import { ActionPressable } from "../../design/ActionPressable";
import { FlexSwitch } from "../../design/FlexSwitch";
import { formatDay } from "../../design/format";
import { Banner, Button, Empty, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import { rtlRow, Sheet, useSheetClose } from "../storefront/controls";
import { OfferEditor } from "./OfferEditor";
import { copyOffer, offerFigures, offerStanding, sameTerms, timeLeft, type Standing } from "./offersModel";
import { PickPhoto } from "./ProductPicker";
import { cardIn, lineIn, nameOf, type StoreDesk } from "./storeDesk";
import { PageLayers, StorePage } from "./StoreWindow";

export type OfferAct = "pause" | "resume" | "delete";
type Props = {
  desk: StoreDesk; checks: ShowcaseOfferCheck[]; published: ShowcaseArrangement | null; publishedChecks: ShowcaseOfferCheck[];
  company: ShowcaseCompanyOffer[]; storePaused: boolean; now: number;
  /** Stops, starts or deletes an offer at once, for her customers too. */
  act: (id: string, action: OfferAct) => Promise<void>;
};

export function StoreOffers({ desk, checks, published, publishedChecks, company, storePaused, now, act }: Props) {
  const { draft } = desk, c = usePalette();
  const [editing, setEditing] = useState<ShowcaseOffer | "new">();
  const [menu, setMenu] = useState<ShowcaseOffer>();
  const [side, setSide] = useState<"mine" | "company">("mine");
  const offers = offersOf(draft), full = offers.length >= SHOWCASE_LIMITS.offers;
  const live = new Map(published ? offersOf(published).map(o => [o.id, o]) : []);
  const standing = (o: ShowcaseOffer) => offerStanding(o, { check: checks.find(c => c.id === o.id), published: live.get(o.id) ?? null,
    publishedCheck: publishedChecks.find(c => c.id === o.id), storePaused, now });
  const copy = (offer: ShowcaseOffer) => {
    const made = copyOffer(offer, offers.map(o => o.id), now), result = saveOffer(draft, made);
    if (result.refused) { desk.say({ ok: false, title: "لم يُنسخ العرض", message: result.refused }); return; }
    desk.commit(result.draft);
    setEditing(made);
  };
  const editor = editing && (
    <OfferEditor desk={desk} offer={editing === "new" ? null : editing} company={company} now={now} live={editing === "new" ? undefined : live.get(editing.id)}
      onClose={() => setEditing(undefined)} />
  );
  return (
    <PageLayers onBack={() => setEditing(undefined)} over={editor ? { key: editing === "new" ? "new" : editing!.id, node: editor } : null}>
      <StorePage title="عروضي" note={side === "mine" ? offers.length ? `${offersCount(offers.length)}، والحد ${SHOWCASE_LIMITS.offers}` : undefined : "عروض NatureCare في متجركِ"} scroll={false} testID="store-offers"
        footer={side === "mine" && offers.length > 0 && <Button title="عرض جديد" icon={Plus} disabled={full} testID="showcase-offer-new" onPress={() => setEditing("new")}
          hint={full ? `${SHOWCASE_LIMITS.offers} عرضاً على الأكثر. احذفي واحداً أولاً.` : undefined} />}>
        <View style={styles.tabs}>
          <Segmented label="العروض" testID="store-offers-side" value={side} onChange={setSide}
            options={[{ key: "mine", label: "عروضي", testID: "store-offers-mine" }, { key: "company", label: "عروض NatureCare", testID: "store-offers-company" }]} />
          {side === "mine" && full && <Txt kind="small" tone="warning">وصلتِ إلى {SHOWCASE_LIMITS.offers} عرضاً. احذفي واحداً لتضيفي غيره.</Txt>}
        </View>
        {side === "mine" ? (
          <FlatList key="mine" data={offers} keyExtractor={o => o.id} contentContainerStyle={styles.list}
            ListEmptyComponent={<Empty icon={<Tags size={26} color={c.brand} />} title="لا عروض بعد" body="خصم أو قطعة مجانية أو هدية من ربحكِ. ترين ما يدفعه الزبون وما يبقى لكِ قبل الحفظ."
              action={{ title: "عرض جديد", onPress: () => setEditing("new") }} />}
            renderItem={({ item }) => <OfferCard desk={desk} offer={item} standing={standing(item)} live={live.get(item.id)} now={now} onOpen={() => setEditing(item)} onMenu={() => setMenu(item)} />}
            ListFooterComponent={offers.length ? <Txt kind="small" tone="soft">{OFFER_NOTES.threshold}</Txt> : undefined} />
        ) : <CompanyOffers desk={desk} company={company} />}
      </StorePage>
      {menu && <OfferMenu desk={desk} offer={menu} standing={standing(menu)} live={!!live.get(menu.id)} full={full} act={act} onClose={() => setMenu(undefined)}
        onEdit={() => setEditing(menu)} onCopy={() => copy(menu)} />}
    </PageLayers>
  );
}

const formula = (o: ShowcaseOffer) => `${o.buy_qty ?? 1}+1`;
/** The kind in a word or its formula, which reads left to right wherever it stands. */
export function OfferKindTag({ offer, money }: { offer: ShowcaseOffer; money: (n: number) => string }) {
  const c = usePalette();
  if (offer.kind === "gift") return <OfferTag label="هدية" tone="gold" size="small" icon={<Gift size={14} color={c.goldInk} />} />;
  if (offer.kind === "bundle") return <OfferTag label={"\u2066" + formula(offer) + "\u2069"} tone="gold" size="small" accessibilityLabel={`${offer.buy_qty ?? 1} زائد واحد مجاناً`} />;
  return <OfferTag label={offer.discount_type === "percent" ? `خصم ${offer.discount_value}%` : `خصم ${money(offer.discount_value ?? 0)}`} tone="deal" size="small" />;
}

/** The product, with the gift small beside it. */
export function OfferPhotos({ desk, offer, size = 84 }: { desk: StoreDesk; offer: ShowcaseOffer; size?: number }) {
  const c = usePalette(), small = Math.round(size * 0.46);
  return (
    <View style={{ width: size, height: size }}>
      <PickPhoto card={cardIn(desk, offer.product_id)} size={size} round={radius.md} />
      {offer.kind === "gift" && <View style={{ position: "absolute", left: -4, bottom: -4, borderRadius: radius.sm + 2, borderWidth: 2, borderColor: c.surface, backgroundColor: c.surface }}>
        <PickPhoto card={cardIn(desk, offer.gift_product_id ?? "")} size={small} />
      </View>}
    </View>
  );
}

function OfferCard({ desk, offer, standing, live, now, onOpen, onMenu }: {
  desk: StoreDesk; offer: ShowcaseOffer; standing: Standing; live?: ShowcaseOffer; now: number; onOpen: () => void; onMenu: () => void;
}) {
  const c = usePalette(), corners = useCorners();
  const name = nameOf(desk, offer.product_id);
  const f = offerFigures(offer, lineIn(desk, offer.product_id), lineIn(desk, offer.gift_product_id ?? ""), now);
  const holds = f.pays != null && f.left != null && f.left >= 0;
  const left = timeLeft(offer.ends_at, now);
  return (
    <View testID={"showcase-offer-" + offer.id} style={[styles.card, { backgroundColor: c.surface, borderColor: c.line, borderRadius: corners.lg }]}>
      <ActionPressable accessibilityRole="button" accessibilityHint="يفتح تعديل العرض" onPress={onOpen} testID={"showcase-offer-open-" + offer.id}
        accessibilityLabel={`${name}، ${offer.kind === "discount" ? `خصم ${offer.discount_type === "percent" ? offer.discount_value + "%" : desk.money(offer.discount_value ?? 0)}` : offerLine(offer, id => nameOf(desk, id))}، ${standing.label}`}
        style={({ pressed }) => [styles.open, pressed && { opacity: 0.75 }]}>
        <OfferPhotos desk={desk} offer={offer} />
        <View style={[styles.fill, { gap: space.xs }]}>
          <Txt numberOfLines={2} style={styles.bold}>{name}</Txt>
          <View style={[rtlRow, { gap: space.xs, flexWrap: "wrap" }]}>
            <View style={styles.level}><OfferKindTag offer={offer} money={desk.money} /></View>
            <MeaningBadge label={standing.label} meaning={standing.meaning} testID={"showcase-offer-state-" + offer.id} style={styles.level} />
          </View>
          {offer.kind !== "discount" && <Txt kind="small" tone="soft" numberOfLines={2}>{offerLine(offer, id => nameOf(desk, id))}</Txt>}
        </View>
      </ActionPressable>
      <ActionPressable accessibilityRole="button" accessibilityLabel={`خيارات عرض ${name}`} testID={"showcase-offer-menu-" + offer.id} onPress={onMenu}
        style={({ pressed }) => [styles.more, { backgroundColor: pressed ? c.brandSoft : "transparent" }]}>
        <MoreHorizontal size={22} color={c.inkSoft} aria-hidden />
      </ActionPressable>
      {holds && <View style={[rtlRow, styles.figures, { borderColor: c.line }]}>
        <View style={styles.fill}>
          <Txt kind="caption" tone="soft">{f.per === "piece" ? "يدفع الزبون" : f.paid === 1 ? "يدفع للقطعة" : f.paid === 2 ? "يدفع للقطعتين" : `يدفع لـ${f.paid} قطع`}</Txt>
          <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
            <Txt numeric style={styles.bold}>{desk.money(f.pays!)}</Txt>
            {f.was != null && f.was !== f.pays && !desk.hideAmounts && <Txt kind="small" tone="faint" numeric style={{ textDecorationLine: "line-through" }}
              accessibilityLabel={`بدلاً من ${desk.money(f.was)}`}>{desk.money(f.was)}</Txt>}
          </View>
        </View>
        <View style={styles.fill}>
          <Txt kind="caption" tone="soft">{f.per === "piece" ? "يبقى لكِ في القطعة" : "يبقى لكِ في العرض كله"}</Txt>
          <Txt tone="success" numeric style={styles.bold}>{desk.money(f.left!)}</Txt>
        </View>
      </View>}
      {!!standing.note && <Txt kind="small" tone={standing.meaning === "info" ? "soft" : "warning"}>{standing.note}</Txt>}
      {standing.edited && standing.key === "live" && !standing.note && <Txt kind="small" tone="soft">
        {live && sameTerms({ ...live, ends_at: offer.ends_at }, offer) ? "غيّرتِ موعده. يسري بعد «نشر التغييرات»." : "فيه تعديل لم يُنشر. زبائنكِ يرون العرض السابق."}</Txt>}
      {!!left && <Txt kind="caption" tone="soft">{left}، يوم <Txt kind="caption" tone="soft" numeric>{formatDay(offer.ends_at!)}</Txt></Txt>}
      {standing.key !== "ended" && !offer.ends_at && <Txt kind="caption" tone="faint">بلا موعد انتهاء</Txt>}
    </View>
  );
}

function OfferMenu({ desk, offer, standing, live, full, act, onClose, onEdit, onCopy }: {
  desk: StoreDesk; offer: ShowcaseOffer; standing: Standing; live: boolean; full: boolean; act: Props["act"];
  onClose: () => void; onEdit: () => void; onCopy: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState<OfferAct>();
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const closeRef = React.useRef<(() => void) | null>(null);
  // Once it is no longer busy: a busy sheet does not close.
  useEffect(() => { if (done) closeRef.current?.(); }, [done]);
  const run = (action: OfferAct, title: string, message?: string) => {
    if (busy || done) return;
    setBusy(action); setProblem("");
    act(offer.id, action).then(() => { desk.say({ ok: true, title, message }); setBusy(undefined); setDone(true); })
      .catch((e: unknown) => { setProblem(e instanceof Error && e.message ? e.message : "لم يتغيّر العرض. أعيدي المحاولة."); setBusy(undefined); });
  };
  const paused = !!offer.paused, canPause = !offer.draft && standing.key !== "ended";
  const noNet = desk.offline ? "يلزم اتصال" : undefined;
  return (
    <Sheet title={nameOf(desk, offer.product_id)} onClose={onClose} busy={!!busy} closeRef={closeRef} focusKey={deleting ? "delete" : "list"}
      holdClose={via => { if (via !== "back" || !deleting) return false; setDeleting(false); return true; }}>
      {!!problem && <Banner tone="danger" message={problem} />}
      {deleting ? <View style={{ gap: space.md }}>
        <Txt tone="soft">{live ? "يختفي العرض عن زبائنكِ فوراً. الطلبات المؤكدة لا تتغيّر." : "يُحذف العرض من مسوّدتكِ. لم يره زبائنكِ."}</Txt>
        <Button variant="danger" title="حذف العرض" loading={busy === "delete"} disabled={desk.offline} hint={noNet} testID="showcase-offer-delete-confirm" onPress={() => run("delete", "حُذف العرض")} />
        <Button variant="ghost" title="إبقاؤه" disabled={!!busy} onPress={() => setDeleting(false)} />
      </View> : <View style={{ gap: space.xs }}>
        <Act icon={Pencil} title="تعديل" onPress={onEdit} testID="showcase-offer-edit" closes disabled={!!busy} />
        {canPause && (paused
          ? <Act icon={CirclePlay} title="تفعيل" note={live ? "يعود لزبائنكِ فوراً إن كان ربحكِ يغطيه." : "يصبح جاهزاً للنشر."} disabled={!!busy || desk.offline} testID="showcase-offer-resume"
              onPress={() => run("resume", "فُعّل العرض")} />
          : <Act icon={CirclePause} title="إيقاف" note={live ? "يتوقف عن زبائنكِ فوراً، ويبقى إعداده محفوظاً." : "لا يُنشر حتى تفعّليه، ويبقى إعداده محفوظاً."} disabled={!!busy || desk.offline} testID="showcase-offer-pause"
              onPress={() => run("pause", "أُوقف العرض", "إعداده محفوظ. فعّليه متى شئتِ.")} />)}
        <Act icon={Copy} title="نسخ" note={full ? `${SHOWCASE_LIMITS.offers} عرضاً على الأكثر` : "نسخة جديدة تبدأ كمسوّدة."} disabled={!!busy || full} testID="showcase-offer-copy" onPress={onCopy} closes />
        <Act icon={Trash2} title="حذف" danger disabled={!!busy} testID="showcase-offer-delete" onPress={() => setDeleting(true)} />
        {desk.offline && <Txt kind="small" tone="soft">الإيقاف والحذف يحتاجان اتصالاً.</Txt>}
      </View>}
    </Sheet>
  );
}

/** One choice of a menu; `closes`: the sheet leaves with it. */
export function Act({ icon: Icon, title, note, danger, disabled, closes, testID, onPress }: {
  icon: LucideIcon; title: string; note?: string; danger?: boolean; disabled?: boolean; closes?: boolean; testID: string; onPress: () => void;
}) {
  const c = usePalette(), corners = useCorners(), close = useSheetClose();
  return (
    <ActionPressable testID={testID} accessibilityRole="button" accessibilityHint={note} accessibilityState={{ disabled: !!disabled }} disabled={disabled}
      onPress={() => { if (closes) close(); onPress(); }}
      style={({ pressed }) => [styles.act, { borderRadius: corners.md, opacity: disabled ? 0.5 : 1, backgroundColor: pressed ? c.brandSoft : "transparent" }]}>
      <Icon size={20} color={danger ? c.danger : c.brand} aria-hidden />
      <View style={styles.fill}>
        <Txt tone={danger ? "danger" : "ink"} style={styles.bold}>{title}</Txt>
        {!!note && <Txt kind="small" tone="soft">{note}</Txt>}
      </View>
    </ActionPressable>
  );
}

function CompanyOffers({ desk, company }: { desk: StoreDesk; company: ShowcaseCompanyOffer[] }) {
  const c = usePalette(), corners = useCorners();
  const hidden = new Set(hiddenOffersOf(desk.draft));
  return (
    <FlatList key="company" data={company} keyExtractor={o => o.id} contentContainerStyle={styles.list}
      ListHeaderComponent={company.length ? <Txt kind="small" tone="soft">تديرها NatureCare وتظهر في متجركِ وحدها. إخفاء عرض يخفيه عن زبائنكِ بعد النشر، ولا يغيّر سعراً.</Txt> : undefined}
      ListEmptyComponent={<Empty icon={<Tags size={26} color={c.brand} />} title="لا عروض من NatureCare الآن" body="حين تطلق NatureCare عرضاً على منتجاتكِ تجدينه هنا." />}
      renderItem={({ item }) => {
        const on = item.everywhere || !hidden.has(item.id);
        return (
          <View testID={"showcase-company-offer-" + item.id} style={[styles.company, { backgroundColor: c.surface, borderColor: c.line, borderRadius: corners.lg }]}>
            <PickPhoto card={cardIn(desk, item.product_ids[0])} />
            <View style={[styles.fill, { gap: 2 }]}>
              <Txt numberOfLines={2} style={styles.bold}>{item.title}</Txt>
              <Txt kind="small" tone="soft" numberOfLines={2}>{item.product_ids.length === 1 ? nameOf(desk, item.product_ids[0]) : item.product_ids.length === 2 ? "على منتجين" : `على ${productsCount(item.product_ids.length)}`}</Txt>
              <Txt kind="small" tone={on ? "soft" : "warning"}>{item.everywhere ? "يظهر عند الجميع بقرار الإدارة" : on ? "يراه زبائنكِ" : "مخفي عن زبائنكِ"}</Txt>
            </View>
            {!item.everywhere && <FlexSwitch value={on} accessibilityLabel={`إظهار ${item.title} لزبائنكِ`} testID={"showcase-company-offer-toggle-" + item.id}
              onValueChange={() => { const r = toggleCompanyOffer(desk.draft, item); if (r.refused) desk.say({ ok: false, title: "عرض للجميع", message: r.refused }); else desk.commit(r.draft); }} />}
          </View>
        );
      }}
      ListFooterComponent={<Txt kind="small" tone="soft">{OFFER_NOTES.points}</Txt>} />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  // The kind and the state on one line, whatever each one's height.
  level: { alignSelf: "center" },
  tabs: { paddingHorizontal: space.lg, paddingBottom: space.xs, gap: space.sm },
  list: { padding: space.lg, gap: space.md, flexGrow: 1 },
  card: { padding: space.md, gap: space.sm, borderWidth: 1, borderCurve: "continuous" },
  open: { ...rtlRow, gap: space.md, alignItems: "flex-start", paddingLeft: touch - space.xs },
  more: { position: "absolute", left: space.xs, top: space.xs, width: touch, height: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  figures: { gap: space.md, alignItems: "flex-start", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.sm },
  company: { ...rtlRow, gap: space.md, padding: space.md, borderWidth: 1, borderCurve: "continuous" },
  act: { ...rtlRow, gap: space.md, minHeight: 56, paddingHorizontal: space.sm, paddingVertical: space.sm },
});
