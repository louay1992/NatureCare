// Web build: whether a product photo from another host can be drawn into a captured card. html2canvas needs it served
// with CORS, or it leaves the picture out. Plain code over an Image-like constructor, so it is tested in Node.
//
// A slow network is not a refusal: after `slowMs` the screen is told (onSlow) so it can say the photo is still loading,
// and the check keeps waiting for the real answer. Only an error from the crossOrigin load means «blocked».

export type CorsAnswer = "ok" | "blocked";
export type CorsImage = {
  crossOrigin: string | null;
  src: string;
  onload: (() => void) | null;
  onerror: (() => void) | null;
};

export function corsCheck(url: string, options: {
  /** The page's origin (window.location.origin). */
  origin: string;
  /** The browser's Image (undefined outside a browser). */
  Image: (new () => CorsImage) | undefined;
  slowMs?: number;
  onSlow?: () => void;
}): Promise<CorsAnswer> {
  if (/^(blob:|data:)/.test(url)) return Promise.resolve("ok");
  try {
    if (new URL(url, options.origin).origin === options.origin) return Promise.resolve("ok");
  } catch {
    return Promise.resolve("blocked");
  }
  const ImageCtor = options.Image;
  if (!ImageCtor) return Promise.resolve("blocked");
  return new Promise((resolve) => {
    const image = new ImageCtor();
    const slow = options.onSlow ? setTimeout(options.onSlow, options.slowMs ?? 6000) : undefined;
    const settle = (answer: CorsAnswer) => {
      if (slow) clearTimeout(slow);
      image.onload = image.onerror = null;
      resolve(answer);
    };
    image.crossOrigin = "anonymous";
    image.onload = () => settle("ok");
    image.onerror = () => settle("blocked");
    image.src = url;
  });
}
