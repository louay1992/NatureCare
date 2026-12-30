import { createContext, useContext, useEffect } from "react";

// The seller shell stays mounted behind the supervisor workspace. Tell it when an
// unsolicited, personal reward can safely appear without interrupting team work.
export const TeamDashboard = createContext<((visible: boolean) => void) | null>(null);

export function useTeamDashboard(visible: boolean) {
  const notify = useContext(TeamDashboard);
  useEffect(() => {
    if (!visible || !notify) return;
    notify(true);
    return () => notify(false);
  }, [visible, notify]);
}
