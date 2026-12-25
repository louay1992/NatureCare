import React, { useEffect, useState } from "react";
import type { TextInput } from "react-native";
import { Field } from "../../../design/kit";
import { useTextScale } from "../../../design/Theme";
import { amountTyping, formatAmountText, rawAmountText } from "./amountInput";

type InputNode = { setSelection?: (start: number, end: number) => void; setSelectionRange?: (start: number, end: number) => void };

/** The amount as she types it, grouped by thousands with «ل.س» at the box's end; the form keeps the plain figure. The
 *  caret stays after the digit she typed (or where she deleted) when the separators move. */
export function AmountField({ raw, onRaw, inputRef, error, editable, onSubmit, label = "المبلغ بالليرة السورية" }: {
  label?: string;
  raw: string; onRaw: (raw: string) => void; inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  error?: string; editable: boolean; onSubmit: () => void;
}) {
  const textScale = useTextScale();
  const [shown, setShown] = useState(() => ({ text: formatAmountText(rawAmountText(raw)), caret: null as number | null }));
  // A change from outside (a quick pick) shows the new figure, formatted; the caret goes to its end.
  if (rawAmountText(shown.text) !== rawAmountText(raw)) setShown({ text: formatAmountText(rawAmountText(raw)), caret: null });
  useEffect(() => {
    if (shown.caret == null) return;
    const node = inputRef.current as unknown as InputNode | null;
    if (node?.setSelection) node.setSelection(shown.caret, shown.caret);
    else node?.setSelectionRange?.(shown.caret, shown.caret);
  }, [shown, inputRef]);
  return <Field label={label} ltr suffix="ل.س" value={shown.text} keyboardType="decimal-pad" inputRef={inputRef}
    onChangeText={(next) => { const typed = amountTyping(shown.text, next); setShown({ text: typed.text, caret: typed.caret }); onRaw(typed.raw); }}
    returnKeyType="done" submitBehavior="submit" onSubmitEditing={onSubmit} maxLength={24} editable={editable}
    style={{ fontSize: Math.round(28 * textScale), fontWeight: "700", textAlign: "right" }} error={error} />;
}
