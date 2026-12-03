// «جوائز NatureCare Plus» (formerly «جوائز المسوّقات»): the gifts marketers redeem with their Plus points that the
// console hands to this captain. One journey: the list (waiting / delivered as an animated segmented control, what he
// can hand over now first), a card per reward, its details in a sheet, and the delivery confirmed with the captain's own
// confirm gesture (hold 2/3/5 s, swipe, or a tap; a double tap with TalkBack). Success shows only once the server
// answered `fulfilled`; a refused confirmation (moved to another captain, changed by the console, no longer eligible) is
// explained in his words with the retry that fits it. No money is ever collected for a gift.
// Motion (all core Animated, collapsing to plain changes with reduced motion): first rows stagger in once, the list
// cross-fades 160 ms on a filter change, cards dip to 98% under the finger, the refusal icon pulses once, and the
// emblem gathers into a check on success (the kit's «done» state).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, BackHandler, Easing, Image, Linking, Platform, Pressable, ScrollView, Text as NativeText, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Accordion, Button, CopyButton, Empty, Icon, RollingNumber, SegmentTabs, Sheet, StatusBadge, Text, toneColors, useMotion, useTheme } from "./primitives";
import { HoldToConfirm } from "./DeliveryConfirm";
import { PullRefresh, Stagger } from "./motion";
import { ListLoading } from "./Loading";
import { AnimatedLogo } from "./AnimatedLogo";
import { PlusMark } from "./PlusMark";
import { useAnimatedValue } from "./animation";
import { ease } from "@naturecare/ui";
import { api, NetworkError } from "../services/api";
import { date, phone } from "../domain/model";
import {
  clubCounts, clubFilters, clubRefusal, clubRows, clubStageLook, clubStages, clubTimeline, deliveryOutcome, rewardKind, rewardKinds,
  type ClubFilter, type ClubRefusal, type ClubRewardTask,
} from "../domain/club";
import type { Preferences } from "../domain/preferences";

const native = Platform.OS !== "web";
// The Arabic face has no Latin letters, so «NatureCare Plus» in the title takes the system sans in its own bold.
const latin = Platform.select({ android: "sans-serif", ios: "System", default: 'Roboto, "Segoe UI", Arial, sans-serif' });
const https = (url?: string | null) => (url && /^https:\/\/[^\s]+$/i.test(url) ? url : "");
/** The fields a stale refusal compares, to mark what the console changed. */
const watched = ["recipient_name", "phone", "address", "reward_name", "delivery_method"] as const;

export function ClubRewards({ prefs, readonly, onBack }: { prefs: Preferences; readonly: boolean; onBack?: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [tasks, setTasks] = useState<ClubRewardTask[] | null>(),
    [loadError, setLoadError] = useState<{ message: string; network: boolean } | null>(null),
    [refreshing, setRefreshing] = useState(false),
    [filter, setFilter] = useState<ClubFilter>("waiting"),
    [openId, setOpenId] = useState<string | null>(null),
    [snapshot, setSnapshot] = useState<ClubRewardTask | null>(null),
    [busy, setBusy] = useState(false),
    [refusal, setRefusal] = useState<ClubRefusal | null>(null),
    [changed, setChanged] = useState<string[]>([]),
    [done, setDone] = useState<ClubRewardTask | null>(null);
  const mounted = useRef(true), running = useRef(false), reads = useRef(0);
  const closeSheet = useRef<(() => void) | null>(null);

  const load = useCallback(async (): Promise<ClubRewardTask[] | null | undefined> => {
    const n = ++reads.current;
    try {
      const next = await api.clubRewards();
      if (mounted.current && n === reads.current) { setTasks(next); setLoadError(null); }
      return next;
    } catch (e) {
      if (mounted.current && n === reads.current) setLoadError({ message: (e as Error).message, network: e instanceof NetworkError });
      return undefined;
    }
  }, []);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try { await load(); } finally { if (mounted.current) setRefreshing(false); }
  }, [load]);
  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(load);
    return () => { mounted.current = false; };
  }, [load]);

  const counts = useMemo(() => (tasks ? clubCounts(tasks) : null), [tasks]);
  const rows = useMemo(() => (tasks ? clubRows(tasks, filter) : []), [tasks, filter]);
  const cancelled = useMemo(() => (tasks ? clubRows(tasks, "cancelled") : []), [tasks]);
  const live = openId ? tasks?.find((t) => t.claim_id === openId) : undefined;
  const current = live ?? (snapshot?.claim_id === openId ? snapshot : undefined);

  const signal = (ok: boolean, words: string) => {
    if (prefs.haptics && native)
      void Haptics.notificationAsync(ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => {});
    AccessibilityInfo.announceForAccessibility?.(words);
  };
  const open = (task: ClubRewardTask) => { setSnapshot(task); setOpenId(task.claim_id); setRefusal(null); setChanged([]); setDone(null); };
  const closed = () => { setOpenId(null); setSnapshot(null); setRefusal(null); setChanged([]); setDone(null); };

  async function deliver(task: ClubRewardTask) {
    if (running.current || readonly) return;
    running.current = true;
    setBusy(true);
    setRefusal(null);
    setChanged([]);
    try {
      const result = await api.deliverClubReward(task.claim_id, task.revision);
      const outcome = deliveryOutcome(result);
      if (!mounted.current) return;
      // The server's answer is the result: show it now, then bring the list up to date behind the sheet.
      if (outcome === "delivered") { setDone({ ...task, ...result }); signal(true, `تم تسليم الجائزة #${task.request_no}`); }
      else { setRefusal(outcome); signal(false, outcome.title); }
      await load();
    } catch (e) {
      const network = e instanceof NetworkError;
      const fresh = await load();
      if (!mounted.current) return;
      const now = fresh?.find((t) => t.claim_id === task.claim_id);
      // The reply was lost but the server had recorded the delivery: that is a delivery, confirmed by the server.
      if (network && now?.stage === "fulfilled") { setDone(now); signal(true, `تم تسليم الجائزة #${task.request_no}`); return; }
      const why = clubRefusal((e as Error).message, network);
      if (why.kind === "stale" && now) setChanged(watched.filter((k) => String(now[k] ?? "") !== String(task[k] ?? "")));
      setRefusal(why);
      signal(false, why.title);
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const first = tasks === undefined;
  return (
    <View style={{ flex: 1 }} testID="club-rewards-screen">
      <PullRefresh refreshing={refreshing} onRefresh={() => void refresh()}>
        <ScrollView contentContainerStyle={[s.content, { gap: 14 }]}>
          <View style={[s.row, { gap: 10, alignItems: "flex-start" }]}>
            {!!onBack && (
              <Pressable accessibilityRole="button" accessibilityLabel="رجوع إلى متجرك" onPress={onBack} style={s.iconButton} hitSlop={4}>
                <Icon name="back" size={20} color={colors.text} />
              </Pressable>
            )}
            <View style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
              <Text accessibilityRole="header" numberOfLines={2} style={{ fontSize: 22, lineHeight: 34, fontWeight: "700" }}>
                {"جوائز "}<NativeText style={{ fontFamily: latin, fontWeight: "700" }}>NatureCare Plus</NativeText>
              </Text>
            </View>
          </View>
          <Text style={[s.muted, { marginTop: -8 }]}>هدايا تستبدلها المسوّقات بنقاطهن في NatureCare Plus، وتسلّمها أنت دون تحصيل أي مبلغ.</Text>

          {tasks !== null && !(first && loadError) && <Summary counts={counts} refreshing={refreshing} disabled={busy} onRefresh={() => void refresh()} />}

          {readonly && (
            <View testID="club-readonly" style={[s.notice, { flexDirection: "row-reverse", alignItems: "flex-start", gap: 8 }]}>
              <Icon name="info" size={18} color={colors.warning} />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 23 }}>أنت دون اتصال: تبقى آخر الجوائز المحمّلة ظاهرة، ويحتاج تأكيد التسليم إلى اتصال.</Text>
            </View>
          )}

          {tasks === null ? (
            <Empty testID="club-unavailable" icon="gift" title="جوائز NatureCare Plus غير متاحة بعد" detail="يظهر هذا القسم عندما تفعّل الإدارة NatureCare Plus على الخادم." />
          ) : first && loadError ? (
            <LoadFailure network={loadError.network} message={loadError.message} busy={refreshing} onRetry={() => void refresh()} />
          ) : (
            <>
              {!!loadError && <RefreshFailure network={loadError.network} busy={refreshing} onRetry={() => void refresh()} />}
              <SegmentTabs
                items={clubFilters.map((f) => ({ ...f, badge: f.key === "waiting" ? counts?.ready || 0 : 0 }))}
                value={filter}
                onChange={setFilter}
              />
              {first ? (
                <ListLoading testID="club-loading" label="جارٍ تحميل جوائز NatureCare Plus" count={2} lines={3} amount={false} />
              ) : (
                <SwapFade key={filter} play={motion}>
                  {rows.length ? (
                    rows.map((t, i) => (
                      <Stagger key={t.claim_id} index={i} group="club-plus-tasks">
                        <TaskCard task={t} density={prefs.cardDensity} onOpen={() => open(t)} />
                      </Stagger>
                    ))
                  ) : filter === "waiting" ? (
                    <Empty testID="club-empty" icon="gift" title="لا جوائز بانتظارك الآن"
                      detail="عندما تجهّز الإدارة هدية لمسوّقة وتسندها إليك تصلك هنا مع إشعار.">
                      <Button label="تحديث الجوائز" icon="refresh" outline disabled={refreshing} onPress={() => void refresh()} />
                    </Empty>
                  ) : (
                    <Empty testID="club-empty" icon="checkc" title="لم تسلّم جوائز بعد" detail="بعد تأكيد التسليم تبقى الجوائز هنا مع وقت استلامها." />
                  )}
                  {filter === "delivered" && cancelled.length > 0 && (
                    <Accordion testID="club-cancelled" title={`ألغتها الإدارة (${cancelled.length})`}>
                      {cancelled.map((t) => (
                        <View key={t.claim_id} style={[s.row, { alignItems: "flex-start" }]}>
                          <Icon name="xc" size={18} color={colors.red} />
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={{ fontWeight: "700" }}>#{t.request_no} · {t.reward_name}</Text>
                            <Text style={s.muted}>{t.recipient_name} · {date(t.updated_at)}</Text>
                          </View>
                        </View>
                      ))}
                    </Accordion>
                  )}
                </SwapFade>
              )}
            </>
          )}
        </ScrollView>
      </PullRefresh>
      {!!openId && !!current && (
        <RewardSheet
          task={current}
          mine={!!live}
          prefs={prefs}
          readonly={readonly}
          busy={busy}
          refusal={refusal}
          changed={changed}
          done={done}
          closeRef={closeSheet}
          onClose={closed}
          onDeliver={() => { if (current) void deliver(current); }}
          onRefresh={() => { setRefusal(null); void refresh(); }}
        />
      )}
    </View>
  );
}

/** The navy summary band: what he can hand over now, beside the Plus mark, and a refresh for those who do not pull.
 *  Unknown counts are never shown as zero. */
function Summary({ counts, refreshing, disabled, onRefresh }: { counts: ReturnType<typeof clubCounts> | null; refreshing: boolean; disabled: boolean; onRefresh: () => void }) {
  const { colors } = useTheme();
  return (
    <View testID="club-summary" style={{ backgroundColor: colors.navy, borderRadius: 24, paddingHorizontal: 20, paddingVertical: 18, gap: 14,
      borderWidth: colors.dark ? 1 : 0, borderColor: colors.border }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }} accessible accessibilityLabel={counts ? `جاهزة للتسليم الآن: ${counts.ready}` : "جاهزة للتسليم الآن: جارٍ العدّ"}>
          <Text style={{ color: colors.headerText, fontSize: 13, lineHeight: 22 }}>جاهزة للتسليم الآن</Text>
          {counts ? (
            <RollingNumber testID="club-ready-count" value={counts.ready} format={(n) => String(n)} style={{ color: "#FFFFFF", fontSize: 31, lineHeight: 44, fontWeight: "700" }} />
          ) : (
            <View style={{ width: 44, height: 30, borderRadius: 8, marginVertical: 7, backgroundColor: "rgba(255,255,255,.16)" }} />
          )}
        </View>
        <PlusMark inverse size={28} />
      </View>
      <View style={{ height: 1, backgroundColor: "rgba(255,255,255,.14)" }} />
      <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
        <Text style={{ flex: 1, color: colors.headerText, fontSize: 13, lineHeight: 22 }}>
          {counts ? `${counts.preparing} قيد التجهيز لدى الإدارة · ${counts.delivered} مسلّمة` : "جارٍ جلب الجوائز…"}
        </Text>
        <RefreshButton busy={refreshing} disabled={disabled} onPress={onRefresh} />
      </View>
    </View>
  );
}

/** «تحديث» on the navy band: a 44-point pill whose arrows turn while the list is read. */
function RefreshButton({ busy, disabled, onPress }: { busy: boolean; disabled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const spin = useAnimatedValue(0);
  useEffect(() => {
    if (!busy || !motion) { spin.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => { loop.stop(); spin.setValue(0); };
  }, [busy, motion, spin]);
  return (
    <Pressable testID="club-refresh" accessibilityRole="button" accessibilityLabel={busy ? "جارٍ تحديث الجوائز" : "تحديث الجوائز"}
      accessibilityState={{ busy, disabled: !!disabled }} disabled={disabled || busy} onPress={onPress} hitSlop={4}
      style={{ flexDirection: "row-reverse", alignItems: "center", gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 22,
        backgroundColor: "rgba(255,255,255,.10)", opacity: disabled ? 0.5 : 1 }}>
      <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
        <Icon name="refresh" size={16} color={colors.headerText} />
      </Animated.View>
      <Text style={{ color: colors.headerText, fontSize: 13, lineHeight: 22, fontWeight: "700" }}>{busy ? "جارٍ التحديث" : "تحديث"}</Text>
    </Pressable>
  );
}

/** A filter change swaps the whole list: a 160 ms fade so it does not jump. Nothing moves. */
function SwapFade({ play, children }: { play: boolean; children: React.ReactNode }) {
  const v = useAnimatedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) return;
    const a = Animated.timing(v, { toValue: 1, duration: 160, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [play, v]);
  return <Animated.View style={{ opacity: v, gap: 12 }}>{children}</Animated.View>;
}

function RewardThumb({ task, size }: { task: ClubRewardTask; size: number }) {
  const { colors } = useTheme();
  const [failed, setFailed] = useState(false);
  const uri = https(task.image_url);
  const kind = rewardKinds[rewardKind(task)];
  return (
    <View style={{ width: size, height: size, borderRadius: Math.round(size * 0.3), backgroundColor: colors.soft, alignItems: "center", justifyContent: "center", overflow: "hidden" }}
      importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {uri && !failed ? (
        <Image source={{ uri }} onError={() => setFailed(true)} resizeMode="cover" style={{ width: size, height: size }} />
      ) : (
        <Icon name={kind.icon} size={Math.round(size * 0.46)} color={colors.primary} />
      )}
    </View>
  );
}

/** One reward. The whole card opens its details (one button for TalkBack); what he can hand over now carries the
 *  screen's one gold accent on its reading edge. Densities follow the captain's card density preference. */
function TaskCard({ task, density, onOpen }: { task: ClubRewardTask; density: Preferences["cardDensity"]; onOpen: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const press = useAnimatedValue(1);
  const kind = rewardKinds[rewardKind(task)];
  const look = clubStageLook[task.stage];
  const ready = task.stage === "with_captain";
  const dense = density === "dense", roomy = density === "comfortable";
  const tween = (to: number, ms: number) => Animated.timing(press, { toValue: to, duration: ms, easing: ease.out, useNativeDriver: native }).start();
  return (
    <Animated.View style={{ transform: [{ scale: press }] }}>
      <Pressable
        testID={"club-task-" + task.request_no}
        accessibilityRole="button"
        accessibilityLabel={`جائزة رقم ${task.request_no}، ${task.reward_name}، إلى ${task.recipient_name}، ${clubStages[task.stage]}`}
        accessibilityHint={ready ? "يفتح التفاصيل وتأكيد التسليم" : "يفتح تفاصيل الجائزة"}
        onPressIn={() => motion && tween(0.98, 110)}
        onPressOut={() => tween(1, 160)}
        onPress={onOpen}
      >
        <View style={[s.card, { gap: dense ? 8 : roomy ? 12 : 10, padding: dense ? 12 : 16 }]}>
          {ready && <View style={{ position: "absolute", right: -1, top: 18, bottom: 18, width: 3, borderTopLeftRadius: 3, borderBottomLeftRadius: 3, backgroundColor: colors.accent }} />}
          <View style={[s.row, { alignItems: "flex-start", gap: 12 }]}>
            <RewardThumb task={task} size={dense ? 40 : roomy ? 56 : 48} />
            {/* The state first (what to scan for), then the reward, then its number and kind: each on its own line, so
                nothing is cut or wrapped beside a badge on a 360-point phone. */}
            <View style={{ flex: 1, minWidth: 0, gap: 2, alignItems: "flex-end" }}>
              <StatusBadge label={clubStages[task.stage]} tone={look.tone} icon={look.icon} />
              <Text numberOfLines={2} style={{ alignSelf: "stretch", fontWeight: "700", fontSize: dense ? 16 : 17, lineHeight: dense ? 27 : 29 }}>{task.reward_name}</Text>
              {!dense && <Text numberOfLines={1} style={[s.muted, { alignSelf: "stretch", fontSize: 12, lineHeight: 20 }]}>#{task.request_no} · {kind.label}</Text>}
            </View>
          </View>
          {!dense && <View style={{ height: 1, backgroundColor: colors.border }} />}
          <View style={[s.row, { gap: 6 }]}>
            <Icon name="user" size={16} color={colors.muted} />
            <Text numberOfLines={1} style={{ fontWeight: "700", flex: 1 }}>{task.recipient_name}</Text>
          </View>
          {!dense && !!task.address && (
            <View style={[s.row, { gap: 6, alignItems: "flex-start" }]}>
              <View style={{ paddingTop: 3 }}><Icon name="pin" size={16} color={colors.muted} /></View>
              <Text numberOfLines={roomy ? 2 : 1} style={[s.muted, { flex: 1, fontSize: 14, lineHeight: 23 }]}>{task.address}</Text>
            </View>
          )}
          <CardFoot task={task} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function CardFoot({ task }: { task: ClubRewardTask }) {
  const { colors, s } = useTheme();
  if (task.stage === "with_captain")
    return (
      <View style={[s.row, { gap: 6 }]}>
        <Text style={{ fontWeight: "700", color: colors.primary }}>مراجعة التسليم</Text>
        <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chev" size={16} color={colors.primary} /></View>
      </View>
    );
  const [icon, ink, words] = task.stage === "preparing" ? ["hourglass", colors.muted, "تجهّزها الإدارة؛ يصلك إشعار حين تصبح معك"]
    : task.stage === "fulfilled" ? ["checkc", colors.green, "سُلّمت " + date(task.updated_at)]
    : ["xc", colors.red, "ألغيت " + date(task.updated_at)];
  return (
    <View style={[s.row, { gap: 6 }]}>
      <Icon name={icon} size={16} color={ink} />
      <Text style={[s.muted, { flex: 1 }]}>{words}</Text>
    </View>
  );
}

function LoadFailure({ network, message, busy, onRetry }: { network: boolean; message: string; busy: boolean; onRetry: () => void }) {
  return (
    <Empty testID="club-load-error" icon="info"
      title={network ? "أنت غير متصل بالإنترنت" : "تعذّر تحميل جوائز NatureCare Plus"}
      detail={network ? "تظهر جوائزك بعد عودة الاتصال. لم يتغيّر شيء." : message || "حاول مرة أخرى بعد قليل."}>
      <Button label={busy ? "جارٍ المحاولة…" : "إعادة المحاولة"} icon="refresh" disabled={busy} onPress={onRetry} />
    </Empty>
  );
}

function RefreshFailure({ network, busy, onRetry }: { network: boolean; busy: boolean; onRetry: () => void }) {
  const { colors, s } = useTheme();
  return (
    <View testID="club-refresh-error" style={[s.row, { backgroundColor: colors.dangerFill, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12, gap: 8 }]}>
      <Icon name="info" size={18} color={colors.red} />
      <Text accessibilityRole="alert" style={{ flex: 1, color: colors.red, fontSize: 14, lineHeight: 23 }}>
        {network ? "تعذّر التحديث دون اتصال؛ هذه آخر بيانات محمّلة." : "تعذّر تحديث الجوائز؛ هذه آخر بيانات محمّلة."}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel="إعادة المحاولة" disabled={busy} onPress={onRetry} hitSlop={6}
        style={{ minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 6 }}>
        <Text style={{ fontWeight: "700", color: colors.red }}>{busy ? "…" : "إعادة المحاولة"}</Text>
      </Pressable>
    </View>
  );
}

/** A refused or unanswered confirmation: what happened, what it means, and the one retry that fits. The icon pulses
 *  once; names and words never move. */
function RefusalNote({ refusal, busy, onResend, onRefresh, onBack }: {
  refusal: ClubRefusal; busy: boolean; onResend: () => void; onRefresh: () => void; onBack?: () => void;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (!motion) { pulse.setValue(1); return; }
    const a = Animated.sequence([
      Animated.timing(pulse, { toValue: 1.12, duration: 100, easing: Easing.out(Easing.quad), useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 1, duration: 160, easing: Easing.out(Easing.cubic), useNativeDriver: native }),
    ]);
    a.start();
    return () => a.stop();
  }, [refusal, motion, pulse]);
  const warn = refusal.kind === "stale" || refusal.kind === "network";
  const t = toneColors(colors, warn ? "warning" : "danger");
  return (
    <View testID="club-refusal" style={{ backgroundColor: t.fill, borderRadius: 18, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 10 }}>
        <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ paddingTop: 4, transform: [{ scale: pulse }] }}>
          <Icon name={warn ? "info" : "xc"} size={20} color={t.ink} />
        </Animated.View>
        <View accessible accessibilityRole="alert" style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontWeight: "700", color: t.ink }}>{refusal.title}</Text>
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 23 }}>{refusal.detail}</Text>
        </View>
      </View>
      {refusal.retry === "resend" && <Button testID="club-retry" label={busy ? "جارٍ إعادة الإرسال…" : "إعادة المحاولة"} icon="refresh" disabled={busy} onPress={onResend} />}
      {refusal.retry === "refresh" && (onBack
        ? <Button testID="club-refusal-back" label="رجوع إلى الجوائز" outline onPress={onBack} />
        : <Button testID="club-retry" label="تحديث الجوائز" icon="refresh" outline disabled={busy} onPress={onRefresh} />)}
    </View>
  );
}

function Section({ title, flag, children }: { title: string; flag?: boolean; children: React.ReactNode }) {
  const { colors, s } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <View style={[s.row, { gap: 8 }]}>
        <Text style={{ fontSize: 13, lineHeight: 21, fontWeight: "700", color: colors.muted }}>{title}</Text>
        {flag && <StatusBadge label="عدّلتها الإدارة" tone="warning" />}
      </View>
      {children}
    </View>
  );
}

function Timeline({ task }: { task: ClubRewardTask }) {
  const { colors } = useTheme();
  const steps = clubTimeline(task);
  return (
    <View>
      {steps.map((st, i) => (
        <View key={st.stage} accessible accessibilityLabel={`${st.label}، ${st.done ? "تم" : "لم يحدث بعد"}${st.at ? "، " + date(st.at) : ""}`}
          style={{ flexDirection: "row-reverse", gap: 12 }}>
          <View style={{ alignItems: "center", width: 22 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center",
              backgroundColor: st.current && st.stage !== "fulfilled" ? colors.accent : st.done ? colors.green : colors.card,
              borderWidth: st.done ? 0 : 1.5, borderColor: colors.field }}>
              {st.done && <Icon name={st.current && st.stage !== "fulfilled" ? "truck" : "check"} size={12} color={st.current && st.stage !== "fulfilled" ? colors.onAccent : "#FFFFFF"} />}
            </View>
            {i < steps.length - 1 && <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: steps[i + 1].done ? colors.green : colors.border }} />}
          </View>
          <View style={{ flex: 1, paddingBottom: i < steps.length - 1 ? 10 : 0 }}>
            <Text style={{ fontWeight: st.current ? "700" : "400", color: st.done ? colors.text : colors.muted, fontSize: 15, lineHeight: 24 }}>{st.label}</Text>
            {!!st.at && <Text style={{ color: colors.muted, fontSize: 12, lineHeight: 20 }}>{date(st.at)}</Text>}
          </View>
        </View>
      ))}
    </View>
  );
}

function RewardSheet({ task, mine, prefs, readonly, busy, refusal, changed, done, closeRef, onClose, onDeliver, onRefresh }: {
  task: ClubRewardTask; mine: boolean; prefs: Preferences; readonly: boolean; busy: boolean; refusal: ClubRefusal | null; changed: string[];
  done: ClubRewardTask | null; closeRef: React.MutableRefObject<(() => void) | null>; onClose: () => void; onDeliver: () => void; onRefresh: () => void;
}) {
  const { colors, s } = useTheme();
  const kind = rewardKind(task);
  const look = clubStageLook[task.stage];
  const close = () => closeRef.current?.();
  // Android Back closes the sheet (the way it opened), never the screen behind it; it waits while a delivery is sent.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (!busy) closeRef.current?.(); return true; });
    return () => sub.remove();
  }, [busy, closeRef]);
  const ready = mine && task.stage === "with_captain";
  const flag = (k: string) => refusal?.kind === "stale" && changed.includes(k);
  const call = () => void Linking.openURL("tel:" + task.phone).catch(() => {});
  const chat = () => void Linking.openURL("https://wa.me/" + phone(task.phone)).catch(() => {});
  if (done)
    return (
      <Sheet testID="club-sheet" title={`جائزة #${done.request_no}`} onClose={onClose} closeRef={closeRef}
        footer={<Button testID="club-done" label="تم" onPress={close} />}>
        <View testID="club-delivered" style={{ alignItems: "center", gap: 10, paddingVertical: 6 }}>
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <AnimatedLogo variant="done" size={76} label="تم التسليم" />
          </View>
          <Text accessibilityRole="header" style={{ fontWeight: "700", fontSize: 20, lineHeight: 32, textAlign: "center" }}>تم تسليم الجائزة #{done.request_no}</Text>
          <Text style={{ textAlign: "center" }}>{done.reward_name} · {done.recipient_name}</Text>
          <Text style={[s.muted, { textAlign: "center" }]}>
            {(rewardKind(done) === "product" ? "خرج المنتج من مخزونك مرة واحدة. " : "") + "سجّل الخادم التسليم " + date(done.updated_at) + "، وتظهر للمسوّقة «تم الاستلام»."}
          </Text>
        </View>
      </Sheet>
    );
  return (
    <Sheet
      testID="club-sheet"
      title={`جائزة #${task.request_no}`}
      onClose={onClose}
      closeRef={closeRef}
      closeDisabled={busy}
      footer={
        <View style={{ gap: 10 }}>
          {!!refusal && <RefusalNote refusal={refusal} busy={busy} onResend={onDeliver} onRefresh={onRefresh} onBack={mine ? undefined : close} />}
          {ready ? (
            <>
              {readonly && <Text style={[s.muted, { textAlign: "center" }]}>التأكيد يحتاج اتصالاً بالإنترنت.</Text>}
              <HoldToConfirm testID="club-confirm" prefs={prefs} pending={busy} disabled={readonly} action="تأكيد تسليم الجائزة" pendingLabel="جارٍ تثبيت التسليم…" onConfirm={onDeliver} />
              {/* With a refusal on show the sheet keeps room for the details; «إغلاق» above still goes back. */}
              {!refusal && <Button label="رجوع إلى الجوائز" outline disabled={busy} onPress={close} />}
            </>
          ) : (
            <>
              {mine && task.stage === "preparing" && (
                <View style={[s.row, { gap: 8, alignItems: "flex-start", backgroundColor: colors.infoFill, borderRadius: 14, padding: 12 }]}>
                  <Icon name="hourglass" size={18} color={colors.info} />
                  <Text style={{ flex: 1, color: colors.info, fontWeight: "700", fontSize: 14, lineHeight: 23 }}>تجهّزها الإدارة الآن؛ يصلك إشعار حين تصبح معك جاهزة للتسليم.</Text>
                </View>
              )}
              {(mine || !refusal) && <Button label="رجوع إلى الجوائز" outline onPress={close} />}
            </>
          )}
        </View>
      }
    >
      <View style={[s.row, { alignItems: "flex-start", gap: 14 }]}>
        <RewardThumb task={task} size={64} />
        <View style={{ flex: 1, minWidth: 0, gap: 4, alignItems: "flex-end" }}>
          {mine ? <StatusBadge label={clubStages[task.stage]} tone={look.tone} icon={look.icon} /> : <StatusBadge label="لم تعد معك" tone="neutral" icon="swap" />}
          <Text style={[s.heading, { alignSelf: "stretch", fontSize: 19, lineHeight: 31 }]}>{task.reward_name}</Text>
          <Text style={[s.muted, { alignSelf: "stretch", fontSize: 12, lineHeight: 20 }]}>{rewardKinds[kind].label}</Text>
          {flag("reward_name") && <StatusBadge label="عدّلتها الإدارة" tone="warning" />}
        </View>
      </View>
      {!!task.description && <Text style={[s.muted, { fontSize: 14, lineHeight: 23 }]}>{task.description}</Text>}

      <Section title="المستلمة" flag={flag("recipient_name") || flag("phone")}>
        <Text style={{ fontWeight: "700", fontSize: 18, lineHeight: 30 }}>{task.recipient_name}</Text>
        {!!task.phone && <Text style={[s.muted, { fontVariant: ["tabular-nums"] }]}>{task.phone}</Text>}
        {!!task.phone && mine && task.stage !== "fulfilled" && task.stage !== "rejected" && (
          <View style={s.row}>
            <Button style={{ flex: 1 }} label="اتصال" icon="phone" outline onPress={call} />
            <Button style={{ flex: 1 }} label="واتساب" icon="wa" outline onPress={chat} />
          </View>
        )}
      </Section>
      {!!task.address && (
        <Section title="عنوان التسليم" flag={flag("address")}>
          <View style={[s.row, { alignItems: "flex-start" }]}>
            <Text style={{ flex: 1 }}>{task.address}</Text>
            <CopyButton value={task.address} label="العنوان" />
          </View>
        </Section>
      )}
      {!!task.delivery_method && (
        <Section title="طريقة الاستلام" flag={flag("delivery_method")}>
          <Text>{task.delivery_method}</Text>
        </Section>
      )}
      <View testID="club-free-note" style={[s.row, { alignItems: "flex-start", backgroundColor: colors.infoFill, borderRadius: 14, padding: 12, gap: 8 }]}>
        <View style={{ paddingTop: 3 }}><Icon name="gift" size={18} color={colors.info} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.info, fontSize: 14, lineHeight: 23, fontWeight: "700" }}>الجائزة مجانية للمسوّقة: لا تحصّل أي مبلغ.</Text>
          {(mine && task.stage === "with_captain") || kind === "product" ? (
            <Text style={{ color: colors.info, fontSize: 14, lineHeight: 23 }}>
              {[mine && task.stage === "with_captain" ? `أكّد بعد أن تستلم ${task.recipient_name} الهدية بيدها.` : "", kind === "product" ? "يخرج المنتج من مخزونك مرة واحدة عند تأكيد التسليم." : ""].filter(Boolean).join(" ")}
            </Text>
          ) : null}
        </View>
      </View>
      {!!task.terms && <Accordion title="شروط الجائزة"><Text style={{ fontSize: 14, lineHeight: 23 }}>{task.terms}</Text></Accordion>}
      {task.stage === "rejected" ? (
        <View style={[s.row, { backgroundColor: colors.dangerFill, borderRadius: 14, padding: 12, gap: 8 }]}>
          <Icon name="xc" size={18} color={colors.red} />
          <Text style={{ flex: 1, color: colors.red }}>ألغت الإدارة هذه الجائزة {date(task.updated_at)}.</Text>
        </View>
      ) : (
        <Section title="مسار الجائزة">
          <Timeline task={task} />
        </Section>
      )}
    </Sheet>
  );
}
