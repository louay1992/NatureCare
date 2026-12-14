import React from "react";
import { Percent } from "lucide-react-native";
import { Field } from "../../design/kit";
import { parseMargin, marginHint, type Limits } from "./teamSettings";

export function MarginField({ label, value, limits, onChange, testID, disabled }: {
  label: string; value: string; limits: Limits; onChange: (text: string) => void; testID: string; disabled: boolean;
}) {
  const error = value && parseMargin(value, limits) === null ? "أدخلي نسبة بمنزلتين عشريتين كحدّ أقصى، " + marginHint(limits) : undefined;
  return <Field label={label} icon={Percent} ltr keyboardType="decimal-pad" value={value} onChangeText={onChange}
    hint={marginHint(limits)} error={error} editable={!disabled} testID={testID} />;
}
