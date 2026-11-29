"""Occasion launcher icons for the marketer app, drawn from the gold-bag logo.

The launcher icon is part of the signed APK, so occasion icons ship inside the app and the console only chooses
which one is shown (see docs/app-branding.ar.md). Run from apps/marketer:  python3 scripts/occasion-icons.py
Inputs:  assets/marketer-splash.png (the bag on a transparent background, 1024 px).
Outputs: assets/icons/<name>.png (1024 legacy icon), <name>-foreground.png and <name>-background.png (adaptive),
         and ../../console-assets/marketer-icon-<name>.png (256 px previews for the console, plus -default).
"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SS = 2048  # supersampled canvas
GOLD = [(250, 230, 160), (232, 199, 122), (196, 150, 62)]


def radial(size, inner, outer, corner):
    """Radial gradient like the logo background: inner colour at the centre, outer at the edge, corner beyond."""
    img = Image.new("RGB", (size, size))
    px = img.load()
    c = size / 2
    for y in range(size):
        for x in range(size):
            t = math.hypot(x - c, y - c) / c
            a, b, k = (inner, outer, t) if t <= 1 else (outer, corner, min(1, (t - 1) / 0.414))
            px[x, y] = tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))
    return img


def gold_fill(mask):
    """Fill a mask with a vertical gold gradient and a soft glow, returned as RGBA."""
    w, h = mask.size
    box = mask.getbbox() or (0, 0, w, h)
    grad = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(grad)
    top, bottom = box[1], max(box[3], box[1] + 1)
    for y in range(h):
        t = min(1, max(0, (y - top) / (bottom - top)))
        a, b, k = (GOLD[0], GOLD[1], t * 2) if t < 0.5 else (GOLD[1], GOLD[2], (t - 0.5) * 2)
        d.line([(0, y), (w, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3)))
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    glow = Image.new("RGBA", (w, h), (255, 220, 140, 0))
    glow.putalpha(mask.filter(ImageFilter.GaussianBlur(w / 120)).point(lambda v: v * 0.55))
    out.alpha_composite(glow)
    shape = grad.convert("RGBA")
    shape.putalpha(mask)
    out.alpha_composite(shape)
    return out


def layer():
    return Image.new("L", (SS, SS), 0)


def crescent(cx, cy, r, tilt=-0.6):
    m = layer()
    d = ImageDraw.Draw(m)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    ox, oy = cx + r * 0.42 * math.cos(tilt), cy + r * 0.42 * math.sin(tilt)
    d.ellipse([ox - r * 0.86, oy - r * 0.86, ox + r * 0.86, oy + r * 0.86], fill=0)
    return m


def star(m, cx, cy, r, points=5, inner=0.45, rot=-math.pi / 2):
    pts = []
    for i in range(points * 2):
        rr = r if i % 2 == 0 else r * inner
        a = rot + i * math.pi / points
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def heart(m, cx, cy, s):
    pts = []
    for i in range(240):
        t = i / 240 * 2 * math.pi
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((cx + x * s / 16, cy - y * s / 16))
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def snowflake(m, cx, cy, r, width):
    d = ImageDraw.Draw(m)
    for k in range(6):
        a = k * math.pi / 3
        ex, ey = cx + r * math.cos(a), cy + r * math.sin(a)
        d.line([(cx, cy), (ex, ey)], fill=255, width=width)
        for f in (0.55, 0.8):
            bx, by = cx + r * f * math.cos(a), cy + r * f * math.sin(a)
            for s in (-1, 1):
                b = a + s * math.pi / 4
                d.line([(bx, by), (bx + r * 0.28 * math.cos(b), by + r * 0.28 * math.sin(b))], fill=255, width=width)
    d.ellipse([cx - width, cy - width, cx + width, cy + width], fill=255)
    return m


def white(mask, alpha=1.0):
    out = Image.new("RGBA", mask.size, (255, 255, 255, 0))
    out.putalpha(mask.point(lambda v: int(v * alpha)))
    return out


def ornaments(name):
    """Decorations in a 2048 artwork whose bag spans the middle ~69%, kept inside 80% of the artwork."""
    art = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    if name == "ramadan":
        art.alpha_composite(gold_fill(crescent(560, 520, 210)))
        m = layer()
        for x, y, r in [(820, 330, 52), (1500, 360, 34), (1640, 600, 26), (430, 900, 30)]:
            star(m, x, y, r)
        art.alpha_composite(gold_fill(m))
    elif name == "eid":
        m = layer()
        for x, y, r in [(450, 500, 170), (720, 300, 70), (1580, 330, 90), (1700, 720, 56), (380, 1150, 64), (1660, 1330, 70)]:
            star(m, x, y, r, points=4, inner=0.22, rot=0)
        art.alpha_composite(gold_fill(m))
        m = layer()
        for x, y, r in [(600, 760, 16), (1450, 520, 14), (1500, 1550, 16), (560, 1560, 14), (1720, 1050, 12)]:
            ImageDraw.Draw(m).ellipse([x - r, y - r, x + r, y + r], fill=255)
        art.alpha_composite(gold_fill(m))
    elif name == "mothers":
        m = layer()
        heart(m, 500, 520, 150)
        heart(m, 1580, 400, 80)
        heart(m, 420, 1280, 60)
        heart(m, 1680, 1250, 70)
        art.alpha_composite(gold_fill(m))
        m = layer()
        for x, y, r in [(760, 330, 40), (1700, 760, 34)]:
            star(m, x, y, r, points=4, inner=0.22, rot=0)
        art.alpha_composite(white(m, 0.9))
    elif name == "newyear":
        m = layer()
        for x, y, r in [(480, 520, 150), (1600, 380, 80), (1680, 1300, 90), (400, 1300, 70)]:
            snowflake(m, x, y, r, max(8, r // 9))
        art.alpha_composite(white(m, 0.92))
        m = layer()
        for x, y, r in [(760, 320, 44), (1460, 560, 30), (560, 860, 28)]:
            star(m, x, y, r, points=4, inner=0.22, rot=0)
        art.alpha_composite(gold_fill(m))
    return art


THEMES = {
    # name: (centre, edge, corner) of the background, chosen to keep the gold bag readable.
    "ramadan": ((18, 44, 92), (10, 26, 60), (6, 16, 40)),
    "eid": ((6, 80, 40), (3, 56, 28), (1, 40, 18)),
    "mothers": ((150, 44, 86), (112, 26, 62), (84, 16, 46)),
    "newyear": ((14, 70, 74), (8, 46, 52), (4, 32, 38)),
}


def build(name):
    inner, outer, corner = THEMES[name]
    bag = Image.open(ROOT / "assets/marketer-splash.png").convert("RGBA")
    bag = bag.resize((int(SS * 0.78), int(SS * 0.78)), Image.LANCZOS)
    fg = ornaments(name)
    shadow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    offset = ((SS - bag.width) // 2, (SS - bag.height) // 2 + 30)
    shadow.paste((0, 0, 0, 110), offset, bag.split()[3].filter(ImageFilter.GaussianBlur(28)))
    fg.alpha_composite(shadow)
    fg.alpha_composite(bag, ((SS - bag.width) // 2, (SS - bag.height) // 2))
    bg = radial(512, inner, outer, corner).resize((SS, SS), Image.BICUBIC)
    out = ROOT / "assets/icons"
    out.mkdir(exist_ok=True)
    full = bg.convert("RGBA")
    full.alpha_composite(fg)
    full.convert("RGB").resize((1024, 1024), Image.LANCZOS).save(out / f"{name}.png", optimize=True)
    # Adaptive: the artwork at 62% of the 108 dp canvas keeps the bag and the ornaments inside the 66 dp safe zone.
    adaptive = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    small = fg.resize((int(SS * 0.62), int(SS * 0.62)), Image.LANCZOS)
    adaptive.alpha_composite(small, ((SS - small.width) // 2, (SS - small.height) // 2))
    adaptive.resize((1024, 1024), Image.LANCZOS).save(out / f"{name}-foreground.png", optimize=True)
    radial(512, inner, outer, corner).resize((1024, 1024), Image.BICUBIC).save(out / f"{name}-background.png", optimize=True)
    preview = full.convert("RGB").resize((256, 256), Image.LANCZOS)
    preview.save(ROOT.parent.parent / f"console-assets/marketer-icon-{name}.png", optimize=True)


if __name__ == "__main__":
    regular = Image.open(ROOT / "assets/marketer-icon.png").convert("RGB").resize((256, 256), Image.LANCZOS)
    regular.save(ROOT.parent.parent / "console-assets/marketer-icon-default.png", optimize=True)
    for theme in THEMES:
        build(theme)
        print("built", theme)
