// Google is linked to an authenticated NatureCare account during enrollment or
// from «حسابي». The system browser uses PKCE with public Auth configuration.
// On the production web (web.nature-care.net) the page itself goes to Google and comes back to the same origin
// (owner's decision): completeGoogleReturn reads the code at launch. The PKCE verifier waits in the vault meanwhile.
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { client, server } from "./api";
import { referenceRead } from "./referenceReads";
import { cleanReturn, encodeIntent, googleWebOffered, INTENT_KEY, readReturn, redirectTarget, takeIntent, decodeIntent, type GoogleIntent } from "./googleWeb";
import { vaultIsEphemeral } from "./vault";
import { googleError as describeGoogleError } from "./googleErrors.ts";
import { sharedSalesWeb } from "./salesPlatform";

export function googleError(message: string) {
  return describeGoogleError(message, sharedSalesWeb ? "web" : undefined);
}

const scheme = String(Constants.expoConfig?.scheme || "naturecare-marketer");
export const googleRedirect = scheme + "://auth-callback";

/** True on the production web build: Google opens in this page and returns to it, so she leaves the app briefly. */
export const googleLeavesPage = Platform.OS === "web" && Constants.expoConfig?.extra?.marketerWeb === true;
/** On the production web, Google waits for the owner's switch (googleWeb.ts googleWebOffered). */
const googleOnThisBuild = googleWebOffered({ marketerWeb: googleLeavesPage, redirectAllowed: Constants.expoConfig?.extra?.googleWebRedirect === true });

type GoogleSettings = { enabled: boolean; signupDisabled: boolean };
// Public display hint only. The signup RPC and the authentication flow remain live.
const settings = referenceRead<GoogleSettings>((value) => value.enabled && value.signupDisabled);
export const forgetGoogleSettings = settings.clear;

async function googleSettings(): Promise<GoogleSettings | null> {
  try {
    return await settings.read(async () => {
      const response = await fetch(server.url + "/auth/v1/settings", { headers: { apikey: server.key } });
      if (!response.ok) throw new Error("Google settings unavailable");
      const data = await response.json();
      if (typeof data?.external?.google !== "boolean") throw new Error("Google settings incomplete");
      return { enabled: googleOnThisBuild && data?.external?.google === true, signupDisabled: data?.disable_signup === true };
    });
  } catch {
    return null;
  }
}

/** Whether the server has the Google provider turned on. */
export async function googleAvailable(): Promise<boolean | undefined> {
  return (await googleSettings())?.enabled;
}

export class GoogleCancelled extends Error {}

/** A Google round trip in the browser that came back with a problem; `intent` says what she had started. */
export class GoogleReturnError extends Error {
  constructor(message: string, public intent: GoogleIntent | null) { super(message); }
}

export async function googleSignupStatus() {
  const current = await googleSettings();
  if (!current?.enabled || !current.signupDisabled) return { available: false, eligible: false };
  const { data, error } = await client.rpc("marketer_google_signup_status");
  return {
    available: !error && data?.available === true,
    eligible: !error && data?.eligible === true,
  };
}

async function finish(url: string | null | undefined, accountId?: string) {
  if (!url) throw Error("missing url");
  const result = await WebBrowser.openAuthSessionAsync(url, googleRedirect);
  if (result.type !== "success") throw new GoogleCancelled();
  const params = new URL(result.url.replace("#", "?")).searchParams;
  const failure = params.get("error_description") || params.get("error");
  if (failure) throw Error(failure);
  const code = params.get("code");
  if (!code) throw Error("missing code");
  if (accountId && (await client.auth.getSession()).data.session?.user.id !== accountId)
    throw Error("google_link_session_changed");
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error) throw error;
  if (accountId && data.session?.user.id !== accountId) {
    await client.auth.signOut({ scope: "local" });
    throw Error("google_link_session_changed");
  }
}

/** The browser leaves for Google with what she started saved. Never resolves: the page unloads. When she comes back
 *  with the browser's Back from Google's page, the page may be restored as it was; that reads as a cancellation. */
async function leaveForGoogle(url: string | null | undefined, intent: GoogleIntent): Promise<never> {
  if (!url) throw Error("missing url");
  // A browser that refuses storage would lose the PKCE verifier (and what she started) on the way: she is told why
  // before she leaves, instead of coming back to nothing.
  if (await vaultIsEphemeral()) throw Error("google_storage_blocked");
  try { localStorage.setItem(INTENT_KEY, encodeIntent(intent, Date.now())); } catch { throw Error("google_storage_blocked"); }
  return new Promise<never>((_resolve, reject) => {
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      window.removeEventListener("pageshow", back);
      try { localStorage.removeItem(INTENT_KEY); } catch { /* storage refused */ }
      reject(new GoogleCancelled());
    };
    window.addEventListener("pageshow", back);
    window.location.assign(url);
  });
}

const webOptions = () => ({
  redirectTo: redirectTarget(window.location, true), skipBrowserRedirect: true, queryParams: { prompt: "select_account" },
});

/** Signs in with an already linked Google account. */
export async function signInWithGoogle() {
  if (googleLeavesPage) {
    const { data, error } = await client.auth.signInWithOAuth({ provider: "google", options: webOptions() });
    if (error) throw error;
    return leaveForGoogle(data.url, { purpose: "signin" });
  }
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: googleRedirect, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
  await finish(data.url);
}

/** Links Google to the signed-in marketer. `from` says where the browser shows the result when it comes back. */
export async function linkGoogle(from: "signup" | "account" = "account") {
  const current = await client.auth.getSession();
  const accountId = current.data.session?.user.id;
  if (!accountId) throw Error("google_link_session_changed");
  if (googleLeavesPage) {
    const { data, error } = await client.auth.linkIdentity({ provider: "google", options: webOptions() });
    if (error) throw error;
    return leaveForGoogle(data.url, { purpose: "link", account: accountId, from });
  }
  const { data, error } = await client.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: googleRedirect, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
  await finish(data.url, accountId);
}

/** Whether this launch is the return of a Google round trip this page started (read only, nothing changes). */
export function googleReturnPending(): boolean {
  if (!googleLeavesPage) return false;
  try {
    return decodeIntent(localStorage.getItem(INTENT_KEY), Date.now()) !== null && readReturn(window.location.href) !== null;
  } catch {
    return false;
  }
}

/** At launch on the production web: finishes a Google round trip this page started, if the address carries one.
 *  Answers what she had started (null when there is nothing to finish); a problem throws a GoogleReturnError. The
 *  address is cleaned first, so a reload never sends the same code twice. */
export async function completeGoogleReturn(): Promise<GoogleIntent | null> {
  if (!googleLeavesPage) return null;
  // Read and removed once; a browser that refuses storage never started a round trip here (nothing, no message).
  const intent = takeIntent(() => localStorage, Date.now());
  if (!intent) return null;
  const found = readReturn(window.location.href);
  if (!found) return null;
  window.history.replaceState(window.history.state, "", cleanReturn(window.location.href));
  const started = intent === "expired" ? null : intent;
  const fail = (message: string): never => { throw new GoogleReturnError(message, started); };
  if (!started) return fail("google_return_expired");
  if (found.error) return fail(found.error);
  try {
    if (started.purpose === "link" && (await client.auth.getSession()).data.session?.user.id !== started.account)
      return fail("google_link_session_changed");
    const { data, error } = await client.auth.exchangeCodeForSession(found.code || "");
    if (error) return fail(error.message || "exchange failed");
    if (started.purpose === "link" && data.session?.user.id !== started.account) {
      await client.auth.signOut({ scope: "local" });
      return fail("google_link_session_changed");
    }
  } catch (problem) {
    if (problem instanceof GoogleReturnError) throw problem;
    return fail((problem as Error).message || "");
  }
  return started;
}

/** The result of linking Google from «حسابي» in the browser, handed from the launch that finished it (App.tsx) to the
 *  «حساب Google» row (screens/GoogleAccount.tsx) that the app reopens: shown on the row where she started. */
export type GoogleLinkResult = { tone: "success" | "warning"; message: string };
let linkResult: GoogleLinkResult | null = null;
export function holdGoogleLinkResult(result: GoogleLinkResult | null) { linkResult = result; }
/** Takes the held result (once). */
export function takeGoogleLinkResult(): GoogleLinkResult | null {
  const result = linkResult;
  linkResult = null;
  return result;
}

/** The linked Google identity, if any (its email is shown to the marketer). */
export async function googleIdentity() {
  const { data, error } = await client.auth.getUserIdentities();
  if (error) throw error;
  const identity = data.identities.find((item) => item.provider === "google");
  return identity ? { identity, email: String(identity.identity_data?.email || "") } : null;
}

export async function unlinkGoogle() {
  const linked = await googleIdentity();
  if (!linked) return;
  const { error } = await client.auth.unlinkIdentity(linked.identity);
  if (error) throw error;
}
