/**
 * Syrian mobile identity policy shared by native/web forms and Edge Functions.
 * SY-TPRA communication 17 June 2026 (ITU, current plan as of 9 December 2026):
 * https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000C90005PDFE.pdf
 * 090/093/094/095/096/098/099 + seven digits; 091/092/097 are not allocated.
 * Database functions implement the same contract, checked by parity tests.
 * This checks structure, not ownership or whether a subscriber is reachable.
 */
export const SYRIAN_MOBILE_POLICY = {
  countryCode: "963",
  localLength: 10,
  allocatedMobileCodes: "0345689",
  sourceDate: "2026-06-17",
} as const;

export type SyrianMobileOptions = {
  /** Existing account sign-in/reset only: preserve access to historical identities. */
  allowLegacyPrefix?: boolean;
  /** Reading legacy stored data only; public new-number fields accept 09 or +963. */
  allowLegacyFormat?: boolean;
};
export type SyrianMobileError = "required" | "characters" | "direction" | "prefix" | "too_short" | "too_long";
export type SyrianMobileResult = {
  valid: boolean;
  normalized: string;
  canonical: string | null;
  local: string | null;
  error: SyrianMobileError | null;
  message: string | null;
};

// Whitelist formatting characters. Never remove arbitrary non-digits: an embedded
// letter must fail validation rather than silently identify a different account.
const FORMATTING = /[\p{White_Space}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\-\u2010-\u2015\u2212\ufe63\uff0d]/gu;
export function normalizeSyrianMobileInput(input: string): string {
  return String(input ?? "")
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(FORMATTING, "");
}

export function validateSyrianMobile(input: string, options: SyrianMobileOptions = {}): SyrianMobileResult {
  const normalized = normalizeSyrianMobileInput(input);
  const fail = (error: SyrianMobileError, message: string): SyrianMobileResult =>
    ({ valid: false, normalized, canonical: null, local: null, error, message });
  if (!normalized) return fail("required", "أدخلي رقم الموبايل.");
  if (/[^0-9+]/.test(normalized))
    return fail("characters", "رقم الموبايل يحتوي أحرفًا أو رموزًا غير مسموحة؛ راجعيه واستخدمي الأرقام فقط.");
  if ((normalized.match(/\+/g)?.length ?? 0) > 1 || normalized.includes("+") && !normalized.startsWith("+"))
    return fail("direction", "راجعي ترتيب الرقم المنسوخ؛ يجب أن تكون علامة + في البداية. لن نعكس الأرقام تلقائيًا.");

  let candidate = normalized;
  if (options.allowLegacyFormat) {
    if (/^009639[0-9]{8}$/.test(candidate)) candidate = "+" + candidate.slice(2);
    else if (/^9639[0-9]{8}$/.test(candidate)) candidate = "+" + candidate;
    else if (/^9[0-9]{8}$/.test(candidate)) candidate = "0" + candidate;
  }
  const international = candidate.startsWith("+");
  const head = international ? "+9639" : "09";
  const expected = international ? 13 : 10;
  if (candidate.length < head.length && head.startsWith(candidate))
    return fail("too_short", "رقم الموبايل ناقص؛ أكملي الرقم بصيغة 09 أو +963.");
  if (!candidate.startsWith(head))
    return fail("prefix", "استخدمي رقم موبايل سوريًا يبدأ بـ 09 أو +9639، وراجعي ترتيب الرقم المنسوخ.");
  if (candidate.length < expected)
    return fail("too_short", international
      ? "رقم الموبايل ناقص؛ أكملي 9 أرقام بعد +963."
      : "رقم الموبايل ناقص؛ يجب أن يتكوّن من 10 أرقام ويبدأ بـ 09.");
  if (candidate.length > expected)
    return fail("too_long", international
      ? "رقم الموبايل يحتوي أرقامًا زائدة؛ المطلوب 9 أرقام بعد +963."
      : "رقم الموبايل يحتوي أرقامًا زائدة؛ المطلوب 10 أرقام تبدأ بـ 09.");
  const local = international ? "0" + candidate.slice(4) : candidate;
  if (!options.allowLegacyPrefix && !SYRIAN_MOBILE_POLICY.allocatedMobileCodes.includes(local[2]))
    return fail("prefix", "بادئة الموبايل غير معتمدة حاليًا؛ استخدمي 090 أو 093 أو 094 أو 095 أو 096 أو 098 أو 099.");
  return { valid: true, normalized, canonical: "+963" + local.slice(1), local, error: null, message: null };
}

export function canonicalSyrianMobile(input: string, options: SyrianMobileOptions = {}): string | null {
  return validateSyrianMobile(input, options).canonical;
}

export function getSyrianMobileError(input: string, options: SyrianMobileOptions = {}): string | null {
  return validateSyrianMobile(input, options).message;
}
