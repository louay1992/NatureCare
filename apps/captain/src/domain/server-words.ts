// The server's messages and notices are read by the office too, and some still call the fast delivery by its first name. The captain reads one name
// for it everywhere, and what follows from a refusal rather than the rule that refused.
const whole: [RegExp, string][] = [
  [/^⚡ Express · طلب مستعجل #(\S+)$/, "توصيل سريع، الطلب $1"],
  [/^لم يُقبل طلب Express أو انتهت مهلة الانطلاق$/, "انتهت مهلة الانطلاق قبل أن يُحفظ. القرار للإدارة."],
];
/** A sentence of the machine («Could not find the function …») is not for him: what is said to him is said in his language, or by the page itself. */
export const readable = (text: string) => (/[\u0620-\u064a]/.test(text) ? text : "");
export function inOurWords(text: string): string {
  for (const [said, ours] of whole) if (said.test(text)) return text.replace(said, ours);
  return text.replace(/(?:⚡ ?)?\bExpress\b/g, "التوصيل السريع");
}
