// «أهدافي» · her personal goals inside NatureCare Plus. Placeholder until the section is built: it shows what the tab
// showed before (the introduction).
import React from "react";
import { GoalsIntro } from "../plus/Intros";

export type MyGoalsProps = {
  owner: string;
  /** Amounts are hidden (her preference, or the wallet lock). */
  hidden: boolean;
  now: number;
  /** Changes when the screen around it was refreshed: the section reads the server again. */
  refreshKey: number;
  /** Another scene owns the screen (a tier celebration, the notification centre): an arrival waits for it to end. */
  quiet: boolean;
  onNewOrder?: () => void;
  onOpenOrder?: (orderId: string) => void;
  /** A supervisor, manager or deputy: goals count her share of the team's orders, and there is no «طلب جديد». */
  leader?: boolean;
};

export function MyGoals(_props: MyGoalsProps) {
  return <GoalsIntro />;
}
