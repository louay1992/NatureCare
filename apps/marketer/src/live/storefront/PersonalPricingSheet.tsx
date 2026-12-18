import React, { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { Banner, Button, Card, Chip, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import { savedProfits, type SavedProfits } from "../account";
import { rpc } from "../api";
import { cents, type Catalog } from "../model";
import { bandLabels, strategies, type Strategy } from "../supervisor/pricing";
import { vault } from "../vault";
import { fold } from "./catalogue";
import { rtlRow, Sheet } from "./controls";
import { decimal, preview, saleUnits, validRule, type Mode, type Rule, type Template } from "./personalPricePlan";

import { useEvidence, usePriceCheck, usePriceRules } from "./PriceAdvice";
import { auditPrices, batchAdvice, grades, type Decision } from "./priceGuidance";

const wrap = [rtlRow, { flexWrap: "wrap" as const, gap: space.xs }];
const perPage = 8;
const labels = { percent: "نسبة", amount: "مبلغ ثابت", smart: "ساعدني", bands: "شرائح السعر" };
const initialBands = ["12", "11", "10", "9", "8", "7"];

function Pages({ page, count, move }: { page: number; count: number; move: (page: number) => void }) {
  if (count <= perPage) return null;
  return <View style={wrap}>
    <Button small variant="secondary" title="السابق" disabled={!page} onPress={() => move(page - 1)} />
    <Txt numeric>{page + 1} / {Math.ceil(count / perPage)}</Txt>
    <Button small variant="secondary" title="التالي" disabled={(page + 1) * perPage >= count} onPress={() => move(page + 1)} />
  </View>;
}

export default function PersonalPricingSheet({ mode, catalog, category, owner, supervisor, offline, onTeam, onSaved, onClose }: {
  mode: Mode; catalog: Catalog; category: string; owner: string; supervisor: boolean; offline: boolean;
  onTeam?: () => void; onSaved: (saved: SavedProfits) => void; onClose: () => void;
}) {
  const [step, go] = useState<"rules" | "templates" | "review" | "saved" | "audit">(mode === "templates" || mode === "audit" ? mode : "rules");
  const [kind, setKind] = useState<Rule["kind"]>(mode === "help" ? "smart" : "percent");
  const [plan, setPlan] = useState<Strategy>("balanced");
  const [value, edit] = useState("10");
  const [bands, setBands] = useState(initialBands);
  const [group, setGroup] = useState(category);
  const [manual, setManual] = useState(false);
  const [selected, select] = useState(new Set<string>());
  const [search, find] = useState("");
  const [page, move] = useState(0);
  const [replace, overwrite] = useState(false);
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const [error, warn] = useState("");
  const [result, show] = useState<ReturnType<typeof preview>>();
  const [templates, list] = useState<Template[]>();
  const [name, rename] = useState("");
  const key = "personal-prices." + owner;
  useEffect(() => {
    let active = true;
    void vault.get<Template[]>(key).then(items => {
      if (active) list(Array.isArray(items) ? items.filter(t => typeof t?.name === "string" && validRule(t.rule)) : []);
    }).catch(() => { if (active) warn("تعذّر فتح القوالب المحفوظة على هذا الجهاز."); });
    return () => { active = false; };
  }, [key]);
  const units = useMemo(() => saleUnits(catalog.products), [catalog]);
  const rules = usePriceRules();
  const evidence = useEvidence(step === "audit" || (step === "review" && !!rules.bands.length), step === "audit");
  const [decision, decide] = useState<Decision>("keep");
  const [onlyHigh, filter] = useState(false);
  const batch = useMemo(() => batchAdvice(rules, result?.rows ?? [], decision), [result, rules, decision]);
  const flagged = batch.counts.high + batch.counts.veryHigh;
  const visible = useMemo(() => onlyHigh ? batch.reviewed.filter(r => r.flagged) : batch.reviewed, [onlyHigh, batch]);
  const check = usePriceCheck(step + decision + batch.applied.length + offline, false);
  const [stored, setStored] = useState<SavedProfits>();
  const [tab, setTab] = useState<"all" | "high" | "changed" | "stale">("all");
  useEffect(() => {
    if (step !== "audit" || offline) return;
    let active = true;
    void savedProfits().then(v => { if (active) setStored(v); })
      .catch(() => { if (active) warn("تعذّر تحميل الأرباح، أغلقي المراجعة وأعيدي المحاولة."); });
    return () => { active = false; };
  }, [step, offline]);
  const audit = useMemo(() => stored ? auditPrices(rules, units, stored, evidence) : [], [rules, units, stored, evidence]);
  const matches = useMemo(() => tab === "all" ? audit : audit.filter(row => row[tab]), [tab, audit]);
  function adjust(rows: typeof audit) {
    const usable = rows.filter(r => !r.product.offer);
    if (!usable.length) return;
    setGroup(""); find(""); setManual(true); select(new Set(usable.map(row => row.product.id)));
    if (usable.length === 1) {
      const r = usable[0];
      setKind("amount"); edit(String(Math.min(r.product.max_profit, r.advice?.proposed ?? r.amount)));
    } else setKind("smart");
    overwrite(false); back();
  }
  const groups = useMemo(() => new Set(units.map(u => u.category_id)), [units]);
  const scope = useMemo(() => group ? units.filter(u => u.category_id === group) : units, [units, group]);
  const choices = useMemo(() => {
    const query = fold(search.trim());
    return query ? scope.filter(u => fold(u.name).includes(query)) : scope;
  }, [scope, search]);
  const target = manual ? selected.size : scope.length;
  const scopeTitle = manual ? "اختياركِ" : group ? catalog.categories.find(c => c.id === group)?.name : "كل المنتجات";
  const rule: Rule = kind === "smart" ? { kind, plan } : kind === "bands" ? { kind, rates: bands.map(decimal) } : { kind, value: decimal(value) };
  const valid = validRule(rule);
  function changeKind(next: Rule["kind"]) {
    setKind(next);
    if (kind !== next) edit(next === "percent" ? "10" : "");
  }
  function apply(t: Template) {
    const r = t.rule;
    setKind(r.kind);
    if (r.kind === "smart") setPlan(r.plan);
    else if (r.kind === "bands") setBands(r.rates.map(String));
    else edit(String(r.value));
    overwrite(false); warn(""); go("rules");
  }
  async function run(work: () => Promise<void>, message: string) {
    if (lock.current) return;
    lock.current = true; wait(true); warn("");
    try { await work(); } catch { warn(message); }
    finally { lock.current = false; wait(false); }
  }
  function store(next: Template[]) {
    void run(async () => {
      await vault.set(key, next); list(next); rename(""); go("templates");
    }, "تعذّر حفظ القوالب على الجهاز.");
  }
  function review() {
    void run(async () => {
      const items = manual ? scope.filter(u => selected.has(u.id)) : scope;
      const saved = await savedProfits();
      decide("keep"); filter(false); show(preview(items, saved, rule, replace)); move(0); go("review");
    }, "تعذّر قراءة الأرباح المحفوظة. تحقّقي من الاتصال وأعيدي المعاينة.");
  }
  function save() {
    if (!result || !batch.applied.length || offline) return;
    void run(async () => {
      const saved = await rpc<SavedProfits>("marketer_save_profits_bulk", {
        p_rows: batch.applied, p_replace: replace,
      });
      onSaved(saved); go("saved");
    }, "تعذّر تأكيد الحفظ. حدّثي المعرض وأعيدي المعاينة للتحقّق من الأسعار والأرباح المحفوظة.");
  }
  const back = () => { warn(""); move(0); go("rules"); };
  const start = page * perPage;
  return <Sheet title={step === "audit" ? "مراجعة أسعاري" : step === "review" ? "معاينة أسعار الزبائن" : step === "templates" ? "قوالب تسعير زبائني" : "تسعير زبائنكِ"}
    expanded busy={busy} onClose={onClose} focusKey={step + page} resetStepScroll
    holdClose={via => { if (via === "back" && step === "review") { back(); return true; } return false; }}
    footer={<View style={{ gap: space.xs }}>
      {!!error && <Banner tone="danger" message={error} />}
      {offline && step !== "saved" && <Txt tone="warning" kind="small">المعاينة والحفظ يحتاجان اتصالاً بالإنترنت.</Txt>}
      {step === "rules" && <Button title={`معاينة الأسعار · ${target}`} testID="personal-review" loading={busy}
        disabled={offline || !valid || !target} onPress={review} />}
      {step === "review" && result && <>
        {!!batch.applied.length && <Button title={`تأكيد الحفظ · ${batch.applied.length}${batch.replacements ? " (استبدال " + batch.replacements + ")" : ""}`}
          testID="personal-save" disabled={offline || batch.applied.length > 2000 || !!error} loading={busy}
          onPress={() => check.check(decision === "keep" ? batch.reviewed.map(r => r.advice) : [], save)} />}
        <Button variant="secondary" small title="تعديل الاختيار" disabled={busy} onPress={back} />
      </>}
      {step === "templates" && <Button title="إعداد تسعيرة" disabled={busy} onPress={back} />}
      {step === "saved" && <Button title="العودة للمعرض" onPress={onClose} />}
    </View>}>
    {check.modal}
    {step === "saved" ? <Banner tone="success" message={`حفظنا أسعار زبائنكِ لعدد ${batch.applied.length} من المنتجات. بقيت السلة والطلبات السابقة كما هي.`} /> : <>
      {supervisor && <Card>
        <Txt kind="small">هنا تسعّرين لزبائنكِ فقط. لتسعير مسوّقاتكِ افتحي «فريقي»، ثم «إدارة الفريق والأسعار»، اختاري الفريق واضغطي «تسعير المنتجات».</Txt>
        {onTeam && step !== "review" && <Button small variant="ghost" title="الانتقال إلى فريقي" disabled={busy} onPress={onTeam} />}
      </Card>}
      {step === "audit" && <>
        <Txt kind="small">أرباحكِ المحفوظة للخيارات المتاحة. نتابع تغيّر سعر الشركة من أول حفظ بعد التحديث.</Txt>
        <View style={wrap}>{(["all", "high", "changed", "stale"] as const).map(k =>
          <Chip key={k} radio active={tab === k} onPress={() => { setTab(k); move(0); }}
            title={["الكل", "مرتفعة", "تغيّر سعر الشركة", "فوق السقف"][["all", "high", "changed", "stale"].indexOf(k)]} />)}</View>
        {stored ? <Txt kind="small">عدد النتائج {matches.length}</Txt> : !error && !offline && <Txt>جارٍ تحميل الأسعار…</Txt>}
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
      </>}
      {step === "templates" && <>
        <Txt kind="small">تُحفظ القاعدة فقط على هذا الجهاز. اختاري المنتجات وراجعي الأسعار قبل كل تطبيق.</Txt>
        {!templates?.length && <Txt tone="soft">{templates ? "لا توجد قوالب بعد." : "جارٍ فتح القوالب…"}</Txt>}
        {templates?.map((t, i) => <Card key={t.name}>
          <Txt>{t.name} · {labels[t.rule.kind]}</Txt>
          <View style={wrap}><Button small title="استخدام القالب" disabled={busy} onPress={() => apply(t)} />
            <Button small variant="ghost" title="حذف" disabled={busy} onPress={() => store(templates.filter((_, j) => i !== j))} /></View>
        </Card>)}
      </>}
      {step === "rules" && <View pointerEvents={busy ? "none" : "auto"} style={{ gap: space.md }}>
        <Txt kind="heading">طريقة حساب ربحكِ</Txt>
        <View style={wrap}>{(Object.keys(labels) as Rule["kind"][]).map(k =>
          <Chip key={k} radio active={kind === k} title={labels[k]} onPress={() => changeKind(k)} />)}</View>
        {kind === "smart" ? <>
          <View style={wrap}>{strategies.map(s => <Chip key={s.key} radio active={plan === s.key} title={s.title} onPress={() => setPlan(s.key)} />)}</View>
          <Txt kind="small">{plan === "balanced" ? "ربح متوازن ينخفض كنسبة مع ارتفاع السعر." : plan === "boost" ? "ربح أقل للقطعة لتقديم سعر منافس." : "أقل ربح بين الخطط لتنشيط المبيعات."}</Txt>
        </> : kind === "bands" ? bandLabels.map((label, i) =>
          <Field key={label} label={label + " ل.س"} suffix="%" keyboardType="decimal-pad" value={bands[i]}
            onChangeText={v => setBands(bands.map((b,j) => i === j ? v : b))} />)
          : <Field label={kind === "percent" ? "نسبة الربح من سعر الشركة" : "ربح كل قطعة"} testID="personal-value"
            suffix={kind === "percent" ? "%" : "ل.س"} keyboardType="decimal-pad" value={value} onChangeText={edit} />}
        {!valid && <Txt tone="warning" kind="small">أدخلي قيمة موجبة أو صفراً وبحد أقصى منزلتين عشريتين.</Txt>}
        <Txt kind="caption" tone="soft">يُضاف الربح لسعر الشركة ضمن سقف كل منتج. تُستثنى الخصومات المؤقتة ويُحسب كل خيار متاح على حدة.</Txt>
        <Txt kind="heading">المنتجات · {target}</Txt>
        <View style={wrap}>{[{ id: "", name: "كل المنتجات" }, ...catalog.categories.filter(c => groups.has(c.id))].map(c =>
          <Chip key={c.id} active={group === c.id} radio title={c.name} onPress={() => {
            if (group === c.id) return;
            setGroup(c.id); overwrite(false); move(0); select(new Set()); find("");
          }} />)}</View>
        <Chip title="تحديد منتجات بالاسم" active={manual} onPress={() => { setManual(!manual); overwrite(false); move(0); }} />
        {manual && <>
          <Field label="بحث بالاسم" value={search} onChangeText={v => { find(v); move(0); }} />
          {!choices.length && <Txt>لا توجد نتائج</Txt>}
          {choices.slice(start,start + perPage).map(p => <Chip key={p.id} active={selected.has(p.id)} title={p.name}
            onPress={() => { const next = new Set(selected); if (next.has(p.id)) next.delete(p.id); else next.add(p.id); select(next); }} />)}
          <Pages page={page} count={choices.length} move={move} />
        </>}
        {mode === "audit" && !replace && <Txt tone="warning" kind="small">لتعديل نتائج المراجعة حدّدي «استبدال الأرباح المحفوظة» ثم راجعي المبالغ قبل التأكيد.</Txt>}
        <Chip title="استبدال الأرباح المحفوظة" active={replace} onPress={() => overwrite(!replace)} />
        <Txt kind="small" tone={replace ? "warning" : "success"}>{replace ? "سيشمل التعديل الأرباح المحفوظة ضمن اختياركِ بعد التأكيد." : "الأرباح المحفوظة محميّة، حتى الربح صفر."}</Txt>
        <Field label="اسم القالب (اختياري)" maxLength={40} error={name.trim() && templates?.some(t => t.name === name.trim()) ? "اختاري اسماً جديداً للقالب." : undefined} value={name} onChangeText={rename} />
        <View style={wrap}>
          <Button small variant="secondary" title="حفظ كقالب" disabled={!valid || !name.trim() || !templates || busy || templates.some(t => t.name === name.trim())}
            onPress={() => store([...(templates ?? []), { name: name.trim(), rule }])} />
          <Button small variant="ghost" title="قوالبي" onPress={() => go("templates")} />
        </View>
      </View>}
      {step === "review" && result && <>
        <Txt kind="heading">{scopeTitle} · عدد التعديلات {result.rows.length}</Txt>
        <Txt kind="small">محميّة {result.protectedCount} · مستثناة {result.excluded} · بلا تغيير {result.unchanged} · عند السقف {result.limited}</Txt>
        {!!rules.bands.length && <Card>
          <Txt kind="small">قبل المراجعة</Txt>
          <Txt tone="success">ضمن النطاق {batch.counts.normal}</Txt>
          <Txt tone="warning">مرتفعة {batch.counts.high} · مرتفعة جداً {batch.counts.veryHigh}</Txt>
          {!!batch.counts.exempt && <Txt kind="small">دون تنبيه {batch.counts.exempt}</Txt>}
          {!!flagged && <>
            <Chip title="عرض المرتفعة فقط" active={onlyHigh} onPress={() => { filter(!onlyHigh); move(0); }} />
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
    </>}
  </Sheet>;
}
