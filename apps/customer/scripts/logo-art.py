#!/usr/bin/env python3
"""Cuts the owner's logo (assets/logo/source.webp, 25 December 2026) into the pieces the app draws and moves.

    python3 apps/customer/scripts/logo-art.py            (needs Pillow and numpy)

The artwork is never redrawn: every pixel is the owner's. Its 24 leaves are told apart by the pale lines between them and
kept as three rings that lie over each other exactly as in the file (the heart with its pearl, the inner leaves, the
outer leaves), so the flower can open ring by ring and end as the very same picture. It writes:

    src/logoArt.ts                the mark, the three rings and one leaf, inside the program: the first screen never
                                  waits for a picture, and a weak connection still shows the logo
    public/icons/*.png            the home-screen icons, and the notification badge (one colour, as Android asks)
    assets/mark.png               the native apps' icon
"""
import base64, io, math, os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
src = Image.open(os.path.join(APP, "assets/logo/source.webp")).convert("RGBA")
a = np.asarray(src).astype(int)
H, W = a.shape[:2]
rgb, alpha = a[..., :3], a[..., 3]
x0, y0, x1, y1 = src.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
cx, cy = (x0 + x1 - 1) / 2, (y0 + y1 - 1) / 2
yy, xx = np.mgrid[0:H, 0:W]
r = np.hypot(xx - cx, yy - cy)
R = (x1 - x0) / 2

# The leaves: green and opaque. The lines between them are pale (their blue is close to their green), the pearl is gold.
top = rgb.max(2)
green = (alpha > 128) & (rgb[..., 1] >= rgb[..., 0] + 14) & (rgb[..., 1] - rgb[..., 2] > 0.3 * top)
# Where two leaves touch the line between them is a pixel wide: each leaf is found by its middle, drawn in from its edge.
CORE = 4  # the least that tells all 24 apart
def shrink(m):
    p = np.pad(m, 1)
    return m & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
leafy = green
for _ in range(CORE): green = shrink(green)
seen = np.zeros((H, W), int)
found = []
for sy, sx in zip(*np.nonzero(green)):
    if seen[sy, sx]: continue
    n = len(found) + 1
    seen[sy, sx] = n
    todo, cells = deque([(sy, sx)]), []
    while todo:
        y, x = todo.popleft(); cells.append((y, x))
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < H and 0 <= nx < W and green[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = n; todo.append((ny, nx))
    found.append(np.array(cells))
leaves = []
for n, cells in enumerate(found, 1):
    if len(cells) < 200: continue
    my, mx = cells.mean(0)
    leaves.append((n, len(cells), math.hypot(mx - cx, my - cy) / R, math.degrees(math.atan2(my - cy, mx - cx))))

rings = [sorted(l for l in leaves if lo <= l[2] < hi) for lo, hi in ((0, 0.4), (0.4, 0.68), (0.68, 2))]
if [len(g) for g in rings] != [8, 8, 8]: raise SystemExit(f"expected 8 + 8 + 8 leaves, found {[len(g) for g in rings]}")

# Each leaf back to its own edge (never past the leaf green), then the lines between: a line belongs to the leaf that
# lies on top of it, so the heart takes its own, then the inner leaves, and what is left is the outer leaves'.
def grow(mask, px): return np.asarray(Image.fromarray((mask * 255).astype("uint8")).filter(ImageFilter.MaxFilter(2 * px + 1))) > 127
def back(mask):
    for _ in range(CORE + 2):
        p = np.pad(mask, 1)
        mask = (p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]) & leafy
    return mask
own = [back(np.isin(seen, [l[0] for l in g])) for g in rings]
lines = (alpha > 0) & ~(own[0] | own[1] | own[2])
pale = lines & (top > 120)  # a shadow beyond a line stays with the leaf it falls on
def close(mask, px):
    out = grow(mask, px)
    return ~grow(~out, px) | mask
LINE = 6
pearl = np.hypot(xx - 237, yy - 236.5) <= 16
heart = close(own[0] | pearl | (pale & grow(own[0], LINE) & (r < 0.45 * R)), 2)
inner = close(own[1] | (pale & grow(own[1], LINE)), 2) & ~heart
outer = (alpha > 0) & ~heart & ~inner
# A lower ring reaches a little under the one above it, so no light shows between them once the flower is whole.
layers = [heart, inner | (grow(inner, 4) & heart), outer | (grow(outer, 4) & (heart | inner))]

SQUARE = 214  # half the side of the square the flower fills
def cut(mask):
    out = np.asarray(src).copy()
    if mask is not None:
        soft = np.asarray(Image.fromarray((mask * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(0.6))).astype(float) / 255
        out[..., 3] = (out[..., 3] * np.where(mask, np.maximum(soft, 0.5), soft)).astype("uint8")
    return Image.fromarray(out)
def framed(image, px):
    box = (240 - SQUARE, 240 - SQUARE, 240 + SQUARE, 240 + SQUARE)
    whole = Image.new("RGBA", (W + 200, H + 200)); whole.paste(image, (100, 100))
    return whole.crop(tuple(v + 100 for v in box)).resize((px, px), Image.LANCZOS)
def webp(image, quality):
    b = io.BytesIO(); image.save(b, "WEBP", quality=quality, method=6, alpha_quality=90); return b.getvalue()
def inline(data): return "data:image/webp;base64," + base64.b64encode(data).decode()

mark = framed(src, 168)
ring_images = [framed(cut(m), 288) for m in layers]
# The leaf that flies to the bag: the inner leaf at the top, with its own pale edge, standing on its stem.
top_leaf = min(rings[1], key=lambda l: abs(l[3] + 90))[0]
only = back(seen == top_leaf)
only = only | (pale & grow(only, LINE) & ~heart)
only = grow(~grow(~only, 4), 4) & only  # without the ends of its neighbours' lines
leaf = cut(only); leaf = leaf.crop(leaf.getbbox())
side = max(leaf.size); square = Image.new("RGBA", (side, side)); square.paste(leaf, ((side - leaf.width) // 2, (side - leaf.height) // 2))
leaf = square.resize((72, 72), Image.LANCZOS)


def tile(px, share, dark=False):
    """The flower on the store's own pale ground, `share` of the tile wide."""
    n = px * 2
    g = np.hypot(*(np.mgrid[0:n, 0:n] - np.array([n * 0.42, n * 0.5]).reshape(2, 1, 1))) / (n * 0.75)
    near, far = (np.array((26, 107, 62)), np.array((8, 52, 29))) if dark else (np.array((255, 255, 255)), np.array((226, 236, 214)))
    g = np.clip(g, 0, 1)[..., None]
    out = Image.fromarray((near * (1 - g) + far * g).astype("uint8")).convert("RGBA")
    w = round(n * share)
    flower = framed(src, w)
    at = (n - w) // 2
    shade = Image.new("RGBA", (n, n)); body = Image.new("RGBA", (w, w), (8, 40, 22, 90)); body.putalpha(flower.getchannel("A").point(lambda v: v * 90 // 255))
    shade.paste(body, (at, at + round(n * 0.018)))
    out.alpha_composite(shade.filter(ImageFilter.GaussianBlur(n * 0.016)))
    out.alpha_composite(flower, (at, at))
    return out.resize((px, px), Image.LANCZOS).convert("RGB")

if __name__ == "__main__":
    def write(path, data):
        with open(os.path.join(APP, path), "wb") as f: f.write(data)
        print(path, len(data))
    for name, image in zip(("heart", "inner", "outer"), ring_images): write(f"assets/logo/{name}.webp", webp(image, 78))
    write("src/logoArt.ts", f"""// Made by scripts/logo-art.py from the owner's logo (assets/logo/source.webp): do not edit by hand.
// The mark and the leaf travel inside the program, so the header, a product without a photo and a weak connection never
// wait for them, nor do the small rings of the header's flower; the large ones are read when it opens on a page of its own (packages/naturecare-ui/src/AnimatedLogo.tsx).
import type {{ LogoArt }} from "@naturecare/ui/src/theme";

export const logoArt: LogoArt = {{
  mark: {{ uri: "{inline(webp(mark, 78))}" }},
  leaf: {{ uri: "{inline(webp(leaf, 80))}" }},
  small: [{", ".join(f'{{ uri: "{inline(webp(framed(cut(m), 114), 72))}" }}' for m in layers)}],
  rings: [require("../assets/logo/heart.webp"), require("../assets/logo/inner.webp"), require("../assets/logo/outer.webp")],
}};
""".encode())
    def png(path, image):
        b = io.BytesIO(); image.save(b, "PNG", optimize=True); write(path, b.getvalue())
    png("public/icons/icon-512.png", tile(512, 0.84)); png("public/icons/icon-192.png", tile(192, 0.86)); png("public/icons/apple-touch-icon.png", tile(180, 0.82))
    png("public/icons/icon-maskable-512.png", tile(512, 0.66)); png("assets/mark.png", tile(512, 0.8))
    # Android draws the badge in one colour from its shape alone: the leaves drawn in a little,
    # so the lines between them still show at 24 px.
    b = np.zeros((H, W, 4), "uint8"); b[..., :3] = 255; b[..., 3] = (((seen > 0) & leafy) * 255).astype("uint8")
    png("public/icons/badge-96.png", framed(Image.fromarray(b), 88).crop((-4, -4, 92, 92)))
    if os.environ.get("LOGO_DEBUG"):
        sheet = Image.new("RGBA", (288 * 5, 288), (150, 120, 190, 255))
        for i, im in enumerate((tile(288, 0.86), tile(288, 0.86, True), tile(288, 0.66), tile(48, 0.86), Image.open(os.path.join(APP, "public/icons/badge-96.png")))):
            sheet.alpha_composite(im.convert("RGBA"), (288 * i, 0))
        sheet.save(os.environ["LOGO_DEBUG"])
