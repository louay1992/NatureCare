// Google is linked to an authenticated NatureCare account during enrollment or
// from «حسابي». The system browser uses PKCE with public Auth configuration.
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { client, server } from "./api";
export { googleError } from "./googleErrors.ts";

const scheme = String(Constants.expoConfig?.scheme || "naturecare-marketer");
export const googleRedirect = scheme + "://auth-callback";

type GoogleSettings = { enabled: boolean; signupDisabled: boolean };
let settings: Promise<GoogleSettings> | undefined;

// The production web build cannot finish this flow: the browser never returns to the app's own scheme.
const webBuild = Constants.expoConfig?.extra?.marketerWeb === true;

function googleSettings(): Promise<GoogleSettings> {
  if (webBuild) return Promise.resolve({ enabled: false, signupDisabled: false });
  settings ??= fetch(server.url + "/auth/v1/settings", { headers: { apikey: server.key } })
    .then(async (response) => {
      const data = response.ok ? await response.json() : null;
      return { enabled: data?.external?.google === true, signupDisabled: data?.disable_signup === true };
    })
    .catch(() => ({ enabled: false, signupDisabled: false }))
    .then((configuration) => {
      if (!configuration.enabled || !configuration.signupDisabled) settings = undefined;
      return configuration;
    });
  return settings;
}

/** Whether the server has the Google provider turned on. */
export async function googleAvailable(): Promise<boolean> {
  return (await googleSettings()).enabled;
}

export class GoogleCancelled extends Error {}

export async function googleSignupStatus() {
  const { enabled, signupDisabled } = await googleSettings();
  if (!enabled || !signupDisabled) return { available: false, eligible: false };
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

/** Signs in with an already linked Google account. */
export async function signInWithGoogle() {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: googleRedirect, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
  await finish(data.url);
}

/** Links Google to the signed-in marketer. */
export async function linkGoogle() {
  const current = await client.auth.getSession();
  const accountId = current.data.session?.user.id;
  if (!accountId) throw Error("google_link_session_changed");
  const { data, error } = await client.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: googleRedirect, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
  await finish(data.url, accountId);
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
