import { Platform } from "react-native";
import { readDraft, REGISTER_DRAFT_KEY, type RegisterDraft } from "./web/registerDraft";

// Web only: the fields that are not secret wait in this tab while she is away (web/registerDraft.ts). AuthPages seeds
// its drafts from here on a reload, and this page writes them back while it is open.
export const tabStore = (): Storage | null => {
  if (Platform.OS !== "web") return null;
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
};
/** Drops the draft once the account exists. */
export function forgetRegisterDraft() {
  try { tabStore()?.removeItem(REGISTER_DRAFT_KEY); } catch { /* storage refused */ }
}
/** The registration draft this tab kept across a reload (web), or null. */
export function savedRegisterDraft(): RegisterDraft | null {
  try { return readDraft(tabStore()?.getItem(REGISTER_DRAFT_KEY)); } catch { return null; }
}
