/** Fixture review may authenticate only against a local server in an explicitly marked preview build. */
export function peerReviewBlock(config: unknown): string | null {
  if (!config || typeof config !== "object") return "إعدادات المعاينة غير متاحة في هذه النسخة.";
  const values = config as { preview?: unknown; supabaseUrl?: unknown };
  if (values.preview !== true) return "هذه النسخة لا تسمح بمعاينة البيانات التجريبية.";
  if (typeof values.supabaseUrl !== "string") return "عنوان خادم المعاينة المحلي غير متاح.";
  try {
    const url = new URL(values.supabaseUrl);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      return "المعاينة متاحة على خادم محلي معزول فقط. لم يُفتح اتصال أو دخول.";
    }
  } catch {
    return "عنوان خادم المعاينة المحلي غير صالح.";
  }
  return null;
}
