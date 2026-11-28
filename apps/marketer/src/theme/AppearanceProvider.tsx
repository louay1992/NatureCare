import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  defaults,
  normalizePreferences,
  palette,
  type Preferences,
  type Palette,
} from "./preferences";
const KEY = "naturecare.marketer.appearance.v1";
type ContextValue = {
  saved: Preferences;
  preferences: Preferences;
  colors: Palette;
  ready: boolean;
  setPreview: (p: Preferences | null) => void;
  apply: (p: Preferences) => Promise<void>;
};
const Context = createContext<ContextValue | null>(null);
export function AppearanceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [saved, setSaved] = useState(defaults),
    [preview, setPreview] = useState<Preferences | null>(null),
    [ready, setReady] = useState(false);
  const scheme = useColorScheme();
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (alive && raw) setSaved(normalizePreferences(JSON.parse(raw)));
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);
  const preferences = preview || saved;
  const colors = useMemo(
    () => palette(preferences, scheme === "dark"),
    [preferences, scheme],
  );
  const apply = async (p: Preferences) => {
    const next = normalizePreferences(p);
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    setSaved(next);
    setPreview(null);
  };
  return (
    <Context.Provider
      value={{ saved, preferences, colors, ready, setPreview, apply }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAppearance() {
  const c = useContext(Context);
  if (!c) throw Error("Missing AppearanceProvider");
  return c;
}
