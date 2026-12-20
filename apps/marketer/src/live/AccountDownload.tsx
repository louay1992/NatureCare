// Metro resolves AccountDownload.web.tsx for browsers. The native variants ship no extra web renderer.
import type { Profile } from "./model";
import type { AppearanceOptions } from "../design/appearance";
export type DownloadProps = {
  account: string;
  sessionId?: string;
  profile: Profile;
  verified: number;
  promoted: boolean;
  appearance: AppearanceOptions;
  done: () => void;
  refresh: () => void;
  logout: () => void;
};
export const requestedDownload = () => false;
export const finishDownload = () => {};
export function AccountDownload(_props: DownloadProps) { return null; }
