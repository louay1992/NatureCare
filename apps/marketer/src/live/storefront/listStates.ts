/** What an empty list says, decided in one place and tested (tests/list-states.test.ts).
 *
 *  The screens that read their own lists only ever handled "there is nothing at all". When there were customers or
 *  products but her search matched none of them, the list either drew an empty container (the personal shop) or
 *  repeated the never-had-any copy with no way out (customers), which reads as if her records were gone. And a server
 *  that answered an empty province list left the register form with a blank row and no explanation. Keeping the choice
 *  here, away from React Native, means a search with no match can never fall back to the never-had-any copy again, and
 *  node --test can hold that line without a device. */

/** `clear`: the screen offers «مسح البحث», because her own search is what hides the rows. */
export type EmptyCopy = { title: string; body: string; clear: boolean };

/** The customers list, built from delivered orders, filtered by her name or phone search. */
export function customersEmpty(total: number, query: string): EmptyCopy {
  // No delivered customer yet: a search cannot be the reason, so clearing it would promise rows that do not exist.
  if (!total) return { title: "لا يوجد زبائن بعد", body: "تظهر هنا قائمة الزبائن الذين استلموا طلباً منكِ.", clear: false };
  return { title: "لا يوجد زبائن مطابقون", body: "جرّبي اسماً آخر أو رقم موبايل، أو امسحي البحث.", clear: !!query.trim() };
}

/** The personal shop's product list. Null while at least one product is on screen: nothing to explain then. */
export function personalProductsEmpty({ total, shown, query, hasTeams }: { total: number; shown: number; query: string; hasTeams: boolean }): EmptyCopy | null {
  // An empty catalogue is about her account (no active team) or about publishing, never about the search.
  if (!total) return { title: "لا منتجات متاحة", body: hasTeams ? "ستظهر المنتجات المنشورة هنا." : "راجعي الإدارة لربط حسابك بفريق فعّال.", clear: false };
  if (shown) return null;
  // Products exist and her search hid all of them: name what she typed (trimmed, as the filter reads it), the same
  // wording as the products home, so the two searches answer alike.
  return { title: `لا منتج يطابق «${query.trim()}»`, body: "جرّبي كلمة أخرى، أو امسحي البحث لعرض كل المنتجات.", clear: true };
}

export type ProvinceView = "loading" | "failed" | "empty" | "ready";

/** The register form's province picker. A loaded list wins over an error left from an earlier attempt (the order the
 *  screen always used); an empty answer is its own state, so she is told why she cannot pick and can try again. */
export function provinceView(provinces: readonly unknown[] | null, loadError: string): ProvinceView {
  if (provinces?.length) return "ready";
  if (loadError) return "failed";
  return provinces ? "empty" : "loading";
}
