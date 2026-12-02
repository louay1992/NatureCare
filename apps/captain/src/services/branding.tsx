// The console's in-app logo and occasion launcher icon for the captain app (الكتالوج → واجهة التطبيقات → شعارات
// التطبيقات), the same contract as the marketer app (src/live/BrandLogo.tsx there). The last logo seen is kept so the
// screens do not flicker; the bundled bike returns when none is live, the image fails, or the occasion has ended.
import React, { useEffect, useMemo, useReducer, useState } from "react";
import { AppState, Image, type ImageProps, type ImageSourcePropType } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { client } from "./api";
import { native } from "./native";
import { brandApp, cachedForm, iconNames, liveLogo, readBranding, wantedIcon, type Branding } from "../domain/branding.ts";

const CACHE = "nc-captain-brand-logo";
const REFRESH_MS = 10 * 60_000;
const bundled = require("../../assets/captain-512.png");
let current: Branding | undefined;
let fetchedAt = 0;
let flight: Promise<void> | undefined;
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

// One request at a time, at most every ten minutes, again when the app returns to the foreground. The function is
// open to anon, so the sign-in screen shows the occasion logo too.
function refresh() {
  if (flight || Date.now() - fetchedAt < REFRESH_MS) return;
  flight = (async () => {
    await hydrate();
    const { data, error } = await client.rpc("app_brand_logo", { p_app: brandApp });
    if (error) return; // offline, an older server or refused: keep what is already shown
    fetchedAt = Date.now();
    const branding = readBranding(data);
    publish(branding);
    await (branding.logo || branding.icon ? AsyncStorage.setItem(CACHE, cachedForm(branding)) : AsyncStorage.removeItem(CACHE));
  })().catch(() => undefined).finally(() => { flight = undefined; });
}

// Switching the launcher icon makes some launchers redraw or restart the app, so it happens only once the captain has
// left the app. An ended occasion returns to the regular icon the same way, even offline.
function applyIcon() {
  if (!native?.currentIcon || !native.applyIcon || current === undefined) return;
  try {
    const names = [...iconNames];
    const wanted = wantedIcon(current.icon);
    if (native.currentIcon(names) !== wanted) native.applyIcon(wanted, names);
  } catch {
    // An icon that cannot be switched leaves the current one; the app itself is unaffected.
  }
}

let watching = false;
function watchAppState() {
  if (watching) return;
  watching = true;
  AppState.addEventListener("change", (state) => {
    if (state === "active") refresh();
    if (state === "background") applyIcon();
  });
}

/** The live console logo, or null for the bundled one. */
export function useBrandLogo() {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    listeners.add(rerender);
    watchAppState();
    void hydrate();
    refresh();
    return () => { listeners.delete(rerender); };
  }, []);
  return liveLogo(current?.logo);
}

/** The logo source to draw: the console's occasion logo while it is live, otherwise the bundled bike. Stable per logo. */
export function useBrandSource(): ImageSourcePropType {
  const logo = useBrandLogo();
  const url = logo?.url;
  return useMemo(() => (url ? { uri: url } : bundled), [url]);
}

/** The app logo as an image; falls back to the bundled bike if the console image fails to load. */
export function BrandImage(props: Omit<ImageProps, "source">) {
  const source = useBrandSource();
  const [failed, setFailed] = useState<string | null>(null);
  const uri = typeof source === "object" && source && "uri" in source ? (source as { uri?: string }).uri ?? null : null;
  const shown = uri && failed === uri ? bundled : source;
  return <Image accessibilityIgnoresInvertColors {...props} source={shown} onError={() => uri && setFailed(uri)} />;
}
