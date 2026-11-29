import React, { useEffect, useReducer } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BrandMark } from "../design/BrandMark";
import { requestRpc } from "./api";
import { brandApp, cachedForm, liveLogo, readBrandLogo, type BrandLogo } from "./branding";

const CACHE = "nc-marketer-brand-logo";
const REFRESH_MS = 10 * 60_000;
let current: BrandLogo | null | undefined;
let fetchedAt = 0;
let flight: Promise<void> | undefined;
const listeners = new Set<() => void>();

function publish(next: BrandLogo | null) {
  if (current?.url === next?.url && current?.endsAt === next?.endsAt && current !== undefined) return;
  current = next;
  listeners.forEach((listener) => listener());
}

async function hydrate() {
  if (current !== undefined) return;
  try {
    const raw = await AsyncStorage.getItem(CACHE);
    if (current === undefined) publish(liveLogo(raw ? readBrandLogo(JSON.parse(raw)) : null));
  } catch {
    if (current === undefined) publish(null);
  }
}

// One request at a time, at most every ten minutes, again when the app returns to the foreground.
function refresh() {
  if (flight || Date.now() - fetchedAt < REFRESH_MS) return;
  flight = (async () => {
    await hydrate();
    const { data, error } = await requestRpc("app_brand_logo", { p_app: brandApp });
    if (error) return; // offline or refused: keep the logo already shown
    fetchedAt = Date.now();
    const logo = liveLogo(readBrandLogo(data));
    publish(logo);
    await (logo ? AsyncStorage.setItem(CACHE, cachedForm(logo)) : AsyncStorage.removeItem(CACHE));
  })().catch(() => undefined).finally(() => { flight = undefined; });
}

export function useBrandLogo() {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    listeners.add(rerender);
    void hydrate();
    refresh();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => { listeners.delete(rerender); sub.remove(); };
  }, []);
  return liveLogo(current);
}

export function LiveBrandMark(props: { size?: number; label?: string }) {
  const logo = useBrandLogo();
  return <BrandMark {...props} uri={logo?.url} />;
}
