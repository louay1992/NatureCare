import type { Product } from "../model";

export type Media =
  | { kind: "image" | "video" | "panorama"; url: string; alt?: string }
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
