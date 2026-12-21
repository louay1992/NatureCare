import React, { useState } from "react";
import { Button, Field, Txt } from "../../design/kit";
import { digits } from "../model";
import { fundingDecision } from "./initiative";

export type Capacity = "ready" | "busy" | "unknown";
function number(v: string) {
  const d = digits(v.trim());
  return /^\d{1,9}(?:\.\d{1,2})?$/.test(d) ? Number(d) : Number.NaN;
}
export function Funding({
  capacity,
  eligible,
  review,
}: {
  capacity: Capacity;
  eligible: boolean;
  review: () => void;
}) {
  const [net, gain] = useState(""),
    [keep, minimum] = useState(""),
    [estimate, cost] = useState("");
  const a = number(net),
    b = number(keep),
    c = number(estimate);
  if (capacity !== "ready" || !eligible)
    return (
      <Txt tone="brand">
        {capacity === "busy"
          ? "التغطية ما بتكفي مع الطلب والحملات المتزامنة. أجّلي التمويل."
          : "التفويض أو العيّنة أو التغطية بحاجة لمراجعة."}{" "}
        جرّبي منشور مجاني من دون وعد بالتوفّر.
      </Txt>
    );
  return (
    <>
      <Txt kind="heading">قدّيش بيضلّ من ربحك؟</Txt>
      <Txt>
        تغطية أوليّة لثلاثة أيام بحسب التسليم السابق والحملات الجارية. ما حجزنا مخزون. أدخلي أرقام بنفس العملة
        (ل.س) لكل طلب مسلّم.
      </Txt>
      <Field
        label="الصافي قبل الإعلان بعد الأجور والمرتجعات"
        keyboardType="decimal-pad"
        value={net}
        onChangeText={gain}
      />
      <Field
        label="الربح اللي بدّك تحافظي عليه"
        keyboardType="decimal-pad"
        value={keep}
        onChangeText={minimum}
      />
      <Field
        label="كلفة الإعلان للتسليم من تجربة مشابهة"
        keyboardType="decimal-pad"
        value={estimate}
        onChangeText={cost}
      />
      <Txt accessibilityLiveRegion="polite">{fundingDecision(a, b, c, capacity)}</Txt>
      <Button
        title="أعيدي الفحص وافتحي إعلاناتي"
        disabled={!(a > b && c > 0 && Math.round(c * 100) <= Math.round((a - b) * 100))}
        onPress={review}
      />
    </>
  );
}
