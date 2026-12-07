/** The home carousel's place: the card she is on and where it stood. While the home loads, its cards can change under
 *  her (the products shown until the campaigns arrive, the personal cards until her saved layout does): a card that is
 *  still there is followed wherever it moved; one that has gone leaves her at the same place, so a tap on «التالية»
 *  made on the provisional list is never undone by the list that replaces it. `waits`: the opening wish (the tracking
 *  card), kept until its card arrives instead of being replaced by the card shown meanwhile. */
export type CarouselPlace = { id: string; at: number; waits?: boolean };

export function carouselIndex(ids: readonly string[], place: CarouselPlace): number {
  const found = ids.indexOf(place.id);
  if (found >= 0) return found;
  return Math.max(0, Math.min(place.at, ids.length - 1));
}

/** One card on (`by` 1) or back (-1) from the card shown, round both ends. */
export function carouselStep(ids: readonly string[], place: CarouselPlace, by: number): CarouselPlace {
  if (!ids.length) return place;
  const at = (carouselIndex(ids, place) + by + ids.length) % ids.length;
  return { id: ids[at], at };
}

/** The place to keep once the list has changed: the card now shown when hers has gone (later changes then follow that
 *  card), otherwise the same place, the same object, so there is nothing to store. While the home is `loading`, a list
 *  too short to reach her place is only a list in between (her saved layout removed the provisional cards before the
 *  campaigns arrived): her place is kept, and the list that follows puts her back on the card at that place. */
export function carouselSettle(ids: readonly string[], place: CarouselPlace, loading = false): CarouselPlace {
  if (place.waits || !ids.length || ids.includes(place.id)) return place;
  if (loading && place.at >= ids.length) return place;
  const at = carouselIndex(ids, place);
  return { id: ids[at], at };
}
