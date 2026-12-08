// The investment wallet's statement: every entry with its type, direction, amount, status, reference and the balance
// before and after it; filters by group, direction and period (asked of the server, never filtered on the phone); and a
// receipt sheet for one entry that leads on to its transfer, deposit or participation.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { ArrowDownLeft, ArrowUpRight, ListFilter, ReceiptText, RotateCcw, TrendingUp } from "lucide-react-native";
import { DayHeader, StatePanel } from "@naturecare/ui";
import { Banner, Button, Chip, Txt } from "../../design/kit";
import { formatAmount } from "../../design/format";
import { usePalette, useTextScale } from "../../design/Theme";
import { space } from "../../design/tokens";
import { ServerError } from "../api";
import { StateBadge } from "../parts";
import { FilterRail } from "../storefront/ClubParts";
import { Sheet, useSheetClose } from "../storefront/controls";
import { investApi } from "./api";
import { DIRECTIONS, directionWord, entryStatus, entryTitle, GROUPS, isProfitKind } from "./labels";
import { Divider, Line, ListPage, LoadProblem, money, PressCard, RowsSkeleton, rtl, Shift, shrinkToFit, StaleNote, tabular, Waiting, when, useSize } from "./parts";
import { limitedHome } from "./gate";
import { useInvest, useLoaded } from "./session";
import type { Entry, EntryDetail } from "./types";
import { byDay, dayTitle, filtered, MASK, mergeRows, NO_FILTER, PERIODS, statementFilter, type StatementChoice } from "./view";

const PAGE = 30;
const PRINCIPAL_KINDS = ["principal_return", "close_return", "collective_refund"];
/** What an entry is, for its mark and ink. Realised profit is the only gold one; principal coming back is neutral ink
 * with the recovery mark (it is her own money returning, never drawn like profit); other incoming money is green. */
type EntryLook = "profit" | "principal" | "in" | "out";
const lookOf = (entry: Pick<Entry, "kind" | "direction">): EntryLook =>
  isProfitKind(entry.kind) ? "profit" : PRINCIPAL_KINDS.includes(entry.kind) ? "principal" : entry.direction === "in" ? "in" : "out";
const lookTone = { profit: "gold", principal: "ink", in: "success", out: "ink" } as const;
const lookIcon = { profit: TrendingUp, principal: RotateCcw, in: ArrowDownLeft, out: ArrowUpRight } as const;
/** «+50,000 ل.س» / «−50,000 ل.س», the signed figure kept left to right inside the Arabic line. */
const signed = (entry: Pick<Entry, "amount" | "direction">, currency: string, hidden: boolean) =>
  hidden ? MASK : `⁦${entry.direction === "in" ? "+" : "−"}${formatAmount(entry.amount)}⁩ ${currency}`;

export function StatementScreen() {
  const { home, hidden, nav } = useInvest();
  const color = usePalette();
  const [choice, setChoice] = useState<StatementChoice>(NO_FILTER);
  const [filtering, setFiltering] = useState(false);
  const [opened, setOpened] = useState<Entry | null>(null);
  const filterKey = `${choice.group}|${choice.direction}|${choice.period}`;
  const first = useLoaded(() => investApi.statement(statementFilter(choice), 0, PAGE), [filterKey]);
  const [more, setMore] = useState<{ rows: Entry[]; loading: boolean; error: string }>({ rows: [], loading: false, error: "" });
  // A new first page (another filter, a refresh after a write) starts the list again.
  useEffect(() => { setMore({ rows: [], loading: false, error: "" }); }, [first.data]);
  const rows = useMemo(() => mergeRows(first.data?.rows ?? [], more.rows, first.data?.rows.length ?? 0), [first.data, more.rows]);
  const total = first.data?.total ?? 0;
  const currency = first.data?.currency ?? home.currency;
  const groups = useMemo(() => byDay(rows), [rows]);
  // One recycled list: each day's header, then its entries (two kinds of row, recycled apart).
  const items = useMemo(() => groups.flatMap((group): StatementItem[] => [
    { kind: "day", key: "day:" + group.day, day: group.day },
    ...group.rows.map((entry): StatementItem => ({ kind: "entry", key: "entry:" + entry.id, entry })),
  ]), [groups]);
  const active = (choice.direction !== "all" ? 1 : 0) + (choice.period !== "all" ? 1 : 0);
  const fetching = useRef(false);
  async function loadMore() {
    if (fetching.current) return;
    fetching.current = true;
    setMore((current) => ({ ...current, loading: true, error: "" }));
    try {
      const page = await investApi.statement(statementFilter(choice), rows.length, PAGE);
      setMore((current) => ({ rows: mergeRows(current.rows, page.rows, 1), loading: false, error: "" }));
    } catch (problem) {
      setMore((current) => ({ ...current, loading: false, error: (problem as Error).message || "تعذّر تحميل المزيد." }));
    } finally {
      fetching.current = false;
    }
  }
  const hasMore = !!first.data && rows.length < total;
  return (<>
    <ListPage testID="invest-statement" refreshing={first.refreshing} onRefresh={() => void first.reload()}
      data={items} keyExtractor={(item) => item.key} getItemType={(item) => item.kind} extraData={`${currency}|${hidden}`}
      renderItem={(item) => item.kind === "day"
        ? <View style={{ paddingTop: space.md }}><DayHeader title={dayTitle(item.day)} /></View>
        : <View style={{ paddingTop: space.sm }}><EntryCard entry={item.entry} currency={currency} hidden={hidden} onPress={() => setOpened(item.entry)} /></View>}
      // The next 30 arrive as she nears the end; after a failure, only her tap on «عرض المزيد» asks again.
      onEndReached={() => { if (hasMore && !more.loading && !more.error) void loadMore(); }}
      more={hasMore && <>
        {!!more.error && <Banner tone="warning" message={more.error} />}
        <Button variant="ghost" title={`عرض المزيد (${total - rows.length})`} loading={more.loading} onPress={() => void loadMore()} />
      </>}
      header={<>
      <View style={{ gap: space.sm }}>
        <FilterRail options={GROUPS} value={choice.group} onChange={(group) => setChoice((current) => ({ ...current, group }))} />
        <View style={[rtl, { justifyContent: "space-between", gap: space.sm }]}>
          <Txt kind="caption" tone="soft" testID="invest-statement-count" style={{ flex: 1 }}>
            {first.data ? (total ? `${total} حركة${filtered(choice) ? " بهذه التصفية" : ""}` : "") : ""}
          </Txt>
          <Button small variant={active ? "secondary" : "ghost"} icon={ListFilter} title={active ? `الاتجاه والفترة (${active})` : "الاتجاه والفترة"} onPress={() => setFiltering(true)} />
        </View>
      </View>
      {first.loading && <RowsSkeleton count={5} />}
      {!first.loading && !first.data && <LoadProblem connection={first.connection} message={first.error} onRetry={() => void first.reload()} />}
      {!!first.data && !!first.error && <StaleNote message={first.error} onRetry={() => void first.reload()} />}
      {!!first.data && !rows.length && (
        filtered(choice)
          ? <StatePanel testID="invest-statement-empty" icon={<ListFilter size={28} color={color.brand} strokeWidth={1.8} />} title="لا حركات بهذه التصفية" body="جرّبي فترة أوسع أو نوعاً آخر."
            action={<Button small variant="secondary" title="مسح التصفية" onPress={() => setChoice(NO_FILTER)} />} />
          : <StatePanel testID="invest-statement-empty" icon={<ReceiptText size={28} color={color.brand} strokeWidth={1.8} />} title="لا حركات في المحفظة بعد"
            body="أول تحويل أو إيداع مؤكد يظهر هنا برقمه ورصيدكِ قبله وبعده." action={home.features.transfers && !limitedHome(home) ? <Button small variant="secondary" title="تحويل إلى المحفظة" onPress={() => nav.push({ k: "transfer", direction: "to_invest" })} /> : undefined} />
      )}
      </>} />
      {filtering && (
        <Sheet title="الاتجاه والفترة" onClose={() => setFiltering(false)}
          footer={<Button title="عرض النتائج" onPress={() => setFiltering(false)} />}>
          <Txt kind="small" tone="soft">الاتجاه</Txt>
          <View style={[rtl, { flexWrap: "wrap", gap: space.sm }]} accessibilityRole="radiogroup">
            {DIRECTIONS.map(([key, label]) => <Chip key={key} radio title={label} active={choice.direction === key} onPress={() => setChoice((current) => ({ ...current, direction: key }))} />)}
          </View>
          <Txt kind="small" tone="soft">الفترة</Txt>
          <View style={[rtl, { flexWrap: "wrap", gap: space.sm }]} accessibilityRole="radiogroup">
            {PERIODS.map(([key, label]) => <Chip key={key} radio title={label} active={choice.period === key} onPress={() => setChoice((current) => ({ ...current, period: key }))} />)}
          </View>
          {filtered(choice) && <Button small variant="ghost" title="مسح التصفية" onPress={() => setChoice(NO_FILTER)} />}
        </Sheet>
      )}
      {opened && <EntrySheet entry={opened} currency={currency} onClose={() => setOpened(null)} />}
  </>);
}

type StatementItem = { kind: "day"; key: string; day: string } | { kind: "entry"; key: string; entry: Entry };

function EntryCard({ entry, currency, hidden, onPress }: { entry: Entry; currency: string; hidden: boolean; onPress: () => void }) {
  const size = useSize();
  const color = usePalette();
  // Larger text: the amount takes its own line under the title instead of squeezing both into one row.
  const stacked = useTextScale() > 1.05;
  const look = lookOf(entry);
  const Icon = lookIcon[look];
  const ink = look === "profit" ? color.goldInk : look === "in" ? color.success : color.inkSoft;
  const wash = look === "profit" ? color.goldSoft : look === "in" ? color.successSoft : color.surfaceAlt;
  const title = entryTitle(entry.kind, entry.title);
  const time = when(entry.at).split(" · ")[1] ?? "";
  const figure = (
    <Txt tone={lookTone[look]} style={[{ fontFamily: "ArabicBold", fontSize: size(15), lineHeight: size(23) }, tabular]} {...shrinkToFit}>
      {signed(entry, currency, hidden)}
    </Txt>
  );
  const after = <Txt kind="caption" tone="faint" numberOfLines={1} style={tabular}>بعدها {money(entry.after, currency, hidden)}</Txt>;
  return (
    <PressCard testID={`invest-entry-${entry.seq}`} onPress={onPress} style={{ padding: space.md }}
      label={`${title}، ${directionWord(entry.direction)}، ${hidden ? "المبلغ مخفي" : money(entry.amount, currency)}${entry.reference ? "، المرجع " + entry.reference : ""}`} hint="يفتح تفاصيل الحركة">
      <View style={[rtl, { gap: space.md, alignItems: stacked ? "flex-start" : "center" }]}>
        <View testID={`invest-entry-mark-${look}`} style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: wash }}>
          <Icon size={20} color={ink} strokeWidth={2} aria-hidden />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt style={{ fontFamily: "ArabicBold", fontSize: size(15), lineHeight: size(23) }} numberOfLines={2}>{title}</Txt>
          {stacked && <View style={[rtl, { flexWrap: "wrap", columnGap: space.sm, alignItems: "baseline" }]}>{figure}{after}</View>}
          {/* The reference comes first and the line may wrap: neither is cut at a large text size. */}
          <Txt kind="caption" tone="soft" numberOfLines={2} style={{ writingDirection: "rtl" }}>{[entry.reference, time].filter(Boolean).join(" · ")}</Txt>
        </View>
        {!stacked && <View style={{ alignItems: "flex-start", maxWidth: "46%" }}>{figure}{after}</View>}
      </View>
    </PressCard>
  );
}

/** One entry in full, read again from the server with its linked record, so the sheet needs one call. */
function EntrySheet({ entry, currency, onClose }: { entry: Entry; currency: string; onClose: () => void }) {
  const { hidden, nav } = useInvest();
  const [detail, setDetail] = useState<EntryDetail | null>(null);
  const [failed, setFailed] = useState<{ turn: number; message: string; connection: boolean } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let current = true;
    void investApi.entry(entry.id).then((next) => { if (current) setDetail(next); })
      .catch((problem: ServerError) => { if (current) setFailed({ turn, message: problem.message || "تعذّر فتح الحركة.", connection: !!problem.connection }); });
    return () => { current = false; };
  }, [entry.id, turn]);
  // A failure belongs to the attempt that produced it: asking again clears it without a write inside the effect.
  const failure = failed && failed.turn === turn ? failed : null;
  // The row she tapped is shown at once; the server's copy replaces it when it arrives.
  const shown = detail ?? entry;
  const target = shown.ref_id && shown.ref_type === "transfer" ? { title: "إيصال التحويل", open: () => nav.push({ k: "transferReceipt", id: shown.ref_id! }) }
    : shown.ref_id && shown.ref_type === "deposit" ? { title: "طلب الإيداع", open: () => nav.push({ k: "deposit", id: shown.ref_id! }) }
    : shown.ref_id && shown.ref_type === "position" ? { title: "تفاصيل المشاركة", open: () => nav.push({ k: "position", id: shown.ref_id! }) }
    : shown.ref_id && shown.ref_type === "campaign" ? { title: "الفرصة الجماعية", open: () => nav.push({ k: "campaign", id: shown.ref_id! }) }
    : null;
  const title = entryTitle(shown.kind, shown.title);
  return (
    <Sheet title="تفاصيل الحركة" onClose={onClose}
      footer={target ? <SheetAction title={target.title} onOpen={target.open} /> : undefined}>
      <View testID="invest-entry-sheet" style={{ gap: space.md }}>
        <View style={{ alignItems: "center", gap: space.xs }}>
          <Txt kind="heading" style={{ textAlign: "center" }}>{title}</Txt>
          <Txt kind="title" selectable tone={lookTone[lookOf(shown)]} style={[{ textAlign: "center" }, tabular]}>{signed(shown, currency, hidden)}</Txt>
          <View style={{ alignSelf: "center" }}><StateBadge label={entryStatus(shown.status)} meaning={shown.status === "posted" ? "done" : "info"} align="auto" /></View>
          {(isProfitKind(shown.kind) || PRINCIPAL_KINDS.includes(shown.kind)) && (
            <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{isProfitKind(shown.kind) ? "ربح محقق من تسوية" : "أصل عائد إلى المتاح، وليس ربحاً"}</Txt>
          )}
        </View>
        <Divider dashed />
        <Line label="الاتجاه" value={directionWord(shown.direction)} />
        {!!shown.reference && <Line label="المرجع" value={shown.reference} ltr />}
        <Line label="التاريخ" value={when(shown.at)} ltr />
        <Shift label="رصيد المحفظة" before={shown.before} after={shown.after} currency={currency} hidden={hidden} tone={shown.direction === "in" ? "up" : "down"} />
        {!!shown.note && <Line label="ملاحظة" value={shown.note} />}
        {!detail && !failure && <Waiting label="جارٍ جلب تفاصيل الحركة…" />}
        {!!failure && <Banner tone="warning" message={failure.connection ? "تعذّر الاتصال. المعروض هو ما في السجل." : failure.message} action={{ title: "إعادة المحاولة", onPress: () => setTurn((n) => n + 1) }} />}
      </View>
    </Sheet>
  );
}

function SheetAction({ title, onOpen }: { title: string; onOpen: () => void }) {
  // The sheet leaves with its own motion while the linked record opens over the statement (Back returns to the same
  // place in the list).
  const close = useSheetClose();
  return <Button variant="secondary" title={`فتح ${title}`} onPress={() => { close(); onOpen(); }} />;
}
