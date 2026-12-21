"""Pure helpers of the catalogue-5200 device check (android_catalogue_5200.py): what adb and the server's call record say,
turned into numbers, and the verdicts. No adb, no network: catalogue_device_metrics_test.py runs them on recorded text.

Threshold philosophy (the owner's brief, 21 December 2026): correctness is asserted (a second open is a delta, never a
full download; live changes reach the open app without a full reload; no ANR, crash or out-of-memory kill), and timings
and memory are reported as numbers. Memory fails only when it grows without bound across repeated opens (see
memory_growth), never on a fixed budget: an emulator's numbers are not a phone's.
"""
import re
import statistics

ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")

# Memory that grows like this across the repeated opens is unbounded, not noise: every open higher than the one before,
# and the last at least 30 % and 40 MB above the first. A cold open starts a fresh process that reads the same saved
# copy, and a warm open returns to the same process, so a steady rise at every step is a leak or a copy that grows per
# open; a single jump (the first images decoded) or a plateau is not.
GROWTH_RATIO = 0.30
GROWTH_KB = 40 * 1024


def parse_meminfo(text):
    """`dumpsys meminfo <pkg>`: the App Summary (KB) plus the heaps' allocated sizes. Missing figures are None."""
    out = {"total_pss_kb": None, "total_rss_kb": None, "java_heap_kb": None, "native_heap_kb": None, "code_kb": None,
           "graphics_kb": None, "stack_kb": None, "private_other_kb": None, "system_kb": None,
           "native_heap_alloc_kb": None, "dalvik_heap_alloc_kb": None, "pid": None}
    pid = re.search(r"MEMINFO in pid (\d+)", text)
    if pid:
        out["pid"] = int(pid.group(1))
    summary = {"Java Heap": "java_heap_kb", "Native Heap": "native_heap_kb", "Code": "code_kb", "Graphics": "graphics_kb",
               "Stack": "stack_kb", "Private Other": "private_other_kb", "System": "system_kb"}
    in_summary = False
    for line in text.splitlines():
        if "App Summary" in line:
            in_summary = True
            continue
        if in_summary:
            m = re.match(r"\s*(Java Heap|Native Heap|Code|Graphics|Stack|Private Other|System):\s+(\d+)", line)
            if m:
                out[summary[m.group(1)]] = int(m.group(2))
        else:
            # The table's heap rows end with Heap Size, Heap Alloc and Heap Free.
            m = re.match(r"\s*(Native Heap|Dalvik Heap)\s+((?:\d+\s+)+\d+)\s*$", line)
            if m:
                numbers = [int(n) for n in m.group(2).split()]
                if len(numbers) >= 3:
                    out["native_heap_alloc_kb" if m.group(1) == "Native Heap" else "dalvik_heap_alloc_kb"] = numbers[-2]
    m = re.search(r"TOTAL PSS:\s+(\d+)", text)
    if m:
        out["total_pss_kb"] = int(m.group(1))
    else:
        m = re.search(r"^\s*TOTAL\s+(\d+)", text, re.M)
        if m:
            out["total_pss_kb"] = int(m.group(1))
    m = re.search(r"TOTAL RSS:\s+(\d+)", text)
    if m:
        out["total_rss_kb"] = int(m.group(1))
    return out


def percentile(values, p):
    """Nearest-rank percentile (p in 0..100) of a list; None when empty."""
    data = sorted(values)
    if not data:
        return None
    rank = max(1, -(-len(data) * p // 100))
    return data[min(len(data), int(rank)) - 1]


def parse_gfxinfo(text):
    """`dumpsys gfxinfo <pkg> framestats`: Android's own summary since the last reset (janky frames and percentiles), and
    the frames of the PROFILEDATA table (the last ~120 frames) measured as FrameCompleted − IntendedVsync."""
    out = {"total_frames": None, "janky_frames": None, "janky_pct": None, "p50_ms": None, "p90_ms": None, "p95_ms": None,
           "p99_ms": None, "slow_ui_thread": None, "frame_deadline_missed": None, "profile": None}
    m = re.search(r"Total frames rendered:\s*(\d+)", text)
    if m:
        out["total_frames"] = int(m.group(1))
    m = re.search(r"Janky frames:\s*(\d+)\s*\(([\d.]+)%\)", text)
    if m:
        out["janky_frames"], out["janky_pct"] = int(m.group(1)), float(m.group(2))
    for p in (50, 90, 95, 99):
        m = re.search(r"^\s*%dth percentile:\s*(\d+)ms" % p, text, re.M)
        if m:
            out["p%d_ms" % p] = int(m.group(1))
    m = re.search(r"Number Slow UI thread:\s*(\d+)", text)
    if m:
        out["slow_ui_thread"] = int(m.group(1))
    m = re.search(r"Number Frame deadline missed:\s*(\d+)", text)
    if m:
        out["frame_deadline_missed"] = int(m.group(1))
    frames = []
    for block in re.findall(r"---PROFILEDATA---\s*\n(.*?)---PROFILEDATA---", text, re.S):
        lines = [l.strip() for l in block.strip().splitlines() if l.strip()]
        if not lines or not lines[0].startswith("Flags"):
            continue
        header = [h.strip() for h in lines[0].split(",")]
        try:
            flags, start, end = header.index("Flags"), header.index("IntendedVsync"), header.index("FrameCompleted")
        except ValueError:
            continue
        for line in lines[1:]:
            cells = [c.strip() for c in line.split(",")]
            if len(cells) <= max(flags, start, end):
                continue
            try:
                if int(cells[flags]) != 0:
                    continue  # a frame Android itself marks unusual (first draw, a window resize): not a scroll frame
                begun, done = int(cells[start]), int(cells[end])
            except ValueError:
                continue
            if done > begun > 0:
                frames.append((done - begun) / 1e6)
    if frames:
        out["profile"] = {"frames": len(frames), "p50_ms": round(percentile(frames, 50), 1), "p90_ms": round(percentile(frames, 90), 1),
                          "p99_ms": round(percentile(frames, 99), 1), "max_ms": round(max(frames), 1),
                          "over_16ms": sum(1 for f in frames if f > 16.7), "over_700ms": sum(1 for f in frames if f > 700)}
    return out


def parse_am_start(text):
    """`am start -W`: the launch state and Android's own launch times (ms)."""
    def number(name):
        m = re.search(r"^%s:\s*(\d+)" % name, text, re.M)
        return int(m.group(1)) if m else None
    state = re.search(r"^LaunchState:\s*(\w+)", text, re.M)
    return {"status": (re.search(r"^Status:\s*(\w+)", text, re.M) or [None, None])[1], "launch_state": state.group(1) if state else None,
            "total_ms": number("TotalTime"), "wait_ms": number("WaitTime")}


def scan_logcat(text, pkg):
    """ANRs, crashes and out-of-memory kills of `pkg` in `adb logcat -b all -v threadtime` text. A force-stop is neither."""
    found = {"anr": [], "crash": [], "oom": []}
    pids = set()
    for line in text.splitlines():
        for pattern in (r"Start proc (\d+):" + re.escape(pkg) + r"\b", r"Process: " + re.escape(pkg) + r", PID: (\d+)",
                        r"am_proc_start: \[\d+,(\d+),\d+," + re.escape(pkg) + r"\b"):
            m = re.search(pattern, line)
            if m:
                pids.add(m.group(1))
    for line in text.splitlines():
        lower = line.lower()
        own = pkg in line
        pid = re.match(r"\s*\S+\s+\S+\s+(\d+)\s+\d+\s+[VDIWEF]\s", line)
        mine = own or (pid is not None and pid.group(1) in pids)
        if own and (("anr in " + pkg) in lower or re.search(r"\bam_anr\b", line) or "not responding" in lower or "isn't responding" in lower):
            found["anr"].append(line.strip()[:300])
        elif own and ("AndroidRuntime" in line and ("Process: " + pkg) in line or re.search(r"\bam_crash\b", line)):
            found["crash"].append(line.strip()[:300])
        elif mine and "OutOfMemoryError" in line:
            found["oom"].append(line.strip()[:300])
        elif own and "kill" in lower and ("lowmemorykiller" in lower or "lmkd" in lower or (re.search(r"\bam_kill\b", line) and "lmk" in lower)):
            found["oom"].append(line.strip()[:300])
    return found


def summarize(values):
    """n, median, min and max of the numbers given (None values left out)."""
    data = [v for v in values if v is not None]
    if not data:
        return {"n": 0, "median": None, "min": None, "max": None}
    return {"n": len(data), "median": round(statistics.median(data), 1), "min": min(data), "max": max(data)}


def memory_growth(series_kb, ratio=GROWTH_RATIO, floor_kb=GROWTH_KB):
    """Whether TOTAL PSS grows without bound across repeated opens (GROWTH_RATIO and GROWTH_KB, see above)."""
    data = [v for v in series_kb if v is not None]
    if len(data) < 3:
        return {"n": len(data), "first_kb": data[0] if data else None, "last_kb": data[-1] if data else None,
                "max_kb": max(data) if data else None, "growth_kb": None, "growth_pct": None, "monotonic": False, "unbounded": False}
    growth = data[-1] - data[0]
    monotonic = all(b > a for a, b in zip(data, data[1:]))
    return {"n": len(data), "first_kb": data[0], "last_kb": data[-1], "max_kb": max(data), "growth_kb": growth,
            "growth_pct": round(100.0 * growth / data[0], 1) if data[0] else None, "monotonic": monotonic,
            "unbounded": monotonic and growth >= floor_kb and growth >= ratio * data[0]}


def classify_calls(rows):
    """The server's record (naturecare_private.acceptance_catalogue_calls rows, as dicts) of one window: a full download
    is any complete answer (a cursor-less first page, or the old full read); a delta is any sync answer that is not."""
    syncs = [r for r in rows if r.get("rpc") in ("catalogue_sync", "supervisor_catalogue_sync")]
    legacy = [r for r in rows if r.get("rpc") in ("commerce_catalog", "supervisor_storefront_catalog")]
    complete = [r for r in syncs if r.get("complete")]
    delta = [r for r in syncs if not r.get("complete")]
    def total(key, among):
        return sum(int(r.get(key) or 0) for r in among)
    at = [r.get("at_ms") for r in rows if r.get("at_ms") is not None]
    return {"calls": len(rows), "sync_calls": len(syncs), "complete_calls": len(complete), "delta_calls": len(delta),
            "legacy_full_reads": len(legacy), "full_download": bool(complete or legacy), "bytes": total("bytes", rows),
            "delta_bytes": total("bytes", delta), "cards": total("cards", syncs), "complete_cards": total("cards", complete),
            "delta_cards": total("cards", delta), "patch_rows": total("patch_rows", syncs), "removed": total("removed", syncs),
            "wait_answers": sum(1 for r in syncs if r.get("mode") == "wait"), "server_full_docs": total("full_docs", syncs),
            "server_ms": round(sum(float(r.get("ms") or 0) for r in rows), 1),
            "page_kinds": sorted({r.get("page_kind") for r in syncs if r.get("page_kind")}),
            "first_at_ms": min(at) if at else None, "last_at_ms": max(at) if at else None}


def numbers_in(texts):
    """Every whole number written in the texts (Arabic or Latin digits, thousands separators allowed)."""
    found = []
    for text in texts:
        for token in re.findall(r"[0-9٠-٩۰-۹][0-9٠-٩۰-۹,٬\u066c]*", text or ""):
            digits = re.sub(r"[^0-9]", "", token.translate(ARABIC_DIGITS))
            if digits:
                found.append(int(digits))
    return found


def products_count(texts):
    """The catalogue list's result count («4612 منتج»), or None."""
    for text in texts:
        m = re.fullmatch(r"\s*([0-9٠-٩,٬]+)\s+منتج\s*", (text or "").translate(ARABIC_DIGITS))
        if m:
            return int(re.sub(r"[^0-9]", "", m.group(1)))
    return None


def verdicts(report):
    """The assertions of a report, as (name, ok, detail). Missing sections are not judged (their part did not run)."""
    out = []
    opens = report.get("opens")
    if opens:
        first = opens.get("first") or {}
        server = first.get("server") or {}
        out.append(("first open downloads the complete catalogue", bool(server.get("complete_calls")),
                    "complete answers %s, cards %s" % (server.get("complete_calls"), server.get("complete_cards"))))
        out.append(("first open makes the catalogue usable", first.get("usable_ms") is not None,
                    "usable after %s ms, %s products listed" % (first.get("usable_ms"), first.get("listed"))))
        second = opens.get("second") or {}
        s = second.get("server") or {}
        out.append(("second open is a delta, never a full download", s.get("sync_calls", 0) >= 1 and not s.get("full_download"),
                    "sync calls %s, complete %s, old full reads %s, bytes %s" % (s.get("sync_calls"), s.get("complete_calls"),
                                                                                  s.get("legacy_full_reads"), s.get("bytes"))))
        for kind in ("cold", "warm"):
            runs = opens.get(kind) or []
            full = [i + 1 for i, r in enumerate(runs) if (r.get("server") or {}).get("full_download")]
            out.append(("%s opens never download the full catalogue" % kind, not full, "full downloads at opens %s" % full if full else "%d opens" % len(runs)))
            growth = memory_growth([(r.get("memory") or {}).get("total_pss_kb") for r in runs])
            out.append(("memory does not grow without bound across %s opens" % kind, not growth["unbounded"],
                        "TOTAL PSS %s → %s KB (%s %%)" % (growth["first_kb"], growth["last_kb"], growth["growth_pct"])))
            restarted = [i + 1 for i, r in enumerate(runs) if kind == "warm" and r.get("process_restarted")]
            if kind == "warm":
                out.append(("warm opens keep the same process (no crash or kill in between)", not restarted,
                            "restarted at %s" % restarted if restarted else "same process"))
    live = report.get("live")
    if live:
        s = live.get("server") or {}
        out.append(("the live change arrives as a delta after the sync trigger", s.get("delta_calls", 0) >= 1 and not s.get("full_download"),
                    "delta calls %s, complete %s, old full reads %s, patch rows %s, removed %s, cards %s" % (
                        s.get("delta_calls"), s.get("complete_calls"), s.get("legacy_full_reads"), s.get("patch_rows"), s.get("removed"), s.get("cards"))))
        for key, name in (("hidden", "the hidden product leaves the list"), ("price", "the new price shows on the card"),
                          ("availability", "the options that ran out show as out of stock")):
            seen = live.get(key) or {}
            out.append((name, bool(seen.get("ok")), seen.get("detail", "")))
    health = report.get("health")
    if health is not None:
        for key, name in (("anr", "no ANR («isn't responding»)"), ("crash", "no crash"), ("oom", "no out-of-memory kill")):
            lines = health.get(key) or []
            out.append((name, not lines, "; ".join(lines[:3]) if lines else "none"))
        dialogs = health.get("anr_dialogs") or 0
        out.append(("no ANR dialog on screen", dialogs == 0, "%d dialogs" % dialogs))
    return out


def markdown(report):
    """The step summary: what was measured, as numbers, and each verdict."""
    lines = ["## Catalogue at 5,200 products on Android (%s)" % report.get("part", "catalogue-5200"), ""]
    seed = report.get("seed") or {}
    if seed:
        lines.append("Seed: %s products, %s cards, %s images (URLs), %s offers. Device: %s." % (
            seed.get("products"), seed.get("cards"), seed.get("media"), seed.get("offers"), report.get("device", "")))
        lines.append("")
    opens = report.get("opens")
    if opens:
        lines += ["| Open | Launch (am start, ms) | Usable (ms) | Sync calls | Complete | Bytes | TOTAL PSS (MB) | Java heap (MB) | Native heap (MB) |",
                  "|---|---|---|---|---|---|---|---|---|"]
        def row(name, r):
            s, m = r.get("server") or {}, r.get("memory") or {}
            mb = lambda kb: "" if kb is None else "%.1f" % (kb / 1024.0)
            lines.append("| %s | %s | %s | %s | %s | %s | %s | %s | %s |" % (
                name, (r.get("launch") or {}).get("total_ms", ""), r.get("usable_ms", ""), s.get("sync_calls", ""), s.get("complete_calls", ""),
                s.get("bytes", ""), mb(m.get("total_pss_kb")), mb(m.get("java_heap_kb")), mb(m.get("native_heap_kb"))))
        if opens.get("first"):
            row("first (sign-in, full download)", opens["first"])
        if opens.get("second"):
            row("second (cold, saved copy)", opens["second"])
        for kind in ("cold", "warm"):
            for i, r in enumerate(opens.get(kind) or []):
                row("%s %d" % (kind, i + 1), r)
        for kind in ("cold", "warm"):
            stats = (opens.get("summary") or {}).get(kind) or {}
            if stats:
                lines.append("")
                lines.append("%s opens: usable median %s ms, max %s ms; launch median %s ms, max %s ms; TOTAL PSS median %s KB, max %s KB." % (
                    kind.capitalize(), stats.get("usable", {}).get("median"), stats.get("usable", {}).get("max"),
                    stats.get("launch", {}).get("median"), stats.get("launch", {}).get("max"),
                    stats.get("pss", {}).get("median"), stats.get("pss", {}).get("max")))
        lines.append("")
    jank = report.get("jank")
    if jank:
        g = jank.get("gfxinfo") or {}
        p = g.get("profile") or {}
        lines.append("Scrolling the full list for %s s (%s swipes): %s frames, janky %s (%s %%), p50 %s ms, p90 %s ms, p99 %s ms; "
                     "framestats window: %s frames, p99 %s ms, max %s ms, over 700 ms: %s." % (
                         jank.get("seconds"), jank.get("swipes"), g.get("total_frames"), g.get("janky_frames"), g.get("janky_pct"),
                         g.get("p50_ms"), g.get("p90_ms"), g.get("p99_ms"), p.get("frames"), p.get("p99_ms"), p.get("max_ms"), p.get("over_700ms")))
        lines.append("")
    live = report.get("live")
    if live:
        s = live.get("server") or {}
        lines.append("Live change (hide, price, availability) after returning from %s s in the background: %s delta calls, %s bytes, "
                     "%s patch rows, %s removed, %s cards; complete answers %s; visible after %s ms." % (
                         live.get("away_s"), s.get("delta_calls"), s.get("bytes"), s.get("patch_rows"), s.get("removed"), s.get("cards"),
                         s.get("complete_calls"), live.get("visible_ms")))
        lines.append("")
    lines += ["| Check | Result | Detail |", "|---|---|---|"]
    for name, ok, detail in verdicts(report):
        lines.append("| %s | %s | %s |" % (name, "✅" if ok else "❌", str(detail).replace("|", "/")))
    lines += ["", "Timings and memory are measured on a CI emulator (software rendering), so they are reported, not judged; "
              "only the correctness checks above and unbounded memory growth fail the part."]
    return "\n".join(lines) + "\n"
