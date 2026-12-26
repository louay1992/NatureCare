import type { LineOffer, PublicOffer } from "../../../../packages/naturecare-ui/src/offer.ts";
import type { FreeOffer } from "../../../../packages/naturecare-ui/src/freeOffer.ts";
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
  /** pack_of and pack_size (20261207090000): a sachet names its box and how many sachets the box holds; null for any
   *  other product, absent from older reads. */
  products: { name: string; pack_of?: string | null; pack_size?: number | null };
  /** The line's offer as sold: a time-limited discount (20261207020000), or a free-piece offer's role (paid, free,
   *  trigger; 20261207050000); null without one; absent from older reads. */
  offer?: LineOffer | null;
}
/** The shipping journey, in order: awaiting_confirmation (officer contacts the customer) -> awaiting_handoff (customer confirmed
 *  details and amount) -> handed_to_carrier -> in_transit -> arrived -> delivered_by_carrier. Side paths: delivery_failed,
 *  return_started -> return_received, and reassigned (terminal: the parcel went to another confirmed order). Server: 20261202090000. */
export type ShippingStage = "awaiting_confirmation" | "awaiting_handoff" | "handed_to_carrier" | "in_transit" | "arrived" | "delivery_failed" | "delivered_by_carrier" | "return_started" | "return_received" | "reassigned";
/** The last contact outcome recorded while the stage is still awaiting_confirmation. */
export type ShippingContact = "no_answer" | "closed" | "other";
export interface Order {
  id: string;
  order_no: number;
  /** Moves on every write of the order (20261130003100); the live channel drops signals it already applied. */
  tracking_revision?: number;
  tracking_updated_at?: string | null;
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
  /** The basket tier the order took and what it took off (20261207150000; total is already net, the company bears both):
   *  read through the kit's readOrderOffer. */
  discount?: number;
  delivery_discount?: number;
  offer?: unknown;
  owed_amount?: number;
  created_at: string;
  status_at?: string;
  delivered_at?: string;
  captain_note?: string;
  captain_note_at?: string;
  /** The captain's planned time for an order in delivery (captain_set_plan); cleared when it leaves delivery. */
  captain_eta?: string | null;
  /** What the latest attempt came to (20261223235000): no_answer, phone_off, or address_closed (status no_answer). */
  attempt_result?: "no_answer" | "phone_off" | "address_closed" | null;
  attempt_at?: string | null;
  /** A note the customer reads on her order (captain_set_public_note), at most 200 characters; never the captain_note. */
  public_note?: string | null;
  public_note_at?: string | null;
  note?: string;
  restored_at?: string | null;
  list_total?: number;
  area_id?: string | null;
  province_id?: string | null;
  /** Captain 3.4: raised by every material edit after dispatch; delivery confirms it. */
  content_revision?: number;
  /** Shipping orders (a shipping company delivers and collects the cash): 20261202050000. */
  fulfillment_type?: "delivery" | "shipping";
  shipping_company_id?: string | null;
  shipping_stage?: ShippingStage | null;
  waybill_no?: string | null;
  cod_amount?: number | null;
  /** The company's collection fee on products and shipping together, inside `total` (20261202210000): paid by the
   *  customer with cash; 0 when paid in advance; null when the company has no fee bands. */
  collection_fee?: number | null;
  cod_state?: "not_due" | "due_from_carrier" | "settled" | "written_off";
  return_loss_bearer?: "naturecare" | "captain" | null;
  return_loss_amount?: number | null;
  /** Confirmation step (20261202090000): last contact outcome, when the customer confirmed, and the amount he confirmed. */
  shipping_contact?: ShippingContact | null;
  shipping_confirmed_at?: string | null;
  shipping_confirmed_total?: number | null;
  /** True after a reassign: the notice must be updated at the company and photographed again (kind "updated"). */
  receipt_update_pending?: boolean;
  /** Reassign links: the order whose parcel this one took, and the order that took this one's parcel. */
  reassigned_from?: string | null;
  reassigned_to?: string | null;
  /** Door delivery and the payment method (20261202150000; absent on an older server). door_fee is inside delivery_fee. */
  delivery_mode?: "street" | "door";
  door_fee?: number;
  door_address?: { street?: string; building?: string; floor?: string; apartment?: string; landmark?: string } | null;
  payment_method?: PaymentMethod;
  /** The payment destination belongs to this order, independent of the current rollout flag. */
  tsa_managed?: boolean;
  tsa_review?: boolean;
  payment_status?: "due" | "awaiting" | "paid";
  paid_at?: string | null;
  payment_changed_at?: string | null;
  /** Repeated orders (20261206110000): other orders not delivered yet with the same customer phone and the same
   *  products, by number only (working_orders; absent on an older server). */
  duplicates?: { order_no: number }[];
  /** «زبون دائم وموثوق» (20261206110000): two or more of the customer's other orders were delivered. */
  trusted_customer?: boolean;
  /** Where the order came from (20261216140000): 'customer' when she confirmed it herself from the store; 'seller'
   *  (or absent on an older server) for every order the team entered. */
  entry_channel?: string;
  order_items: Item[];
}
export type PaymentMethod = "cash" | "shamcash_cod" | "shamcash_prepaid";
/** captain_payment_breakdown: delivered orders of a period by payment method (company amounts and wages unchanged). */
export interface PaymentBreakdown {
  from: string; to: string; currency?: string; awaiting: number;
  methods: { method: PaymentMethod; label: string; orders: number; company: number; wages: number; door_fees: number; received: number; received_admin?: number }[];
  totals: { orders: number; company: number; wages: number; door_fees: number; door_orders: number; received: number; received_admin?: number; cash: number; shamcash: number };
}
export interface Captain {
  id: string;
  auth_user_id: string;
  name: string;
  email?: string;
  phone?: string;
  active: boolean;
  warehouse_id?: string;
  province?: string;
}
export interface Payment {
  id: string;
  amount: number;
  note?: string;
  created_at: string;
  /** "wallet_fee" settles a wallet order's delivery fee against the company due (#91); it is not cash. */
  kind?: "payment" | "withdrawal" | "wallet_fee";
  wallet_order_id?: string | null;
}
export interface Balance {
  balance: number;
  delivered_count: number;
  delivered_total: number;
  /** Cash payments and pickup payouts; wallet fees are in wallet_fees_total (servers before 20261201005000 mixed them in). */
  paid_total: number;
  fees_total: number;
  wallet_fees_total?: number;
  /** Net cash moved to (+) or from (−) this captain by peer transfers; included in balance (absent before peer operations). */
  peer_net?: number | null;
}
export interface Stock {
  product_id?: string;
  /** On hand in the captain's warehouse. */
  qty: number;
  products: { name: string };
  /** Reserved for his orders in delivery (captain_stock, 3.2.0); absent when the server does not offer it yet. */
  reserved?: number;
  image?: string | null;
  /** The product's category name (captain_stock); absent when the server does not send it yet. */
  category?: string | null;
  /** The product's barcode (20261202020050); absent before the server update. */
  barcode?: string | null;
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
  exchange_id?: string | null;
  id: string;
  kind: string;
  level: string;
  title: string;
  body: string;
  order_id?: string;
  peer_transfer_id?: string;
  peer_stock_request_id?: string;
  stock_transfer_id?: string;
  inventory_invoice_id?: string;
  /** A wallet deposit request (investment section), when the server links the notice to it. */
  invest_deposit_id?: string;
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
  workbench?: Workbench;
  withdrawals?: WithdrawalBook;
  /** Captain 3.4: follow-ups, edit revisions, decisions, settings and area names (absent before the server update). */
  operations?: import("./operations34").Operations;
  exchangeAttention?: number;
  peerAttention?: number;
  /** The server has the peer operations RPCs (absent until its migrations are applied). */
  peerAvailable?: boolean;
  /** Waiting app orders the warehouse cannot serve yet (absent before the stock-hold server update). */
  holds?: import("./supply").StockHold[];
  /** Investment wallet deposits waiting for this captain: the first page of open requests with the server's counts
   *  (absent before the investment section, or while it is off). */
  investDeposits?: import("./invest-deposits").InvestDepositPage;
  /** Orders confirmed «بانتظار التوفّر» and the source of each missing product (absent before product availability). */
  waitSupply?: import("./wait-supply").WaitGroup[];
  savedAt: number;
  tokenUntil: number;
  /** Set only on the copy the phone kept, until a full load replaces it: when the server last confirmed its lists.
   *  Such a copy is read-only, and the live channel never starts from it (useCaptain.ts). */
  keptAt?: number;
}
export interface Statement {
  wage_rows?: { id: string; order_id?: string; kind: string; order_no?: number; reward_no?: number; exchange_no?: number; customer_name: string; delivery_fee: number; delivered_at: string }[];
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
export interface IncomingHandoff {
  id: string;
  order_id: string;
  order_no: number;
  status: Status;
  from: string;
  from_phone?: string;
  note?: string | null;
  created_at: string;
  governorate?: string | null;
  area?: string | null;
  address?: string | null;
  total: number;
  pieces: number;
  items: { name: string; qty: number }[];
}
export interface OutgoingHandoff {
  id: string;
  order_id: string;
  order_no: number;
  to: string;
  status: "pending" | "accepted" | "rejected" | "withdrawn" | "expired";
  outcome?: "kept" | "moved" | "plain" | null;
  note?: string | null;
  decision_note?: string | null;
  created_at: string;
  decided_at?: string | null;
}
export interface PendingEdit {
  id: string;
  order_id: string;
  status: string;
  created_at: string;
  items: { product_id: string; name: string; qty: number; price: number; max_profit: number }[];
}
export interface Workbench {
  incoming: IncomingHandoff[];
  outgoing: OutgoingHandoff[];
  edits: PendingEdit[];
}
export interface HandoffCandidate {
  id: string;
  name: string;
  phone?: string;
  warehouse?: string;
  covers_area: boolean;
  same_warehouse: boolean;
  open_orders: number;
}
export interface CatalogProduct {
  id: string;
  name: string;
  category?: string | null;
  code?: string;
  /** The barcode printed on the pack (20261202020050); absent before the server update. */
  barcode?: string | null;
  unit?: string | null;
  image?: string | null;
  /** On a time-limited discount (20261207020000) admin_price is the discounted price, regular_admin_price the price
   *  without it; read through domain/offers.ts (productOffer). */
  admin_price: number;
  regular_admin_price?: number | null;
  offer?: PublicOffer | null;
  max_order_qty?: number | null;
  profit_cap?: number | null;
  /** A sachet (20261207040000): what its free boxes would open is counted in `available`. */
  available: number;
  pack?: { box_id: string; size: number } | null;
  /** A free-piece offer (20261207050000): «1+1», «2+1» or «هدية». captain_catalog sends it since 20261207070000; the
   *  private sale reads it (domain/offers.ts, saleFree), and the server adds the free pieces on submit either way. */
  free_offer?: FreeOffer | null;
  /** The owner's new offers (20261208120000): `deal_offer` («اشترِ قطعتين وخذ الثالثة بنصف السعر») and `delivery_offer`
   *  (free delivery for any customer order with this product). The private sale applies neither (captain_sale_submit; it
   *  has no delivery fee), so the app shows the half-price piece on orders only. */
  deal_offer?: unknown;
  delivery_offer?: unknown;
  /** A marketer's product: on an offer, price is discounted, regular_price the price without it, max_profit the lower
   *  cap, and saved_profit null when her saved profit is above that cap. */
  marketer?: { price: number; regular_price?: number | null; max_profit: number; saved_profit: number | null } | null;
}
export interface Withdrawal {
  id: string;
  /** Pickup revision (migration 20261130002200); a changed recipient or area raises it. */
  revision?: number;
  request_no: number;
  name: string;
  phone?: string | null;
  area?: string | null;
  amount: number;
  fee: number;
  net: number;
  stage?: "in_progress" | "no_answer" | "closed" | "other" | null;
  stage_note?: string | null;
  requested_at: string;
  assigned_at?: string | null;
  /** The captain who handed this pickup over, and his note for the new captain (migration 20261202230000). */
  handoff_from?: string | null;
  handoff_note?: string | null;
}
export interface WithdrawalReceipt {
  request_no: number;
  name: string;
  captain?: string;
  amount: number;
  fee: number;
  net: number;
  custody_before: number;
  custody_after: number;
  delivered_at: string;
}
export interface WithdrawalBook {
  custody: number;
  fees_total: number;
  open: Withdrawal[];
  done: (WithdrawalReceipt & { id: string; area?: string | null })[];
}
export interface SalesSummary {
  days: number;
  orders: number;
  pieces: number;
  revenue: number;
  owed: number;
  profit: number;
  open: number;
  products: { product_id: string; name: string; qty: number; revenue: number; profit: number }[];
  by_day: { day: string; orders: number; profit: number }[];
}
