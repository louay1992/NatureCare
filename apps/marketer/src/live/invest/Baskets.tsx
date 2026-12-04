// «السلال» (only while the server enables them): the list, one basket's preview with every component's own terms, and
// the confirmation of all its components together or none.
//
// - Nothing is substituted and nothing is accepted in part: the server confirms every component or refuses the basket.
// - Each component shows its own pieces, piece cost, fixed piece profit, terms version and team rule, as the server
//   previewed them; the totals are the server's.
// - Any failure brings a fresh preview: the terms sent with the confirmation are always the ones on screen (NC409).
import React, { useState } from "react";
import { View } from "react-native";
import { Boxes } from "lucide-react-native";
import { SlideToConfirm, StatePanel } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { StateBadge } from "../parts";
import { investApi } from "./api";
import { limitedHome } from "./gate";
import { noCancelLine, piecesCount, positionLabel, positionMeaning, productsCount, selfExclusionLine, settlementLine, teamLine, WALLET_NAME } from "./labels";
import { DetailSkeleton, Divider, Line, LoadProblem, money, Page, Panel, PendingPanel, PressCard, ReceiptPaper, RowsSkeleton, rtl, Shift, StaleNote, tabular, TermLine, Thumb, useSlideLabel } from "./parts";
import { Shortfall } from "./Picker";
import { rememberPosition } from "./Positions";
import { draftKey } from "./rules";
import { useBackGuard, useInvest, useLoaded } from "./session";
import type { Basket, BasketResult } from "./types";
import { usePendingWrite } from "./write";

type BasketDraft = { basket: string; title: string; revision: number; terms: string[]; principal: number };
const validBasket = (v: Record<string, unknown>) => typeof v.basket === "string" && typeof v.revision === "number" && Array.isArray(v.terms) && v.terms.every((t) => typeof t === "string");

const itemsLine = (basket: Basket) => productsCount(basket.items.length);

// ---- The list -------------------------------------------------------------------------------------------------------
export function BasketsScreen() {
  const { home, hidden, nav } = useInvest();
  const color = usePalette();
  const list = useLoaded(() => investApi.baskets(), []);
  const rows = list.data?.rows ?? [];
  const off = !!list.data && !list.data.enabled;
  return (
    <Page testID="invest-baskets" refreshing={list.refreshing} onRefresh={() => void list.reload()}>
      {list.loading && <RowsSkeleton count={2} />}
      {!list.loading && !list.data && <LoadProblem connection={list.connection} message={list.error} onRetry={() => void list.reload()} />}
      {!!list.data && !!list.error && <StaleNote message={list.error} onRetry={() => void list.reload()} />}
      {off && (
        <StatePanel testID="invest-baskets-off" icon={<Boxes size={28} color={color.brand} strokeWidth={1.8} />} title="السلال غير متاحة الآن"
          body="أوقفت الإدارة السلال. مشاركاتكِ القائمة مستمرة كما هي." action={<Button small variant="secondary" title="مشاركاتي" onPress={() => nav.replace({ k: "positions" })} />} />
      )}
      {!!list.data && !off && !rows.length && (
        <StatePanel testID="invest-baskets-empty" icon={<Boxes size={28} color={color.brand} strokeWidth={1.8} />} title="لا سلال معروضة الآن"
          body="السلة مجموعة منتجات تُؤكَّد معاً: الكل أو لا شيء. تظهر هنا عندما تعرضها الإدارة." />
      )}
      {!off && !!rows.length && <Txt kind="small" tone="soft">السلة عدة منتجات بتأكيد واحد. تُؤكَّد مكوّناتها كلها معاً أو لا يُؤكَّد شيء، ولكل مكوّن شروطه.</Txt>}
      {!off && rows.map((basket, index) => (
        <PressCard key={basket.id} testID={`invest-basket-row-${index}`} style={{ padding: space.md, gap: space.sm }} onPress={() => nav.push({ k: "basket", id: basket.id })}
          label={`${basket.title}، ${itemsLine(basket)}، الأصل ${hidden ? "مخفي" : money(basket.principal, home.currency)}${basket.available ? "" : "، غير متاحة الآن"}`} hint="يفتح معاينة السلة">
          <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
            <View style={{ flexDirection: "row-reverse" }}>
              {basket.items.slice(0, 3).map((item, i) => <View key={i} style={{ marginLeft: i === Math.min(basket.items.length, 3) - 1 ? 0 : -14 }}><Thumb uri={item.product.image} name={item.product.name} size={44} /></View>)}
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{basket.title}</Txt>
              <Txt kind="caption" tone="soft">{itemsLine(basket)}</Txt>
            </View>
            {!basket.available && <StateBadge label="غير متاحة الآن" meaning="attention" align="auto" />}
          </View>
          {!!basket.note && <Txt kind="caption" tone="soft" numberOfLines={2}>{basket.note}</Txt>}
          {!basket.available && !!basket.reason && <Txt kind="caption" tone="warning">{basket.reason}</Txt>}
          <View style={[rtl, { justifyContent: "space-between", gap: space.sm }]}>
            <Txt kind="caption" tone="soft">أصل السلة</Txt>
            <Txt style={[{ fontFamily: "ArabicBold" }, tabular]}>{money(basket.principal, home.currency, hidden)}</Txt>
          </View>
        </PressCard>
      ))}
    </Page>
  );
}

// ---- One basket ---------------------------------------------------------------------------------------------------------
export function BasketScreen({ id }: { id: string }) {
  const { owner, home, hidden, requireVerification, changed, nav } = useInvest();
  const haptic = useKitHaptics();
  const slideLabel = useSlideLabel("اسحبي لتأكيد السلة");
  const notify = useNotify();
  const read = useLoaded(() => investApi.basketPreview(id), [id]);
  const [result, setResult] = useState<BasketResult | null>(null);
  const [done, setDone] = useState(false);
  const [notice, setNotice] = useState("");
  const write = usePendingWrite<BasketDraft, BasketResult>({ storageKey: draftKey(owner, "basket"), valid: validBasket,
    call: (draft) => investApi.basketConfirm(draft.id, draft.basket, draft.revision, draft.terms), verify: requireVerification ? "تأكيد السلة" : null });
  useBackGuard(() => write.busy);
  const currency = home.currency;
  const amount = (n: number) => money(n, currency, hidden);
  const finish = (confirmed: BasketResult) => {
    notify(true); changed();
    confirmed.positions.forEach(rememberPosition);
    setDone(true);
    // The slide shows its done state for a beat, then the receipt takes the screen's place.
    setTimeout(() => setResult(confirmed), 400);
  };
  async function send(retry: boolean) {
    const preview = read.data;
    if (!retry && (!preview || !preview.allowed)) return;
    setNotice("");
    const sent = await write.send(retry ? null : { basket: id, title: preview!.basket.title, revision: preview!.basket.revision, terms: preview!.basket.items.map((item) => item.terms_id), principal: preview!.basket.principal });
    if (sent.ok) { finish(sent.result); return; }
    // A lost reply is not a failure: nothing is known yet, so nothing is signalled.
    if (sent.outcome !== "refused" && sent.outcome !== "moved" && sent.outcome !== "off") return;
    notify(false);
    // Refused, moved or switched off: nothing was confirmed. A fresh preview replaces the one on screen.
    if (sent.outcome === "moved") setNotice(sent.message);
    if (sent.outcome !== "refused") changed();
    void read.reload();
  }

  if (result) return (
    <Page testID="invest-basket-done" footer={<Button title="كل مشاركاتي" onPress={() => nav.returnTo({ k: "positions" })} />}>
      <ReceiptPaper testID="invest-basket-receipt" fresh title="تأكدت السلة كلها" reference={result.basket.reference}>
        <Line label="السلة" value={result.basket.title} />
        <Line label="المشاركات المسجَّلة" value={String(result.positions.length)} />
        <Divider dashed />
        <TermLine text="أُكِّدت مكوّنات السلة كلها معاً، وسُجِّلت كل واحدة مشاركةً مستقلة تتابعينها بحالتها." />
      </ReceiptPaper>
      {result.positions.map((position) => (
        <PressCard key={position.id} testID={`invest-basket-position-${position.position_no}`} style={{ padding: space.md }} onPress={() => nav.push({ k: "position", id: position.id })}
          label={`${position.product.name}، ${piecesCount(position.pieces ?? 0)}، ${positionLabel(position.status, position.status_label)}`} hint="يفتح المشاركة">
          <View style={[rtl, { gap: space.md }]}>
            <Thumb uri={position.product.image} name={position.product.name} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={1}>{position.product.name}</Txt>
              <Txt kind="caption" tone="soft">{piecesCount(position.pieces ?? 0)} · {amount(position.principal)}</Txt>
            </View>
            <StateBadge label={positionLabel(position.status, position.status_label)} meaning={positionMeaning(position.status)} align="auto" />
          </View>
        </PressCard>
      ))}
    </Page>
  );
  if (write.pending === undefined || read.loading) return <Page><DetailSkeleton rows={6} /></Page>;
  if (write.pending) return (
    <Page testID="invest-basket-pending">
      {/* The contract has no read of a basket confirmation by its request id, so no check is offered: she is asked plainly. */}
      <PendingPanel title="سلة لم يصلنا تأكيدها" state={write} onCheck={() => {}} onRun={() => void send(true)} onDrop={() => void write.drop()}>
        <Line label="السلة" value={write.pending.title} />
        <Line label="المكوّنات" value={String(write.pending.terms.length)} />
        <Line label="أصل السلة" value={amount(write.pending.principal)} strong />
      </PendingPanel>
    </Page>
  );
  const preview = read.data;
  if (!preview) return <Page><LoadProblem connection={read.connection} message={read.error} onRetry={() => void read.reload()} /></Page>;

  const basket = preview.basket;
  const limited = limitedHome(home);
  const allowed = preview.allowed && !limited && !read.refreshing;
  const policies = Array.from(new Set(basket.items.map((item) => item.team_policy)));
  return (
    <Page testID="invest-basket" refreshing={read.refreshing} onRefresh={() => void read.reload()} footer={!limited ? (
      <SlideToConfirm testID="invest-basket-slide" thumbTestID="invest-basket-thumb" label={slideLabel} busyLabel="جارٍ تأكيد السلة…" doneLabel="تأكدت السلة"
        failedLabel="لم تُنفَّذ، اسحبي مرة أخرى" accessibilityLabel={`تأكيد سلة ${basket.title} بمبلغ ${money(basket.principal, currency)}، كل مكوّناتها أو لا شيء`}
        accessibilityHint="اسحبي الزر إلى اليسار أو انقري مرتين للتأكيد" busy={write.busy} done={done} disabled={!allowed && !write.busy && !done} onConfirm={() => send(false)} onHaptic={haptic} />
    ) : undefined}>
      {!!read.error && <StaleNote message={read.error} onRetry={() => void read.reload()} />}
      {!!notice && <Banner tone="warning" message={notice} />}
      {!!write.error && <Banner tone="danger" message={write.error} />}
      <Panel testID="invest-basket-card" style={{ gap: space.sm }}>
        <Txt kind="heading" accessibilityRole="header">{basket.title}</Txt>
        {!!basket.note && <Txt kind="small" tone="soft">{basket.note}</Txt>}
        <Txt kind="caption" tone="soft">{itemsLine(basket)}</Txt>
      </Panel>
      {!preview.allowed && !(preview.shortfall > 0) && <Banner tone="warning" animate={false} message={preview.reason || basket.reason || "لا يمكن تأكيد هذه السلة الآن."} />}
      {!preview.allowed && preview.shortfall > 0 && <Shortfall testID="invest-basket-shortfall" shortfall={preview.shortfall} currency={currency} go={nav.push} purpose={`لتأكيد سلة «${basket.title}»`} />}

      <View style={{ gap: space.sm }}>
        <Txt kind="small" tone="soft">مكوّنات السلة وشروط كلٍّ منها</Txt>
        {basket.items.map((item, index) => (
          <Panel key={`${item.terms_id}-${index}`} testID={`invest-basket-item-${index}`} style={{ gap: space.sm, padding: space.md }}>
            <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
              <Thumb uri={item.product.image} name={item.product.name} size={52} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{item.product.name}</Txt>
                <Txt kind="caption" tone="brand">{piecesCount(item.pieces)}</Txt>
              </View>
              {!item.allowed && <StateBadge label="غير متاح" meaning="attention" align="auto" />}
            </View>
            <Line label="تكلفة القطعة" value={amount(item.unit_cost)} />
            <Line label="ربح القطعة الثابت" value={amount(item.unit_profit)} tone="gold" />
            <Line label="إصدار الشروط" value={String(item.terms_version)} />
            {policies.length > 1 && !!teamLine(item.team_policy, home.role === "supervisor") && <TermLine text={teamLine(item.team_policy, home.role === "supervisor")} />}
            {!item.allowed && <Txt kind="caption" tone="warning">{item.reason || "هذا المكوّن غير متاح الآن، فلا تُؤكَّد السلة."}</Txt>}
          </Panel>
        ))}
      </View>

      <Panel tone="soft" testID="invest-basket-terms" style={{ gap: space.sm, padding: space.md }}>
        <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>شروط تقرئينها قبل التأكيد</Txt>
        <TermLine tone="gold" text="تُؤكَّد مكوّنات السلة كلها معاً أو لا يُؤكَّد شيء: لا استبدال لمنتج ولا قبول جزئي." />
        <TermLine testID="invest-basket-no-cancel" text={noCancelLine} />
        <TermLine text={selfExclusionLine} />
        {policies.length === 1 && !!teamLine(policies[0], home.role === "supervisor") && <TermLine text={teamLine(policies[0], home.role === "supervisor")} />}
        <TermLine text={settlementLine} />
        <TermLine text="كل مكوّن يُسجَّل مشاركةً مستقلة بشروطه المعروضة هنا." />
      </Panel>

      <Panel testID="invest-basket-totals" style={{ gap: space.sm }}>
        <Line testID="invest-basket-principal" label="أصل السلة" value={amount(basket.principal)} strong />
        <Shift testID="invest-basket-wallet" label={WALLET_NAME} before={preview.wallet.before} after={preview.wallet.after} currency={currency} hidden={hidden} tone="down" />
        <Divider dashed />
        <Txt kind="caption" tone="soft">عند اكتمال بيع قطع السلة كلها وتسويتها</Txt>
        <Line label="الربح عند الاكتمال" value={amount(basket.profit_at_completion)} tone="gold" note="ليس رصيداً الآن: يتحقق قطعةً قطعةً مع كل تسوية." />
      </Panel>
    </Page>
  );
}
