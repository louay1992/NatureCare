// «نقاطي ومستواي» (review NC355-13, decision 13): her points and her level from her own sales (supervisor_points), and
// redeeming them for the club rewards (owner, 13 December 2026). A leader account has no marketer membership, so the
// club's lots never hold them; they follow the club rules: the points of each delivered piece, less the pieces
// returned, each credit ending on the date fixed when it was earned; her level is the club tier her points of the last
// `level_days` reach. She redeems through the club's own sheet and pipeline: the same rewards, costs, stock, delivery,
// admin decisions and request journey as a marketer; store vouchers are spent at a marketer checkout, so they are shown
// as not for her account.
//
// Phone first: her tier symbol on a hero card with the way to the next tier and her points counted up; the rewards with
// what each asks of her; her requests; then her sales that earned the points, newest first, paged on (time, id). A page
// joins the list only while her totals are the same; when her points changed between pages the list and the totals are
// read again together (review NC355-118). Motion: the app's record transition on entry; the tier symbol plays its scene
// once, the counter rolls to her points and the bar fills to her place; the sheets rise and fall with the kit. Reduced
// motion (app or system): each is drawn settled. Points are not money, so «إخفاء المبالغ» leaves them; it masks a cash
// reward's amount.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TeamScroll, TeamPageEnd } from "./TeamScroll";
import { Pressable, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { MeaningBadge, MetricTile, PumpCounter, StatePanel } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { formatDay, keepUnit, pointsCount, pointsUnit } from "../../design/format";
import { usePalette, useTextScale, useJasmine } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { ServerError } from "../api";
import { Progress } from "../plus/Progress";
import { claimStage } from "../plus/RewardsTab";
import { Sheet } from "../storefront/controls";
import { usePointSheets } from "./pointSheets";
import { RankBadge } from "../rank/RankBadge";
import { AnimatedChevron, Collapsible } from "../storefront/ClubParts";
import { rewardLabel } from "../storefront/club";
import { vault } from "../vault";
import { supervisor, type PointRow, type PointsClaim, type PointsReward, type RewardRecipient, type SupervisorPoints } from "./data";
import { claimFor, pendingList, reconcile, shown, submit, type ClaimStore, type PendingClaim, type Recovered } from "./redeemQueue";
import { useLoad } from "./useLoad";
import { nextPoints, POINT_STATES, pointRowLine, pointsDebt, pointsExpiry, pointsLeft, pointsLevel, rewardState, startPoints, type PointsList } from "./points";
import { ListCard, Loading, message, Problem, ScreenHeader, StaleProblem } from "./parts";

/** A refusal the server gave for good: the same request will never be accepted, so the phone may forget it. */
const final = (e: unknown) => e instanceof ServerError && e.definitive;
const MEANING = { brand: "done", soft: "info", warning: "attention", danger: "problem" } as const;

export function PointsScreen({ owner, name, hidden, onBack, onNewSale, openRewards }: {
  owner: string; name: string; hidden: boolean; onBack: () => void; onNewSale: () => void; openRewards?: () => void;
}) {
  const palette = usePalette();
  const notify = useNotify();
  const jasmine = useJasmine();
  const largeText = useTextScale() * useWindowDimensions().fontScale >= 1.2;
  const first = useLoad(() => supervisor.points(), "points");
  const [how, setHow] = useState(false);
  // Later pages belong to the first page they followed: a new read drops them, and a late page of an earlier read is ignored.
  const [more, setMore] = useState<{ of?: SupervisorPoints; list?: PointsList; state: "idle" | "busy" | "failed" }>({ state: "idle" });
  const [drifted, setDrifted] = useState(false);
  // The answer of a request she just made or replayed stays on screen until a read after it answers (NC355-120).
  const [recovered, setRecovered] = useState<Recovered<SupervisorPoints>>();
  const p = shown(first.data, recovered);
  const own = p && more.of === p ? more : { state: "idle" as const, list: undefined };
  const list = p ? own.list ?? startPoints(p) : null;
  const level = p ? pointsLevel(p) : null;
  const left = list ? pointsLeft(list) : 0;
  const loadMore = async () => {
    const of = p, last = list?.rows[list.rows.length - 1];
    if (!of || !list || !last || own.state === "busy") return;
    setDrifted(false);
    setMore({ of, list, state: "busy" });
    try {
      const page = await supervisor.points(last);
      const next = nextPoints(list, page);
      if (next === "drift") { setDrifted(true); setMore({ state: "idle" }); first.reload(); return; }
      setMore((m) => (m.of === of ? { of, list: next, state: "idle" } : m));
    } catch {
      setMore((m) => (m.of === of ? { ...m, state: "failed" } : m));
    }
  };

  // Redeeming (review NC355-120): each request is kept on the phone by its own id before it leaves, and stays there
  // until the server answered for it, so a lost answer is asked again with the same id and never charged twice. A
  // request still waiting is asked again before any new one leaves, a refusal drops only the request refused, and the
  // list survives a restart (redeemQueue).
  const key = "supervisor-redeem." + owner;
  const store = useMemo<ClaimStore>(() => ({
    read: async () => pendingList(await vault.get<unknown>(key)),
    write: (list) => (list.length ? vault.set(key, list) : vault.remove(key)),
  }), [key]);
  const send = useCallback((c: PendingClaim) => supervisor.redeem(c.id, c.reward, c.cost, c.recipient as RewardRecipient), []);
  const lookup = useCallback((c: PendingClaim) => supervisor.redemptionResult(c.id, c.reward, c.cost, c.recipient as RewardRecipient), []);
  const lookupBatch = useCallback((claims: PendingClaim[]) => supervisor.redemptionResults(owner, claims), [owner]);
  const [chosen, setOffer] = useState<PointsReward>();
  // The offer on the sheet is the server's as it is now: a changed offer is shown changed, and her confirmation carries
  // the revision she sees (review NC355-122); one no longer listed stays as she opened it, and the server refuses it.
  const offer = chosen && (p?.rewards?.find((r) => r.id === chosen.id) ?? chosen);
  const [opened, setOpened] = useState<PointsClaim>();
  const needsSheets = !!(offer || opened);
  const sheets = usePointSheets(needsSheets);
  const { ClaimSheet, RewardSheet, recipientPhone } = sheets.data ?? {};
  const dismissLoading = () => { setOffer(undefined); setOpened(undefined); return true; };
  const [pending, setPending] = useState<PendingClaim[]>([]);
  const [recipient, setRecipient] = useState<RewardRecipient>({ name, phone: "", address: "" });
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);
  // The read on screen when an answer comes: that answer stays shown until a newer read replaces it.
  const data = useRef(first.data);
  useEffect(() => { data.current = first.data; });
  const reload = first.reload;
  const check = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setChecking(true);
    try {
      const r = await reconcile(store, lookup, undefined, lookupBatch);
      if (r.answer) { const answer = r.answer; setRecovered({ over: data.current, data: answer }); }
      if (r.settled) reload();
    } catch { /* the phone store is unreadable now: the list below stays as it was */ } finally {
      setPending(await store.read().catch(() => []));
      running.current = false;
      setChecking(false);
    }
  }, [store, lookup, lookupBatch, reload]);
  // Opening the screen and checking a pending receipt are read-only, including after a restart.
  useEffect(() => { void check(); }, [check]);
  async function redeem(offer: PointsReward) {
    if (!recipientPhone || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const claim = claimFor(await store.read(), offer.id, () => ({
        id: randomUUID(), reward: offer.id, cost: offer.points,
        recipient: { ...recipient, phone: recipientPhone(recipient.phone), expected_cash: offer.cash, expected_terms: offer.terms ?? "",
          expected_delivery: offer.delivery_method ?? "", expected_revision: offer.revision ?? "" },
      }));
      const before = await reconcile(store, lookup, claim.id, lookupBatch);
      if (before.answer) { const answer = before.answer; setRecovered({ over: data.current, data: answer }); }
      if (before.settled) first.reload();
      if (before.blocked) {
        setError("لم يصل بعد ردّ على استبدال سابق. تحققي من الاتصال ثم أعيدي المحاولة؛ لن تُخصم نقاطه مرتين.");
        notify(false);
        return;
      }
      setPending(await store.read());
      const next = await submit(store, send, final, claim);
      setRecovered({ over: data.current, data: next });
      setOffer(undefined);
      setOpened(next.claims?.find((x) => x.id === claim.id));
      setNotice("سُجّل الاستبدال. تابعي رحلة جائزتكِ من «طلبات الاستبدال».");
      notify(true);
      first.reload();
    } catch (e) {
      // The sheet stays open with her recipient draft and the message beside the action; the button retries. A changed
      // offer is read again and shown as it is now before she confirms it.
      setError(message(e));
      notify(false);
      if (final(e)) first.reload();
    } finally {
      setPending(await store.read().catch(() => []));
      running.current = false;
      setBusy(false);
    }
  }

  // Legacy requests saved before the shared store. Only this explicit action
  // can send a missing request. The automatic lookup never calls submit.
  async function retryOriginal(claim: PendingClaim) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const answer = await submit(store, send, final, claim);
      setRecovered({ over: data.current, data: answer });
      reload();
    } catch (e) {
      setError(message(e));
    } finally {
      setPending(await store.read().catch(() => [claim]));
      running.current = false;
      setBusy(false);
    }
  }

  const rewards = p?.rewards ?? [], claims = p?.claims ?? [];
  const debt = p ? pointsDebt(p) : "";
  return (
    <View style={{ flex: 1 }} testID="points-screen">
      <ScreenHeader title="نقاطي ومستواي" subtitle="من مبيعاتكِ باسمكِ" onBack={onBack} />
      {first.error && !p ? <Problem message={first.error} retry={first.reload} /> : !p || !list ? <Loading label="جارٍ تحميل نقاطكِ" count={3} /> : (
        <TeamScroll contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }} keyboardShouldPersistTaps="handled">
          {!!first.error && <StaleProblem message={first.error} retry={first.reload} testID="points-stale" />}
          {!!notice && <Banner tone="success" message={notice} />}
          {pending.length > 0 && (
            <Banner tone="warning" message="لم يصل بعد ردّ على استبدال سابق. نتحقق منه بالمعرّف نفسه، فلا تُخصم نقاطه مرتين."
              action={checking ? undefined : { title: "تحقّقي الآن", onPress: () => void check() }} />
          )}
          {!!error && !offer && <Banner tone="warning" message={error} />}
          {openRewards && !checking && pending.map((claim) => {
            const reward = rewards.find((item) => item.id === claim.reward);
            const label = reward ? rewardLabel(reward.name, reward.kind, hidden) : "الجائزة السابقة";
            return <Button key={claim.id} title={`تأكيد إعادة إرسال استبدال ${label} · ${pointsCount(claim.cost)} نقطة`}
              variant="secondary" disabled={busy} onPress={() => void retryOriginal(claim)} />;
          })}
          <ListCard testID="points-level">
            {level ? (
              <RankBadge rank={level} size="large" tone="surface" onPress={null} playToken={1}
                caption={`مستواكِ خلال آخر ${p.level_days} يوماً`} testID="points-rank" />
            ) : <Txt kind="title">نقاطي</Txt>}
            {level && <Progress value={level.progress} label="التقدم للمستوى التالي" testID="points-progress" />}
            {level && (
              <Txt kind="small" tone="soft" testID="points-next">
                {level.next ? `${pointsCount(level.remaining)} إنجاز للوصول إلى ${level.next.title}` : "وصلتِ إلى أعلى مستوى في النادي"}
              </Txt>
            )}
            <View style={{ flexDirection: "row-reverse", alignItems: "baseline", gap: space.sm }}>
              <PumpCounter value={Number(p.available)} color={palette.ink} size={34} currency={false} testID="points-available"
                accessibilityLabel={`نقاطكِ المتاحة للاستبدال ${pointsCount(Number(p.available))}`} />
              <Txt kind="small" tone="soft">{pointsUnit(Number(p.available))} متاحة للاستبدال</Txt>
            </View>
          </ListCard>

          <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
            <MetricTile index={0} label="في الطريق" value={pointsCount(Number(p.expected))} note="تُضاف عند التسليم" testID="points-expected" />
            <MetricTile index={1} label="مستوى آخر الأيام" value={pointsCount(Number(p.level_points))} note={`آخر ${p.level_days} يوماً`} testID="points-level-points" />
          </View>
          <Txt kind="small" tone={Number(p.expiring) > 0 ? "warning" : "soft"} testID="points-expiry">{pointsExpiry(p)}</Txt>
          {!!debt && <Txt kind="small" tone="warning" testID="points-debt">{debt}</Txt>}

          {/* The same disclosure as the marketer's «كيف يُحسب مستواي؟» on her level card. */}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: how }} aria-expanded={how} testID="points-how"
            onPress={() => setHow((v) => !v)} style={({ pressed }) => ({ minHeight: touch, flexDirection: "row-reverse", gap: space.sm, alignItems: "center", opacity: pressed ? 0.7 : 1 })}>
            <Txt kind="small" tone="brand">كيف تُحسب نقاطي؟</Txt><AnimatedChevron open={how} color={palette.brand} />
          </Pressable>
          <Collapsible open={how}>
            <Txt kind="small" tone="soft">
              {`تُضاف نقاط كل قطعة من مبيعاتكِ باسمكِ حين يُسلَّم طلبها، وتُردّ نقاط ما يُرجَع منها. مستواكِ هو مستوى النادي الذي تبلغه نقاطكِ المسلَّمة خلال آخر ${p.level_days} يوماً بعد المرتجعات. عند الاستبدال تُستعمل النقاط الأقرب انتهاءً أولاً، والطلب الملغى تعود نقاطه. نقاط طلبات مسوّقات فريقكِ تبقى لهن.`}
            </Txt>
          </Collapsible>

          <Txt kind="heading" accessibilityRole="header">استبدلي نقاطكِ</Txt>
          {/* Keep the old pending-claim reconciliation and per-sale history on upgrade.
              All new redemptions use the shared store with voucher review. */}
          {openRewards && p.redeem ? <Button title="متجر النقاط والقسائم" onPress={openRewards}
            disabled={busy || pending.length > 0} testID="points-shared-store" /> : rewards.length === 0 ? (
            <StatePanel title="لا جوائز في النادي الآن" testID="points-rewards-empty" body="حين تضيف الإدارة جوائز إلى النادي، تظهر هنا مع نقاط كل منها." />
          ) : <>
            {!p.redeem && <Banner tone="info" animate={false} message="الاستبدال متاح ما دمتِ تشرفين على فريق فعّال. نقاطكِ وطلباتكِ محفوظة كما هي." />}
            {rewards.map((r) => <RewardLine key={r.id} reward={r} points={p} hidden={hidden} locked={!p.redeem} onOpen={() => { setError(""); setOffer(r); }} />)}
          </>}

          {claims.length > 0 && <>
            <Txt kind="heading" accessibilityRole="header">طلبات الاستبدال</Txt>
            {claims.map((c) => (
              <ListCard key={c.id} testID={`points-claim-${c.id}`} label={`${rewardLabel(c.reward_name, c.kind, hidden)}: ${claimStage(c)}`} onPress={() => setOpened(c)}>
                <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: space.sm }}>
                  <Txt kind="body" style={{ fontWeight: "700", flex: 1 }} numberOfLines={2}>{rewardLabel(c.reward_name, c.kind, hidden)}</Txt>
                  <MeaningBadge label={c.state === "fulfilled" ? "تم" : c.state === "rejected" ? "أُلغي" : "قيد المتابعة"}
                    meaning={c.state === "fulfilled" ? "done" : c.state === "rejected" ? "problem" : "info"} />
                </View>
                <Txt kind="small" tone="soft">{claimStage(c)}</Txt>
                <Txt kind="caption" tone="faint">{`${keepUnit(pointsCount(Number(c.cost)))} · ${formatDay(c.created_at)}`}</Txt>
              </ListCard>
            ))}
          </>}

          <Txt kind="heading" accessibilityRole="header">مبيعاتي التي كسبت نقاطاً</Txt>
          {drifted && <Txt kind="caption" tone="soft" testID="points-drift">تغيّرت نقاطكِ أثناء التصفح، فقرأنا القائمة والأرقام من جديد.</Txt>}
          {Number(p.count) === 0 ? (
            <StatePanel title="لا نقاط بعد" testID="points-empty"
              body="حين تبيعين باسمكِ من «طلب جديد» ويُسلَّم الطلب، تُضاف هنا نقاط قطعه."
              action={<Button title="طلب جديد" variant="secondary" onPress={onNewSale} testID="points-new-sale" />} />
          ) : list.rows.map((r) => <PointLine key={r.order_id} row={r} />)}
          {left > 0 && (
            <View style={{ gap: 4 }}>
              {own.state === "failed" && <Txt kind="caption" tone="danger" testID="points-more-failed">تعذّر تحميل بقية المبيعات. حاولي مرة أخرى.</Txt>}
              {jasmine ? own.state === "failed"
                ? <Button small variant="secondary" title="إعادة المحاولة" onPress={loadMore} />
                : <TeamPageEnd cursor={JSON.stringify([first.page, list.rows.length])} busy={own.state === "busy"}
                    enabled={!first.loading && !first.error} load={loadMore} />
                : <Button small variant="secondary" title={`عرض المزيد (${left})`} loading={own.state === "busy"} disabled={own.state === "busy"}
                onPress={loadMore} testID="points-more" />}
            </View>
          )}
        </TeamScroll>
      )}
      {needsSheets && !sheets.data && (
        <Sheet title="تفاصيل الجائزة" onClose={dismissLoading} holdClose={dismissLoading}>
          {sheets.error ? <Problem message="تعذّر فتح تفاصيل الجائزة" retry={sheets.reload} />
            : <StatePanel title="جارٍ فتح تفاصيل الجائزة…" />}
        </Sheet>
      )}
      {offer && p && RewardSheet && (
        <RewardSheet offer={offer} data={p} deliveryContext={supervisor.rewardPlaces} canTarget={false} hasClub goal={false}
          pending={pending.some((c) => c.reward === offer.id)} retry busy={busy} redeeming={busy} targeting={false} error={error} hidden={hidden}
          recipient={recipient} setRecipient={setRecipient} largeText={largeText}
          onClose={() => { if (!busy) { setOffer(undefined); setError(""); } }} onRedeem={() => void redeem(offer)} onTarget={() => {}} />
      )}
      {opened && ClaimSheet && <ClaimSheet claim={opened} hidden={hidden} onClose={() => setOpened(undefined)} />}
    </View>
  );
}

/** One club reward: its name, its points, and what it asks of her now. A store voucher is shown, not offered. */
function RewardLine({ reward, points, hidden, locked, onOpen }: { reward: PointsReward; points: SupervisorPoints; hidden: boolean; locked: boolean; onOpen: () => void }) {
  const state = rewardState(points, reward);
  const label = rewardLabel(reward.name, reward.kind, hidden);
  const badge = state.k === "ready" ? { label: "يكفي رصيدكِ", meaning: "done" as const }
    : state.k === "short" ? { label: `ينقصكِ ${pointsCount(state.missing)}`, meaning: "attention" as const }
      : state.k === "sold_out" ? { label: "نفدت", meaning: "info" as const }
        : { label: "للمسوّقات", meaning: "info" as const };
  const closed = state.k === "closed";
  return (
    <ListCard testID={`points-reward-${reward.id}`} onPress={closed || locked ? undefined : onOpen}
      label={`${label}، ${pointsCount(Number(reward.points))}، ${badge.label}${closed ? "، قسائم المتجر تُستعمل عند شراء المسوّقة فلا تُستبدل من حساب المشرفة" : ""}`}>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: space.sm, opacity: closed ? 0.6 : 1 }}>
        <Txt kind="body" style={{ fontWeight: "700", flex: 1 }} numberOfLines={2}>{label}</Txt>
        <MeaningBadge label={badge.label} meaning={badge.meaning} />
      </View>
      <Txt kind="small" tone="soft">{keepUnit(pointsCount(Number(reward.points)))}</Txt>
    </ListCard>
  );
}

function PointLine({ row }: { row: PointRow }) {
  const state = POINT_STATES[row.state] ?? POINT_STATES.active;
  const line = pointRowLine(row);
  const day = row.delivered_at ?? row.created_at;
  return (
    <ListCard testID={`points-row-${row.order_id}`} label={`طلب رقم ${row.order_no}: ${state.word}، ${line}`}>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: space.sm }}>
        <Txt kind="body" selectable style={{ fontWeight: "700" }}>{`طلب #${row.order_no}`}</Txt>
        <MeaningBadge label={state.word} meaning={MEANING[state.tone]} />
      </View>
      <Txt kind="small" tone={row.state === "returned" || row.state === "expired" ? "soft" : undefined} testID={`points-line-${row.order_id}`}>{line}</Txt>
      <Txt kind="caption" tone="faint">{row.delivered_at ? `سُلِّم ${formatDay(day)}` : `أُرسل ${formatDay(day)}`}</Txt>
    </ListCard>
  );
}
