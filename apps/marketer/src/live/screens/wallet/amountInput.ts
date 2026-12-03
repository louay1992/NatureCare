// The pickup amount field shows thousands separators while she types, as pure rules: the plain figure kept by the form,
// how it is shown, and where the caret lands after the field is reformatted (after the same digit, never thrown to the
// end). WithdrawalForm's AmountField applies them.

const DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
};

/** What the field holds as a plain figure: Latin digits, one decimal point, at most two decimals, no leading zeros. */
export function rawAmountText(text: string): string {
  let whole = "";
  let fraction: string | null = null;
  for (const raw of text) {
    const char = DIGITS[raw] ?? (raw === "٫" ? "." : raw);
    if (char === ".") { if (fraction == null) fraction = ""; continue; }
    if (!/[0-9]/.test(char)) continue;
    if (fraction == null) whole += char;
    else if (fraction.length < 2) fraction += char;
  }
  whole = whole.replace(/^0+(?=\d)/, "");
  if (fraction != null && !whole) whole = "0";
  return fraction == null ? whole : `${whole}.${fraction}`;
}

/** The plain figure as shown: the whole part grouped by thousands, a point being typed kept. */
export function formatAmountText(raw: string): string {
  const [whole, fraction] = raw.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction == null ? grouped : `${grouped}.${fraction}`;
}

const significant = (char: string) => /[0-9.]/.test(DIGITS[char] ?? (char === "٫" ? "." : char));

/** Where the edit from `previous` to `next` ends in `next`: after what was typed, or where something was deleted. */
function editEnd(previous: string, next: string): number {
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) prefix++;
  let suffix = 0;
  const room = Math.min(previous.length, next.length) - prefix;
  while (suffix < room && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  return next.length - suffix;
}

/** The index in `text` just after its `count`-th digit (or point). */
function afterSignificant(text: string, count: number): number {
  if (count <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < text.length; index++) {
    if (significant(text[index]) && ++seen === count) return index + 1;
  }
  return text.length;
}

/**
 * The field changed from `previous` (as shown) to `next` (as typed): the plain figure, the text to show and the caret.
 * Deleting only a separator deletes the digit before it, so the comma does not simply come back.
 */
export function amountTyping(previous: string, next: string): { raw: string; text: string; caret: number } {
  let typed = next;
  let end = editEnd(previous, next);
  if (next.length < previous.length && rawAmountText(next) === rawAmountText(previous)) {
    let at = end - 1;
    while (at >= 0 && !significant(typed[at])) at--;
    if (at >= 0) { typed = typed.slice(0, at) + typed.slice(at + 1); end = at; }
  }
  let before = 0;
  for (let index = 0; index < end; index++) if (significant(typed[index])) before++;
  const raw = rawAmountText(typed);
  const text = formatAmountText(raw);
  return { raw, text, caret: Math.min(text.length, afterSignificant(text, before)) };
}
