// The contract both savers share (the phone's gallery and the browser).
export type SaveRequest = {
  url: string;
  /** An exact, untransformed source from the public catalogue cache. */
  cached?: string | Blob;
  /** The file's name (mediaFileName). */
  name: string;
  kind: "image" | "video";
  /** Bytes received and the file's size (0 or less while unknown). */
  onProgress: (written: number, total: number) => void;
};

/** saved: in the gallery (the phone, or the browser's share sheet) or in Downloads (a browser that downloads).
 *  ready: the browser holds the file but needs a fresh tap to open its share sheet; `finish` opens it.
 *  cancelled: she closed the share sheet without saving. */
export type SaveOutcome =
  | { kind: "saved"; where: "gallery" | "downloads" }
  | { kind: "ready"; finish: () => Promise<SaveOutcome> }
  | { kind: "cancelled" };

export type SaveFailure = "permission" | "network" | "storage";
export class SaveError extends Error {
  constructor(readonly reason: SaveFailure) {
    super(reason);
    this.name = "SaveError";
  }
}
