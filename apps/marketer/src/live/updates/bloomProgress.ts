// The native writer owns bytes. This clock measures throughput only and never advances progress.
export type PackageIdentity = { code: number; size: number; sha256: string };
export type ProgressEvent = {
  code?: number;
  sha256?: string;
  fraction: number;
  bytes?: number;
  total?: number;
  verifying?: boolean;
};
export type Transfer = { bytes: number; time: number; rate: number; verifying: boolean };
export const emptyTransfer: Transfer = { bytes: 0, time: 0, rate: 0, verifying: false };

export function receiveProgress(item: PackageIdentity, prior: Transfer, event: ProgressEvent, now: number): Transfer {
  if ((event.code !== undefined && event.code !== item.code) ||
      (event.sha256 !== undefined && event.sha256 !== item.sha256) ||
      (event.total !== undefined && event.total !== item.size)) return prior;
  // Older binaries emit only a fraction, derived directly from the number of bytes read.
  const bytes = event.bytes ?? Math.round(event.fraction * item.size);
  if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > item.size) return prior;
  const delta = bytes - prior.bytes;
  const seconds = (now - prior.time) / 1000;
  const verifying = bytes === item.size || event.verifying === true;
  const rate = prior.time > 0 && seconds > 0 && delta > 0 && !verifying ? delta / seconds : 0;
  return { bytes, time: now, rate, verifying };
}

export function progressPercent(bytes: number, total: number, verified: boolean) {
  if (verified) return 100;
  if (!Number.isFinite(bytes) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.max(0, Math.min(99, Math.floor(bytes * 100 / total)));
}

export type BloomStage = "offer" | "load" | "pause" | "lost" | "verify" | "ready" | "install" | "welcome";
export type BloomModel = {
  stage: BloomStage;
  bytes: number;
  total: number;
  percent: number;
  rate: number;
  eta: number;
  version: string;
  notes: string;
  error: string;
  pausable: boolean;
  offline: boolean;
};
export type BloomCommand = "close" | "pause" | "download" | "install" | "settings" | "fallback";

export function allowedAction(state: BloomStage, command: string): command is BloomCommand {
  switch (command) {
    case "download": return state === "offer" || state === "pause" || state === "lost";
    case "install": return state === "ready";
    case "pause": return state === "load";
    case "settings": return state === "offer" || state === "ready";
    case "close":
    case "fallback": return true;
    default: return false;
  }
}
