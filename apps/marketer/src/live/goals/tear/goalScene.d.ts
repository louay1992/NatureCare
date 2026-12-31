import type { PrizeMessage } from "./protocol";
export function mountGoal(
  host: ShadowRoot,
  send: (action: string) => void,
): { receive(message: PrizeMessage): void; leave(): void };
