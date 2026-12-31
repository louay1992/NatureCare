import type { ComponentProps } from "react";
import type { TeamDock } from "./TeamDock";
type Options = ComponentProps<typeof TeamDock> & { quiet: boolean; buzz: () => void; setShown: (show: boolean) => void };
export function mountCompass(
  root: HTMLElement,
  opts: Options,
  marks: Record<string, string>,
  jade: boolean,
): { destroy: () => void; cancel: (byKey: boolean) => void; update: (opts: Options) => void };
