import type { Environment } from "./conversation";

export type PhotoLookupProps = { env: Environment; disabled: boolean; onPick: (name: string) => void };

// The native application does not bundle the local web index or browser file picker.
export function PhotoLookup(_props: PhotoLookupProps) {
  return null;
}
