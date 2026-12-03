// «تحديات فريقي» · the team challenges a marketer can see and join, inside «أهدافي». Placeholder until it is built: it
// shows nothing.
import React from "react";

export type TeamChallengesProps = {
  owner: string;
  hidden: boolean;
  now: number;
  /** Changes when the screen around it was refreshed. */
  refreshKey: number;
  /** Another scene owns the screen: a payout scene waits for it to end. */
  quiet: boolean;
};

export function TeamChallenges(_props: TeamChallengesProps) {
  return null;
}
