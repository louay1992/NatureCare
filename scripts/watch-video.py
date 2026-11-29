#!/usr/bin/env python3
"""Let a coding agent "watch" a reference video (Facebook reel, Instagram, YouTube, TikTok, ...).

An agent cannot play video, and Facebook answers plain page fetches with an error page. This script downloads the
public video with yt-dlp, then lays evenly spaced frames out on contact sheets the agent can read as images, and
saves the title, caption and author next to them.

    pip install yt-dlp            # once; ffmpeg must be installed too
    python3 scripts/watch-video.py https://www.facebook.com/share/r/XXXX/ --out /tmp/refs
    python3 scripts/watch-video.py URL --from 3 --to 6 --frames 24      # a closer look at one motion

Outputs (never commit them: the videos belong to their authors and are downloaded for review only):
    <out>/<id>/video.mp4, meta.json, sheet-01.jpg, sheet-02.jpg, ...
Private videos need the owner's own browser cookies (yt-dlp --cookies); this script does not handle logins.
"""
import argparse
import json
import math
import pathlib
import subprocess
import sys


def run(*cmd):
    # stdin is closed so ffmpeg never swallows the input of a calling shell loop.
    return subprocess.run(cmd, check=True, capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("url")
    p.add_argument("--out", default="video-review", help="directory for the results")
    p.add_argument("--frames", type=int, default=18, help="frames to sample over the chosen span")
    p.add_argument("--cols", type=int, default=6, help="frames per row on a sheet")
    p.add_argument("--rows", type=int, default=3, help="rows per sheet")
    p.add_argument("--width", type=int, default=320, help="width of one frame on the sheet, in pixels")
    p.add_argument("--from", dest="start", type=float, default=0.0, help="start of the span, in seconds")
    p.add_argument("--to", dest="end", type=float, default=None, help="end of the span, in seconds")
    a = p.parse_args()

    try:
        import yt_dlp
    except ImportError:
        sys.exit("yt-dlp is missing: pip install yt-dlp")

    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    options = {"outtmpl": str(out / "%(id)s" / "video.%(ext)s"), "noplaylist": True, "quiet": True, "no_warnings": True,
               "format": "mp4/best", "overwrites": False}
    with yt_dlp.YoutubeDL(options) as ydl:
        info = ydl.extract_info(a.url, download=True)
        video = pathlib.Path(ydl.prepare_filename(info))
    folder = video.parent
    duration = float(info.get("duration") or run("ffprobe", "-v", "error", "-show_entries", "format=duration",
                                                 "-of", "csv=p=0", str(video)).strip())
    meta = {k: info.get(k) for k in ("id", "title", "description", "uploader", "webpage_url", "width", "height")}
    meta["duration"] = duration
    (folder / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    end = min(a.end if a.end is not None else duration, duration)
    span = max(0.1, end - a.start)
    tag = "" if a.start == 0 and a.end is None else f"-{a.start:g}-{end:g}s"
    for old in folder.glob(f"sheet{tag}-*.jpg"):
        old.unlink()
    per_sheet = a.cols * a.rows
    sheets = math.ceil(a.frames / per_sheet)
    # One frame every span/frames seconds; drawtext is avoided so the script works with a minimal ffmpeg.
    run("ffmpeg", "-v", "error", "-y", "-ss", f"{a.start}", "-t", f"{span}", "-i", str(video),
        "-vf", f"fps={a.frames}/{span},scale={a.width}:-2,tile={a.cols}x{a.rows}",
        "-frames:v", str(sheets), "-q:v", "3", str(folder / f"sheet{tag}-%02d.jpg"))
    print(json.dumps({**meta, "folder": str(folder), "sheets": sorted(str(s) for s in folder.glob(f"sheet{tag}-*.jpg")),
                      "seconds_per_frame": round(span / a.frames, 2)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
