// Picking one item from a list read from the server (the sign-up's governorates, owner's auth brief of 7 December
// 2026): the list keeps the order the source gives, or Arabic alphabetical order when the source gives none, and a
// search finds an item from any part of its name, ignoring diacritics and the ways Arabic writes alef, ta marbuta and
// ya (foldArabic). «دمشق» finds both «دمشق» and «ريف دمشق», the closer match first. Pure, shared by both apps.
import { foldArabic, sortPlaces } from "./place.ts";

export type ChoiceItem = { id: string; name: string };

/** The list as shown: the source's order when it has one (`ordered`), otherwise sorted the Arabic way. */
export function choiceOrder<T extends ChoiceItem>(items: readonly T[], ordered: boolean): T[] {
  return ordered ? [...items] : sortPlaces(items);
}

/**
 * The items whose name contains the query, the forgiving Arabic way. A name that starts with the query (after «ال»)
 * comes first, then one where a word starts with it, then any other; within each the list's own order is kept.
 * An empty query returns the list unchanged.
 */
export function filterChoices<T extends ChoiceItem>(items: readonly T[], query: string): T[] {
  const q = foldArabic(query).folded;
  if (!q) return [...items];
  const ranked: { item: T; rank: number; at: number }[] = [];
  items.forEach((item, at) => {
    const name = foldArabic(item.name).folded;
    const index = name.indexOf(q);
    if (index < 0) return;
    const start = index === 0 || (index === 2 && name.startsWith("ال"));
    const word = name[index - 1] === " " || name.slice(index - 3, index) === " ال";
    ranked.push({ item, rank: start ? 0 : word ? 1 : 2, at });
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.at - b.at).map((r) => r.item);
}

/** The name of the chosen item, or "" when nothing (or something no longer listed) is chosen. */
export const choiceName = (items: readonly ChoiceItem[] | null | undefined, id: string) => items?.find((item) => item.id === id)?.name ?? "";
