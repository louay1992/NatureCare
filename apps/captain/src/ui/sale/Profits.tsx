// «أرباحي»: what is his from the sales he handed over, day by day and product by product.
import React, { useContext, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { L, LeafButton, LeafIcon, LeafPage, PageTool, PaperPage, Section, Strip, mix, useGutter, useLeaf } from "@naturecare/ui";
import { countAr, PIECES } from "../../domain/arabic";
import { money } from "../../domain/model";
import { SALES, profitDays } from "../../domain/sales";
import type { SalesSummary } from "../../domain/types";
import { useLiveRevision } from "../../services/liveBus";
import { SkeletonBlock } from "../Loading";
import { UiContext } from "../primitives";
import { Nothing } from "./Gallery";
import { Lead, UnitRow, pictureOf } from "./parts";

type Period = "7" | "30" | "90";
export function PrivateProfits({ load, currency, offline, onHide, onEnable, onSales }: { load: (days: number) => Promise<SalesSummary>; currency: string; offline: boolean; onHide: () => void; onEnable: () => void; onSales: () => void }) {
  const { prefs } = useContext(UiContext), c = useLeaf(), side = useGutter(), changed = useLiveRevision("sales");
  const [period, setPeriod] = useState<Period>("30"), [read, setRead] = useState<{ period: Period; data: SalesSummary } | null>(null), [error, setError] = useState(""), [again, retry] = useState(0), [picked, pick] = useState(""), [shown, setShown] = useState(false);
  const on = prefs.privateProfit, hidden = prefs.hideBalance && !shown, data = read?.period === period ? read.data : null;
  useEffect(() => {
    if (!on || offline) return;
    let live = true;
    load(Number(period)).then((d) => { if (live) { setRead({ period, data: d }); setError(""); } }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [load, period, changed, again, on, offline]);
  const bars = useMemo(() => (data ? profitDays(data.by_day, Number(period)) : []), [data, period]), most = Math.max(1, ...bars.map((d) => d.profit));
  if (!on) return <PaperPage title="أرباحي"><Nothing icon="chart" title="إضافة الربح متوقفة" note="تبيع الآن بسعر الإدارة. فعّلها لتضيف ربحك إلى سعر كل منتج، ويظهر مجموعه هنا." action={<LeafButton testID="profits-enable" label="فعّل إضافة الربح" onPress={onEnable} />} /></PaperPage>;
  const chosen = bars.find((d) => d.day === picked && d.profit) ?? [...bars].reverse().find((d) => d.profit), cash = (n: number) => (hidden ? "••••" : money(n, currency));
  const lead = (
    <Lead testID="private-profit" label="ربحك مما سلّمته" value={data?.profit ?? 0} hidden={hidden || !data} currency={currency}
      over={<View style={{ marginBottom: 6 }}><Strip onLeaf label="المدة" value={period} onChange={(next) => { setPeriod(next); setError(""); }} items={[{ key: "7", label: "7 أيام" }, { key: "30", label: "30 يوماً" }, { key: "90", label: "90 يوماً" }]} /></View>}
      note={!data ? (offline ? "الأرباح تحتاج اتصالاً" : error ? undefined : "تُقرأ الآن") : `${countAr(data.orders, SALES)}، ${countAr(data.pieces, PIECES)}.${hidden ? "" : ` بعت بـ${cash(data.revenue)}، ومنها للإدارة ${cash(data.owed)}.`}`}>
      {prefs.hideBalance && <LeafButton kind="dew" size="small" icon={shown ? "eyeoff" : "eye"} label={shown ? "أخفِ المبالغ" : "أظهرها هنا فقط"} onPress={() => setShown(!shown)} style={{ alignSelf: "flex-end", marginTop: 8 }} />}
    </Lead>
  );
  return (
    <LeafPage testID="profits-page" title="أرباحي" ground lead={lead} tools={prefs.hideBalance ? undefined : <PageTool icon="eyeoff" label="أخفِ المبالغ في كل التطبيق" onPress={onHide} />}>
      {!data ? (error ? <Nothing alert icon="info" title="تعذّر تحميل أرباحك" note={error} action={<LeafButton kind="second" icon="refresh" label="أعد المحاولة" onPress={() => { setError(""); retry((n) => n + 1); }} />} />
        : offline ? <Nothing icon="clock" title="أرباحك تحتاج اتصالاً" note="تظهر حين يعود الاتصال." /> : <Reading />) : (
        <>
          {data.open > 0 && (
            <Pressable testID="profits-open" accessibilityRole="button" onPress={onSales} style={({ pressed }) => ({ flexDirection: "row-reverse", alignItems: "center", gap: 8, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
              <L weight={600} color={c.primary}>{`${countAr(data.open, SALES)} لم ${data.open === 1 ? "يُسلَّم" : "تُسلَّم"} بعد، ولا ${data.open === 1 ? "يُحسب" : "تُحسب"} هنا`}</L><LeafIcon name="leftArrow" size={18} />
            </Pressable>
          )}
          {!data.orders ? <Nothing icon="chart" title="لا مبيعات مسلّمة في هذه المدة" note="جرّب مدة أطول، أو سجّل بيعاً من مخزونك." /> : (
            <>
              {!!chosen && (
                <>
                  <Section first={!data.open} title={period === "7" ? "حسب اليوم" : "آخر 14 يوماً"} end={<L size={14} color={c.muted}>{chosen.title}: <L size={14} weight={700}>{cash(chosen.profit)}</L></L>} />
                  <View accessibilityLabel="الربح حسب اليوم" style={{ flexDirection: "row-reverse", height: 164, marginHorizontal: -side / 3 }}>
                    {bars.map((d) => {
                      const sel = d.day === chosen.day;
                      return (
                        <Pressable key={d.day} accessibilityRole="button" accessibilityLabel={`${d.title}، ${d.profit ? cash(d.profit) : "لا ربح"}`} accessibilityState={{ selected: sel, disabled: !d.profit }} disabled={!d.profit} onPress={() => pick(d.day)} style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
                            <View style={{ width: "76%", maxWidth: 22, minHeight: 6, height: d.profit ? `${Math.max(8, Math.round((d.profit / most) * 100))}%` : 6, borderRadius: 9, borderBottomLeftRadius: 3, backgroundColor: sel ? c.action : mix(c.action, c.bg, 0.3) }} />
                          </View>
                          <L center size={12} weight={sel ? 700 : 400} color={sel ? c.text : c.muted} maxFontSizeMultiplier={1.15} numberOfLines={1} style={{ lineHeight: 26 }}>{d.number}</L>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
              {data.products.length > 0 && <><Section title="حسب المنتج" />{data.products.map((p) => <UnitRow key={p.product_id} image={pictureOf(null, p.name)} figure={p.qty} title={p.name} amount={hidden ? "••••" : money(p.profit, "")} />)}</>}
            </>
          )}
        </>
      )}
    </LeafPage>
  );
}

function Reading() {
  return (
    <View testID="summary-loading" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل الأرباح" accessibilityState={{ busy: true }} style={{ gap: 14, alignItems: "flex-end" }}>
      <SkeletonBlock width="38%" height={18} />
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, height: 140, width: "100%" }}>{[40, 70, 30, 90, 55, 110, 45, 80, 60, 120].map((h, n) => <View key={n} style={{ flex: 1 }}><SkeletonBlock width="100%" height={h} /></View>)}</View>
      <SkeletonBlock width="100%" height={74} /><SkeletonBlock width="100%" height={74} />
    </View>
  );
}
