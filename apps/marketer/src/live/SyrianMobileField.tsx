import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import { Platform, type TextInput } from "react-native";
import { Field } from "../design/kit";
import { normalizeSyrianMobileInput, validateSyrianMobile } from "./syrianMobile";
import { cleanPhoneSelection, phoneCopyText, phoneEditSelection, preservesOriginalPhone, type PhoneSelection } from "./phoneEditing";

type Props = Omit<React.ComponentProps<typeof Field>, "value" | "onChange" | "onChangeText" | "selection" | "maxLength"> & {
  value: string;
  onChangeText: (value: string) => void;
  /** Existing sign-in/reset identities remain usable when an old allocation is no longer issued to new numbers. */
  allowLegacyPrefix?: boolean;
  /** Existing-order edit only: retain this saved identity; any different number uses the normal strict policy. */
  originalPhone?: string;
};

/** One phone input for native and web. Keep partial input and invalid visible characters editable. Only formatting
 * is removed; no maxLength, prefix insertion, grouping or reversal can silently change the subscriber's number.
 * A controlled selection is used for one frame only when cleanup changes the native text, then released. */
export function SyrianMobileField({ value, onChangeText, allowLegacyPrefix = false, originalPhone, inputRef, onBlur,
  onSelectionChange, error, hint, style, ...props }: Props) {
  // An IME owns its composing text until commit. Rewriting it mid-composition can commit the wrong digit or
  // cancel the keyboard's composing range, even when the eventual change is only Arabic-to-ASCII conversion.
  const [composingValue, setComposingValue] = useState<string | null>(null);
  const composing = useRef(false);
  const displayValue = composingValue ?? normalizeSyrianMobileInput(value);
  const input = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const previous = useRef(displayValue);
  const position = useRef<PhoneSelection>({ start: displayValue.length, end: displayValue.length });
  const pending = useRef<PhoneSelection | null>(null);
  const [selection, setSelection] = useState<PhoneSelection>();
  const [left, setLeft] = useState(false);
  const problem = preservesOriginalPhone(value, originalPhone) ? null : validateSyrianMobile(value, { allowLegacyPrefix }).message;
  const shown = error || (left && !!value ? problem ?? "" : "");
  useImperativeHandle(inputRef, () => input.current as React.ComponentRef<typeof TextInput>);
  useEffect(() => { previous.current = displayValue; }, [displayValue]);
  useEffect(() => {
    if (!selection) return;
    const frame = requestAnimationFrame(() => { pending.current = null; setSelection(undefined); });
    return () => cancelAnimationFrame(frame);
  }, [selection]);
  // React Native has no clipboard module in the current APK. Its ordinary long-press copy reads the already-clean
  // ASCII input. On web, copy the full selection as E.164 and never leak a hidden direction control to another app.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = input.current as unknown as HTMLInputElement | null;
    if (!node?.addEventListener) return;
    const copy = (event: ClipboardEvent) => {
      if (!event.clipboardData) return;
      const start = node.selectionStart ?? 0, end = node.selectionEnd ?? 0;
      if (start === end) return;
      event.clipboardData.setData("text/plain", phoneCopyText(node.value, { start, end }));
      event.preventDefault();
    };
    const compositionStart = () => { composing.current = true; };
    const compositionEnd = () => {
      const raw = node.value;
      const cleaned = normalizeSyrianMobileInput(raw);
      composing.current = false;
      setComposingValue(null);
      if (cleaned !== raw) {
        const next = cleanPhoneSelection(raw, { start: node.selectionStart ?? raw.length, end: node.selectionEnd ?? raw.length });
        pending.current = next; position.current = next; setSelection(next);
      }
      previous.current = cleaned;
      onChangeText(cleaned);
    };
    node.addEventListener("copy", copy);
    // RN Web filters DOM-only composition props, so subscribe on its actual input.
    node.addEventListener("compositionstart", compositionStart);
    node.addEventListener("compositionend", compositionEnd);
    return () => {
      node.removeEventListener("copy", copy);
      node.removeEventListener("compositionstart", compositionStart);
      node.removeEventListener("compositionend", compositionEnd);
    };
  }, [onChangeText]);
  return <Field {...props} inputRef={input} value={displayValue} ltr keyboardType="phone-pad" inputMode="tel"
    autoCorrect={false} autoCapitalize="none" error={shown} hint={hint} selection={selection}
    {...(Platform.OS === "web" ? { dir: "ltr", "aria-invalid": !!shown } : {})}
    style={[{ direction: "ltr", writingDirection: "ltr", textAlign: "left" }, style]}
    onChange={(event) => {
      const raw = event.nativeEvent.text;
      if (Platform.OS === "web" && (composing.current || (event.nativeEvent as unknown as InputEvent).isComposing)) {
        composing.current = true;
        pending.current = null;
        setSelection(undefined);
        setComposingValue(raw);
        onChangeText(raw);
        return;
      }
      const cleaned = normalizeSyrianMobileInput(raw);
      if (cleaned !== raw) {
        const node = Platform.OS === "web" ? event.target as unknown as HTMLInputElement : null;
        const next = node && typeof node.selectionStart === "number" && typeof node.selectionEnd === "number"
          ? cleanPhoneSelection(raw, { start: node.selectionStart, end: node.selectionEnd })
          : phoneEditSelection(previous.current, raw, position.current);
        pending.current = next; position.current = next; setSelection(next);
      }
      previous.current = cleaned;
      onChangeText(cleaned);
    }}
    onSelectionChange={(event) => {
      if (!pending.current) position.current = event.nativeEvent.selection;
      onSelectionChange?.(event);
    }}
    onBlur={(event) => {
      setLeft(true);
      // Handles a saved draft/autofill value which did not arrive through an edit event.
      const raw = composing.current && Platform.OS === "web"
        ? (input.current as unknown as HTMLInputElement | null)?.value ?? value : value;
      const cleaned = normalizeSyrianMobileInput(raw);
      if (composing.current) { composing.current = false; setComposingValue(null); }
      if (cleaned !== value && !preservesOriginalPhone(value, originalPhone)) onChangeText(cleaned);
      onBlur?.(event);
    }} />;
}
