// For a supervisor: «طلبات دعم من فريقكِ». What a marketer of her team asked for: her name, the reason, her note and,
// only if she chose to share them, how far her goal is and the days left. Never the goal's name, its reason or its
// amount: the server does not send them. «تمّ التواصل» closes a request once the server confirmed it.
// It shows nothing while the section is switched off (the server refuses the read), and nothing on an older server.
// States: its own skeleton on the first read, the problem in place with retry, an empty state, and closed requests
// kept under the open ones. Motion (map rows 2 and 13): the kit skeleton; a closed request simply takes its closed look.
import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { CircleCheck, HeartHandshake, Hourglass, WifiOff } from "lucide-react-native";
import { SkeletonBlock, StatePanel, useToast } from "@naturecare/ui";
import { useNotify } from "../../design/Feedback";
import { Button, Card, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { ServerError } from "../api";
import { tabular } from "../storefront/ClubParts";
import { damascusDay } from "../storefront/calendar";
import { rtlRow } from "../storefront/controls";
import { closeSupportRequest, loadSupportInbox, type SupportInboxItem } from "./api";
import { calendarDay, daysCount, instantDay, supportReasonLabel } from "./model";
import { StateWord } from "./parts";

export type SupportInboxProps = { owner: string; refreshKey: number };

/** The section is off, or this server has no such section: the inbox is simply not there. */
const sectionOff = (e: unknown) => e instanceof ServerError && (e.code === "PGRST202" || e.status === 404 || /غير مفعّل/.test(e.message));

export function SupportInbox({ owner, refreshKey }: SupportInboxProps) {
  const c = usePalette();
  const s = useStyles();
  const toast = useToast();
  const notify = useNotify();
  const [state, setState] = useState<{ items?: SupportInboxItem[]; error?: string; off?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  const [closing, setClosing] = useState("");
  const [problem, setProblem] = useState<{ id: string; message: string } | null>(null);
  useEffect(() => {
    let current = true;
    loadSupportInbox().then((items) => { if (current) setState({ items }); }, (e: unknown) => {
      if (!current) return;
      // A refresh that failed keeps what was read before.
      setState((before) => (sectionOff(e) ? { off: true } : before.items ? { ...before, error: "تعذّر تحديث الطلبات الآن." } : { error: (e as Error)?.message || "تعذّر تحميل طلبات الدعم الآن." }));
    });
    return () => { current = false; };
  }, [owner, refreshKey, attempt]);
  const retry = useCallback(() => { setState((before) => (before.items ? { items: before.items } : {})); setAttempt((n) => n + 1); }, []);

  async function close(item: SupportInboxItem) {
    if (closing) return;
    setClosing(item.id); setProblem(null);
    try {
      await closeSupportRequest(item.id);
      const at = new Date().toISOString();
      setState((before) => ({ ...before, items: before.items?.map((r) => (r.id === item.id ? { ...r, closed_at: at } : r)) }));
      toast.show({ title: "سُجّل أنكِ تواصلتِ معها", meaning: "done" });
    } catch (e) {
      setProblem({ id: item.id, message: e instanceof ServerError && e.connection ? "تعذّر الاتصال. لم يتغيّر الطلب." : (e as Error).message || "تعذّر إغلاق الطلب الآن." });
      notify(false);
    }
    setClosing("");
  }

  if (state.off) return null;
  const today = damascusDay();
  const items = state.items;
  const open = items?.filter((r) => !r.closed_at) ?? [], closed = items?.filter((r) => r.closed_at) ?? [];
  return (
    <View style={s.section} testID="support-inbox">
      <View style={s.head}>
        <Txt kind="heading" accessibilityRole="header" style={s.flex}>طلبات دعم من فريقكِ</Txt>
        {!!open.length && <View style={s.count} accessible accessibilityLabel={`${open.length} مفتوحة`}><Txt kind="caption" tone="brand" style={[s.bold, tabular]}>{open.length}</Txt></View>}
      </View>
      {!items && !state.error && (
        <View accessible accessibilityLabel="جارٍ تحميل طلبات الدعم" style={s.skeleton} testID="support-inbox-skeleton">
          {[0, 1].map((i) => (
            <View key={i} style={s.skeletonRow}>
              <SkeletonBlock width="44%" height={15} style={{ alignSelf: "flex-end" }} />
              <SkeletonBlock width="30%" height={12} style={{ alignSelf: "flex-end" }} />
              <SkeletonBlock width="82%" height={12} style={{ alignSelf: "flex-end" }} />
            </View>
          ))}
        </View>
      )}
      {!items && !!state.error && (
        <StatePanel tone="problem" icon={<WifiOff size={26} color={c.danger} strokeWidth={1.7} />} title="تعذّر تحميل طلبات الدعم" body={state.error}
          action={<Button small title="إعادة المحاولة" onPress={retry} />} testID="support-inbox-problem" />
      )}
      {!!items && !!state.error && <Txt kind="caption" tone="soft" accessibilityLiveRegion="polite">{state.error} ما ترينه من آخر قراءة.</Txt>}
      {!!items && !items.length && (
        <StatePanel icon={<HeartHandshake size={28} color={c.brand} strokeWidth={1.6} />} title="لا طلبات دعم الآن"
          body="حين تطلب مسوّقة من فريقكِ دعماً يظهر طلبها هنا بسببه وملاحظتها." testID="support-inbox-empty" />
      )}
      {[...open, ...closed].map((item) => {
        const done = !!item.closed_at;
        return (
          <Card key={item.id} style={done ? s.closed : undefined}>
            <View style={s.itemTop}>
              <View style={s.flex}>
                <Txt kind="body" style={s.bold}>{item.name || "مسوّقة من فريقكِ"}</Txt>
                <Txt kind="caption" tone="soft" style={tabular}>{[item.team, calendarDay(instantDay(item.created_at), today)].filter(Boolean).join(" · ")}</Txt>
              </View>
              {done ? <StateWord icon={CircleCheck} label="تمّ التواصل" tone="success" /> : <StateWord icon={Hourglass} label="بانتظاركِ" tone="info" />}
            </View>
            <Txt kind="small" style={s.bold}>تحتاج الدعم في: {supportReasonLabel(item.reason)}</Txt>
            {!!item.note && <View style={s.note}><Txt kind="small">{item.note}</Txt></View>}
            {item.shared ? (
              <Txt kind="caption" tone="soft" style={tabular}>شاركت معكِ: تقدّم هدفها {item.shared.percent}%{item.shared.remaining_days > 0 ? `، وبقي ${daysCount(item.shared.remaining_days)}` : "، وانتهت فترته"}.</Txt>
            ) : <Txt kind="caption" tone="faint">لم تشارك تقدّم هدفها، وهذا خيارها.</Txt>}
            {problem?.id === item.id && <Txt kind="small" tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" selectable>{problem.message}</Txt>}
            {!done && <Button title="تمّ التواصل" small variant="secondary" icon={CircleCheck} loading={closing === item.id} disabled={!!closing && closing !== item.id}
              hint={`يسجّل أنكِ تواصلتِ مع ${item.name}`} onPress={() => void close(item)} />}
          </Card>
        );
      })}
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  section: { gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  head: { ...rtlRow, gap: space.sm },
  count: { minWidth: 28, paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: c.brandSoft, alignItems: "center" },
  skeleton: { gap: space.md },
  skeletonRow: { gap: space.sm, padding: space.lg, borderRadius: corners.lg, borderCurve: "continuous", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  itemTop: { ...rtlRow, alignItems: "flex-start", gap: space.sm, flexWrap: "wrap" },
  note: { padding: space.md, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt },
  closed: { opacity: 0.72 },
}));
