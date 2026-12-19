import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { Button, Card, Chip, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { space } from "../../design/tokens";
import type { SavedProfits } from "../account";

import { cents, type Product } from "../model";
import { rtlRow, Sheet } from "./controls";
import { useEvidence, usePriceRules } from "./PriceAdvice";
import { auditPrices, grades } from "./priceGuidance";

const wrap = [rtlRow, { flexWrap: "wrap" as const, gap: space.xs }];
const perPage = 8;
function Pages({ page, count, move }: { page: number; count: number; move: (page: number) => void }) {
  if (count <= perPage) return null;
  return (
    <View style={wrap}>
      <Button small variant="secondary" title="السابق" disabled={!page} onPress={() => move(page - 1)} />
      <Txt numeric>
        {page + 1} / {Math.ceil(count / perPage)}
      </Txt>
      <Button
        small
        variant="secondary"
        title="التالي"
        disabled={(page + 1) * perPage >= count}
        onPress={() => move(page + 1)}
      />
    </View>
  );
}

export function PersonalAudit({
  stored,
  units,
  onClose,
  pick,
  onTeam,
}: {
  stored: SavedProfits;
  units: Product[];
  onClose: () => void;
  pick: (ids: Set<string>) => void;
  onTeam?: () => void;
}) {
  const [page, move] = useState(0);
  const [tab, setTab] = useState<"all" | "high" | "changed" | "stale">("all");
  const rules = usePriceRules();
  const evidence = useEvidence(true, true);
  const audit = useMemo(() => auditPrices(rules, units, stored, evidence), [rules, units, stored, evidence]);
  const matches = useMemo(() => (tab === "all" ? audit : audit.filter((row) => row[tab])), [tab, audit]);
  const adjust = (rows: typeof audit) => pick(new Set(rows.filter((r) => !r.product.offer).map((r) => r.product.id)));
  const start = page * perPage;
  return (
    <Sheet title="مراجعة أسعاري" onClose={onClose} expanded focusKey={tab + page} resetStepScroll>
      {onTeam && <Button title="تسعير مسوّقات فريقي" variant="ghost" onPress={onTeam} />}
      <Txt kind="small">أرباحكِ المحفوظة للخيارات المتاحة. نتابع تغيّر سعر الشركة من أول حفظ بعد التحديث.</Txt>
      <View style={wrap}>
        {(["all", "high", "changed", "stale"] as const).map((k) => (
          <Chip
            key={k}
            radio
            active={tab === k}
            onPress={() => {
              setTab(k);
              move(0);
            }}
            title={["الكل", "مرتفعة", "تغيّر سعر الشركة", "فوق السقف"][["all", "high", "changed", "stale"].indexOf(k)]}
          />
        ))}
      </View>
      <Txt kind="small">عدد النتائج {matches.length}</Txt>
      {tab === "changed" && !evidence?.bases && <Txt tone="soft">سجل الأسعار السابقة غير متاح حالياً.</Txt>}
      {matches.length > 1 && (
        <Button
          small
          title="تسعير نتائج المراجعة دون العروض"
          disabled={!matches.some((r) => !r.product.offer)}
          onPress={() => adjust(matches)}
        />
      )}
      {matches.slice(start, start + perPage).map((r) => (
        <Card key={r.product.id}>
          <Txt>{r.product.name}</Txt>
          <Txt kind="small">
            سعر الشركة {formatMoney(r.product.price)}
            {r.changed ? " · سابقاً " + formatMoney(r.before!) : ""}
          </Txt>
          <Txt kind="small">ربحكِ المحفوظ {formatMoney(r.amount)}</Txt>
          {!r.stale && (
            <Txt kind="small">
              سعر الزبون {formatMoney(cents(r.product.price + r.amount))}
              {r.product.offer ? " · بسعر العرض" : ""}
            </Txt>
          )}
          {r.stale && <Txt tone="danger">الربح المحفوظ يتجاوز السقف الحالي</Txt>}
          {r.advice && (
            <Txt tone={r.advice.grade === "veryHigh" ? "danger" : r.high ? "warning" : "success"}>
              {grades[r.advice.grade]} · {r.advice.rate}٪
            </Txt>
          )}
          {!r.product.offer && <Button variant="secondary" small title="مراجعة الربح" onPress={() => adjust([r])} />}
        </Card>
      ))}
      <Pages page={page} count={matches.length} move={move} />
    </Sheet>
  );
}
