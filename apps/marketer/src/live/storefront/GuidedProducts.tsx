import React, { useState } from "react";
import { View } from "react-native";
import { LockKeyhole, LockKeyholeOpen } from "lucide-react-native";
import { Button, Card, Chip, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { formatMoney as money } from "../../design/format";
import { cents } from "../model";
import { tierLabel } from "./galleryPlans";
import {
  batchSize,
  labels,
  toggle,
  type Group,
  type Impact,
  type Line,
  type Params,
  type Scope,
} from "./guidedPricing";
import { Check, Hint, Hit, Piece, bold, between, row } from "./GuideKit";

export function Range({
  s,
  set,
  categories,
}: {
  s: Scope;
  set: (s: Scope) => void;
  categories: { name: string; id: string }[];
}) {
  return (
    <>
      <Txt style={bold}>شو بدّك تسعّري؟</Txt>
      <View style={row}>
        {(["all", "categories", "items", "new"] as const).map((kind, i) => (
          <Chip
            testID={"scope-" + kind}
            key={kind}
            radio
            title={["جميع المنتجات", "تصنيف أو أكتر", "منتجات محدّدة", "غير المسعّرة فقط"][i]}
            active={s.kind === kind}
            onPress={() => set({ ...s, kind })}
          />
        ))}
      </View>
      {s.kind === "categories" && (
        <View style={row}>
          {categories.map((v) => (
            <Chip
              testID={"category-" + v.id}
              key={v.id}
              active={s.cats.has(v.id)}
              title={v.name}
              onPress={() => set({ ...s, cats: toggle(s.cats, v.id) })}
            />
          ))}
        </View>
      )}
    </>
  );
}
const fmt = (n: number | null) => (n === null ? "غير محدّد" : money(n));
export function ProductResult({
  r,
  a,
  onlySaved,
  selected,
  pick,
  hidden,
}: {
  r: Line;
  a: Params;
  onlySaved: boolean;
  selected: boolean;
  pick?: () => void;
  hidden: boolean;
}) {
  const c = usePalette(),
    [detail, show] = useState(false);
  const { prev, amount, p, q, pin } = r;
  const Lock = pin ? LockKeyhole : LockKeyholeOpen;
  const diff = prev == null || amount == null ? null : cents(amount - prev);
  const changing = a.op === "plan" || a.op === "direct";
  const content = (
    <>
      {hidden ? <Txt>{p.name}</Txt> : <Piece p={p} />}
      <View style={between}>
        <View style={row}>
          <Lock size={17} color={pin ? c.goldInk : c.inkSoft} aria-hidden />
          <Txt kind="small" tone={pin ? "gold" : "soft"}>
            {pin ? "مثبّت" : prev == null ? "بانتظار التسعير" : "غير مثبّت"}
          </Txt>
        </View>
        {!!pick && (
          <View style={row}>
            <Txt kind="small">{selected ? "محدّد" : "تحديد"}</Txt>
            <Check on={selected} />
          </View>
        )}
      </View>
      {!hidden && (
        <>
          <View style={between}>
            <Txt kind="small" tone="soft">
              حالياً · ربح {fmt(prev)}
            </Txt>
            <Txt kind="small" tone="soft">
              البيع {fmt(prev == null ? null : cents(prev + p.price))}
            </Txt>
          </View>
          {!onlySaved && (
            <>
              {changing && amount != null && !p.offer && (
                <>
                  <View style={between}>
                    <Txt style={bold}>مقترح · ربح {money(amount)}</Txt>
                    <Txt tone="brand" style={bold}>
                      البيع {money(cents(amount + p.price))}
                    </Txt>
                  </View>
                  {!!diff && (
                    <Txt tone={diff > 0 ? "success" : "danger"}>
                      {diff > 0 ? "↑ زيادة " : "↓ نقص "}
                      {money(Math.abs(diff))}
                    </Txt>
                  )}
                </>
              )}
              <Txt kind="small" tone={r.group === "locked" ? "gold" : "soft"}>
                {r.group === "locked"
                  ? selected && pick
                    ? "سيبقى مثبّتاً بعد الموافقة"
                    : "محميّ · للمقارنة فقط"
                  : r.group === "manage"
                    ? a.op === "remove"
                      ? "سيُزال الربح المحفوظ"
                      : a.op === "pin"
                        ? "سيُثبّت الربح"
                        : "سيُفكّ التثبيت فقط"
                    : labels[r.group]}
                {r.flagged ? " · تنبيه سعر مرتفع" : ""}
              </Txt>
              {q?.blocked && (
                <Txt kind="small" tone="warning">
                  أبقينا السعر قبل التقريب حتى ما نتجاوز السقف أو ننزل عن سعر الشركة.
                </Txt>
              )}
              {q && q.raw !== q.amount && (
                <Txt kind="small">
                  التقريب غيّر الربح من {money(q.raw)} إلى {money(q.amount)}
                </Txt>
              )}
            </>
          )}
        </>
      )}
    </>
  );
  return (
    <View style={{ gap: 4, marginBottom: 10 }}>
      {pick ? (
        <Hit id={"select-" + p.id} active={selected} onPress={pick}>
          {content}
        </Hit>
      ) : (
        <Card>{content}</Card>
      )}
      {!hidden && !onlySaved && q && (
        <>
          <Button
            small
            variant="ghost"
            title={detail ? "إخفاء الحساب" : "كيف انحسب السعر؟"}
            onPress={() => show(!detail)}
          />
          {detail && (
            <Card>
              <Txt>
                {tierLabel(a.choice.plan, q.index)} ل.س ·{" "}
                {a.choice.method === "percent" ? q.rate + "٪ من " + money(p.price) : "مبلغ ثابت " + money(q.rate)}
              </Txt>
              <Txt>
                الربح المحسوب {money(q.requested)}
                {q.capped ? " · بعد السقف " + money(q.raw) : ""}
              </Txt>
              {!!a.step && (
                <Txt>
                  قبل التقريب {money(cents(p.price + q.raw))} · بعده {money(q.sale)}
                </Txt>
              )}
              {amount !== q.amount && <Txt>بعد مراعاة تنبيه السعر {fmt(amount)}</Txt>}
              <Txt tone="brand">سعر الشركة + الربح الفعلي = {money(cents(p.price + amount!))}</Txt>
            </Card>
          )}
        </>
      )}
    </View>
  );
}
export function Summary({
  result,
  a,
  patch,
  group,
  choose,
  frozen,
}: {
  result: Impact;
  a: Params;
  patch: (v: Partial<Params>) => void;
  group?: Group;
  choose: (v?: Group) => void;
  frozen: () => void;
}) {
  const { rows, apply, counts, flagged } = result;
  const pricing = a.op === "plan" || a.op === "direct";
  return (
    <>
      <Txt kind="heading">
        {pricing
          ? "راجعي ربحكِ قبل الحفظ"
          : a.op === "pin"
            ? "تثبيت الأرباح"
            : a.op === "free"
              ? "فك التثبيت"
              : "إزالة الأرباح المحفوظة"}
      </Txt>
      {!pricing && (
        <Hint>
          {a.op === "remove"
            ? "الربح رح يصير غير محدّد، حتى لو كان مثبّت. تأكّدي من المنتجات قبل الإزالة."
            : a.op === "pin"
              ? "بتضل القيمة نفسها وبتصير محمية من تغيير الأسعار الجماعي."
              : "ما رح يتغيّر ربحكِ أو سعر الزبون. فيكِ تعدّلي الربح جماعياً بعدين."}
        </Hint>
      )}
      {pricing && !!result.frozen.length && (
        <Card>
          <Txt style={bold}>
            {result.frozen.length === rows.length
              ? "جميع منتجاتكِ الـ" + rows.length + " أرباحها مثبّتة."
              : "لديكِ " + result.frozen.length + " منتج بأرباح مثبّتة."}
          </Txt>
          <Txt kind="small">فيكِ تعايني الأسعار وتعدّلي بعضها لهالمرة مع إبقاء التثبيت. شو بتحبّي تعملي؟</Txt>
          <Chip
            active={!result.frozen.filter((r) => a.allow.has(r.p.id)).length}
            title="إبقاء الأرباح المثبّتة"
            onPress={() => patch({ allow: new Set() })}
          />
          <Button
            title="معاينة المثبّتة وتعديلها لهذه المرّة"
            testID="review-pins"
            variant="secondary"
            onPress={frozen}
          />
          {!!result.frozen.filter((r) => a.allow.has(r.p.id)).length && (
            <Txt tone="brand">سمحتِ بتعديل {result.frozen.filter((r) => a.allow.has(r.p.id)).length} لهالمرّة.</Txt>
          )}
        </Card>
      )}
      {pricing && !!flagged && (
        <Card>
          <Txt tone="warning">
            تنبيه سعر مرتفع على {flagged} منتج · مرتفعة جداً{" "}
            {rows.filter((r) => r.group !== "locked" && r.advice?.grade === "veryHigh").length}
          </Txt>
          <View style={row}>
            {(["keep", "skip", "improve"] as const).map((decision, i) => (
              <Chip
                key={decision}
                active={a.decision === decision}
                title={["إبقاء السعر", "استثناء", "خفض المرتفعة للمقترح"][i]}
                onPress={() => patch({ decision, allow: new Set() })}
              />
            ))}
          </View>
        </Card>
      )}
      {pricing && !!(counts.down || counts.avoided || a.avoidLoss) && (
        <Chip
          testID="avoid-loss"
          title="استثناء المنتجات التي سينخفض ربحي فيها"
          active={a.avoidLoss}
          onPress={() => patch({ avoidLoss: !a.avoidLoss })}
        />
      )}
      <Txt style={bold}>
        المجموع {rows.length} · يتغيّر {apply.length}
      </Txt>
      <View style={row}>
        {(Object.keys(labels) as Group[])
          .filter((k) => counts[k])
          .map((k) => (
            <Chip
              key={k}
              testID={"impact-" + k}
              title={labels[k] + " · " + counts[k]}
              active={group === k}
              onPress={() => choose(group === k ? undefined : k)}
            />
          ))}
      </View>
      {group && <Button variant="secondary" title="العودة لكل التعديلات" onPress={() => choose()} />}
      {apply.length > batchSize && (
        <Hint>سنحفظ أول {batchSize} منتج. راجعي الباقي بعد النجاح. التراجع يخصّ آخر دفعة فقط.</Hint>
      )}
      {!apply.length && (
        <Txt tone="warning">
          {counts.locked
            ? "اختاري المثبّتة اللي بدك تعدّليها، أو ارجعي للخطة."
            : "ما في تعديلات للحفظ. راجعي النتائج أو غيّري اختياراتكِ."}
        </Txt>
      )}
    </>
  );
}
