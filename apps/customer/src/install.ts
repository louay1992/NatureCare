// The store on her home screen: what the browser offers now, her answer to the invite, and the install itself. It asks
// for no notification and holds nothing of her account.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { installWay, readInvite, type InstallWay, type Invite } from "./installWay";
import { load, save } from "./storage";

type Offer = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Page = Window & { ncInstall?: Offer | null };
const web = Platform.OS === "web" && typeof window !== "undefined" && typeof document !== "undefined";
const page = web ? (window as Page) : null;
const INVITE = "naturecare.customer.invite", DONE = "naturecare.customer.installed";

export type InstallState = { way: InstallWay; invite: Invite; ready: boolean };
let state: InstallState = { way: "none", invite: { put: 0, at: 0 }, ready: false };
let installed = false;
const listeners = new Set<() => void>();
export function standalone() {
  if (!page) return false;
  const media = (q: string) => { try { return page.matchMedia(q).matches; } catch { return false; } };
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || media("(display-mode: standalone)") || media("(display-mode: fullscreen)") || media("(display-mode: minimal-ui)");
}
function say(change: Partial<InstallState> = {}) {
  const way = page ? installWay({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0, standalone: standalone(), offered: !!page.ncInstall, installed }) : "none";
  state = { ...state, ...change, way };
  listeners.forEach((fn) => fn());
}
let started = false;
function start() {
  if (started || !page) return;
  started = true;
  // The window's offer may come before this script or long after it (public/index.html keeps it and says so). An offer
  // after an install means the app was removed: it can be offered again.
  page.addEventListener("naturecare:installable", () => { if (installed) { installed = false; void save(DONE, ""); } say(); });
  page.addEventListener("appinstalled", () => { installed = true; page.ncInstall = null; void save(DONE, "1"); say(); });
  void Promise.all([load(INVITE), load(DONE)]).then(([invite, done]) => { installed = done === "1" && !page.ncInstall; say({ invite: readInvite(invite), ready: true }); });
}

/** Chromium's own window. True: she accepted. An offer serves once; the browser makes another when it chooses to. */
async function ask(): Promise<boolean> {
  const offer = page?.ncInstall;
  if (!offer || !page) return false;
  page.ncInstall = null;
  try { await offer.prompt(); return (await offer.userChoice).outcome === "accepted"; } catch { return false; } finally { say(); }
}
export function useInstall() {
  useEffect(start, []);
  const now = useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => state, () => state);
  const later = useCallback(() => {
    const invite = { put: state.invite.put + 1, at: Date.now() };
    void save(INVITE, JSON.stringify(invite));
    say({ invite });
  }, []);
  return { ...now, ask, later };
}
export type InstallApi = ReturnType<typeof useInstall>;

/** The store opens without a network too, once it has opened with one: its worker keeps the page itself, never her data
 *  (public/sw.js). After the first screen, so it takes nothing from it. */
export function keepShell() {
  if (!page || !("serviceWorker" in navigator) || !window.isSecureContext) return;
  setTimeout(() => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then(() => navigator.serviceWorker.ready).then((reg) => {
      const files = performance.getEntriesByType("resource").map((e) => new URL(e.name)).filter((u) => u.origin === window.location.origin).map((u) => u.pathname);
      reg.active?.postMessage({ type: "naturecare:keep", files });
    }).catch(() => undefined);
  }, 4000);
}

/** An iPhone's icon opens the address it was added from, and its app starts with an empty storage of its own: the first
 *  screen of such an opening is her store's home, not the product she happened to be on. */
export function fromIcon(): boolean {
  if (!page || !standalone()) return false;
  try { if (page.sessionStorage.getItem("nc.opened")) return false; page.sessionStorage.setItem("nc.opened", "1"); } catch { return false; }
  return true;
}
/** On an iPhone or iPad the manifest without a start address is used on a store's pages, so its icon opens that store. Any
 *  other page (an order, a prepared cart) keeps the one that starts at «/»: no private address ever goes into an icon. */
export function manifestFor(path: string) {
  if (!page || !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return;
  const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]'), href = path.startsWith("/s/") ? "/manifest-ios.webmanifest" : "/manifest.webmanifest";
  if (link && link.getAttribute("href") !== href) link.setAttribute("href", href);
}
