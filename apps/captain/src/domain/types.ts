export type Status =
  | "new"
  | "assigned"
  | "in_delivery"
  | "no_answer"
  | "closed"
  | "other"
  | "delivered"
  | "cancelled"
  | "returned";
export interface Item {
  id: string;
  product_id?: string;
  qty: number;
  unit_price: number;
  list_price: number;
  products: { name: string };
}
export interface Order {
  id: string;
  order_no: number;
  captain_id: string;
  order_source?: string;
  fulfillment_warehouse_id?: string | null;
  status: Status;
  customer_name: string;
  customer_phone: string;
  customer_address?: string;
  map_url?: string;
  governorate?: string;
  items_total: number;
  delivery_fee: number;
  total: number;
  owed_amount?: number;
  created_at: string;
  status_at?: string;
  delivered_at?: string;
  captain_note?: string;
  captain_note_at?: string;
  note?: string;
  order_items: Item[];
}
export interface Captain {
  id: string;
  auth_user_id: string;
  name: string;
  email?: string;
  phone?: string;
  active: boolean;
  warehouse_id?: string;
}
export interface Payment {
  id: string;
  amount: number;
  note?: string;
  created_at: string;
}
export interface Balance {
  balance: number;
  delivered_count: number;
  delivered_total: number;
  paid_total: number;
  fees_total: number;
}
export interface Stock {
  product_id?: string;
  qty: number;
  products: { name: string };
}
export interface PriceRequest {
  id: string;
  order_id: string;
  status: "pending" | "approved" | "rejected";
  old_total: number;
  new_total: number;
  reason: string;
  admin_note?: string;
  created_at: string;
  decided_at?: string;
}
export interface Notice {
  id: string;
  kind: string;
  level: string;
  title: string;
  body: string;
  order_id?: string;
  created_at: string;
  read_by: string[];
}
export interface Subscription {
  schema: 1;
  allowed: boolean;
  configured: boolean;
  checked_at: string;
  expires_at?: string;
  reason?: string;
  valid_until?: string;
  renewal_amount?: number;
  currency?: string;
}
export interface Snapshot {
  owner: string;
  captain: Captain;
  orders: Order[];
  stock: Stock[];
  payments: Payment[];
  balance: Balance | null;
  settings: Record<string, string>;
  prices: PriceRequest[];
  notifications: Notice[];
  subscription: Subscription;
  savedAt: number;
  tokenUntil: number;
}
export interface Statement {
  balance: Balance;
  orders: Order[];
  payments: Payment[];
}
export interface OrderEvent {
  id?: string;
  status: Status;
  note?: string;
  created_at: string;
}
