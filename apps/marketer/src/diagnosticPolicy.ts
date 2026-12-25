/** Expected access, timeout and business outcomes belong in the UI, not the error centre.
 * HTTP 5xx and transport failures are captured once by diagnosticFetch. */
// NC403 (a section or channel switched off, or the account not eligible) and NC409 (the record moved on since it was
// read) are answers of the investment calls that the screen itself explains.
const expectedCodes = new Set(["401", "403", "408", "42501", "PGRST202", "P0001", "PT403", "NC403", "NC409"]);
const reported = new WeakSet<object>();

function record(error: unknown): Record<string, unknown> {
  return error !== null && typeof error === "object" ? error as Record<string, unknown> : {};
}

export function expectedDiagnosticFailure(error: unknown, status?: number): boolean {
  const value = record(error);
  const code = String(value.code ?? value.error_code ?? "");
  const httpCode = code.replace(/^HTTP_/, "");
  const responseStatus = status ?? (typeof value.status === "number" ? value.status : undefined);
  return expectedCodes.has(code) || expectedCodes.has(httpCode) ||
    (responseStatus !== undefined && (responseStatus >= 500 || [401, 403, 408].includes(responseStatus))) ||
    (/^\d{3}$/.test(httpCode) && Number(httpCode) >= 500) ||
    value.name === "AbortError" || value.name === "TimeoutError";
}

export function wasDiagnosticReported(error: unknown): boolean {
  return error !== null && typeof error === "object" && reported.has(error);
}

export function markDiagnosticReported(error: unknown): void {
  if (error !== null && typeof error === "object") reported.add(error);
}

export function shouldReportRpcFailure(error: unknown, status?: number): boolean {
  // PostgREST uses status 0 for a rejected fetch; the connection layer owns that report.
  return status !== 0 && !expectedDiagnosticFailure(error, status) && !wasDiagnosticReported(error);
}

const routes: Record<string, string> = {
  startup: "startup", home: "home", products: "products", orders: "orders", account: "account",
  product: "product_$id", order: "order_$id", cart: "cart", checkout: "checkout",
  settings: "settings", customers: "customers", showcase: "showcase", chats: "chats", wallet: "wallet", activity: "activity", programme: "programme", personalShop: "personalShop", offers: "offers",
  // Finance sections report a single route. Campaign and investment record IDs stay out of diagnostics.
  telecom: "telecom", invest: "invest", ads: "ads", monthly: "monthly", monthlyDestination: "monthlyDestination",
  appearance: "appearance", notifications: "notifications", withdrawal: "withdrawal", "settings-account": "settings-account",
  customer: "customer_$id", receipt: "receipt_$id", rpc: "rpc",
};

/** Only route names/templates are accepted; never infer that a UUID, phone or customer name is safe. */
export function diagnosticRouteTemplate(route: unknown, fallback = "unknown"): string {
  if (typeof route !== "string") return fallback;
  const name = route.replace(/^screen_/, "");
  if (Object.hasOwn(routes, name)) return routes[name];
  if (Object.values(routes).includes(name)) return name;
  // A legacy or future caller passing an actual detail path still produces a fixed template.
  const detail = /^(?:\/)?(order|product|customer|receipt)(?:[\/_:].+)$/.exec(name);
  return detail ? routes[detail[1]] : "unknown";
}
