export type TransitionHost = {
  inner(view: unknown, kind: string, ms: number): void;
  anticipate(): void;
  commit(value: {
    tab: string; view: string; layers: readonly { k: string }[]; jade: boolean; reduced: boolean;
    back: () => void; dir: string; system: boolean; mode: string; own: boolean;
    blocked: boolean; privateAmounts: boolean;
  }): void;
  destroy(): void;
};
export function mountTransitions(): TransitionHost;
