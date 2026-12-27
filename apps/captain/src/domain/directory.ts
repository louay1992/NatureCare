/** Search only the destinations supplied by the signed-in captain's screen. */
function normalize(value: string) {
  return value.normalize("NFKC").replace(/[\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/[إأآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase().trim();
}
export function matchesEntry(query: string, ...words: (string | undefined)[]) {
  const title = normalize(words.join(" "));
  return normalize(query).split(/\s+/).every(word => title.includes(word));
}
