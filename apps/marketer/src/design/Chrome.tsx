import { createContext, useContext } from "react";
import type { AppearanceOptions } from "./appearance";

// The safe-area background and the status bar live above the signed-in theme. The workspace reports the active
// theme's page colour and whether it is dark, so the system bars match it (the night theme needs light icons).
export const Chrome = createContext<(page: string, dark: boolean, appearance?: AppearanceOptions) => void>(() => {});
export const useChrome = () => useContext(Chrome);

// The catalogue's entry draws a brand bar at the very top: it reports the bar's colour so the status bar area above it
// is that colour too (with light icons). Undefined gives the area back to the page colour.
export const ChromeTop = createContext<(color?: string) => void>(() => {});
export const useChromeTop = () => useContext(ChromeTop);
