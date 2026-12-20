import { createHash } from "node:crypto";
import sharp from "sharp";
import { isolate, placement } from "../../catalogue-cover.js";
import { inputOptions } from "./engine.mjs";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const MAX_FILE = 50 * 1024 * 1024;
const raw = (width, height, channels) => ({ raw: { width, height, channels } });
export async function decode(source) {
  if (!source?.length || source.length > MAX_FILE) throw Error("size");
  const { format, pages, width, height } = await sharp(source, inputOptions).metadata();
  if (
    !["png", "jpeg", "webp", "heif"].includes(format) ||
    ((pages ?? 1) > 1 && format !== "webp") ||
    Math.min(width, height) < 32
  )
    throw Error("format");
  const { data, info } = await sharp(source, inputOptions)
    .rotate()
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) throw Error("channels");
  return { pixels: data, w: info.width, h: info.height, frames: pages ?? 1 };
}

// Neither network supplies colours. Solid interiors retain the source label and cap.
// Compare silhouettes before any smoothing. A disagreement never silently removes a piece.
export function matte([{ mask: a, size: n }, { mask: b, size: m }]) {
  if (a.length !== n * n || b.length !== m * m) throw Error("invalid shape");
  const total = n * n,
    index = Array.from({ length: n }, (_, x) => Math.floor(((x + 0.5) * m) / n));
  const alpha = Buffer.alloc(total),
    visited = new Uint8Array(total),
    queue = new Int32Array(total);
  let both = 0,
    either = 0,
    soft = 0,
    edge = 0,
    area = 0;
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const u = a[i],
        v = b[index[y] * m + index[x]];
      if (u > 127 || v > 127) either++;
      if (u > 127 && v > 127) both++;
      if (u > 38 && u < 216) soft++;
      // White packaging can score poorly in the fine mask but strongly in the coarse one.
      const level = v >= 180 ? 74 : v >= 100 ? 100 : v >= 35 ? 132 : 194;
      const value = Math.max(0, Math.min(255, Math.round(((u - level + 24) * 255) / 48)));
      // Use only the interior of the second mask, never its lower-resolution edges.
      const j = index[y] * m + index[x],
        d = 4;
      const inner =
        (u >= 4 || v >= 242) &&
        v >= 135 &&
        index[x] >= d &&
        index[x] < m - d &&
        index[y] >= d &&
        index[y] < m - d &&
        b[j + d] > 96 &&
        b[j - d] > 96 &&
        b[j + m * d] > 96 &&
        b[j - m * d] > 96;
      alpha[i] = inner ? 255 : value;
      if (value > 127) {
        area++;
        if (x <= 1 || y <= 1 || x >= n - 2 || y >= n - 2) edge++;
      }
    }
  const intersection = both / Math.max(either, 1);
  let pieces = 0,
    small = 0,
    holes = 0,
    largest = 0,
    unsupported = 0;
  // Only discard disconnected specks. Large voids such as handles are kept transparent.
  for (let i = 0; i < total; i++) {
    if (visited[i]) continue;
    const fg = alpha[i] >= 128;
    let start = 0,
      end = 1,
      border = false,
      supported = 0;
    const admit = (j) => {
      if (!visited[j] && alpha[j] >= 128 === fg) {
        visited[j] = 1;
        queue[end++] = j;
      }
    };
    visited[i] = 1;
    queue[0] = i;
    while (start < end) {
      const j = queue[start++],
        x = j % n;
      if (fg && b[index[Math.floor(j / n)] * m + index[x]] > 100) supported++;
      if (x) admit(j - 1);
      else border = true;
      if (x < n - 1) admit(j + 1);
      else border = true;
      if (j >= n) admit(j - n);
      else border = true;
      if (j < total - n) admit(j + n);
      else border = true;
    }
    if (fg) {
      largest = Math.max(largest, end);
      if (end >= total * 0.003) pieces++;
      else if (end >= total * 0.00004) small++;
      const debris = end < total * 0.00012;
      const isolated = end < area * 0.14 && supported < end * 0.05;
      if (isolated && !debris) unsupported++;
      if (debris || isolated)
        for (let k = 0; k < end; k++) {
          const z = queue[k];
          alpha[z] = 0;
          for (const q of [z - 1, z + 1, z - n, z + n]) if (alpha[q] < 128) alpha[q] = 0;
        }
    } else if (!border) {
      if (end < total * 0.0006) for (let k = 0; k < end; k++) alpha[queue[k]] = 255;
      else holes += end;
    }
  }
  const issues = [];
  if (area < total * 0.035 || area > total * 0.88) issues.push("area");
  if (edge) issues.push("edge");
  if (intersection < 0.935) issues.push("disagree");
  if (soft > Math.max(1, area) * 0.13 || holes > area * 0.012) issues.push("detail");
  if (unsupported || pieces > 2 || small > 2 || largest < area * 0.47) issues.push("parts");
  return {
    alpha,
    issues,
    agreement: Math.round(intersection * 1000) / 1000,
    coverage: Math.round((area / total) * 1000) / 1000,
    pieces,
  };
}

// A continuous light backdrop gives us an independent way to notice white caps and
// boxes that both models may have mistaken for the background. Only restore pixels
// inside the same connected silhouette. A changed outline must be inspected.
function protectOutline(image, mask, agreement) {
  const { pixels, w, h } = image;
  if (w * h > 4000000) return false;
  const check = isolate(pixels, w, h, { tolerance: 7 });
  if (check.reason !== "connected") return false;
  let missing = 0,
    overlap = 0,
    predicted = 0,
    foot = 0,
    top = h;
  for (let i = 0; i < mask.length; i++) {
    const visible = mask[i] >= 128;
    if (visible) {
      predicted++;
      const y = Math.floor(i / w);
      foot = Math.max(foot, y);
      top = Math.min(top, y);
    }
    if (check.alpha[i] >= 128) {
      if (visible) overlap++;
      else missing++;
    }
  }
  if (missing < Math.max(30, predicted * 0.025) || overlap < predicted * 0.65 || !predicted) return false;
  const [, , bw, bh] = check.box;
  // A nearly solid carton can be much larger than the label recognised by the networks.
  if (overlap > predicted * 0.94 && overlap + missing > bw * bh * 0.93 && missing > overlap * 0.34) {
    for (let i = 0; i < mask.length; i++) mask[i] = Math.max(mask[i], check.alpha[i]);
    return true;
  }
  // Exclude the foot of the product where reflections and studio shadows usually fall.
  const limit = Math.floor(foot - (foot - top) * 0.1) * w;
  let extra = 0;
  for (let i = 0; i < limit; i++) if (check.alpha[i] >= 128 && mask[i] < 128) extra++;
  if (extra < Math.max(30, predicted * 0.025)) return false;
  // Shadows at the sides and disconnected logos must never grow into the mask.
  // Recover a pale cap only if it joins the top of the predicted package.
  if (missing >= overlap * 0.34) return true;
  const cap = Math.min(foot, top + Math.ceil((foot - top) * 0.06));
  let pale = 0;
  for (let i = 0; i < top * w; i++)
    if (check.alpha[i] >= 128 && Math.min(pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2]) > 205) pale++;
  if (pale > predicted * 0.02) {
    const queue = new Int32Array((cap + 1) * w);
    const seen = new Uint8Array(queue.length);
    let tail = 0;
    const admit = (i) => {
      if (seen[i] || check.alpha[i] < 128) return;
      seen[i] = 1;
      queue[tail++] = i;
    };
    for (let i = top * w; i < (cap + 1) * w; i++) if (mask[i] >= 128) admit(i);
    for (let k = 0; k < tail; k++) {
      const i = queue[k],
        x = i % w;
      if (x) admit(i - 1);
      if (x < w - 1) admit(i + 1);
      if (i >= w) admit(i - w);
      if (i < cap * w) admit(i + w);
    }
    for (let i = 0; i < tail; i++) mask[queue[i]] = Math.max(mask[queue[i]], check.alpha[queue[i]]);
  }
  // Recover printing inside an uncertain white package, bounded by its two sides.
  if (agreement < 0.9)
    for (let y = top; y <= foot; y++) {
      let l = y * w,
        r = l + w - 1;
      while (l < r && mask[l] < 128) l++;
      while (r > l && mask[r] < 128) r--;
      for (let i = l; i < r; i++) mask[i] = Math.max(mask[i], check.alpha[i]);
    }
  return true;
}

export async function derive(source, image, maps, settings = {}) {
  const { pixels, w, h } = image,
    area = w * h;
  const metrics = matte(maps);
  // Remove stray fringes left by disconnected low-confidence pixels.
  const soft = Buffer.from(metrics.alpha);
  for (let i = 0; i < soft.length; i++)
    if (
      soft[i] &&
      soft[i] < 128 &&
      !(soft[i - 1] >= 128 || soft[i + 1] >= 128 || soft[i - maps[0].size] >= 128 || soft[i + maps[0].size] >= 128)
    )
      metrics.alpha[i] = 0;
  const mask = await sharp(metrics.alpha, raw(maps[0].size, maps[0].size, 1))
    .resize(w, h, { fit: "fill", kernel: "cubic" })
    .greyscale()
    .raw()
    .toBuffer();
  let border = 0,
    clear = 0;
  for (let i = 0; i < area; i++) {
    if (i < w || i >= area - w || i % w === 0 || i % w === w - 1) {
      border++;
      if (pixels[4 * i + 3] < 12) clear++;
    }
  }
  // Preserve manually supplied transparency, including semi-transparent glass.
  const supplied = clear / border > 0.97;
  const issues = supplied ? [] : [...metrics.issues];
  // Use the front frame for static cards. Never flatten or replace the original spin.
  if (image.frames > 1 || (!supplied && protectOutline(image, mask, metrics.agreement))) issues.push("review");
  const rgba = Buffer.from(pixels);
  let x0 = w,
    x1 = -1,
    y0 = h,
    y1 = -1,
    count = 0;
  for (let i = 0; i < area; i++) {
    const off = 4 * i + 3;
    if (!supplied) rgba[off] = Math.round((pixels[off] * mask[i]) / 255);
    if (rgba[off] < 20) continue;
    count++;
    const x = i % w,
      y = Math.floor(i / w);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  if (!count) throw Error("empty");
  if (supplied && (count < area * 0.035 || count > area * 0.9)) issues.push("area");
  if (Math.min(w, h) < 360 || Math.max(x1 - x0, y1 - y0) < 295) issues.push("small");
  const encode = () => sharp(rgba, raw(w, h, 4));
  const master = await encode().webp({ lossless: true, effort: 1 }).toBuffer();
  // Check the encoded result, not just the source buffer. Hidden pixels need no RGB.
  const decoded = await sharp(master).ensureAlpha().raw().toBuffer();
  if (decoded.length !== pixels.length) throw Error("dimensions");
  for (let i = 0; i < decoded.length; i += 4) {
    if (
      decoded[i + 3] !== rgba[i + 3] ||
      decoded[i + 3] > pixels[i + 3] ||
      (decoded[i + 3] &&
        (decoded[i] !== pixels[i] || decoded[i + 1] !== pixels[i + 1] || decoded[i + 2] !== pixels[i + 2]))
    )
      throw Error("colour");
  }
  const side = 480,
    left = Math.max(0, x0 - 2),
    top = Math.max(0, y0 - 2);
  const width = Math.min(w, x1 + 3) - left,
    height = Math.min(h, y1 + 3) - top;
  const box = placement(width, height, settings, side);
  const tile = await encode()
    .extract({ left, top, width, height })
    .resize(Math.max(1, Math.round(box.width)), Math.max(1, Math.round(box.height)), {
      fit: "contain",
      background: "#0000",
    })
    .png()
    .toBuffer();
  const card = await sharp({ create: { width: side, height: side, channels: 4, background: "#0000" } })
    .composite([{ input: tile, left: Math.round(box.left), top: Math.round(box.top) }])
    .webp({ quality: 95, alphaQuality: 100, smartSubsample: true })
    .toBuffer();
  return {
    master,
    card,
    info: {
      width: w,
      height: h,
      agreement: metrics.agreement,
      coverage: metrics.coverage,
      pieces: metrics.pieces,
      supplied,
      frames: image.frames,
      issues,
      sourceHash: sha(source),
      masterHash: sha(master),
      cardHash: sha(card),
    },
  };
}
