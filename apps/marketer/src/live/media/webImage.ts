// Web build only: decode a picked photo and re-encode it as a small JPEG on a canvas (the browser's image picker returns
// the original file: no crop, no compression). Called behind Platform.OS === "web"; nothing here runs on the phone.
// The picture is read through a blob: address (allowed by the production CSP's img-src) and never fetched.
import { dataUriParts } from "../share/webShare";
import { fitWithin, type Crop, type Size } from "./imagePrep";
import { corsCheck, type CorsAnswer, type CorsImage } from "./corsCheck";

export type Picked = { image: HTMLImageElement; url: string; size: Size };

export class PhotoError extends Error {}

/** Decodes the picked file. The browser applies the camera's orientation (EXIF) when it draws the image. */
export async function openPhoto(file: Blob): Promise<Picked> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    // HEIC on a desktop browser, a damaged file, or a format the browser cannot read.
    throw new PhotoError("تعذّر فتح هذه الصورة على المتصفح. اختاري صورة JPG أو PNG.");
  }
  if (!image.naturalWidth || !image.naturalHeight) { URL.revokeObjectURL(url); throw new PhotoError("الصورة فارغة. اختاري صورة أخرى."); }
  return { image, url, size: { width: image.naturalWidth, height: image.naturalHeight } };
}

function toBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const fallback = () => {
      try { resolve(dataUriParts(canvas.toDataURL("image/jpeg", quality)).bytes); } catch (error) { reject(error); }
    };
    if (!canvas.toBlob) { fallback(); return; }
    canvas.toBlob((blob) => {
      if (!blob) { fallback(); return; }
      blob.arrayBuffer().then((buffer) => resolve(new Uint8Array(buffer)), reject);
    }, "image/jpeg", quality);
  });
}

/** Draws `crop` of the photo into a `out`-sized JPEG (a white ground under any transparency). */
export async function encodeJpeg(picked: Picked, crop: Crop | { sx: number; sy: number; sw: number; sh: number }, out: Size, quality = 0.85): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = out.width;
  canvas.height = out.height;
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoError("تعذّر تجهيز الصورة على هذا المتصفح.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, out.width, out.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  const sw = "size" in crop ? crop.size : crop.sw, sh = "size" in crop ? crop.size : crop.sh;
  context.drawImage(picked.image, crop.sx, crop.sy, sw, sh, 0, 0, out.width, out.height);
  const bytes = await toBytes(canvas, quality);
  canvas.width = canvas.height = 0;
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new PhotoError("تعذّر تجهيز الصورة على هذا المتصفح.");
  return bytes;
}

/** The whole photo, its longest side at most `maxSide`, as a JPEG (a transfer receipt). */
export async function compressPhoto(file: Blob, maxSide = 1600, quality = 0.82): Promise<Uint8Array> {
  const picked = await openPhoto(file);
  try {
    return await encodeJpeg(picked, { sx: 0, sy: 0, sw: picked.size.width, sh: picked.size.height }, fitWithin(picked.size.width, picked.size.height, maxSide), quality);
  } finally {
    URL.revokeObjectURL(picked.url);
  }
}

/** Whether a picture from another host can be drawn into a captured card (see corsCheck): "ok" or "blocked", never a
 *  guess from a timeout. `onSlow` is called once if the answer takes longer than `slowMs`. */
export function corsReadable(url: string, onSlow?: () => void, slowMs = 6000): Promise<CorsAnswer> {
  if (typeof window === "undefined") return Promise.resolve("blocked");
  return corsCheck(url, { origin: window.location.origin, Image: window.Image as unknown as new () => CorsImage, onSlow, slowMs });
}
