#!/usr/bin/env python3
"""Product images for the catalogue-5200 checks, served from the runner (synthetic, made at start, never stored).

  python3 tests/acceptance/catalogue_media_server.py <port> [<log file>]

The seed (catalogue_5200_seed.sql) points every product image at /catalogue-media/<name>.webp and its thumbnail at
/catalogue-media/<name>-480.webp on this server: the Android emulator reaches it at 10.0.2.2, the browser at 127.0.0.1.
Each name maps to one of a few generated PNG pictures (1080 px, or 480 px for a thumbnail), so the app decodes real
bitmaps of the right size while it scrolls and the memory it reports includes them. Image decoders read the PNG
signature, not the file name. Each request is logged (path and status) for the report.
"""
import hashlib
import struct
import sys
import threading
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

COLOURS = [(46, 125, 50), (129, 199, 132), (255, 202, 40), (141, 110, 99), (38, 166, 154), (239, 108, 0), (121, 85, 72), (102, 187, 106)]


def png(size, colour):
    """A size×size RGB PNG: a vertical gradient of `colour` with a lighter band (compresses well, decodes as a full bitmap)."""
    r, g, b = colour
    rows = []
    for y in range(size):
        shade = 0.65 + 0.35 * y / max(1, size - 1)
        band = 1.0 if (y // max(1, size // 8)) % 2 else 0.9
        pixel = bytes((min(255, int(r * shade * band)), min(255, int(g * shade * band)), min(255, int(b * shade * band))))
        rows.append(b"\x00" + pixel * size)
    raw = b"".join(rows)

    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


def pictures():
    return {"full": [png(1080, c) for c in COLOURS], "thumb": [png(480, c) for c in COLOURS]}


def pick(path, made):
    """The picture for a request path: thumbnails end in -480; the same name always gets the same picture."""
    name = path.rsplit("/", 1)[-1].split("?", 1)[0]
    kind = "thumb" if name.endswith("-480.webp") or name.endswith("-480.png") else "full"
    index = int(hashlib.sha256(name.encode()).hexdigest(), 16) % len(made[kind])
    return made[kind][index]


def serve(port, log_path=None):
    made = pictures()
    lock = threading.Lock()
    log = open(log_path, "a", buffering=1) if log_path else None

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802 (http.server's name)
            ok = self.path.startswith("/catalogue-media/")
            body = pick(self.path, made) if ok else b"not found"
            self.send_response(200 if ok else 404)
            self.send_header("content-type", "image/png" if ok else "text/plain")
            self.send_header("content-length", str(len(body)))
            self.send_header("cache-control", "public, max-age=86400")
            self.send_header("access-control-allow-origin", "*")
            self.end_headers()
            self.wfile.write(body)
            if log:
                with lock:
                    log.write("%d %s\n" % (200 if ok else 404, self.path))

        def log_message(self, *args):
            pass

    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()


if __name__ == "__main__":
    serve(int(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else None)
