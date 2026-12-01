import { createContext, useContext } from "react";
import type { AppearanceOptions } from "./appearance";

// The safe-area background and the status bar live above the signed-in theme. The workspace reports the active
// theme's page colour and whether it is dark, so the system bars match it (the night theme needs light icons).
export const Chrome = createContext<(page: string, dark: boolean, appearance?: AppearanceOptions) => void>(() => {});
export const useChrome = () => useContext(Chrome);
