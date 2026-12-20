import type { Product } from "../model";

export type Media =
  | { kind: "image" | "video" | "panorama"; url: string; alt?: string; preview?: string }
  | { kind: "spin360"; frames: string[]; alt?: string };

export function productMedia(product: Pick<Product, "media">): Media[] {
  return product.media.flatMap<Media>((entry) => {
    const { kind, url, frames, alt } = entry;
    if (kind === "spin360") {
      return Array.isArray(frames) && frames.length >= 8 && frames.length <= 120 && frames.every(isMediaUrl)
        ? [{ kind, frames, alt }] : [];
    }
    return (kind === "image" || kind === "video" || kind === "panorama") && isMediaUrl(url)
      ? [{ kind, url, alt }] : [];
  });
}

function isMediaUrl(url: unknown): url is string {
  return typeof url === "string" && /^https:\/\/[^\s]+$/.test(url);
}

export const wrapFrame = (frame: number, count: number) => ((frame % count) + count) % count;
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export const sphereRatio = (width: number, height: number) =>
  height > 0 && Math.abs(width / height - 2) <= 0.02;

/** The kinds a product really has, in the order of their keys beside the gallery (owner's brief, 7 December 2026). */
const KIND_ORDER: Media["kind"][] = ["image", "video", "panorama", "spin360"];
export function mediaKinds(media: readonly Media[]): Media["kind"][] {
  return KIND_ORDER.filter((kind) => media.some((item) => item.kind === kind));
}
/** Where a key opens the viewer: the first item of its kind, or -1. */
export function firstOfKind(media: readonly Media[], kind: Media["kind"]) {
  return media.findIndex((item) => item.kind === kind);
}
