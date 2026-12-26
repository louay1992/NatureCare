// The investment section's server shapes, exactly as docs/investment/server-contract.md (section 3) writes them.
// The server decides everything about money, stock, eligibility and limits; the app only shows these values.

export type Direction = "to_invest" | "to_wallet";

export type InvestWallet = {
  available: number; held: number; active_principal: number; recovered_principal: number; realized_profit: number;
  withdrawable: number; pending_deposits: number; pending_deposit_count: number;
};
export type InvestFeatures = { selected: boolean; collective: boolean; baskets: boolean; transfers: boolean; cash_deposit: boolean; shamcash: boolean };
export type InvestHome = {
  enabled: boolean;
  /** With `enabled: false`: she still has money, a participation or an open request here, so the wallet comes too. */
  stopped?: boolean;
  financial_deposit?: boolean;
  eligible: boolean; reason: string | null; role: "marketer" | "supervisor" | string; currency: string;
  features?: InvestFeatures;
  wallet?: InvestWallet;
  financial?: { available: number };
  positions?: { active: number; completed: number; pieces_waiting: number; pieces_reserved: number; pieces_awaiting_settlement: number; pieces_settled: number };
  rules?: { team_policy: "exclude" | "count"; allocation: string; settlement: string; timezone: string; pending_decisions: boolean };
  as_of?: string;
};
/** A home the hub can draw (open, or stopped for a person who has money here): the wallet, the features and the
 * financial balance are present. */
export type OpenHome = InvestHome & { features: InvestFeatures; wallet: InvestWallet; financial: { available: number } };

export type EntryGroup = "transfer" | "deposit" | "funding" | "settlement" | "adjust";
export type EntryDirection = "in" | "out";
export type StatementFilter = { group: EntryGroup | null; direction: EntryDirection | null; from: string | null; to: string | null };
export type Entry = {
  id: string; seq: number; at: string; kind: string; group: EntryGroup; title: string; direction: EntryDirection; amount: number;
  status: string; reference: string | null; before: number; after: number;
  ref_type: "transfer" | "deposit" | "position" | "campaign" | "settlement" | "adjust" | null; ref_id: string | null; note: string | null;
};
export type Statement = { currency: string; total: number; offset: number; rows: Entry[] };
export type EntryDetail = Entry & { receipt?: TransferReceipt | Deposit | Position | null };

export type Sides = { before: number; after: number };
export type TransferPreview = {
  direction: Direction; amount: number; currency: string; fee: number;
  source: Sides & { account: "financial" | "investment" }; destination: Sides & { account: "financial" | "investment" };
  allowed: boolean; reason: string | null;
};
export type TransferReceipt = {
  id: string; transfer_no: number; reference: string; direction: Direction; amount: number; currency: string; fee: number;
  status: string; at: string; financial: Sides; investment: Sides;
};

export type DepositChannel = "captain_cash" | "shamcash";
export type DepositStatus = "pending" | "confirmed" | "declined" | "cancelled" | "awaiting_transfer" | "pending_review" | "needs_info" | "rejected";
export type DepositEvent = { at: string; kind: string; label: string; note: string | null; actor: "you" | "captain" | "admin" | "system" | string };
export type Deposit = {
  financial?: boolean;
  id: string; deposit_no: number; reference: string; channel: DepositChannel; status: DepositStatus | string; status_label: string;
  amount: number; confirmed_amount: number | null; currency: string; revision: number; created_at: string; updated_at: string; entry_id: string | null;
  can: { cancel: boolean; submit: boolean };
  /** Set after an admin correction: the deposit keeps `confirmed`, and a `deposit_reversal` entry is in the statement. */
  reversed?: null | { at: string; reason: string | null; entry_id: string | null };
  cash: null | {
    area_id: string; area: string; province: string; captain_name: string | null; captain_phone: string | null; contact_name: string; contact_phone: string;
    note: string | null; difference_reason: string | null; confirmed_at: string | null; decline_reason: string | null;
  };
  shamcash: null | {
    destination: { code: string; name: string | null; instructions: string | null; qr_path: string | null };
    reference: string | null; declared_amount: number | null; proof_path: string | null; submitted_at: string | null;
    info_request: string | null; reject_reason: string | null; reviewed_at: string | null;
  };
  events: DepositEvent[];
};
export type DepositArea = { id: string; name: string; province: string };
export type DepositOptions = {
  currency: string;
  cash: { enabled: boolean; min: number; max: number | null; areas: DepositArea[]; contact: { name: string; phone: string }; last_area_id: string | null };
  /** `max` is null when the administration set no upper limit. */
  shamcash: { enabled: boolean; min: number; max: number | null };
  open: { cash: number; shamcash: number };
};
export type DepositList = { counts: { open: number; done: number }; total: number; offset: number; rows: Deposit[] };

export type ProductRef = { id: string; name: string; image: string | null };
export type InvestProduct = {
  product_id: string; name: string; image: string | null; category: string | null; terms_id: string; terms_version: number;
  unit_cost: number; unit_profit: number; min_pieces: number; max_pieces: number; my_open_pieces: number; cap_remaining: number;
  fundable: number; can_invest: boolean; reason: string | null; team_policy: "exclude" | "count"; warehouses: string[] | null;
};
export type ProductList = { currency: string; rows: InvestProduct[] };
export type SelectedPreview = {
  product: ProductRef;
  terms: { id: string; version: number; unit_cost: number; unit_profit: number; min_pieces: number; max_pieces: number; team_policy: "exclude" | "count"; warehouses: string[] | null; effective_at: string };
  pieces: number; principal: number; profit_at_completion: number; total_at_completion: number; currency: string;
  wallet: Sides; cap: { max: number; my_open: number; after: number }; fundable: number;
  exclusions: { self: boolean; team: boolean; applies_team: boolean };
  allocation: string; allowed: boolean; reason: string | null; shortfall: number;
};

export type Progress = { waiting: number; reserved: number; awaiting_settlement: number; settled: number };
export type Settlement = { at: string; day: string; pieces: number; principal: number; profit: number; reference: string };
export type PositionStatus = "held" | "active" | "completed" | "closed" | "cancelled";
export type Position = {
  id: string; position_no: number; reference: string; model: "selected" | "collective" | "basket"; status: PositionStatus | string; status_label: string;
  product: ProductRef; currency: string; unit_cost: number; unit_profit: number; pieces: number | null; shares: number | null; shares_total: number | null;
  principal: number; terms_version: number | null; team_policy: "exclude" | "count" | null; confirmed_at: string;
  progress: Progress; recovered_principal: number; realized_profit: number; remaining_principal: number;
  campaign: { id: string; title: string; reference: string } | null; basket: { id: string; title: string; reference: string } | null;
  can: { cancel: boolean };
  settlements?: Settlement[]; events?: { at: string; kind: string; label: string; note: string | null }[];
};
export type PositionList = { counts: { active: number; done: number }; total: number; offset: number; rows: Position[] };

export type CampaignStatus = "open" | "active" | "closed" | "cancelled";
export type Campaign = {
  id: string; campaign_no: number; reference: string; title: string; note: string | null; status: CampaignStatus | string; status_label: string;
  product: ProductRef; currency: string; batch_qty: number; shares_total: number; share_price: number; unit_cost: number; unit_profit: number;
  min_shares: number; max_shares: number; subscribed_shares: number; remaining_shares: number; my_shares: number;
  opens_at: string | null; closes_at: string | null; activated_at: string | null; closed_at: string | null; sold_units: number; settled_units: number; revision: number;
  my_position?: Position | null;
};
export type CampaignList = { currency: string; rows: Campaign[] };
export type CollectivePreview = {
  campaign: Campaign; shares: number; amount: number; share_of_batch: number; profit_at_completion: number;
  wallet: Sides; allowed: boolean; reason: string | null; shortfall: number;
};

export type BasketItem = {
  product: ProductRef; pieces: number; terms_id: string; terms_version: number; unit_cost: number; unit_profit: number;
  team_policy: "exclude" | "count"; fundable: number; allowed: boolean; reason: string | null;
};
export type Basket = {
  id: string; title: string; note: string | null; revision: number; status: string; items: BasketItem[];
  principal: number; profit_at_completion: number; available: boolean; reason: string | null;
};
export type BasketList = { enabled: boolean; rows: Basket[] };
export type BasketPreview = { basket: Basket; wallet: Sides; allowed: boolean; reason: string | null; shortfall: number };
export type BasketResult = { basket: { id: string; title: string; reference: string }; positions: Position[] };
