// The phone has the sheets in its bundle already. Web loads the same module on demand.
import * as sheets from "../plus/Sheets";

export function usePointSheets(_enabled: boolean): {
  data?: typeof sheets; error: string; reload: () => void;
} {
  return { data: sheets, error: "", reload: () => {} };
}
