// The product name on its page: its size, and when the header carries it instead.

/** Longer than this (characters, spaces around it ignored), a name drops from the title size (25) to the heading size
 *  (20), so a name like «غاميز خل التفاح و b12 لروتين الرشاقة المتوازن - 60 غاميز» keeps to about two lines. */
export const LONG_NAME = 32;

export function nameKind(name: string): "title" | "heading" {
  return name.trim().length > LONG_NAME ? "heading" : "title";
}

/** How far (dp) before the name's bottom edge passes under the header the header takes it over. */
const HANDOVER = 8;

/** Whether the page's name has scrolled under the header (`nameBottom`: its bottom edge in the scrolled content, 0
 *  until measured). The header then shows the name in place of «تفاصيل المنتج». */
export function nameUnderHeader(offset: number, nameBottom: number): boolean {
  return nameBottom > 0 && offset >= nameBottom - HANDOVER;
}
