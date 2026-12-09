import { normalizeSyrianMobileInput, validateSyrianMobile } from "./syrianMobile.ts";

export type PhoneSelection = { start: number; end: number };

/** Initialize/reset a saved-order field with text both native and web copy can paste into a phone field. Keep normal
 * 09/+963 input forms; only a recognized stored-only spelling (00963/963/bare 9) needs conversion to E.164. Never run
 * this during typing. The original stored value stays separate and is preserved by editedCustomer for the same identity. */
export function storedPhoneForEditing(value: string): string {
  const normal = validateSyrianMobile(value, { allowLegacyPrefix: true });
  if (normal.valid) return normal.normalized;
  const stored = validateSyrianMobile(value, { allowLegacyPrefix: true, allowLegacyFormat: true });
  return stored.canonical ?? stored.normalized;
}

/** Editing another field of a saved order must not replace its historical phone. Only the same recognized identity
 * is exempt from today's allocation rules; a changed subscriber number still passes the strict new-number check. */
export function preservesOriginalPhone(value: string, original?: string): boolean {
  if (typeof original !== "string") return false;
  const saved = validateSyrianMobile(original, { allowLegacyPrefix: true, allowLegacyFormat: true });
  if (!saved.valid) return false;
  if (value === original || value === saved.normalized) return true;
  const edited = validateSyrianMobile(value, { allowLegacyPrefix: true });
  return edited.valid && edited.canonical === saved.canonical;
}

/** Map offsets through the exact same whitelist cleanup as validation. Digits are never reordered. */
export function cleanPhoneSelection(raw: string, selection: PhoneSelection): PhoneSelection {
  const at = (offset: number) => normalizeSyrianMobileInput(raw.slice(0, Math.max(0, Math.min(raw.length, offset)))).length;
  return { start: at(selection.start), end: at(selection.end) };
}

/** Native TextInput's change event precedes its new selection event. Preserve its previous insertion/replacement
 * range, including repeated digits; the browser supplies the actual new range instead. No caret is forced when the
 * input does not need cleanup, so ordinary typing, arrow keys and selection remain native. */
export function phoneEditSelection(previous: string, raw: string, before: PhoneSelection): PhoneSelection {
  const start = Math.min(before.start, previous.length), end = Math.min(before.end, previous.length);
  const added = raw.length - (previous.length - (end - start));
  let at: number;
  if (added >= 0 && raw.slice(0, start) === previous.slice(0, start)
    && raw.slice(start + added) === previous.slice(end)) at = start + added;
  else {
    const removed = previous.length - raw.length;
    if (start === end && removed > 0 && start >= removed
      && raw === previous.slice(0, start - removed) + previous.slice(start)) at = start - removed;
    else if (start === end && removed > 0 && raw === previous.slice(0, start) + previous.slice(start + removed)) at = start;
    else {
      // Autofill replaces a range without first selecting it. Find only the changed span; keep every digit as sent.
      let suffix = 0;
      while (suffix < Math.min(previous.length, raw.length)
        && previous[previous.length - suffix - 1] === raw[raw.length - suffix - 1]) suffix++;
      at = raw.length - suffix;
    }
  }
  return cleanPhoneSelection(raw, { start: at, end: at });
}

/** A full number copies in E.164; a deliberately selected fragment stays a fragment. */
export function phoneCopyText(value: string, selection: PhoneSelection): string {
  if (selection.start === 0 && selection.end === value.length) {
    const checked = validateSyrianMobile(value, { allowLegacyPrefix: true });
    if (checked.valid && checked.canonical) return checked.canonical;
  }
  return normalizeSyrianMobileInput(value.slice(selection.start, selection.end));
}
