export function mountTear(root: ShadowRoot, send: (text: string) => void): {
  receive(text: string): Promise<void>;
  leave(): void;
};
