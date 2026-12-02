// Google sign-in for marketers (docs/google-sign-in.ar.md). An account is never created from Google: the marketer
// links Google from «حسابي» while signed in, and afterwards can sign in with it. Public sign-up is off on the server,
// so an unlinked Google account is refused there. The browser flow uses PKCE; the app holds no Google SDK or secret.
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { client, server } from "./api";
export { googleError } from "./googleErrors.ts";

const scheme = String(Constants.expoConfig?.scheme || "naturecare-marketer");
export const googleRedirect = scheme + "://auth-callback";

let enabled: Promise<boolean> | undefined;

/** Whether the server has the Google provider turned on; the button stays hidden until the owner sets it up. */
export function googleAvailable(): Promise<boolean> {
  enabled ??= fetch(server.url + "/auth/v1/settings", { headers: { apikey: server.key } })
    .then(async (response) => response.ok && (await response.json())?.external?.google === true)
    .catch(() => false)
    .then((on) => { if (!on) enabled = undefined; return on; });
  return enabled;
}

export class GoogleCancelled extends Error {}

async function finish(url: string | null | undefined) {
  if (!url) throw Error("missing url");
  const result = await WebBrowser.openAuthSessionAsync(url, googleRedirect);
  if (result.type !== "success") throw new GoogleCancelled();
  const params = new URL(result.url.replace("#", "?")).searchParams;
  const failure = params.get("error_description") || params.get("error");
  if (failure) throw Error(failure);
  const code = params.get("code");
  if (!code) throw Error("missing code");
  const { error } = await client.auth.exchangeCodeForSession(code);
  if (error) throw error;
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
  const { data, error } = await client.auth.linkIdentity({
    provider: "google",
    options: { redirectTo: googleRedirect, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  if (error) throw error;
  await finish(data.url);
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
