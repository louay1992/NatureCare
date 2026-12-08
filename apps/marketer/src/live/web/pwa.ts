// The marketer web as an installed app (web.nature-care.net): the boot splash's hand-over, the browser's colour that
// follows the screen, standalone detection, the install offer kept by /marketer/boot.js, the service worker's update and
// the build stamp. Every export is inert on the phones and in the raw web export (no marketer web build).
import { Platform } from "react-native";
import Constants from "expo-constants";
import { INVITE_KEY, offeredAgain, readInvite, type InviteRecord } from "./install";
import { activateUpdate, updateAddress } from "./update";

/** The production marketer web build (scripts/build-marketer-web.cjs), in a browser. */
export const pwaEnabled = Platform.OS === "web" && typeof window !== "undefined" && Constants.expoConfig?.extra?.marketerWeb === true;

type InstallChoice = { outcome: "accepted" | "dismissed"; platform?: string };
type InstallOffer = Event & { prompt: () => Promise<InstallChoice | void>; userChoice?: Promise<InstallChoice> };
type BootState = { prompt: InstallOffer | null; installed: boolean; registration: ServiceWorkerRegistration | null; listeners: (() => void)[] };
type BootWindow = Window & { __naturecareInstall?: BootState };

/** What /marketer/boot.js keeps (created here when the page has no boot script, so the app still listens). */
function boot(): BootState | null {
  if (!pwaEnabled) return null;
  const win = window as BootWindow;
  if (!win.__naturecareInstall) {
    const state: BootState = { prompt: null, installed: false, registration: null, listeners: [] };
    win.__naturecareInstall = state;
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.prompt = event as InstallOffer;
      // Chromium offers only while the app is not installed (as /marketer/boot.js does).
      state.installed = false;
      const record = readInviteRecord();
      if (record?.installed) writeInviteRecord(offeredAgain(record));
      state.listeners.forEach((l) => l());
    });
    window.addEventListener("appinstalled", () => { state.prompt = null; state.installed = true; state.listeners.forEach((l) => l()); });
  }
  return win.__naturecareInstall;
}

/** Hears the install offer, an install and the worker's registration. */
export function onInstallChange(listener: () => void) {
  const state = boot();
  if (!state) return () => {};
  state.listeners.push(listener);
  return () => { state.listeners = state.listeners.filter((l) => l !== listener); };
}
export const installOffered = () => !!boot()?.prompt;
export const installedNow = () => !!boot()?.installed;

/** Opened from the home screen (or as an installed window): no invitation, no install entry. */
export function standalone() {
  if (!pwaEnabled) return false;
  const media = (query: string) => window.matchMedia?.(query).matches ?? false;
  return media("(display-mode: standalone)") || media("(display-mode: fullscreen)") || media("(display-mode: minimal-ui)")
    || media("(display-mode: window-controls-overlay)") || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Chromium tells whether this web app is already installed (manifest related_applications). */
export async function installedElsewhere() {
  const nav = navigator as Navigator & { getInstalledRelatedApps?: () => Promise<{ platform: string }[]> };
  if (!pwaEnabled || !nav.getInstalledRelatedApps) return false;
  return nav.getInstalledRelatedApps().then((apps) => apps.some((a) => a.platform === "webapp"), () => false);
}

/** The browser's install dialog, from her tap. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const state = boot();
  const offer = state?.prompt;
  if (!state || !offer) return "unavailable";
  // An offer opens once: whoever shows «تثبيت» hears it is spent (the sheet then guides by the browser's menu until the
  // browser makes a new offer).
  state.prompt = null;
  state.listeners.forEach((l) => l());
  try {
    const direct = await offer.prompt();
    const choice = direct && "outcome" in direct ? direct : await offer.userChoice;
    if (choice?.outcome === "accepted") { state.installed = true; state.listeners.forEach((l) => l()); return "accepted"; }
    return "dismissed";
  } catch {
    return "unavailable";
  }
}

/** The invitation's record; null where the browser refuses storage (the invitation then never opens by itself). */
export function readInviteRecord(): InviteRecord | null {
  if (!pwaEnabled) return null;
  try { return readInvite(window.localStorage.getItem(INVITE_KEY)); } catch { return null; }
}
export function writeInviteRecord(record: InviteRecord) {
  if (!pwaEnabled) return;
  try { window.localStorage.setItem(INVITE_KEY, JSON.stringify(record)); } catch { /* storage refused */ }
}

/** Copies the app's address (an in-app browser's way out to Safari or Chrome). */
export async function copyAppLink() {
  const link = window.location.origin + "/";
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    const field = document.createElement("textarea");
    field.value = link;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const done = document.execCommand?.("copy") ?? false;
    field.remove();
    return done;
  }
}

/** Android in-app browsers: open this address in Chrome (falls back to the address itself). */
export function openInChrome() {
  const { host, origin } = window.location;
  window.location.href = `intent://${host}/#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(origin + "/")};end`;
}

// The boot splash (scripts/build-marketer-web.cjs) and the browser's colour. Until the splash leaves, the browser keeps
// the splash's forest green; then it follows the screen (the page colour, or the brand bar under the status bar).
let booted = false;
let pending: string | null = null;
function paint(color: string) {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
  document.documentElement.style.backgroundColor = color;
}

/** The app is ready (its fonts loaded): the splash fades out (at once with reduced motion) and the colour follows. */
export function finishBoot() {
  if (Platform.OS !== "web" || typeof document === "undefined" || booted) return;
  booted = true;
  const splash = document.getElementById("nc-boot");
  if (pending) paint(pending);
  if (!splash) return;
  const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (still) { splash.remove(); return; }
  splash.classList.add("nc-boot-done");
  setTimeout(() => splash.remove(), 400);
}
export const bootFinished = () => booted || Platform.OS !== "web";

/** The colour of the browser's bar (Android Chrome and the installed app, iPhone Safari's tint) and of the page behind. */
export function paintBrowserChrome(color: string) {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  pending = color;
  if (booted) paint(color);
}

/** The build the server holds now (its commit), to offer an update; null when it cannot be read. */
export async function latestBuild(): Promise<string | null> {
  if (!pwaEnabled) return null;
  try {
    const response = await fetch("/marketer/build.json", { cache: "no-store" });
    if (!response.ok) return null;
    const stamp = await response.json() as { sourceCommit?: unknown };
    return typeof stamp.sourceCommit === "string" ? stamp.sourceCommit : null;
  } catch {
    return null;
  }
}
/** The build this page runs: the stamp the build wrote into the page itself (deployed with its bundle), else the app's. */
export function runningBuild(): string | null {
  const page = Platform.OS === "web" && typeof document !== "undefined" ? document.querySelector('meta[name="source-commit"]')?.getAttribute("content") : null;
  return page || ((Constants.expoConfig?.extra?.sourceCommit as string | undefined) ?? null);
}

/** Asks the browser to look for a new worker now (it installs in the background and waits). */
export function checkWorker() {
  void boot()?.registration?.update().catch(() => undefined);
}
/** Hears a new worker being installed (a deploy), to check the build stamp. */
export function onWorkerUpdate(listener: () => void) {
  const state = boot();
  if (!state) return () => {};
  let current: ServiceWorkerRegistration | null = null;
  const attach = () => {
    const registration = state.registration;
    if (!registration || registration === current) return;
    current = registration;
    registration.addEventListener("updatefound", listener);
    if (registration.waiting) listener();
  };
  attach();
  state.listeners.push(attach);
  return () => {
    current?.removeEventListener("updatefound", listener);
    state.listeners = state.listeners.filter((l) => l !== attach);
  };
}

/** «تحديث الآن»: waits for the new worker to finish keeping the new build (it is often still installing when the update
 *  is offered), lets it take over, then reloads with the update mark, which the worker answers from the network (never
 *  with the kept page of the build she is leaving). Without a worker the page reloads the same way. */
export async function applyUpdate() {
  if (Platform.OS !== "web") return;
  const registration = boot()?.registration ?? null;
  if (registration && !registration.installing && !registration.waiting) await registration.update().catch(() => undefined);
  await activateUpdate(registration, navigator.serviceWorker ?? null);
  window.location.replace(updateAddress(window.location, Date.now()));
}
