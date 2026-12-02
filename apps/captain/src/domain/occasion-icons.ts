// Occasion launcher icons shipped in the captain APK, in the order the console lists them. Each has
// assets/icons/<id>.png, <id>-foreground.png and <id>-background.png (scripts/occasion-icons.py); plugins/occasion-icons.js
// turns every icon found there into a launcher alias, and tests/occasion-icons.test.ts keeps this list and those files equal.
export const occasionIcons = [
  { id: "ramadan", name: "رمضان" },
  { id: "eid", name: "العيد" },
  { id: "mothers", name: "عيد الأم" },
  { id: "newyear", name: "رأس السنة" },
] as const;
