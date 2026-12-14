import { useLoad } from "./useLoad";

// A static import here would pull the Plus sheets into the initial web bundle.
// The app and team views must both leave this chunk available on demand.
export function usePointSheets(enabled: boolean) {
  return useLoad(() => import("../plus/Sheets"), "point-sheets", 0, enabled);
}
