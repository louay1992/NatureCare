import { sharedSalesWeb } from "./salesPlatform";

// Only a short-lived action survives redirects. Never store account identifiers or a role.
const key = "naturecare.account-download.v1";
export function requestedDownload() {
  if (!sharedSalesWeb || typeof window === "undefined") return false;
  const requested = new URL(window.location.href).searchParams.get("download") === "account";
  try {
    if (requested) window.sessionStorage.setItem(key, String(Date.now()));
    const age = Date.now() - Number(window.sessionStorage.getItem(key));
    return requested || (age >= 0 && age < 600000);
  } catch { return requested; }
}
export function finishDownload() {
  try { window.sessionStorage.removeItem(key); } catch { /* session storage disabled */ }
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete("download");
    url.searchParams.delete("launch");
    window.history.replaceState(window.history.state, "", url.href);
  } catch { /* the in-memory flag still hands control to her approved workspace */ }
}
