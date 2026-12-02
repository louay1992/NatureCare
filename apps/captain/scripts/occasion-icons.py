"""Occasion launcher icons for the captain app, drawn from the captain icon.

The launcher icon is part of the signed APK, so occasion icons ship inside the app and the console only chooses
which one is shown (docs/app-branding.ar.md). The captain icon is a full painting, so each occasion keeps it whole
inside a gold ring on the occasion's colours, with the same ornaments as the marketer app hung over the ring.
Run from apps/captain:  python3 scripts/occasion-icons.py
Inputs:  assets/captain-512.png and the shared drawing helpers in ../marketer/scripts/occasion-icons.py.
Outputs: assets/icons/<name>.png (1024 legacy icon), <name>-foreground.png and <name>-background.png (adaptive),
         and ../../console-assets/captain-icon-<name>.png (256 px previews for the console, plus -default).
"""
import importlib.util
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("marketer_icons", ROOT.parent / "marketer/scripts/occasion-icons.py")
shared = importlib.util.module_from_spec(spec)
spec.loader.exec_module(shared)
SS, THEMES, radial, ornaments, gold_fill = shared.SS, shared.THEMES, shared.radial, shared.ornaments, shared.gold_fill


def medallion():
    """The captain painting cut to a circle with a gold ring and a soft shadow, on a transparent canvas."""
    d = int(SS * 0.62)
    ring = int(SS * 0.026)
    art = Image.open(ROOT / "assets/captain-512.png").convert("RGBA").resize((d, d), Image.LANCZOS)
    mask = Image.new("L", (d, d), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, d - 1, d - 1], fill=255)
    art.putalpha(mask)
    out = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    x = (SS - d) // 2
    shadow = Image.new("L", (SS, SS), 0)
    ImageDraw.Draw(shadow).ellipse([x - ring, x - ring + 36, x + d + ring, x + d + ring + 36], fill=120)
    out.paste((0, 0, 0, 255), (0, 0), shadow.filter(ImageFilter.GaussianBlur(30)))
    band = Image.new("L", (SS, SS), 0)
    ImageDraw.Draw(band).ellipse([x - ring, x - ring, x + d + ring, x + d + ring], fill=255)
    out.alpha_composite(gold_fill(band))
    out.alpha_composite(art, (x, x))
    return out


def build(name):
    inner, outer, corner = THEMES[name]
    # The ornaments sit over the ring's edge, as if hung on it, so they stay visible next to the full painting.
    fg = medallion()
    fg.alpha_composite(ornaments(name))
    bg = radial(512, inner, outer, corner).resize((SS, SS), Image.BICUBIC)
    out = ROOT / "assets/icons"
    out.mkdir(exist_ok=True)
    full = bg.convert("RGBA")
    full.alpha_composite(fg)
    full.convert("RGB").resize((1024, 1024), Image.LANCZOS).save(out / f"{name}.png", optimize=True)
    # Adaptive: the artwork at 62% of the 108 dp canvas keeps the medallion and the ornaments inside the safe zone.
    adaptive = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    small = fg.resize((int(SS * 0.62), int(SS * 0.62)), Image.LANCZOS)
    adaptive.alpha_composite(small, ((SS - small.width) // 2, (SS - small.height) // 2))
    adaptive.resize((1024, 1024), Image.LANCZOS).save(out / f"{name}-foreground.png", optimize=True)
    radial(512, inner, outer, corner).resize((1024, 1024), Image.BICUBIC).save(out / f"{name}-background.png", optimize=True)
    full.convert("RGB").resize((256, 256), Image.LANCZOS).save(ROOT.parent.parent / f"console-assets/captain-icon-{name}.png", optimize=True)


if __name__ == "__main__":
    regular = Image.open(ROOT / "assets/captain-512.png").convert("RGB").resize((256, 256), Image.LANCZOS)
    regular.save(ROOT.parent.parent / "console-assets/captain-icon-default.png", optimize=True)
    for theme in THEMES:
        build(theme)
        print("built", theme)
