// A store as public.customer_store returns it (the shape tests/customer-store-read.test.cjs checks on the server).
import type { OpenStore, StoreProduct } from "../src/model.ts";

export const ROSE = "11111111-1111-4111-8111-111111111111";
export const OIL = "22222222-2222-4222-8222-222222222222";
export const SOAP = "33333333-3333-4333-8333-333333333333";

const product = (p: Partial<StoreProduct> & { id: string; name: string }): StoreProduct =>
  ({ media: [], tags: [], options: [], price: null, available: true, ...p });

export function store(over: Partial<OpenStore> = {}): OpenStore {
  return {
    status: "open",
    store: { code: "SARA25", display_name: "معرض سارة", bio: "عناية طبيعية", welcome: "أهلاً بكم", cover: "leaf", revision: 3 },
    sections: ["picks", "routines", "collections", "offers", "categories"],
    pins: [{ id: ROSE, note: "الأحب إلي" }],
    picks: [ROSE, OIL],
    collections: [{ id: "c1", name: "للبشرة", product_ids: [ROSE, SOAP] }],
    routines: [{ id: "r1", name: "روتين المساء", note: "خطوتان", steps: [{ product_id: SOAP, label: "غسول" }, { product_id: ROSE, label: "مرطب" }] }],
    category_order: ["cat2"],
    categories: [{ id: "cat1", name: "زيوت" }, { id: "cat2", name: "عناية بالبشرة" }],
    products: [
      product({ id: ROSE, name: "كريم الورد", category_id: "cat2", price: 115, option_name: "اللون", tags: ["ترطيب"],
        media: [{ kind: "image", url: "https://img/rose.jpg" }],
        options: [{ id: "red", value: "أحمر", swatch: "#a8321f", price: 115, available: true, media: [{ kind: "image", url: "https://img/red.jpg" }] },
          { id: "pink", value: "وردي", swatch: "#f5a3b5", price: 120, available: false, media: [] }] }),
      product({ id: OIL, name: "زيت الأرغان", category_id: "cat1", price: 58, summary: "زيت مغربي نقي", max_order_qty: 3 }),
      product({ id: SOAP, name: "صابونة الغار", category_id: "cat2", price: 30, regular_price: 40 }),
    ],
    offers: [{ id: "o1", kind: "discount", product_id: OIL, discount_type: "percent", discount_value: 10, offer_price: 52.2 }],
    ...over,
  };
}
