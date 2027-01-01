// Only customer storefronts use this artwork. The tile is stable across stock,
// price and product photo changes, including when a seller renames a category.
const departments = [
  { id: "11b8bcb3-f0da-447a-86c9-ea11c108142f", name: "العناية بالفم والأسنان", short: "الأسنان", slot: 6 },
  { id: "d51ab7ef-7f35-4265-8e94-82200315a07c", name: "الوقاية من الشمس", short: "الحماية", slot: 3 },
  { id: "ff58bafd-39d6-56a6-96ac-8a3cb84a7fdc", name: "تنظيف البشرة وتقشيرها", short: "الغسول", slot: 7 },
  { id: "6b04658d-71d8-4771-a73e-befe070f56fb", name: "سيرومات البشرة", short: "السيرومات", slot: 2 },
  { id: "686c9022-b188-4111-8146-41cdb7f800b7", name: "كريمات الوجه ومحيط العين", short: "الكريمات", slot: 5 },
  { id: "a7c81c7e-0450-5511-b4e5-b474ac3cd1d6", name: "مجموعات البشرة", short: "المجموعات", slot: 8 },
  { id: "a32451d2-ae4a-58fc-bffe-6649f76fc977", name: "الشعر وفروة الرأس", short: "الشعر", slot: 4 },
  { id: "8293c7e1-ee3c-418e-a24d-c3e6ac9204f6", name: "المكياج والأظافر", short: "المكياج", slot: 9 },
  { id: "299c85a0-dcd8-51ed-a73b-cfe07fc8c32d", name: "العناية بالجسم", short: "الجسم", slot: 10 },
  { id: "1520bb41-ebf1-4524-9779-a7878b73fb6d", name: "المكمّلات الغذائية", short: "المكمّلات", slot: 11 },
  { id: "1d624a4b-09a1-4138-a13e-6f91ab96f74c", name: "إدارة الوزن", short: "الوزن", slot: 12 },
  { id: "a5ab2ec7-4313-58b8-87c2-db041dca027b", name: "العناية الخاصة", short: "عناية خاصة", slot: 13 },
  { id: "9e0cdee2-129b-5a07-90dc-18e864d554ca", name: "الصحة والعافية", short: "الصحة", slot: 14 },
];
type Tile = { id: string; name: string };
const byId = new Map(departments.map(c => [c.id, c]));
const byName = new Map(departments.map(c => [c.name, c]));
export function artSlot(tile: Tile) {
  if (tile.id === "all") return 0;
  if (tile.id === "offers") return 1;
  return (byId.get(tile.id) ?? byName.get(tile.name))?.slot ?? 15;
}
export function artPosition(slot: number) {
  return `${(slot % 4) * 100 / 3}% ${Math.floor(slot / 4) * 100 / 3}%`;
}
export function categoryLabel(title: string) {
  return byName.get(title)?.short ?? title;
}

// Keep the grid in catalogue order. Only the standard home rail uses the
// curated sequence. Any explicit non-default ordering belongs to the seller.
const priority = [2, 3, 4, 5, 9, 10, 7, 8, 6, 11, 12, 13, 14, 15];
export function homeCategories<T extends Tile>(items: T[], order: readonly string[]) {
  if (order.length && (order.length !== departments.length || order.some((id,i) => departments[i]?.id !== id))) return items;
  return [...items].sort((a,b) => priority.indexOf(artSlot(a)) - priority.indexOf(artSlot(b)));
}
