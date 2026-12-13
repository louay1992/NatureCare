// «نقاطي ومستواي» (review NC355-13, decision 13): her points and her level from her own sales (supervisor_points). A
// leader account has no marketer membership, so the club's lots never hold them; they follow the club rules: the points
// of each delivered piece, less the pieces returned; her level is the club tier her points of the last `level_days`
// reach. Redeeming them for rewards stays closed for her account until it is decided, and the screen says so plainly.
//
// Phone first: her tier symbol on a hero card with the way to the next tier, her points counted up, then her sales that
// earned them, newest first, paged on (time, id). Motion: the app's record transition on entry; the tier symbol plays
// its scene once when the screen opens (the club's own motion), the counter rolls to her points and the bar fills to her
// place. Reduced motion (app or system): each is drawn settled. Points are not money, so «إخفاء المبالغ» leaves them.
import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Gift } from "lucide-react-native";
import { MeaningBadge, MetricTile, PumpCounter, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { formatDay, pointsCount, pointsUnit } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { Progress } from "../plus/Progress";
import { RankBadge } from "../rank/RankBadge";
import { AnimatedChevron, Collapsible } from "../storefront/ClubParts";
import { supervisor, type PointRow, type SupervisorPoints } from "./data";
import { useLoad } from "./useLoad";
import { POINT_STATES, pointRowLine, pointsExpiry, pointsLevel } from "./points";
import { ListCard, Loading, Problem, ScreenHeader, StaleProblem } from "./parts";

const MEANING = { brand: "done", soft: "info", warning: "attention", danger: "problem" } as const;

/** Rows of a later page after the ones she already reads, each sale once. */
const merge = (rows: readonly PointRow[], page: readonly PointRow[]) => {
  const seen = new Set(rows.map((r) => r.order_id));
  return [...rows, ...page.filter((r) => !seen.has(r.order_id))];
};

export function PointsScreen({ onBack, onNewSale }: { onBack: () => void; onNewSale: () => void }) {
  const palette = usePalette();
  const first = useLoad(() => supervisor.points(), "points");
  const [how, setHow] = useState(false);
  // Later pages belong to the first page they followed: a new read drops them, and a late page of an earlier read is ignored.
  const [more, setMore] = useState<{ of?: SupervisorPoints; rows: PointRow[]; state: "idle" | "busy" | "failed" }>({ rows: [], state: "idle" });
  const p = first.data;
  const extra = p && more.of === p ? more : { rows: [], state: "idle" as const };
  const level = p ? pointsLevel(p) : null;
  const loaded = p ? merge(p.rows, extra.rows) : [];
  const left = p ? Math.max(0, Number(p.count) - loaded.length) : 0;
  const loadMore = async () => {
    const of = p, last = loaded[loaded.length - 1];
    if (!of || !last || extra.state === "busy") return;
    setMore({ of, rows: extra.rows, state: "busy" });
    try {
      const page = await supervisor.points(last);
      setMore((m) => (m.of === of ? { of, rows: merge(m.rows, page.rows), state: "idle" } : m));
    } catch {
      setMore((m) => (m.of === of ? { ...m, state: "failed" } : m));
    }
  };
  return (
    <View style={{ flex: 1 }} testID="points-screen">
      <ScreenHeader title="نقاطي ومستواي" subtitle="من مبيعاتكِ باسمكِ" onBack={onBack} />
      {first.error && !p ? <Problem message={first.error} retry={first.reload} /> : !p ? <Loading label="جارٍ تحميل نقاطكِ" count={3} /> : (
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
          {!!first.error && <StaleProblem message={first.error} retry={first.reload} testID="points-stale" />}
          <ListCard testID="points-level">
            {level ? (
              <RankBadge rank={level} size="large" tone="surface" onPress={null} playToken={1} waiting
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
                accessibilityLabel={`نقاطكِ الآن ${pointsCount(Number(p.available))}`} />
              <Txt kind="small" tone="soft">{pointsUnit(Number(p.available))} لكِ الآن</Txt>
            </View>
          </ListCard>

          <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
            <MetricTile index={0} label="في الطريق" value={pointsCount(Number(p.expected))} note="تُضاف عند التسليم" testID="points-expected" />
            <MetricTile index={1} label="مستوى آخر الأيام" value={pointsCount(Number(p.level_points))} note={`آخر ${p.level_days} يوماً`} testID="points-level-points" />
          </View>
          <Txt kind="small" tone={Number(p.expiring) > 0 ? "warning" : "soft"} testID="points-expiry">{pointsExpiry(p)}</Txt>

          {/* The same disclosure as the marketer's «كيف يُحسب مستواي؟» on her level card. */}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: how }} aria-expanded={how} testID="points-how"
            onPress={() => setHow((v) => !v)} style={({ pressed }) => ({ minHeight: touch, flexDirection: "row-reverse", gap: space.sm, alignItems: "center", opacity: pressed ? 0.7 : 1 })}>
            <Txt kind="small" tone="brand">كيف تُحسب نقاطي؟</Txt><AnimatedChevron open={how} color={palette.brand} />
          </Pressable>
          <Collapsible open={how}>
            <Txt kind="small" tone="soft">
              {`تُضاف نقاط كل قطعة من مبيعاتكِ باسمكِ حين يُسلَّم طلبها، وتُردّ نقاط ما يُرجَع منها. مستواكِ هو مستوى النادي الذي تبلغه نقاطكِ المسلَّمة خلال آخر ${p.level_days} يوماً بعد المرتجعات. نقاط طلبات مسوّقات فريقكِ تبقى لهن.`}
            </Txt>
          </Collapsible>
          <StatePanel tone="neutral" icon={<Gift size={24} color={palette.brand} strokeWidth={1.8} aria-hidden />} testID="points-redeem-closed"
            title="الاستبدال مغلق لحسابكِ الآن"
            body="استبدال النقاط بالجوائز غير متاح لحساب المشرفة بعد. نقاطكِ ومستواكِ محفوظان كما هما، وتصلكِ الإدارة حين يُفتح." />

          <Txt kind="heading" accessibilityRole="header">مبيعاتي التي كسبت نقاطاً</Txt>
          {Number(p.count) === 0 ? (
            <StatePanel title="لا نقاط بعد" testID="points-empty"
              body="حين تبيعين باسمكِ من «طلب جديد» ويُسلَّم الطلب، تُضاف هنا نقاط قطعه."
              action={<Button title="طلب جديد" variant="secondary" onPress={onNewSale} testID="points-new-sale" />} />
          ) : loaded.map((r) => <PointLine key={r.order_id} row={r} />)}
          {left > 0 && (
            <View style={{ gap: 4 }}>
              {extra.state === "failed" && <Txt kind="caption" tone="danger" testID="points-more-failed">تعذّر تحميل بقية المبيعات. حاولي مرة أخرى.</Txt>}
              <Button small variant="secondary" title={`عرض المزيد (${left})`} loading={extra.state === "busy"} disabled={extra.state === "busy"}
                onPress={loadMore} testID="points-more" />
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function PointLine({ row }: { row: PointRow }) {
  const state = POINT_STATES[row.state] ?? POINT_STATES.active;
  const line = pointRowLine(row);
  const day = row.delivered_at ?? row.created_at;
  return (
    <ListCard testID={`points-row-${row.order_id}`} label={`طلب رقم ${row.order_no}: ${state.word}، ${line}`}>
      <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", gap: space.sm }}>
        <Txt kind="body" style={{ fontWeight: "700" }}>{`طلب #${row.order_no}`}</Txt>
        <MeaningBadge label={state.word} meaning={MEANING[state.tone]} />
      </View>
      <Txt kind="small" tone={row.state === "returned" || row.state === "expired" ? "soft" : undefined} testID={`points-line-${row.order_id}`}>{line}</Txt>
      <Txt kind="caption" tone="faint">{row.delivered_at ? `سُلِّم ${formatDay(day)}` : `أُرسل ${formatDay(day)}`}</Txt>
    </ListCard>
  );
}
