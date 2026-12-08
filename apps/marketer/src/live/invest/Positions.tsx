// «مشاركاتي»: the list of participations and one participation with its four states, what it has paid back so far
// (principal and profit, always apart), its settlements day by day and its events.
//
// - The four states (waiting for a sale, reserved for an order, waiting for settlement, settled) are the server's counts.
//   The bar moves from the counts this phone last showed to the new ones once, when a confirmed change arrives; a re-read
//   with the same counts moves nothing.
// - Recovered principal and realized profit each have their own card. Nothing that includes principal is called «ربح».
// - A participation right after the server confirmed it opens as its receipt (`fresh`), once.
// - There is no edit and no cancel unless the server says `can.cancel` (a collective subscription while its campaign is
//   still open).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { CalendarCheck, Layers, RotateCcw, TrendingUp } from "lucide-react-native";
import { Segmented, StageTrack, StatePanel, EventTimeline, type StageTone } from "@naturecare/ui";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { ServerError } from "../api";
import { StateBadge } from "../parts";
import { Sheet } from "../storefront/controls";
import { vault } from "../vault";
import { investApi } from "./api";
import { limitedHome } from "./gate";
import { modelName, piecesCount, positionLabel, positionMeaning, positionsCount, selfExclusionLine, sharesCount, teamLine } from "./labels";
import { DetailSkeleton, Divider, FigureTile, Line, ListPage, LoadProblem, money, Page, Panel, PendingPanel, PressCard, ReceiptPaper, RowsSkeleton, rtl, spokenMoney, StaleNote, tabular, TermLine, Thumb, when } from "./parts";
import { useCloseWhenFree } from "./Picker";
import { draftKey } from "./rules";
import { useBackGuard, useInvest, useLoaded } from "./session";
import type { Position, Progress } from "./types";
import { dayTitle, mergeRows, positionUnits, progressModel, seenKey, settlementDays } from "./view";
import { usePendingWrite } from "./write";

// Participations the server has just returned in this visit: their screen opens on them at once.
const justRead = new Map<string, Position>();
export const rememberPosition = (position: Position) => { justRead.set(position.id, position); return position; };

export const stageTones: StageTone[] = ["idle", "info", "gold", "done"];
const stageParts = (progress: Progress | null | undefined) => {
  const model = progressModel(progress);
  return { model, parts: model.parts.map((part, index) => ({ key: part.key, label: part.label, count: part.count, tone: stageTones[index], hint: part.hint })) };
};
const unitWord = (position: Pick<Position, "model">) => (position.model === "collective" ? "وحدة" : "قطعة");
const sizeLine = (position: Position) => {
  const units = positionUnits(position);
  return units.unit === "shares" ? `${sharesCount(units.count)}${position.shares_total ? ` من ${position.shares_total}` : ""}` : piecesCount(units.count);
};

// ---- The list -------------------------------------------------------------------------------------------------------
export function PositionsScreen() {
  const { home, hidden, nav } = useInvest();
  const color = usePalette();
  const [state, setState] = useState<"active" | "done">("active");
  const first = useLoaded(() => investApi.positions(state, 0), [state]);
  const [more, setMore] = useState<{ rows: Position[]; loading: boolean; error: string }>({ rows: [], loading: false, error: "" });
  useEffect(() => { setMore({ rows: [], loading: false, error: "" }); }, [first.data]);
  const rows = useMemo(() => mergeRows(first.data?.rows ?? [], more.rows, first.data?.rows.length ?? 0), [first.data, more.rows]);
  const counts = first.data?.counts;
  const limited = limitedHome(home);
  const canStart = !limited && (home.features.selected || home.features.collective);
  const fetching = useRef(false);
  async function loadMore() {
    if (fetching.current) return;
    fetching.current = true;
    setMore((current) => ({ ...current, loading: true, error: "" }));
    try {
      const page = await investApi.positions(state, rows.length);
      setMore((current) => ({ rows: mergeRows(current.rows, page.rows, 1), loading: false, error: "" }));
    } catch (problem) { setMore((current) => ({ ...current, loading: false, error: (problem as Error).message || "تعذّر تحميل المزيد." })); }
    finally { fetching.current = false; }
  }
  const hasMore = !!first.data && rows.length < (first.data.total ?? 0);
  const tally = !!counts && !!rows.length;
  return (
    <ListPage testID="invest-positions" refreshing={first.refreshing} onRefresh={() => void first.reload()}
      data={rows} keyExtractor={(position) => position.id} extraData={hidden}
      // The next page arrives as she nears the end; after a failure, only her tap on «عرض المزيد» asks again.
      onEndReached={() => { if (hasMore && !more.loading && !more.error) void loadMore(); }}
      renderItem={(position) => {
        const stages = stageParts(position.progress);
        const label = positionLabel(position.status, position.status_label);
        return (
          <View style={{ paddingTop: space.md }}>
          <PressCard testID={`invest-position-row-${position.position_no}`} style={{ padding: space.md, gap: space.sm }}
            onPress={() => { rememberPosition(position); nav.push({ k: "position", id: position.id }); }}
            label={`${position.product.name}، ${modelName(position.model)}، ${sizeLine(position)}، ${label}، الأصل ${hidden ? "مخفي" : money(position.principal, position.currency)}`} hint="يفتح تفاصيل المشاركة">
            <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
              <Thumb uri={position.product.image} name={position.product.name} size={52} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{position.product.name}</Txt>
                <Txt kind="caption" tone="soft">{modelName(position.model)} · {sizeLine(position)}</Txt>
                <Txt kind="caption" tone="faint" style={{ writingDirection: "ltr", textAlign: "right" }}>{position.reference}</Txt>
              </View>
              <StateBadge label={label} meaning={positionMeaning(position.status)} align="auto" />
            </View>
            {stages.model.total > 0 && position.status !== "cancelled" && <StageTrack compact unit={unitWord(position)} parts={stages.parts} />}
            <View style={[rtl, { justifyContent: "space-between", gap: space.sm }]}>
              <Txt kind="caption" tone="soft">أصل المشاركة</Txt>
              <Txt style={[{ fontFamily: "ArabicBold" }, tabular]}>{money(position.principal, position.currency, hidden)}</Txt>
            </View>
          </PressCard>
          </View>
        );
      }}
      more={hasMore || tally ? <>
        {hasMore && <>
          {!!more.error && <Banner tone="warning" message={more.error} />}
          <Button variant="ghost" title="عرض المزيد" loading={more.loading} onPress={() => void loadMore()} />
        </>}
        {tally && <Txt kind="caption" tone="faint" style={{ textAlign: "center" }}>{state === "active" ? positionsCount(counts?.active ?? 0) + " نشطة" : positionsCount(counts?.done ?? 0) + " منتهية"}</Txt>}
      </> : null}
      header={<>
      <Segmented testID="invest-positions-tabs" label="حالة المشاركات" value={state} onChange={setState} options={[
        { key: "active", label: counts ? `نشطة (${counts.active})` : "نشطة", testID: "invest-positions-active" },
        { key: "done", label: counts ? `منتهية (${counts.done})` : "منتهية", testID: "invest-positions-done" },
      ]} />
      {first.loading && <RowsSkeleton count={3} />}
      {!first.loading && !first.data && <LoadProblem connection={first.connection} message={first.error} onRetry={() => void first.reload()} />}
      {!!first.data && !!first.error && <StaleNote message={first.error} onRetry={() => void first.reload()} />}
      {!!first.data && !rows.length && (
        <StatePanel testID="invest-positions-empty" icon={<Layers size={28} color={color.brand} strokeWidth={1.8} />}
          title={state === "active" ? "لا مشاركات نشطة" : "لا مشاركات منتهية بعد"}
          body={state === "active" ? "عند تأكيد مشاركة تظهر هنا مع حالة كل قطعة فيها." : "المشاركات المكتملة والمقفلة والملغاة تُحفظ هنا."}
          action={state === "active" && canStart ? <Button small variant="secondary" title={home.features.selected ? "استثماري المختار" : "الفرص الجماعية"}
            onPress={() => nav.push({ k: home.features.selected ? "products" : "campaigns" })} /> : undefined} />
      )}
      </>} />
  );
}

// ---- One participation ------------------------------------------------------------------------------------------------
type CancelDraft = { position: string; reason: string };
const validCancel = (v: Record<string, unknown>) => typeof v.position === "string" && typeof v.reason === "string";

export function PositionScreen({ id, fresh }: { id: string; fresh: boolean }) {
  const { owner, home, hidden, changed, nav } = useInvest();
  const color = usePalette();
  const notify = useNotify();
  const [position, setPosition] = useState<Position | undefined>(() => justRead.get(id));
  const [failure, setFailure] = useState<{ message: string; connection: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // What the bar shows and what it moves from. `from` is what this phone showed last for this participation (kept on
  // the phone between visits), or what was on screen a moment ago when a refresh brings new counts; null while there
  // is nothing to move from. A re-read with the same counts changes nothing here, so nothing moves twice.
  const [track, setTrack] = useState<{ shown: string; from: number[] | null } | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const cancel = usePendingWrite<CancelDraft, Position>({ storageKey: draftKey(owner, "collectiveCancel"), valid: validCancel,
    call: (draft) => investApi.collectiveCancel(draft.position, draft.id, draft.reason),
    // Reading the participation answers whether the cancellation arrived: it is `cancelled`, or it is not.
    check: (draft) => investApi.position(draft.position).then((answer) => (answer.status === "cancelled" ? answer : null)) });
  const read = useCallback((): Promise<Position | null> => investApi.position(id).then(
    (answer) => {
      const next = rememberPosition(answer);
      if (alive.current) { setPosition(next); setFailure(null); setLoading(false); }
      return next;
    },
    (problem: ServerError) => {
      if (alive.current) { setFailure({ message: problem?.message || "تعذّر فتح المشاركة.", connection: !!problem?.connection }); setLoading(false); }
      return null;
    },
  ), [id]);
  const load = (quiet = false) => { if (!quiet) setLoading(true); setFailure(null); return read(); };
  // A participation opened from a list carries no settlements or events: it is read in full, quietly.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void read(); }, [id]);

  const counts = position ? [position.progress?.waiting ?? 0, position.progress?.reserved ?? 0, position.progress?.awaiting_settlement ?? 0, position.progress?.settled ?? 0] : null;
  const countsKey = counts?.join(",") ?? "";
  const storeKey = seenKey(owner, "position:" + id);
  if (track && countsKey && track.shown !== countsKey) setTrack({ shown: countsKey, from: track.shown.split(",").map(Number) });
  const tracked = track !== null;
  useEffect(() => {
    if (!countsKey) return;
    if (tracked) { void vault.set(storeKey, countsKey).catch(() => {}); return; }
    let current = true;
    void vault.get<string>(storeKey).then((seen) => {
      if (!current) return;
      setTrack({ shown: countsKey, from: typeof seen === "string" && /^\d+(,\d+){3}$/.test(seen) && seen !== countsKey ? seen.split(",").map(Number) : null });
      if (seen !== countsKey) void vault.set(storeKey, countsKey).catch(() => {});
    }).catch(() => { if (current) setTrack({ shown: countsKey, from: null }); });
    return () => { current = false; };
  }, [countsKey, storeKey, tracked]);
  useBackGuard(() => cancel.busy);

  if (!position) return <Page>{failure && !loading ? <LoadProblem connection={failure.connection} message={failure.message} onRetry={() => void load()} /> : <DetailSkeleton rows={6} />}</Page>;
  const currency = position.currency || home.currency;
  const label = positionLabel(position.status, position.status_label);
  const stages = stageParts(position.progress);
  const unit = unitWord(position);
  const days = settlementDays(position.settlements);
  const events = [...(position.events ?? [])].reverse();
  const collective = position.model === "collective";
  const cancelled = position.status === "cancelled";
  const amount = (n: number) => money(n, currency, hidden);
  const refresh = async () => { const before = countsKey + position.status; const read = await load(); if (read && [read.progress?.waiting ?? 0, read.progress?.reserved ?? 0, read.progress?.awaiting_settlement ?? 0, read.progress?.settled ?? 0].join(",") + read.status !== before) changed(); };
  // `reason` null: the pending cancellation is sent again (her explicit choice). `check`: only the read-only check.
  async function sendCancel(reason: string | null, check = false) {
    const result = check ? await cancel.resolve() : await cancel.send(reason == null ? null : { position: position!.id, reason });
    if (result.ok) { notify(true); setPosition(rememberPosition(result.result)); changed(); return true; }
    // A lost reply is not a failure: nothing is known yet, so nothing is signalled.
    if (result.outcome === "refused" || result.outcome === "moved" || result.outcome === "off") { notify(false); if (result.outcome !== "refused") { void load(true); changed(); } }
    return false;
  }

  if (cancel.pending && cancel.pending.position === id && !cancelling) return (
    <Page testID="invest-position-cancel-pending">
      <PendingPanel title="إلغاء اكتتاب لم يصلنا تأكيده" state={cancel} onCheck={() => void sendCancel(null, true)} onRun={() => void sendCancel(null)} onDrop={() => void cancel.drop()}>
        <Line label="المشاركة" value={position.reference} ltr />
        <Line label="المنتج" value={position.product.name} />
      </PendingPanel>
    </Page>
  );

  const facts = (
    <>
      <Line label="النوع" value={modelName(position.model)} />
      <Line label={collective ? "حصصكِ" : "عدد القطع"} value={sizeLine(position)} />
      <Line label="أصل المشاركة" value={amount(position.principal)} strong />
      <Line label={collective ? "تكلفة الوحدة" : "تكلفة القطعة"} value={amount(position.unit_cost)} />
      <Line label={collective ? "ربح الوحدة الثابت" : "ربح القطعة الثابت"} value={amount(position.unit_profit)}
        note={collective ? "نصيبكِ منه بنسبة حصصكِ من الدفعة، بعد بيع الوحدة وتسليمها وتحصيل ثمنها." : "يُصرف عن كل قطعة بعد بيعها وتسليمها وتحصيل ثمنها."} />
      <Line label="تاريخ التأكيد" value={when(position.confirmed_at)} ltr />
      {position.terms_version != null && <Line label="إصدار الشروط" value={String(position.terms_version)} />}
      {!!position.campaign && <Line label="الفرصة" value={position.campaign.title} note={position.campaign.reference} />}
      {!!position.basket && <Line label="السلة" value={position.basket.title} note={position.basket.reference} />}
    </>
  );
  return (
    <Page testID="invest-position" refreshing={loading} onRefresh={() => void refresh()}>
      {!!failure && <StaleNote message={failure.connection ? "تعذّر الاتصال." : failure.message} onRetry={() => void load()} />}
      {fresh ? (
        <ReceiptPaper testID="invest-position-receipt" fresh title={collective ? "تم تسجيل اكتتابكِ" : "تأكدت مشاركتكِ"} reference={position.reference}
          status={<StateBadge label={label} meaning={positionMeaning(position.status)} align="auto" />}>
          <View style={[rtl, { gap: space.md }]}>
            <Thumb uri={position.product.image} name={position.product.name} size={52} />
            <Txt style={{ flex: 1, fontFamily: "ArabicBold" }} numberOfLines={2}>{position.product.name}</Txt>
          </View>
          {facts}
          <Divider dashed />
          <TermLine text={collective && position.status === "held"
            ? "المبلغ محجوز من محفظتكِ حتى تُفعَّل الفرصة. يمكنكِ إلغاء الاكتتاب ما دام مفتوحاً."
            : "خُصم أصل المشاركة من محفظة استثماراتكِ. يعود الأصل ويُصرف الربح مع كل تسوية يومية لما يُباع ويُحصَّل."} />
        </ReceiptPaper>
      ) : (
        <Panel testID="invest-position-card" style={{ gap: space.md }}>
          <View style={[rtl, { gap: space.md, alignItems: "flex-start" }]}>
            <Thumb uri={position.product.image} name={position.product.name} size={60} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Txt style={{ fontFamily: "ArabicBold" }} numberOfLines={2}>{position.product.name}</Txt>
              <Txt selectable kind="caption" tone="soft" style={{ writingDirection: "ltr", textAlign: "right" }} accessibilityLabel={`المرجع ${position.reference}`}>{position.reference}</Txt>
            </View>
            <StateBadge label={label} meaning={positionMeaning(position.status)} align="auto" />
          </View>
          {facts}
        </Panel>
      )}

      {cancelled ? (
        <Panel tone="soft" testID="invest-position-cancelled" style={{ padding: space.md }}>
          <Txt kind="small" tone="soft">أُلغيت هذه المشاركة، وعاد مبلغها إلى المتاح في محفظتكِ. قيد الردّ ظاهر في سجل المحفظة.</Txt>
        </Panel>
      ) : (
        <>
          {collective && position.status === "held" && (
            <Panel tone="gold" testID="invest-position-held" style={{ gap: space.xs, padding: space.md }}>
              <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>بانتظار تفعيل الفرصة</Txt>
              <Txt kind="small" tone="soft">مبلغ اكتتابكِ محجوز وليس ضمن المتاح. يبدأ البيع والتسوية بعد تفعيل الفرصة؛ لا موعد نعد به هنا.</Txt>
            </Panel>
          )}
          {stages.model.total > 0 && (
            <Panel testID="invest-position-progress" style={{ gap: space.md }}>
              <View style={{ gap: 2 }}>
                <Txt style={{ fontFamily: "ArabicBold" }}>{collective ? "أين وصلت وحدات الدفعة" : "أين وصلت قطعكِ"}</Txt>
                {collective && <Txt kind="caption" tone="soft">الأعداد لوحدات الدفعة كلها؛ نصيبكِ منها بنسبة حصصكِ.</Txt>}
              </View>
              {/* The bar waits for what this phone showed last, so a confirmed change is drawn as a change, once. */}
              <StageTrack testID="invest-position-stages" unit={unit} parts={stages.parts} from={track?.from ?? null} current={stages.model.current} key={track ? "ready" : "reading"} />
            </Panel>
          )}
          <View style={{ gap: space.sm }}>
            <Txt kind="small" tone="soft">ما عاد إليكِ حتى الآن (كلٌّ على حدة)</Txt>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
              <FigureTile testID="invest-position-recovered" icon={RotateCcw} label="الأصل المسترد" value={amount(position.recovered_principal)} spoken={spokenMoney(position.recovered_principal, currency, hidden)}
                note={`من أصل ${hidden ? "مخفي" : money(position.principal, currency)}`} />
              <FigureTile testID="invest-position-profit" icon={TrendingUp} tone="success" label="الربح المحقق" value={amount(position.realized_profit)} spoken={spokenMoney(position.realized_profit, currency, hidden)}
                note="صُرف في التسويات" />
            </View>
            <Panel style={{ padding: space.md }}>
              <Line testID="invest-position-remaining" label="أصل لم يُسترد بعد" value={amount(position.remaining_principal)} note="ليس رصيداً متاحاً؛ يعود مع تسوية ما يُباع." />
            </Panel>
          </View>
        </>
      )}

      {!cancelled && (
        <Panel testID="invest-position-settlements" style={{ gap: space.md }}>
          <View style={[rtl, { gap: space.sm }]}><CalendarCheck size={18} color={color.brand} strokeWidth={1.8} aria-hidden /><Txt style={{ flex: 1, fontFamily: "ArabicBold" }}>التسويات اليومية</Txt></View>
          {!days.length && <Txt kind="small" tone="soft">لم تُصرف تسوية بعد. تظهر هنا كل تسوية بيومها، والأصل والربح فيها كلٌّ على حدة.</Txt>}
          {days.map((day, index) => (
            <View key={day.day} style={{ gap: space.xs }}>
              {index > 0 && <Divider />}
              <View style={[rtl, { justifyContent: "space-between", gap: space.sm }]}>
                <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{dayTitle(day.day)}</Txt>
                <Txt kind="caption" tone="soft">{collective ? `${day.pieces} وحدة` : piecesCount(day.pieces)}</Txt>
              </View>
              <Line label="أصل مسترد" value={amount(day.principal)} />
              <Line label="ربح محقق" value={amount(day.profit)} tone="gold" />
              <Txt kind="caption" tone="faint" style={{ writingDirection: "ltr", textAlign: "right" }}>{day.rows.map((row) => row.reference).filter((ref, i, all) => all.indexOf(ref) === i).join(" · ")}</Txt>
            </View>
          ))}
        </Panel>
      )}

      {/* The exclusion of her own orders belongs to «المختار» and baskets only: a collective formula has no such filter. */}
      {!collective && !cancelled && (
        <Panel tone="soft" testID="invest-position-terms" style={{ gap: space.sm, padding: space.md }}>
          <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>شروط هذه المشاركة كما اعتُمدت</Txt>
          <TermLine text={selfExclusionLine} />
          {position.team_policy != null && !!teamLine(position.team_policy, home.role === "supervisor") && <TermLine text={teamLine(position.team_policy, home.role === "supervisor")} />}
        </Panel>
      )}

      {!!events.length && (
        <Panel testID="invest-position-events" style={{ gap: space.md }}>
          <Txt kind="small" tone="soft">سجل المشاركة</Txt>
          <EventTimeline items={events.map((event, index) => ({ key: `${event.at}-${index}`, title: event.label, meta: when(event.at), note: event.note,
            meaning: event.kind === "cancelled" ? "info" : event.kind === "settled" || event.kind === "completed" ? "done" : "info" }))} />
        </Panel>
      )}

      {fresh && <Button title="كل مشاركاتي" onPress={() => nav.returnTo({ k: "positions" })} />}
      {!!cancel.error && !cancelling && <Banner tone="danger" message={cancel.error} />}
      {position.can?.cancel && <Button variant="ghost" title="إلغاء الاكتتاب" onPress={() => { cancel.setError(""); setCancelling(true); }} />}
      {cancelling && <CancelSheet position={position} busy={cancel.busy} error={cancel.error} onClose={() => setCancelling(false)} onSend={sendCancel} />}
    </Page>
  );
}

function CancelSheet({ position, busy, error, onClose, onSend }: { position: Position; busy: boolean; error: string; onClose: () => void; onSend: (reason: string) => Promise<boolean> }) {
  const { hidden } = useInvest();
  const [reason, setReason] = useState("");
  const { closer, close } = useCloseWhenFree(busy);
  // Whatever the answer (done, refused, or no answer at all) the sheet closes: the screen under it then shows the
  // cancelled participation, the refusal, or the pending operation with its one safe way forward.
  const send = async () => { await onSend(reason.trim()); close(); };
  return (
    <Sheet title="إلغاء الاكتتاب" busy={busy} onClose={onClose} closeRef={closer}
      footer={<><Button variant="danger" title="تأكيد إلغاء الاكتتاب" loading={busy} onPress={() => void send()} /><Button variant="ghost" title="تراجع" disabled={busy} onPress={close} /></>}>
      <Txt tone="soft">يُلغى اكتتابكِ {position.reference} ويعود {money(position.principal, position.currency, hidden)} إلى المتاح في محفظة استثماراتكِ. الإلغاء متاح ما دام الاكتتاب مفتوحاً فقط.</Txt>
      <Field label="سبب الإلغاء (اختياري)" value={reason} onChangeText={setReason} maxLength={200} multiline />
      {!!error && <Banner tone="danger" message={error} />}
    </Sheet>
  );
}
