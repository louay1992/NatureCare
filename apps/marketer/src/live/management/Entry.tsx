// Web management is not shipped in either native app.
import type { Entry, EntryOptions, MetricsProps } from "./types";
export function useSalesWorkspace(_options: EntryOptions): { entry?: Entry; view: React.ReactNode } {
  return { view: null };
}
export function SalesMetrics(_props: MetricsProps) { return null; }
