import { rpc } from "./api";
export type PersonalItem = { product_id: string; qty: number };
export type PersonalContext = {
  enabled: boolean;
  name: string;
  phone: string;
  role: string;
  available: number;
  held: number;
  team_id: string | null;
  teams: { id: string; name: string }[];
  areas: {
    id: string;
    name: string;
    province_id: string;
    delivery_fee: number;
  }[];
  products: {
    id: string;
    name: string;
    description: string;
    price: number;
    image: string | null;
    max_order_qty: number | null;
  }[];
};
export type PersonalQuote = {
  revision: string;
  items: {
    product_id: string;
    name: string;
    qty: number;
    unit_price: number;
  }[];
  items_total: number;
  delivery_fee: number;
  total: number;
  available: number;
  remaining: number;
};
export type PersonalPacket = {
  p_request: string;
  p_revision: string;
  p_team: string;
  p_area: string;
  p_customer: { name: string; phone: string; address: string; note: string };
  p_items: PersonalItem[];
};
export type PersonalOrder = {
  id: string;
  order_no: number;
  status: string;
  state: string;
  created_at: string;
  total: number;
  items_total: number;
  delivery_fee: number;
  customer_address: string;
  customer_name: string;
  customer_phone: string;
  items: { name: string; qty: number; unit_price: number; returned_qty?: number }[];
  returns?: {
    refunded: number;
    net_products: number;
    fee_retained: number;
    partial: boolean;
    history: { id: string; at: string; amount: number; note: string; restock: boolean;
      items: { name: string; qty: number; unit_price: number }[] }[];
  };
};
export const personalOrders = {
  context: (team?: string) =>
    rpc<PersonalContext>(
      "personal_order_context",
      team ? { p_team: team } : {},
    ),
  quote: (team: string, area: string, items: PersonalItem[]) =>
    rpc<PersonalQuote>("personal_order_quote", {
      p_team: team,
      p_area: area,
      p_items: items,
    }),
  submit: (packet: PersonalPacket) =>
    rpc<string>("personal_order_submit", packet),
  list: () => rpc<PersonalOrder[]>("personal_order_list"),
  cancel: (order: string) =>
    rpc<void>("personal_order_cancel", { p_order: order }),
};
export function personalOrderState(state: string) {
  return (
    (
      {
        held: "محجوز من الرصيد",
        paid: "مدفوع من الرصيد",
        partially_refunded: "مرتجع جزئي · أُعيد ثمن القطع لرصيدك",
        released: "أُعيد الحجز لرصيدك",
        refunded: "أُعيد ثمن المنتجات لرصيدك",
      } as Record<string, string>
    )[state] ?? state
  );
}
