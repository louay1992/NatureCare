// «هدايا المسوّقات», in the approved design (29 December 2026): the gifts marketers redeem with their NatureCare Plus points and the administration
// hands to this captain. The list keeps what is with him first and says what is not with him yet; a gift has a page of its own, where nothing
// is collected; and the delivery is confirmed with his own confirm gesture. It is done only once the server answered `fulfilled`; a refused
// confirmation (given to another captain, changed by the administration, no longer due) is explained in his words with the retry that fits it.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Linking, Platform, View, type ScrollView } from "react-native";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import { L, LeafButton, LeafPage, MoneyLead, Note, NumberLead, OrderRow, PageScroll, PaperPage, Reaches, Row, Rows, Section, Story, Strip, tied, useLeaf } from "@naturecare/ui";
import { api, NetworkError } from "../services/api";
import { phone } from "../domain/model";
import { clubChanged, clubChanges, clubCounts, clubRefusal, clubRows, clubStages, clubStory, deliveryOutcome, rewardKind, rewardKinds, type ClubFilter, type ClubRefusal, type ClubRewardTask } from "../domain/club";
import { calledBy, toWhom } from "../domain/money-view";
import type { Preferences } from "../domain/preferences";
import { HoldToConfirm } from "./DeliveryConfirm";
import { InnerPages } from "./InnerPages";
import { Failure, LinesLoading, MoneyWindow, moment, useBackOnline, useSay } from "./MoneyKit";
import { Empty } from "./primitives";
import { call } from "./WithdrawalPages";

const native = Platform.OS !== "web", BRAND = "NatureCare Plus", still = () => {};
const https = (url?: string | null) => (url && /^https:\/\/[^\s]+$/i.test(url) ? url : "");
const placeOf = (t: ClubRewardTask) => tied([t.area || t.province, t.address].filter(Boolean).join("، "));
const pictureOf = (t: ClubRewardTask) => ({ image: https(t.image_url) ? { uri: https(t.image_url) } : undefined, icon: rewardKinds[rewardKind(t)].icon });

export function ClubRewards({ prefs, currency, readonly, onBusy, onChanged }: {
  prefs: Preferences; currency: string; readonly: boolean; /** True while a delivery waits for the server: the app keeps him on this screen until it answers. */ onBusy?: (busy: boolean) => void;
  /** A gift was delivered: his stock and what he owes changed, so the rest of the app reads again. */ onChanged?: () => void;
}) {
  const [tasks, setTasks] = useState<ClubRewardTask[] | null>(), [loadError, setLoadError] = useState<{ message: string; network: boolean } | null>(null), [loadedAt, setLoadedAt] = useState(""), [pulling, setPulling] = useState(false);
  const [tab, setTab] = useState<ClubFilter>("waiting"), [openId, setOpenId] = useState<string | null>(null), [snapshot, setSnapshot] = useState<ClubRewardTask | null>(null), [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<ClubRefusal | null>(null), [refusals, setRefusals] = useState(0), [reviewed, setReviewed] = useState(false), [changed, setChanged] = useState<string[]>([]), [done, setDone] = useState<ClubRewardTask | null>(null);
  const mounted = useRef(true), running = useRef(false), reads = useRef(0), late = useRef({ onBusy, onChanged });
  useEffect(() => { late.current = { onBusy, onChanged }; });
  useEffect(() => { late.current.onBusy?.(busy); }, [busy]);
  useEffect(() => () => { late.current.onBusy?.(false); }, []);

  const load = useCallback(async (): Promise<ClubRewardTask[] | null | undefined> => {
    const n = ++reads.current;
    try {
      const next = await api.clubRewards();
      if (mounted.current && n === reads.current) { setTasks(next); setLoadError(null); setLoadedAt(new Date().toISOString()); }
      return next;
    } catch (e) {
      if (mounted.current && n === reads.current) setLoadError({ message: (e as Error).message, network: e instanceof NetworkError });
      return undefined;
    }
  }, []);
  useEffect(() => { mounted.current = true; void Promise.resolve().then(load); return () => { mounted.current = false; }; }, [load]);
  useBackOnline(readonly, !!loadError && !openId, () => void load());

  const counts = useMemo(() => (tasks ? clubCounts(tasks) : null), [tasks]), rows = useMemo(() => (tasks ? clubRows(tasks, tab) : []), [tasks, tab]);
  const live = openId ? tasks?.find((t) => t.claim_id === openId) : undefined, current = live ?? (snapshot?.claim_id === openId ? snapshot : undefined);
  const signal = (ok: boolean, words: string) => {
    if (prefs.haptics && native) void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    AccessibilityInfo.announceForAccessibility?.(words);
  };
  const refuse = (why: ClubRefusal, fields: string[] = []) => { setRefusal(why); setRefusals((n) => n + 1); setReviewed(false); setChanged(fields); signal(false, why.title); };
  const clean = () => { setRefusal(null); setChanged([]); setDone(null); setReviewed(false); };
  const open = (task: ClubRewardTask) => { setSnapshot(task); setOpenId(task.claim_id); clean(); };
  const close = () => { setOpenId(null); setSnapshot(null); clean(); };
  const delivered = (task: ClubRewardTask) => { setRefusal(null); setDone(task); signal(true, `سُلّمت الهدية ${task.request_no}`); late.current.onChanged?.(); };

  async function deliver(task: ClubRewardTask) {
    if (running.current || readonly) return;
    running.current = true;
    setBusy(true);
    try {
      const result = await api.deliverClubReward(task.claim_id, task.revision), outcome = deliveryOutcome(result);
      if (!mounted.current) return;
      // The server's answer is the result: show it now, then bring the list up to date behind the page.
      if (outcome === "delivered") delivered({ ...task, ...result });
      else refuse(outcome);
      await load();
    } catch (e) {
      const network = e instanceof NetworkError, fresh = await load();
      if (!mounted.current) return;
      const now = fresh?.find((t) => t.claim_id === task.claim_id);
      // The reply was lost but the server had recorded the delivery: that is a delivery, confirmed by the server.
      if (network && now?.stage === "fulfilled") { delivered(now); return; }
      const why = clubRefusal((e as Error).message, network);
      refuse(why, why.kind === "stale" && now ? clubChanges(task, now) : []);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const refresh = { refreshing: pulling, onRefresh: () => { setPulling(true); void load().finally(() => { if (mounted.current) setPulling(false); }); } };
  const first = tasks === undefined, off = tasks === null, ready = rows.filter((t) => t.stage === "with_captain"), later = rows.filter((t) => t.stage !== "with_captain");
  return (
    <View style={{ flex: 1 }} testID="club-rewards-screen">
      <InnerPages id={current ? "gift:" + current.claim_id + (done ? ":done" : "") : "list"} depth={current ? 1 : 0} back={busy ? still : close} backLabel="رجوع إلى هدايا المسوّقات">
        {current ? (
          <GiftPage task={done ?? current} mine={!!live || !!done} prefs={prefs} currency={currency} readonly={readonly} busy={busy} refusal={refusal} refusalKey={refusals} reviewed={reviewed} changed={changed} done={!!done}
            onBack={close} onDeliver={() => void deliver(current)} onReviewed={() => setReviewed(true)} onRefresh={async () => { const got = await load(); if (got !== undefined && mounted.current) setRefusal(null); }} />
        ) : (
          <PaperPage title="هدايا المسوّقات" titleTestID="page-title" sub={`${BRAND}: تسليم دون تحصيل`} refresh={refresh}
            strip={off ? undefined : <Strip testID="club-parts" label="هدايا المسوّقات" value={tab} onChange={setTab} items={[{ key: "waiting", label: "بانتظار التسليم", count: counts?.ready || undefined, testID: "club-tab-waiting" }, { key: "finished", label: "المنتهية", testID: "club-tab-finished" }]} />}>
            <PageScroll gap={0}>
              {readonly && !off && !first && <View style={{ marginBottom: 12 }}><Note testID="club-readonly" icon="unavailable" tone="warn" title="أنت دون اتصال">تبقى آخر الهدايا المحمّلة ظاهرة، ويحتاج تأكيد التسليم إلى اتصال.</Note></View>}
              {!!loadError && !(readonly && loadError.network) && !first && !off && <View style={{ marginBottom: 12 }}><Failure testID="club-refresh-error" title={loadError.network ? "لا اتصال، لم تُحدَّث" : "تعذّر التحديث"} onRetry={load}>{loadedAt ? `آخر تحديث ${moment(loadedAt)}` : loadError.message}</Failure></View>}
              {off ? <Empty testID="club-unavailable" icon="gift" title="هدايا المسوّقات غير متاحة بعد" detail={`يظهر هذا القسم عندما تفعّل الإدارة ${BRAND} على الخادم.`} />
                : first && loadError ? <Failure testID="club-load-error" title={loadError.network ? "أنت غير متصل بالإنترنت" : "تعذّر تحميل الهدايا"} onRetry={load}>{loadError.network ? "تظهر الهدايا المسندة إليك بعد عودة الاتصال. لم يتغيّر شيء." : loadError.message || "حاول مرة أخرى بعد قليل."}</Failure>
                : first ? <LinesLoading testID="club-loading" label="جارٍ تحميل هدايا المسوّقات" count={3} />
                : tab === "finished" ? (rows.length ? <Rows>{rows.map((t) => <Finished key={t.claim_id} task={t} onPress={() => open(t)} />)}</Rows> : <Empty testID="club-empty" icon="gift" title="لم تسلّم هدايا بعد" detail="بعد تأكيد التسليم تبقى الهدية هنا مع وقت استلامها." />)
                : <>
                  {ready.map((t) => <Gift key={t.claim_id} task={t} dense={prefs.cardDensity === "dense"} onPress={() => open(t)} />)}
                  {!ready.length && <Empty testID="club-empty" icon="gift" title="لا هدايا بانتظارك الآن" detail="يصلك إشعار عندما تجهّز الإدارة هدية وتسندها إليك." />}
                  {!!later.length && <><Section title="ليست معك بعد" end="لا تعد أحداً بموعد" /><Rows>{later.map((t) => <Row key={t.claim_id} testID={"club-task-" + t.request_no} {...pictureOf(t)} title={t.recipient_name} note={`${t.area || t.address ? (t.area || t.address) + ". " : ""}تجهّزها الإدارة`} label={spoken(t)} hint="يفتح تفاصيل الهدية" onPress={() => open(t)} />)}</Rows></>}
                </>}
            </PageScroll>
          </PaperPage>
        )}
      </InnerPages>
    </View>
  );
}

const spoken = (t: ClubRewardTask) => `الهدية ${t.request_no}، ${t.reward_name}، إلى ${t.recipient_name}، ${clubStages[t.stage]}`;
/** One with him: its number, to whom and where, and the word that stands for the money. */
function Gift({ task, dense, onPress }: { task: ClubRewardTask; dense: boolean; onPress: () => void }) {
  return <OrderRow testID={"club-task-" + task.request_no} no={task.request_no} name={task.recipient_name} place={placeOf(task)} tone="free" amount="لا تحصّل" dense={dense} onPress={onPress} label={spoken(task)}
    lines={[{ key: "what", icon: "gift", tone: "quiet", text: task.reward_name + (rewardKind(task) === "product" ? "، قطعة واحدة" : "") }]} />;
}
function Finished({ task, onPress }: { task: ClubRewardTask; onPress: () => void }) {
  const gone = task.stage === "rejected";
  return <Row testID={"club-task-" + task.request_no} {...pictureOf(task)} title={task.recipient_name} note={`${gone ? "ألغتها الإدارة" : "سلّمتها"} ${moment(task.updated_at)}`} label={spoken(task)} hint="يفتح تفاصيل الهدية" onPress={onPress} />;
}

function GiftPage({ task, mine, prefs, currency, readonly, busy, refusal, refusalKey, reviewed, changed, done, onBack, onDeliver, onReviewed, onRefresh }: {
  task: ClubRewardTask; mine: boolean; prefs: Preferences; currency: string; readonly: boolean; busy: boolean; refusal: ClubRefusal | null; refusalKey: number; reviewed: boolean; changed: string[]; /** Delivered just now. */ done: boolean;
  onBack: () => void; onDeliver: () => void; onReviewed: () => void; onRefresh: () => Promise<unknown>;
}) {
  const c = useLeaf(), say = useSay(currency, prefs.hideBalance), page = useRef<React.ElementRef<typeof ScrollView>>(null), [about, setAbout] = useState(false), [copied, setCopied] = useState(false), [asking, setAsking] = useState(false);
  const { stage } = task, given = stage === "fulfilled", gone = stage === "rejected", mineNow = mine && !gone, ready = mineNow && stage === "with_captain", her = calledBy(task.recipient_name), fee = Number(task.delivery_fee) || 0, product = rewardKind(task) === "product";
  useEffect(() => { if (refusalKey) page.current?.scrollTo({ y: 0, animated: true }); }, [refusalKey]);
  const [word, sentence] = !mine ? ["لا تسلّمها", "لم تعد هذه الهدية معك."]
    : gone ? ["لا تسلّم الهدية", "ألغتها الإدارة. إن كانت معك فأعدها إلى المستودع."]
    : given ? ["سُلّمت الهدية", `${moment(task.updated_at)}.${product ? " خرجت القطعة من مخزونك مرة واحدة." : ""}`]
    : ready ? ["لا تحصّل شيئاً", "الهدية مجانية بالكامل، والتوصيل أيضاً."] : ["ليست جاهزة بعد", "تجهّزها الإدارة الآن، ويصلك إشعار حين تصبح معك."];
  const contact = mineNow && !given, stale = refusal?.kind === "stale", warn = stale || refusal?.kind === "network";
  const back = <LeafButton testID={done ? "club-done" : refusal ? "club-refusal-back" : "club-page-back"} kind="second" label={done ? "انتهيت، عد إلى الهدايا" : "عد إلى الهدايا"} onPress={onBack} />;
  // One action at a time: what answers the refusal takes the place of the confirmation, never a second way to commit.
  const foot = given || !mine || gone ? back
    : refusal?.retry === "resend" ? <LeafButton testID="club-retry" icon="refresh" label={busy ? "يُعاد الإرسال…" : "أعد المحاولة"} busy={busy} disabled={readonly} onPress={onDeliver} />
    : refusal?.retry === "refresh" ? <LeafButton testID="club-retry" kind="second" icon="refresh" label="حدّث الهدية" busy={asking} onPress={() => { setAsking(true); void onRefresh().finally(() => setAsking(false)); }} />
    : refusal?.retry === null ? back
    : stale && !reviewed ? <LeafButton testID="club-reviewed" icon="check" label="راجعت التعديل" onPress={onReviewed} />
    : ready ? <HoldToConfirm testID="club-confirm" prefs={prefs} pending={busy} disabled={readonly} action="تأكيد تسليم الهدية" label={`سلّمت الهدية ${toWhom(her)} دون تحصيل`} pendingLabel="يُسجَّل التسليم" onConfirm={onDeliver} />
    : back;
  return (
    <LeafPage ground scrollRef={page} testID="club-gift" tone={!mine ? "off" : gone ? "stop" : given ? "done" : ready ? "free" : "wait"} title={given ? "إيصال هدية" : `الهدية ${task.request_no}`} titleTestID="page-title" sub="دون تحصيل" foot={foot}
      lead={<View testID={given ? "club-delivered" : undefined} accessibilityLiveRegion="polite">
        <NumberLead no={task.request_no} title={task.recipient_name} lines={[task.area || task.province, task.address]} />
        <MoneyLead word={word} sentence={sentence} />
        {contact && <Reaches items={[!!task.phone && { icon: "phone", label: "اتصال", name: `اتصل ب${task.recipient_name}`, testID: "club-call", onPress: () => call(task.phone) }, !!task.phone && { icon: "wa", label: "واتساب", testID: "club-whatsapp", onPress: () => void Linking.openURL("https://wa.me/" + phone(task.phone)).catch(() => {}) },
          !!task.address && { icon: "pin", label: "الخريطة", testID: "club-map", onPress: () => void Linking.openURL("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent([task.province, task.area, task.address].filter(Boolean).join("، "))).catch(() => {}) }]} />}
      </View>}>
      <View style={{ gap: 12 }}>
        {!!refusal && (
          <Note testID="club-refusal" icon={stale ? "edit" : "unavailable"} tone={warn ? "warn" : "bad"} alert title={refusal.title}>
            {stale && <L testID="club-changed-fields" weight={700}>{changed.length ? tied(clubChanged(task, changed, currency).join("\n")) : "تغيّرت تفاصيلها لدى الإدارة."}</L>}
            <L>{refusal.detail}</L>
          </Note>
        )}
        {!mine && !refusal && <Note icon="info">إن كانت القطعة ما زالت معك فسلّمها للمستودع أو للكابتن الجديد.</Note>}
        {readonly && ready && !refusal && <Note testID="club-page-offline" icon="unavailable" tone="warn" title="لا تسلّم قبل أن يعود الاتصال">لا نستطيع تسجيل التسليم الآن، ولا نعرف إن تغيّرت الهدية.</Note>}
        <Rows><Row {...pictureOf(task)} title={task.reward_name} note={`هدية من NatureCare${product ? "، قطعة واحدة" : ""}`} label={`${task.reward_name}، ${rewardKinds[rewardKind(task)].label}`} /></Rows>
        {!!task.recipient_note && contact && <Note testID="club-note" icon="note" title={task.recipient_note}><L size={13} color={c.muted}>ملاحظتها</L></Note>}
        {mineNow && (
          <Rows>
            {fee > 0 && <Row testID="club-fee" icon="wallet" title={`أجرتك ${say.m(fee)}`} note={given ? "خُصمت مما عليك للإدارة، فبقيت لك" : "تُخصم مما عليك للإدارة بعد التسليم، ولا تُطلب من أحد"} numberOfLines={3} />}
            {!!task.delivery_method && contact && <Row testID="club-way" icon="handcash" title={task.delivery_method} note={`سلّمها ${toWhom(her)} أو لمن تفوّضه. لا تُستبدل بمبلغ`} numberOfLines={3} />}
            {!!(task.terms || task.description) && <Row testID="club-about" icon="info" title={task.terms ? "عن الهدية وشروطها" : "عن الهدية"} onPress={() => setAbout(true)} />}
            {!!task.address && contact && <Row testID="club-copy-address" icon={copied ? "check" : "copy"} title={copied ? "نُسخ العنوان" : "انسخ العنوان"} onPress={() => void Clipboard.setStringAsync(task.address).then(() => setCopied(true), () => {})} />}
          </Rows>
        )}
        <Story testID="club-story" items={clubStory(task).map((x, i) => ({ title: x.title, note: x.at ? moment(x.at) : undefined, ahead: i > 0 }))} />
      </View>
      {about && (
        <MoneyWindow testID="club-about-window" title={task.reward_name} onClose={() => setAbout(false)} footer={<LeafButton kind="second" label="فهمت" onPress={() => setAbout(false)} />}>
          <View style={{ gap: 4 }}>
            {!!task.description && <L>{task.description}</L>}
            {!!task.terms && <><Section title="الشروط" first={!task.description} /><L>{task.terms}</L></>}
          </View>
        </MoneyWindow>
      )}
    </LeafPage>
  );
}
