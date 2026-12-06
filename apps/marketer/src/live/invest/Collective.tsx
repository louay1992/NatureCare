// «الفرص الجماعية»: the campaigns she can subscribe to (and the ones she is in), one campaign with its batch, shares,
// subscription progress, dates and state, the share picker with the server's preview, the subscription, and her own
// position in it.
//
// - A subscription is held from the wallet until the campaign is activated: said before confirming and on the receipt.
// - Cancelling is offered only where the server allows it (`can.cancel` on her position, while the campaign is open),
//   on the participation's own screen.
// - A campaign that moved on since the preview (NC409) reloads and lets her decide again; nothing is retried blindly.
// - The list of campaigns has two views, as the rewards store (owner's brief, 6 December 2026), one choice per account
//   («طريقة عرض الاستثمار», shared with «استثماري المختار»): the moving gallery of cards (the default, the kit's
//   CardGallery) and the list of rows. «عرض الفرصة» under the gallery opens the campaign in the middle; Back returns to
//   it, and switching views keeps it.
import React, { useCallback, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { CircleCheck, Hourglass, LockKeyhole, UsersRound } from "lucide-react-native";
import { CountStepper, ShareBar, SlideToConfirm, StatePanel } from "@naturecare/ui";
import { CardGallery, RevealRing, ViewToggle } from "@naturecare/ui/src/CardGallery";
import { focusIndex } from "@naturecare/ui/src/gallery";
import { Banner, Button, Txt } from "../../design/kit";
import { useFeedback, useKitHaptics, useNotify } from "../../design/Feedback";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { keepUnit } from "../../design/format";
import { usePalette, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { space } from "../../design/tokens";
import { safeUrl, StateBadge } from "../parts";
import type { InvestLayout } from "../storefront/preferences";
import { GalleryBackdrop, GalleryBackdropFallback, GalleryPicture, GallerySkeleton, layoutOptions, prefetchPictures, StatusChip, useRowArrival, type Viewport } from "../gallery/GalleryParts";
import { campaignStanding, type CardStanding } from "./gallery";
import { Sheet } from "../storefront/controls";
import { investApi } from "./api";
import { limitedHome } from "./gate";
import { campaignLabel, campaignMeaning, campaignsCount, positionLabel, positionMeaning, settlementLine, sharesCount, WALLET_NAME } from "./labels";
import { DetailSkeleton, Divider, Line, LoadProblem, money, Page, Panel, PendingPanel, PressCard, ProductMark, RowsSkeleton, rtl, Shift, StaleNote, tabular, TermLine, Thumb, when, useSlideLabel, type PageScroller } from "./parts";
import { PickHead, PreviewSkeleton, Shortfall, useCloseWhenFree } from "./Picker";
import { rememberPosition } from "./Positions";
import { usePreview } from "./preview";
import type { InvestRoute } from "./routes";
import { countProblem, draftKey, shareBounds } from "./rules";
import { useBackGuard, useInvest, useLoaded } from "./session";
import type { Campaign, Position } from "./types";
import { percent, subscription } from "./view";
import { usePendingWrite } from "./write";

type SubscribeDraft = { campaign: string; title: string; shares: number; revision: number; amount: number };
const validSubscribe = (v: Record<string, unknown>) => typeof v.campaign === "string" && typeof v.shares === "number" && v.shares > 0 && typeof v.revision === "number";
type Write = ReturnType<typeof usePendingWrite<SubscribeDraft, Position>>;

const progressTexts = (campaign: Campaign) => {
  const sub = subscription(campaign);
  return {
    sub,
    // No counted noun after «من»: «من 6 حصة» and «من حصتان» are both wrong, and the bar's caption says what is counted.
    leading: `مكتتب ${sub.taken} من ${sub.total}`,
    trailing: sub.full ? "اكتملت الحصص" : `متبقٍّ ${campaign.remaining_shares}`,
    label: `الحصص المكتتبة ${sub.taken} من ${sub.total}${sub.mine ? `، منها ${sharesCount(sub.mine)} لكِ` : ""}`,
  };
};

// ---- The list -------------------------------------------------------------------------------------------------------
export function CampaignsScreen() {
  const { home, hidden, nav, layout, setLayout } = useInvest();
  const color = usePalette();
  const feedback = useFeedback();
  const reduced = useReducedMotionSetting();
  const list = useLoaded(() => investApi.campaigns(), []);
  const rows = list.data?.rows ?? [];
  const currency = list.data?.currency || home.currency;
  // The campaign she was browsing: this screen stays under the campaign she opens, so Back finds it in either view.
  const [focus, setFocus] = useState<string>();
  const scroller = useRef<PageScroller | null>(null);
  const viewport = useCallback<Viewport>((done) => { if (scroller.current) scroller.current.viewport(done); else done({ top: 0, height: 0 }); }, []);
  const scrollBy = useCallback((dy: number) => scroller.current?.scrollBy(dy), []);
  const arrival = useRowArrival(viewport, scrollBy);
  const open = (campaign: Campaign) => { setFocus(campaign.id); nav.push({ k: "campaign", id: campaign.id }); };
  function change(next: InvestLayout) {
    const ids = rows.map((campaign) => campaign.id);
    arrival.arrive(next === "list" && focus && ids.includes(focus) && focusIndex(ids, focus) > 0 ? focus : undefined);
    setLayout(next);
  }
  return (
    <Page testID="invest-campaigns" refreshing={list.refreshing} onRefresh={() => void list.reload()} scrollerRef={scroller}>
      {(list.loading || (!!rows.length && !layout)) && (layout === "list"
        ? <RowsSkeleton count={3} testID="invest-campaigns-skeleton" />
        : <GallerySkeleton testID="invest-campaigns-skeleton" bleed={space.lg} />)}
      {!list.loading && !list.data && <LoadProblem connection={list.connection} message={list.error} onRetry={() => void list.reload()} />}
      {!!list.data && !!list.error && <StaleNote message={list.error} onRetry={() => void list.reload()} />}
      {!!list.data && !rows.length && (
        <StatePanel testID="invest-campaigns-empty" icon={<UsersRound size={28} color={color.brand} strokeWidth={1.8} />} title="لا فرص جماعية مفتوحة الآن"
          body="تفتح الإدارة فرصة لكل دفعة منتج. تظهر هنا عند فتح الاكتتاب، وتبقى ظاهرة ما دمتِ مشاركة فيها." />
      )}
      {!!rows.length && !!layout && <Txt kind="small" tone="soft">تكتتبين بحصص في دفعة منتج واحدة. نصيبكِ من أصلها وربحها بنسبة حصصكِ، ويُصرف مع تسوية ما يُباع منها.</Txt>}
      {!!rows.length && !!layout && (
        <ViewToggle label="طريقة عرض الاستثمار" testID="invest-view-toggle" options={layoutOptions} value={layout} onChange={change}
          aside={campaignsCount(rows.length)} onTick={feedback} />
      )}
      {!!rows.length && !!layout && (
        <Animated.View key={layout} entering={FadeIn.duration(180).easing(EASE_OUT).reduceMotion(ReduceMotion.System)} style={{ gap: space.md }}>
          {layout === "cards"
            ? <CampaignGallery rows={rows} currency={currency} hidden={hidden} focus={focus} onFocus={setFocus} onOpen={open} />
            : rows.map((campaign) => (
              <View key={campaign.id} ref={arrival.register(campaign.id)} onLayout={() => arrival.laidOut(campaign.id)}>
                <CampaignRow campaign={campaign} currency={currency} hidden={hidden} onPress={() => open(campaign)} />
                {campaign.id === arrival.arrived && <RevealRing reduced={reduced} />}
              </View>
            ))}
        </Animated.View>
      )}
    </Page>
  );
}

/** One campaign as a row of the list: the picture, the title and its state, the subscription bar, the share price and
 * her shares (or when it closes). */
function CampaignRow({ campaign, currency, hidden, onPress }: { campaign: Campaign; currency: string; hidden: boolean; onPress: () => void }) {
  const texts = progressTexts(campaign);
  const label = campaignLabel(campaign.status, campaign.status_label);
  return (
    <PressCard testID={`invest-campaign-row-${campaign.campaign_no}`} style={{ padding: space.md, gap: space.md }} onPress={onPress}
      label={`${campaign.title}، ${campaign.product.name}، ${label}، ${texts.label}، سعر الحصة ${hidden ? "مخفي" : money(campaign.share_price, currency)}`} hint="يفتح تفاصيل الفرصة">
      <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
        <Thumb uri={campaign.product.image} name={campaign.product.name} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{campaign.title}</Txt>
          <Txt kind="caption" tone="soft" numberOfLines={1}>{campaign.product.name}</Txt>
        </View>
        <StateBadge label={label} meaning={campaignMeaning(campaign.status)} align="auto" />
      </View>
      <ShareBar share={texts.sub.share} mineShare={texts.sub.mineShare} leading={texts.leading} trailing={texts.trailing} label={texts.label} />
      <View style={[rtl, { justifyContent: "space-between", gap: space.sm, flexWrap: "wrap" }]}>
        <Txt kind="caption" tone="soft">سعر الحصة <Txt kind="caption" style={[{ fontFamily: "ArabicBold" }, tabular]}>{money(campaign.share_price, currency, hidden)}</Txt></Txt>
        {campaign.my_shares > 0
          ? <Txt kind="caption" tone="gold" style={{ fontFamily: "ArabicBold" }}>لكِ {sharesCount(campaign.my_shares)}</Txt>
          : campaign.status === "open" && !!campaign.closes_at && <Txt kind="caption" tone="faint">يُغلق {when(campaign.closes_at)}</Txt>}
      </View>
    </PressCard>
  );
}

const campaignKey = (campaign: Campaign) => campaign.id;
const standingIcon: Record<CardStanding["tone"], typeof CircleCheck> = { success: Hourglass, gold: CircleCheck, soft: LockKeyhole, warning: Hourglass };

/** The campaigns as the moving gallery (the kit's CardGallery, as the rewards store): each card shows the product's
 * picture, the campaign's state and title, the share price, the subscription bar and her standing; «عرض الفرصة» under it
 * opens the campaign in the middle. */
function CampaignGallery({ rows, currency, hidden, focus, onFocus, onOpen }: {
  rows: Campaign[]; currency: string; hidden: boolean; focus?: string; onFocus: (id: string) => void; onOpen: (campaign: Campaign) => void;
}) {
  const color = usePalette();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  const dark = isDark(useThemeName());
  const prefetch = useCallback((items: readonly Campaign[]) => prefetchPictures(items.map((campaign) => (safeUrl(campaign.product.image) ? campaign.product.image : null))), []);
  return (
    <CardGallery testID="invest-campaigns-gallery" items={rows} keyOf={campaignKey} focus={focus} onFocus={onFocus} reduced={reduced} dim={dark} page={color.ivory} bleed={space.lg}
      prefetch={prefetch} onStep={tick} onOpen={onOpen}
      steps={{ next: "الفرصة التالية", previous: "الفرصة السابقة" }}
      hint={{ one: "يفتح تفاصيل الفرصة", many: "يفتح تفاصيل الفرصة. الفرصة التالية والسابقة في إجراءات البطاقة" }}
      labelOf={(campaign, place) => `${campaign.title}، ${campaign.product.name}، ${campaignLabel(campaign.status, campaign.status_label)}، ${progressTexts(campaign).label}، سعر الحصة ${hidden ? "مخفي" : money(campaign.share_price, currency)}، ${campaignStanding(campaign).text}${place ? `، الفرصة ${place}` : ""}`}
      edgeOf={(campaign) => (campaign.my_shares > 0 ? { color: color.gold, width: 1.5 } : undefined)}
      renderBackdrop={(campaign) => (safeUrl(campaign.product.image) ? <GalleryBackdrop uri={campaign.product.image} /> : null)} backdropFallback={<GalleryBackdropFallback />}
      renderCard={(campaign, { inner }) => <CampaignCardBody campaign={campaign} inner={inner} currency={currency} hidden={hidden} />}
      footer={(campaign) => <Button title="عرض الفرصة" testID="invest-campaigns-open" hint={`يفتح تفاصيل ${campaign.title}، ${campaignStanding(campaign).text}`} onPress={() => onOpen(campaign)} />} />
  );
}

/** A campaign's card: the product's picture with the campaign's state over it, the title and the product at the top; the
 * share price, the subscription bar and her standing pinned to the bottom. */
function CampaignCardBody({ campaign, inner, currency, hidden }: { campaign: Campaign; inner: number; currency: string; hidden: boolean }) {
  const color = usePalette();
  const texts = progressTexts(campaign);
  const standing = campaignStanding(campaign);
  const closed = campaign.status === "closed" || campaign.status === "cancelled";
  return (
    <>
      <View>
        <GalleryPicture uri={safeUrl(campaign.product.image) ? campaign.product.image : null} inner={inner} tile={campaign.my_shares > 0 ? color.goldSoft : color.surfaceAlt}
          faded={closed} fallback={<ProductMark size={inner * 0.5} />} />
        <View style={cardStyles.badge}><StateBadge label={campaignLabel(campaign.status, campaign.status_label)} meaning={campaignMeaning(campaign.status)} align="auto" /></View>
      </View>
      <View style={cardStyles.text}>
        <View style={cardStyles.group}>
          <Txt kind="body" numberOfLines={2} style={[cardStyles.centred, { fontFamily: "ArabicBold" }]}>{campaign.title}</Txt>
          <Txt kind="caption" tone="soft" numberOfLines={1} style={cardStyles.centred}>{campaign.product.name}</Txt>
        </View>
        <View style={[cardStyles.group, { alignSelf: "stretch" }]}>
          <Txt kind="caption" tone="soft" style={cardStyles.centred}>سعر الحصة</Txt>
          <Txt kind="heading" tone={closed ? "soft" : "brand"} style={cardStyles.centred} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{money(campaign.share_price, currency, hidden)}</Txt>
          <View style={{ alignSelf: "stretch" }}>
            <ShareBar share={texts.sub.share} mineShare={texts.sub.mineShare} leading={`${texts.sub.taken} من ${texts.sub.total}`} label={texts.label} />
          </View>
          <StatusChip text={keepUnit(standing.text)} tone={standing.tone} icon={standingIcon[standing.tone]} span />
        </View>
      </View>
    </>
  );
}

const cardStyles = StyleSheet.create({
  badge: { position: "absolute", top: space.sm, right: space.sm },
  text: { flex: 1, alignSelf: "stretch", justifyContent: "space-between", gap: space.sm },
  // Lines span the card (their text centred) and the chip centres itself: a line sized to its own text breaks on Android.
  group: { alignItems: "stretch", gap: 4 },
  centred: { textAlign: "center" },
});

// ---- One campaign -----------------------------------------------------------------------------------------------------
export function CampaignScreen({ id }: { id: string }) {
  const { owner, home, hidden, requireVerification, changed, nav } = useInvest();
  const notify = useNotify();
  const read = useLoaded(() => investApi.campaign(id), [id]);
  const [picking, setPicking] = useState(false);
  const [notice, setNotice] = useState("");
  const write = usePendingWrite<SubscribeDraft, Position>({ storageKey: draftKey(owner, "collective"), valid: validSubscribe,
    call: (draft) => investApi.collectiveSubscribe(draft.id, draft.campaign, draft.shares, draft.revision), verify: requireVerification ? "تأكيد الاكتتاب" : null,
    // The subscription carries the request's own id: reading it answers whether it arrived.
    check: (draft) => investApi.position(draft.id) });
  useBackGuard(() => write.busy);
  const campaign = read.data;
  const finish = (position: Position) => { notify(true); changed(); nav.push({ k: "position", id: rememberPosition(position).id, fresh: true }); };
  // A lost reply: first a read by the same id; sending again only on her explicit «نفّذيها الآن».
  async function settle(run: boolean) {
    const result = run ? await write.send(null) : await write.resolve();
    if (result.ok) finish(result.result);
    else if (result.outcome === "refused" || result.outcome === "moved" || result.outcome === "off") { notify(false); if (result.outcome !== "refused") { changed(); void read.reload(); } }
  }

  if (write.pending === undefined || read.loading) return <Page><DetailSkeleton rows={6} /></Page>;
  if (write.pending && !picking) return (
    <Page testID="invest-collective-pending">
      <PendingPanel title="اكتتاب لم يصلنا تأكيده" state={write} onCheck={() => void settle(false)} onRun={() => void settle(true)} onDrop={() => void write.drop()}>
        <Line label="الفرصة" value={write.pending.title} />
        <Line label="الحصص" value={sharesCount(write.pending.shares)} />
        <Line label="مبلغ الاكتتاب" value={money(write.pending.amount, home.currency, hidden)} strong />
      </PendingPanel>
    </Page>
  );
  if (!campaign) return <Page><LoadProblem connection={read.connection} message={read.error} onRetry={() => void read.reload()} /></Page>;

  const currency = campaign.currency || home.currency;
  const amount = (n: number) => money(n, currency, hidden);
  const texts = progressTexts(campaign);
  const label = campaignLabel(campaign.status, campaign.status_label);
  const mine = campaign.my_position ?? null;
  // One subscription per opportunity (the server refuses a second): changing the shares means cancelling it first.
  const subscribed = !!mine && mine.status !== "cancelled";
  const bounds = shareBounds(campaign);
  const canSubscribe = campaign.status === "open" && bounds.possible && home.features.collective && !limitedHome(home) && !subscribed;
  const started = campaign.status === "active" || campaign.status === "closed";
  return (
    <Page testID="invest-campaign" refreshing={read.refreshing} onRefresh={() => void read.reload()}
      footer={canSubscribe ? <Button title="اكتتاب بحصص" onPress={() => { setNotice(""); write.setError(""); setPicking(true); }} /> : undefined}>
      {!!read.error && <StaleNote message={read.error} onRetry={() => void read.reload()} />}
      {!!notice && <Banner tone="warning" message={notice} />}
      {!!write.error && !picking && <Banner tone="danger" message={write.error} />}
      <Panel testID="invest-campaign-card" style={{ gap: space.md }}>
        <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
          <Thumb uri={campaign.product.image} name={campaign.product.name} size={64} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Txt kind="heading" accessibilityRole="header" numberOfLines={3}>{campaign.title}</Txt>
            <Txt kind="caption" tone="soft">{campaign.product.name}</Txt>
            <Txt selectable kind="caption" tone="faint" style={{ writingDirection: "ltr", textAlign: "right" }} accessibilityLabel={`المرجع ${campaign.reference}`}>{campaign.reference}</Txt>
            {/* Under the title, not beside it: a long title keeps the whole width of the card. */}
            <StateBadge label={label} meaning={campaignMeaning(campaign.status)} align="end" />
          </View>
        </View>
        {!!campaign.note && <Txt kind="small" tone="soft">{campaign.note}</Txt>}
      </Panel>

      <Panel testID="invest-campaign-subscription" style={{ gap: space.md }}>
        <Txt style={{ fontFamily: "ArabicBold" }}>الاكتتاب</Txt>
        <ShareBar animated testID="invest-campaign-bar" share={texts.sub.share} mineShare={texts.sub.mineShare} leading={texts.leading} trailing={texts.trailing} label={texts.label} />
        <Line label="سعر الحصة" value={amount(campaign.share_price)} strong />
        <Line label="حدود الاكتتاب" value={`من ${campaign.min_shares} إلى ${campaign.max_shares} حصة`} />
        {campaign.my_shares > 0 && <Line label="حصصكِ" value={`${sharesCount(campaign.my_shares)} (${percent(campaign.shares_total ? campaign.my_shares / campaign.shares_total : 0)} من الدفعة)`} tone="gold" />}
        {campaign.status === "open" && !canSubscribe && !mine && (
          <Txt kind="small" tone="soft">{texts.sub.full ? "اكتملت حصص هذه الفرصة." : "الاكتتاب غير متاح لحسابكِ الآن."}</Txt>
        )}
      </Panel>

      <Panel testID="invest-campaign-batch" style={{ gap: space.sm }}>
        <Txt style={{ fontFamily: "ArabicBold" }}>الدفعة</Txt>
        <Line label="حجم الدفعة" value={`${campaign.batch_qty} وحدة`} />
        <Line label="عدد الحصص" value={String(campaign.shares_total)} />
        <Line label="تكلفة الوحدة" value={amount(campaign.unit_cost)} />
        <Line label="ربح الوحدة الثابت" value={amount(campaign.unit_profit)} tone="gold" note="نصيبكِ منه بنسبة حصصكِ، بعد بيع الوحدة وتسليمها وتحصيل ثمنها." />
        {started && (
          <>
            <Divider dashed />
            <Line label="وحدات مباعة" value={`${campaign.sold_units} من ${campaign.batch_qty}`} />
            <Line label="وحدات مسوّاة" value={`${campaign.settled_units} من ${campaign.batch_qty}`} />
          </>
        )}
      </Panel>

      <Panel testID="invest-campaign-dates" style={{ gap: space.sm }}>
        <Txt style={{ fontFamily: "ArabicBold" }}>المواعيد</Txt>
        <Line label="فتح الاكتتاب" value={when(campaign.opens_at)} ltr />
        <Line label="إغلاق الاكتتاب" value={campaign.closes_at ? when(campaign.closes_at) : "لم يُحدَّد"} ltr={!!campaign.closes_at} />
        {!!campaign.activated_at && <Line label="تفعيل الفرصة" value={when(campaign.activated_at)} ltr />}
        {!!campaign.closed_at && <Line label="إقفال الفرصة" value={when(campaign.closed_at)} ltr />}
        {campaign.status === "open" && <TermLine text="تبدأ المبيعات والتسويات بعد تفعيل الفرصة. حتى ذلك الحين يبقى مبلغ الاكتتاب محجوزاً في محفظتكِ." />}
        {campaign.status === "cancelled" && <TermLine text="أُلغيت هذه الفرصة. إن كان لكِ اكتتاب فيها فقيد ردّه ظاهر في سجل محفظتكِ." />}
      </Panel>

      {!!mine && (
        <Panel tone="gold" testID="invest-campaign-mine" style={{ gap: space.sm }}>
          <View style={[rtl, { justifyContent: "space-between", gap: space.sm }]}>
            <Txt style={{ flex: 1, fontFamily: "ArabicBold" }}>مشاركتي في هذه الفرصة</Txt>
            <StateBadge label={positionLabel(mine.status, mine.status_label)} meaning={positionMeaning(mine.status)} align="auto" />
          </View>
          <Line label="حصصي" value={sharesCount(mine.shares ?? campaign.my_shares)} />
          <Line label={mine.status === "held" ? "المبلغ المحجوز" : "أصل المشاركة"} value={amount(mine.principal)} strong />
          {mine.status !== "held" && mine.status !== "cancelled" && (
            <>
              <Line label="الأصل المسترد" value={amount(mine.recovered_principal)} />
              <Line label="الربح المحقق" value={amount(mine.realized_profit)} tone="success" />
            </>
          )}
          {mine.can?.cancel && <Txt kind="caption" tone="soft">لكِ اكتتاب واحد في كل فرصة. لتغيير عدد الحصص ألغي هذا الاكتتاب من صفحة المشاركة ما دام الاكتتاب مفتوحاً، ثم اكتتبي من جديد.</Txt>}
          <Button small variant="secondary" title="فتح مشاركتي" onPress={() => { rememberPosition(mine); nav.push({ k: "position", id: mine.id }); }} />
        </Panel>
      )}

      {picking && (
        <SharesSheet campaign={campaign} write={write} onClose={() => setPicking(false)} onDone={finish}
          onMoved={(message) => { setNotice(message); changed(); void read.reload(); }}
          go={(route: InvestRoute) => { setPicking(false); nav.push(route); }} />
      )}
    </Page>
  );
}

function SharesSheet({ campaign: opened, write, onClose, onDone, onMoved, go }: {
  campaign: Campaign; write: Write; onClose: () => void; onDone: (position: Position) => void; onMoved: (message: string) => void; go: (route: InvestRoute) => void;
}) {
  const { hidden } = useInvest();
  const haptic = useKitHaptics();
  const slideLabel = useSlideLabel("اسحبي لتأكيد الاكتتاب");
  const [shares, setShares] = useState<number | null>(() => shareBounds(opened).min);
  const [touched, setTouched] = useState(false);
  const [step, setStep] = useState<"pick" | "review">("pick");
  const [done, setDone] = useState(false);
  // Set when the sheet is closed by the flow itself (confirmed, or a lost reply): Back then closes instead of stepping back.
  const [leaving, setLeaving] = useState(false);
  const [moved, setMoved] = useState("");
  const { closer, close } = useCloseWhenFree(write.busy);
  // The campaign as the latest preview returned it (its remaining shares and revision move while the sheet is open).
  const [campaign, setCampaign] = useState(opened);
  const bounds = shareBounds(campaign);
  const problem = countProblem(shares, bounds, "shares");
  const question = shares != null && shares >= 1 && !problem ? `${opened.id}:${shares}` : null;
  const preview = usePreview(question, () => investApi.collectivePreview(opened.id, shares!));
  const latest = preview.data ?? preview.last;
  if (latest && latest.campaign !== campaign && latest.campaign?.id === opened.id) setCampaign(latest.campaign);
  const current = preview.data;
  const allowed = !!current && current.allowed;
  const currency = campaign.currency;
  const amount = (n: number) => money(n, currency, hidden);

  async function confirm() {
    if (!current || !current.allowed || write.busy || done) return;
    setMoved("");
    const result = await write.send({ campaign: opened.id, title: opened.title, shares: current.shares, revision: current.campaign.revision, amount: current.amount });
    if (result.ok) {
      setDone(true); setLeaving(true);
      setTimeout(() => { close(); onDone(result.result); }, 400);
      return;
    }
    if (result.outcome === "lost") { setLeaving(true); close(); return; }
    if (result.outcome === "moved") { setStep("pick"); setMoved(result.message); preview.again(); onMoved(""); return; }
    if (result.outcome === "off") { onMoved(result.message); close(); }
  }

  const reviewing = step === "review" && !!current;
  return (
    <Sheet title={reviewing ? "مراجعة الاكتتاب" : "اختيار الحصص"} busy={write.busy} onClose={onClose} closeRef={closer}
      holdClose={() => { if (step === "review" && !leaving) { setStep("pick"); write.setError(""); return true; } return false; }}
      footer={reviewing ? (
        <>
          <SlideToConfirm testID="invest-collective-slide" thumbTestID="invest-collective-thumb" label={slideLabel} busyLabel="جارٍ تسجيل الاكتتاب…" doneLabel="سُجِّل الاكتتاب"
            failedLabel="لم يُنفَّذ، اسحبي مرة أخرى" accessibilityLabel={`تأكيد الاكتتاب بـ ${sharesCount(current.shares)} في ${opened.title} بمبلغ ${money(current.amount, currency)}`}
            accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للتأكيد" busy={write.busy} done={done} disabled={!allowed && !write.busy && !done} onConfirm={confirm} onHaptic={haptic} />
          <Button variant="ghost" title="تعديل الحصص" disabled={write.busy || done} onPress={() => { setStep("pick"); write.setError(""); }} />
        </>
      ) : (
        <Button title="مراجعة الاكتتاب" disabled={!allowed} hint={allowed ? undefined : "اختاري عدداً تسمح به المعاينة أولاً"} onPress={() => { write.setError(""); setMoved(""); setStep("review"); }} />
      )}>
      {!reviewing ? (
        <View testID="invest-collective-pick" style={{ gap: space.md }}>
          <PickHead image={opened.product.image} name={opened.title} caption={`سعر الحصة ${amount(campaign.share_price)}`} count={shares} countLabel={shares == null ? "اكتبي العدد" : sharesCount(shares)} />
          {!!moved && <Banner tone="warning" animate={false} message={moved} />}
          <CountStepper testID="invest-shares" label="عدد الحصص" unit="حصة" value={shares} min={bounds.min} max={Math.max(bounds.min, bounds.max)} invalid={touched && !!problem}
            onChange={(next) => { setShares(next); setTouched(true); setMoved(""); }} onHaptic={haptic} disabled={write.busy} />
          <Txt kind="caption" tone={touched && problem ? "danger" : "soft"} style={{ textAlign: "center", minHeight: 20 }} accessibilityLiveRegion="polite">
            {touched && problem ? problem : `من ${bounds.min} إلى ${Math.max(bounds.min, bounds.max)} حصة · المتبقي ${campaign.remaining_shares}`}
          </Txt>
          <Panel tone="soft" testID="invest-collective-preview" style={{ gap: space.sm, padding: space.md }}>
            <Txt kind="caption" tone="soft">معاينة من الخادم</Txt>
            {latest ? (
              <View style={{ gap: space.sm, opacity: current ? 1 : 0.45 }} accessibilityState={{ busy: !current }}>
                <Line testID="invest-collective-amount" label="مبلغ الاكتتاب" value={amount(latest.amount)} strong />
                <Line label="نصيبكِ من الدفعة" value={percent(latest.share_of_batch)} />
                <Shift testID="invest-collective-wallet" label={WALLET_NAME} before={latest.wallet.before} after={latest.wallet.after} currency={currency} hidden={hidden} tone="down" />
              </View>
            ) : preview.error ? null : <PreviewSkeleton />}
            {!!preview.error && (preview.connection
              ? <LoadProblem testID="invest-preview-problem" connection message="" onRetry={preview.again} />
              : <Banner tone="danger" message={preview.error} action={{ title: "إعادة المعاينة", onPress: preview.again }} />)}
          </Panel>
          {!!current && !current.allowed && current.shortfall > 0 && (
            <Shortfall testID="invest-collective-shortfall" shortfall={current.shortfall} currency={currency} go={go} purpose={`للاكتتاب بـ ${sharesCount(current.shares)} في «${opened.title}»`} />
          )}
          {!!current && !current.allowed && !(current.shortfall > 0) && <Banner tone="warning" animate={false} message={current.reason || "لا يمكن تأكيد هذا الاكتتاب الآن."} />}
          {!!current && !current.allowed && current.shortfall > 0 && !!current.reason && <Txt kind="caption" tone="soft">{current.reason}</Txt>}
        </View>
      ) : (
        <View testID="invest-collective-review" style={{ gap: space.md }}>
          <PickHead image={opened.product.image} name={opened.title} caption={opened.product.name} count={current.shares} countLabel={sharesCount(current.shares)} />
          {/* The terms come first: she reads them before the totals and before the slide is within reach. */}
          <Panel tone="soft" testID="invest-collective-terms" style={{ gap: space.sm, padding: space.md }}>
            <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>شروط تقرئينها قبل التأكيد</Txt>
            <TermLine text="يُحجز مبلغ الاكتتاب من المتاح في محفظتكِ حتى تُفعَّل الفرصة، ولا يُحتسب ضمن المتاح." />
            <TermLine text="يمكنكِ إلغاء الاكتتاب واسترداد المبلغ إلى محفظتكِ ما دام الاكتتاب مفتوحاً فقط. بعد تفعيل الفرصة لا إلغاء." />
            <TermLine text="نصيبكِ من أصل كل وحدة وربحها بنسبة حصصكِ من حصص الدفعة." />
            <TermLine text={settlementLine} />
          </Panel>
          <Panel style={{ gap: space.sm, padding: space.md }}>
            <Line label="مبلغ الاكتتاب" value={amount(current.amount)} strong note={`${sharesCount(current.shares)} × ${amount(current.campaign.share_price)}`} />
            <Line label="نصيبكِ من الدفعة" value={percent(current.share_of_batch)} />
            <Shift label={WALLET_NAME} before={current.wallet.before} after={current.wallet.after} currency={currency} hidden={hidden} tone="down" />
            <Divider dashed />
            <Txt kind="caption" tone="soft">عند اكتمال بيع الدفعة كلها وتسويتها</Txt>
            <Line label="نصيبكِ من الربح عند الاكتمال" value={amount(current.profit_at_completion)} tone="gold" note="ليس رصيداً الآن: يتحقق مع كل تسوية بنسبة حصصكِ." />
          </Panel>
          {!!write.error && <Banner tone="danger" message={write.error} />}
        </View>
      )}
    </Sheet>
  );
}
