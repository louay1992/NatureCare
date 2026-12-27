import type { DrawState } from "./drawApi";
export const drawMarkup: string;

export type DrawBridge = {
  open(state: DrawState, mute: boolean, reduce: boolean, hidden?: boolean): void;
  refresh(state: DrawState): void;
  leave(): void;
};
export function mountDraw(
  window: { bridge?: DrawBridge },
  document: Pick<
    Document,
    | "querySelector"
    | "querySelectorAll"
    | "getElementById"
    | "createElementNS"
    | "hidden"
    | "addEventListener"
    | "removeEventListener"
  >,
  parent: {
    drawRequest: (
      action: "view" | "deposit" | "claim" | "replay",
      payload: Record<string, unknown>,
    ) => Promise<DrawState>;
    endDraw: (destination?: string) => void;
    sound: (key: string) => void;
  },
): DrawBridge;
