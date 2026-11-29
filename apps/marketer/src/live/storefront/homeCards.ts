export type Section = "products" | "orders" | "account" | "cart";
export type HomeDestination =
  | { type: "product" | "category" | "web"; value: string }
  | { type: "section"; value: Section };

export type HomeCard = {
  id: string;
  title: string;
  description: string;
  image: string;
  destination?: HomeDestination;
  expiresAt?: number;
};

const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sections = new Set<string>(["products", "orders", "account", "cart"]);

function secureUrl(value: unknown) {
  if (typeof value !== "string" || value.length > 2048 || !value.startsWith("https://") || /[\s\\]/.test(value)) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname && !url.username && !url.password) return url.href;
  } catch { /* A bad card never interrupts the storefront. */ }
}

function readDestination(type: unknown, value: unknown): HomeDestination | undefined {
  if (typeof value !== "string") return;
  if (type === "product" || type === "category") {
    if (idPattern.test(value)) return { type, value };
  } else if (type === "section" && sections.has(value)) {
    return { type, value: value as Section };
  } else if (type === "web") {
    const url = secureUrl(value);
    if (url) return { type, value: url };
  }
}

export function readHomeCards(input: unknown): HomeCard[] {
  if (!Array.isArray(input)) return [];
  const cards: HomeCard[] = [];
  const ids = new Set<string>();
  for (const row of input.slice(0, 12)) {
    if (typeof row !== "object" || row === null) continue;
    const { id, name, description, image_url, target_type, target_value, ends_at } = row as Record<string, unknown>;
    const image = secureUrl(image_url);
    if (typeof id !== "string" || !idPattern.test(id) || ids.has(id) ||
        typeof name !== "string" || !name.trim() || name.length > 72 || !image) continue;
    const destination = readDestination(target_type, target_value);
    if (target_type !== "none" && !destination) continue;
    ids.add(id);
    const expiresAt = typeof ends_at === "string" ? Date.parse(ends_at) : NaN;
    cards.push({ ...(Number.isFinite(expiresAt) ? { expiresAt } : {}), id, title: name.trim(), description: typeof description === "string" ? description.trim().slice(0, 140) : "", image, destination });
  }
  return cards;
}
