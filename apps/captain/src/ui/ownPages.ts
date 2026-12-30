// The pages that are rebuilt in the approved design: each draws its own head with the kit's PaperPage, LeafPage or LeafScreen. The others still
// stand in <OldPage>. The list ends when it holds every page: then it goes, and OldPage with it.

const day: string[] = ["home", "orders"];
const money: string[] = ["account", "finance-log", "statement", "ledger", "round", "payment-requests", "withdrawals", "invest-deposits", "incentives", "incentive-orders", "club-rewards"];
const goods: string[] = [
  "stock", "stock-invoices", "stock-transfers", "supply", "peer-transfers",
  "sale", "exchanges", "profits", "telecom",
];
const shipping: string[] = ["shipping-accounts"];
const rest: string[] = ["hub", "notifications", "profile", "preferences", "diagnostics", "permissions", "updates", "ring"];
const own = new Set<string>([...day, ...money, ...goods, ...shipping, ...rest]);
export const drawsItself = (screen: string) => own.has(screen);
