import React, { useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Banner, Button, Card, Chip, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import type { SavedProfits } from "../account";
import { rpc } from "../api";
import { cents, type Product } from "../model";
import { rtlRow, Sheet } from "./controls";
import { useEvidence, usePriceCheck, usePriceRules } from "./PriceAdvice";
import { auditPrices, batchAdvice, grades, type Decision } from "./priceGuidance";
import { tierAt, tierLabel, type Choice, type PriceRow, type priceGallery } from "./galleryPlans";

const wrap = [rtlRow, { flexWrap: "wrap" as const, gap: space.xs }];
const perPage = 8;
function Pages({ page, count, move }: { page: number; count: number; move: (page: number) => void }) {
  if (count <= perPage) return null;
  return <View style={wrap}>
    <Button small variant="secondary" title="السابق" disabled={!page} onPress={() => move(page - 1)} />
    <Txt numeric>{page + 1} / {Math.ceil(count / perPage)}</Txt>
    <Button small variant="secondary" title="التالي" disabled={(page + 1) * perPage >= count} onPress={() => move(page + 1)} />
  </View>;
}


export function PersonalAudit({ stored, units, onClose, pick, onTeam }: {
  stored: SavedProfits; units: Product[]; onClose: () => void; pick: (ids: Set<string>) => void; onTeam?: () => void;
}) {
  const [page, move] = useState(0);
  const [tab, setTab] = useState<"all" | "high" | "changed" | "stale">("all");
  const rules = usePriceRules();
  const evidence = useEvidence(true, true);
  const audit = useMemo(() => auditPrices(rules, units, stored, evidence), [rules, units, stored, evidence]);
  const matches = useMemo(() => tab === "all" ? audit : audit.filter(row => row[tab]), [tab, audit]);
  const adjust = (rows: typeof audit) => pick(new Set(rows.filter(r => !r.product.offer).map(r => r.product.id)));
  const start = page * perPage;
  return <Sheet title="مراجعة أسعاري" onClose={onClose} expanded focusKey={tab+page} resetStepScroll>
    {onTeam && <Button title="تسعير مسوّقات فريقي" variant="ghost" onPress={onTeam} />}
        <Txt kind="small">أرباحكِ المحفوظة للخيارات المتاحة. نتابع تغيّر سعر الشركة من أول حفظ بعد التحديث.</Txt>
        <View style={wrap}>{(["all", "high", "changed", "stale"] as const).map(k =>
          <Chip key={k} radio active={tab === k} onPress={() => { setTab(k); move(0); }}
            title={["الكل", "مرتفعة", "تغيّر سعر الشركة", "فوق السقف"][["all", "high", "changed", "stale"].indexOf(k)]} />)}</View>
        <Txt kind="small">عدد النتائج {matches.length}</Txt>
        {tab === "changed" && !evidence?.bases && <Txt tone="soft">سجل الأسعار السابقة غير متاح حالياً.</Txt>}
        {matches.length > 1 && <Button small title="تسعير نتائج المراجعة دون العروض" disabled={!matches.some(r => !r.product.offer)} onPress={() => adjust(matches)} />}
        {matches.slice(start, start + perPage).map(r => <Card key={r.product.id}>
          <Txt>{r.product.name}</Txt>
          <Txt kind="small">سعر الشركة {formatMoney(r.product.price)}{r.changed ? " · سابقاً " + formatMoney(r.before!) : ""}</Txt>
          <Txt kind="small">ربحكِ المحفوظ {formatMoney(r.amount)}</Txt>
          {!r.stale && <Txt kind="small">سعر الزبون {formatMoney(cents(r.product.price + r.amount))}{r.product.offer ? " · بسعر العرض" : ""}</Txt>}
          {r.stale && <Txt tone="danger">الربح المحفوظ يتجاوز السقف الحالي</Txt>}
          {r.advice && <Txt tone={r.advice.grade === "veryHigh" ? "danger" : r.high ? "warning" : "success"}>{grades[r.advice.grade]} · {r.advice.rate}٪</Txt>}
          {!r.product.offer && <Button variant="secondary" small title="مراجعة الربح" onPress={() => adjust([r])} />}
        </Card>)}
        <Pages page={page} count={matches.length} move={move} />
  </Sheet>;
}

export const reasons: Record<NonNullable<PriceRow["reason"]>,string> = {
  outside:"خارج التحديد", offer:"عرض مؤقت", invalid:"راجعي سعر الشركة أو السقف", locked:"ربح محفوظ ومحميّ",
  same:"نفس الربح المحفوظ", pending:"بانتظار اختيار الشرائح",
};
export type Review = { data: ReturnType<typeof priceGallery>; choice: Choice; revision: number; slot?: number;
  exceptions: boolean; scopeTitle: string };
export function PricingReview({ review, offline, onClose, onSaved, refresh }: {
  review: Review; offline: boolean; onClose: () => void; onSaved: (saved: SavedProfits, ticket:string) => void; refresh: () => void;
}) {
  const { data, choice, slot, revision, scopeTitle } = review;
  const [exceptions, showSkipped] = useState(review.exceptions);
  const [decision, decide] = useState<Decision>("keep");
  const [subset, filter] = useState<"all"|"high"|"capped">("all");
  const [page, move] = useState(0);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const lock = useRef(false);
  const start = page * perPage;
  const rules = usePriceRules();
  const evidence = useEvidence(!!rules.bands.length && !exceptions);
  const batch = useMemo(() => batchAdvice(rules, data.changes, decision), [data, rules, decision]);
  const flagged = batch.counts.high + batch.counts.veryHigh;
  const visible = useMemo(() => subset === "all" ? batch.reviewed
    : batch.reviewed.filter(r => subset === "high" ? r.flagged : r.capped), [subset, batch]);
  const check = usePriceCheck(decision + subset + offline + String(exceptions), false);
  async function save() {
    if (lock.current || offline || exceptions || subset!=="all" || !batch.applied.length || batch.applied.length > 2000) return;
    lock.current = true; wait(true);
    try {
      const args = { p_rows:batch.applied, p_replace:batch.replacements > 0 };
      const response = await rpc<{saved:SavedProfits;ticket:string}>("seller_apply_pricing_plan", {
        ...args, p_revision:revision, p_kind:slot==null?"custom":choice.method, p_slot:slot??null, p_improve:decision==="improve",
      });
      if(!response?.saved || !response.ticket) throw Error("invalid receipt");
      onSaved(response.saved,response.ticket);
    } catch { fail(true); } finally { wait(false); lock.current = false; }
  }
  function switchView() { showSkipped(!exceptions); move(0); filter("all"); }
  return <Sheet title={exceptions ? "بلا تغيير" : "مراجعة أسعار الزبائن"} onClose={onClose} expanded busy={busy}
    focusKey={String(exceptions)+page+subset+decision} resetStepScroll
    footer={<View style={{gap:space.xs}}>
      {error ? <>
        <Banner tone="danger" message="تعذّر تأكيد الحفظ. قد تكون الخطة أو الأسعار تغيّرت. حدّثي البيانات وراجعيها مجدداً." />
        <Button title="تحديث المعرض" onPress={refresh} />
      </> : exceptions ? <Button title="العودة إلى التغييرات" onPress={switchView} />
        : subset !== "all" ? <Button title="عرض كل التغييرات" onPress={()=>{filter("all");move(0);}}/> : <>
        {offline && <Txt tone="warning">الحفظ يحتاج إلى اتصال بالإنترنت.</Txt>}
        {batch.applied.length > 0 && <Button testID="personal-save" loading={busy} disabled={offline || batch.applied.length>2000}
          title={"تأكيد الحفظ · "+batch.applied.length}
          onPress={() => check.check(decision === "keep" ? batch.reviewed.map(r => r.advice) : [], save)} />}
        <Button small variant="secondary" title="العودة للمعاينة" disabled={busy} onPress={onClose} />
      </>}
    </View>}>
    <Txt kind="heading">{scopeTitle} · {choice.plan.name}</Txt>
    <Txt kind="small">محميّة {data.locked} · عند السقف {data.limited} · خارج العرض {data.offscreen}</Txt>
    {exceptions ? <>
      {data.skipped.slice(start,start+perPage).map(row => <Card key={row.product.id}>
        <Txt>{row.name}</Txt><Txt tone="soft">{reasons[row.reason!]}</Txt>
        {row.previous != null && <Txt kind="small">الربح المحفوظ {formatMoney(row.previous)}</Txt>}
      </Card>)}
      <Pages page={page} count={data.skipped.length} move={move} />
    </> : <>
      <View style={wrap}>
        <Chip title={"التغييرات "+batch.reviewed.length} active={subset==="all"} onPress={()=>{filter("all");move(0);}} />
        {!!flagged && <Chip title={"تنبيهات "+flagged} active={subset==="high"} onPress={()=>{filter("high");move(0);}} />}
        {!!data.limited && <Chip title={"عند السقف "+data.limited} active={subset==="capped"} onPress={()=>{filter("capped");move(0);}} />}
        {!!data.skipped.length && <Button small variant="ghost" title={"بلا تغيير · "+data.skipped.length} onPress={switchView} />}
      </View>
      {!data.changes.length && <Txt>لا توجد تغييرات للحفظ. اختاري المنتجات التي تريدين استبدال ربحها من بطاقاتها.</Txt>}
        {!!rules.bands.length && !!data.changes.length && <Card>
          <Txt kind="small">قبل المراجعة</Txt>
          <Txt tone="success">ضمن النطاق {batch.counts.normal}</Txt>
          <Txt tone="warning">مرتفعة {batch.counts.high} · مرتفعة جداً {batch.counts.veryHigh}</Txt>
          {!!batch.counts.exempt && <Txt kind="small">دون تنبيه {batch.counts.exempt}</Txt>}
          {!!flagged && <>
            <Txt kind="small">الفلتر للعرض فقط. اختاري الإجراء لكل الأسعار المرتفعة في الدفعة.</Txt>
            <View style={wrap}>{(["keep", "improve", "skip"] as const).map(k =>
              <Chip key={k} radio active={decision === k} title={k === "keep" ? "إبقاء أسعاري" : k === "improve" ? "خفض المرتفعة للمقترح" : "تخطّي المرتفعة"}
                onPress={() => { decide(k); move(0); }} />)}</View>
            <Txt kind="small">سيُحفظ {batch.applied.length} · دون تعديل {batch.reviewed.length - batch.applied.length}</Txt>
          </>}
        </Card>}
        {!!batch.replacements && <Banner message={`ستستبدلين ${batch.replacements} من أرباحكِ المحفوظة.`} />}
        {batch.applied.length > 2000 && <Banner message="اختاري حتى ٢٠٠٠ منتج في الدفعة الواحدة." />}
        {visible.slice(start,start + perPage).map(({ change: c, name: title, capped, advice, amount, omit, flagged: high }) => {
          const history = evidence?.ranges?.[c.id];
          return <Card key={c.id}>
            <Txt>{title}</Txt>
            <Txt kind="small" tone="soft">{tierLabel(choice.plan, tierAt(choice.plan,c.price))} ل.س</Txt>
            <Txt kind="small">سعر الشركة {formatMoney(c.price)}</Txt>
            {c.previous !== null && <Txt kind="small" tone="warning">الربح السابق {formatMoney(c.previous)}</Txt>}
            {advice && <Txt kind="small" tone={high ? advice.grade === "veryHigh" ? "danger" : "warning" : "success"}>
              {amount !== c.amount ? "سابقاً · " : ""}{grades[advice.grade]} · {advice.rate}٪{advice.multiple ? " · " + advice.multiple + " أضعاف" : ""}
            </Txt>}
            {high && advice && <Txt kind="small">قبل المراجعة {formatMoney(advice.total)} · المقترح {formatMoney(advice.target)}</Txt>}
            {history && history[0] === c.price && <Txt kind="caption">وسيط البيع المسلّم في ٩٠ يوماً {formatMoney(history[2])}</Txt>}
            {omit ? <Txt tone="soft">لن يتغيّر السعر</Txt> : <>
              <Txt kind="small" tone="success">ربحكِ {formatMoney(amount)}{capped && amount === c.amount ? " · عند السقف" : ""}</Txt>
              <Txt tone="brand">سعر الزبون {formatMoney(cents(c.price + amount))}</Txt>
            </>}
          </Card>;
        })}
        <Pages page={page} count={visible.length} move={move} />
    </>}
    {check.modal}
  </Sheet>;
}
