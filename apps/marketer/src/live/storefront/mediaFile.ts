// What saving a product's media on her phone writes (owner's brief, 7 December 2026): which file each media kind
// saves, and the name it takes in her gallery or Downloads.
import type { Media } from "./media";

const EXTENSIONS: Record<"image" | "video", string[]> = {
  image: ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif"],
  video: ["mp4", "mov", "m4v", "webm", "3gp"],
};

/** The file a media saves: the picture or the video itself; a 360° view saves its first frame as a picture. */
export function downloadUrl(media: Media): string {
  return media.kind === "spin360" ? media.frames[0] : media.url;
}

/** What the saved file is in her gallery: a video, or a picture (a panorama and a 360° frame are pictures). */
export function savedKind(media: Media): "image" | "video" {
  return media.kind === "video" ? "video" : "image";
}

const MAX_STEM = 52;

/** «زيت-الأرغان-2.jpg»: the product's name without the characters file systems refuse, cut at a word to stay short,
 *  its place among the product's media (from 1), and the link's extension when it is one this kind can be, else the
 *  kind's usual one. */
export function mediaFileName(productName: string, index: number, url: string, kind: "image" | "video" | Media["kind"]): string {
  const type = kind === "video" ? "video" : "image";
  const words = productName.replace(/[\\/:*?"<>|#%&{}$!'`=@+^~[\]]/g, " ").split(/[\s\-_.,،]+/).filter(Boolean);
  let stem = "";
  for (const word of words) {
    const next = stem ? `${stem}-${word}` : word;
    if (next.length > MAX_STEM) break;
    stem = next;
  }
  if (!stem) stem = words.length ? words[0].slice(0, MAX_STEM) : "NatureCare";
  const path = url.split(/[?#]/)[0];
  const found = /\.([a-z0-9]{2,5})$/i.exec(path)?.[1]?.toLowerCase();
  const ext = found && EXTENSIONS[type].includes(found) ? (found === "jpeg" ? "jpg" : found) : type === "video" ? "mp4" : "jpg";
  return `${stem}-${index + 1}.${ext}`;
}
