import React, { useEffect, useReducer } from "react";
import { AppState, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BrandMark } from "../design/BrandMark";
import { requestRpc } from "./api";
import { catalogueOrigin } from "./config";
import { brandApp, cachedForm, iconNames, liveLogo, readBranding, wantedIcon, type Branding } from "./branding";
import { brandClock } from "../../../../packages/naturecare-ui/src/brandClock";

const CACHE = "nc-marketer-brand-logo." + catalogueOrigin;
type IconModule = { current(names: string[]): string; apply(name: string, names: string[]): boolean };
const launcher = Platform.OS === "android" && !__DEV__ ? requireOptionalNativeModule<IconModule>("MarketerIcon") : null;
let current: Branding | undefined;
const listeners = new Set<() => void>();

function publish(next: Branding) {
  const same = current && cachedForm(current) === cachedForm(next);
  current = next;
  if (!same) listeners.forEach((listener) => listener());
}

async function hydrate() {
  if (current !== undefined) return;
  try {
    const raw = await AsyncStorage.getItem(CACHE);
    if (current === undefined) publish(readBranding(raw ? JSON.parse(raw) : null));
  } catch {
    if (current === undefined) publish({ logo: null, icon: null });
  }
}

const clock = brandClock(
  () => listeners.size > 0 && AppState.currentState !== "background" && AppState.currentState !== "inactive",
  () => listeners.forEach((listener) => listener()),
  () => current,
  async () => {
    await hydrate();
    const { data, error } = await requestRpc("app_brand_logo", { p_app: brandApp });
    if (error) return;
    const branding = readBranding(data);
    publish(branding);
    await (branding.logo || branding.icon ? AsyncStorage.setItem(CACHE, cachedForm(branding)) : AsyncStorage.removeItem(CACHE)).catch(() => {});
    return { next: data?.next_at };
  },
);

// Switching the launcher icon makes some launchers redraw or briefly restart the app, so it happens only once the
// marketer has left the app. An ended occasion returns to the regular icon the same way, even offline.
function applyIcon() {
  if (!launcher || current === undefined) return;
  try {
    const names = [...iconNames];
    const wanted = wantedIcon(current.icon);
    if (launcher.current(names) !== wanted) launcher.apply(wanted, names);
  } catch {
    // An icon that cannot be switched leaves the current one; the app itself is unaffected.
  }
}

let watching = false;
function watchAppState() {
  if (watching) return;
  watching = true;
  AppState.addEventListener("change", (state) => {
    if (state === "active") clock.refresh();
    else clock.pause();
    if (state === "background") applyIcon();
  });
}

export function useBrandLogo() {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    listeners.add(rerender);
    watchAppState();
    clock.refresh();
    return () => { listeners.delete(rerender); if (!listeners.size) clock.pause(); };
  }, []);
  return liveLogo(current?.logo);
}

export function LiveBrandMark(props: { fallback?: number; size?: number; label?: string; animated?: boolean }) {
  const logo = useBrandLogo();
  return <BrandMark {...props} uri={logo?.url} />;
}
