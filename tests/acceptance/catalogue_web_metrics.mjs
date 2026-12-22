// Pure helpers of the web check of the catalogue at 5,200 products (web_catalogue_5200.mjs): the server's call record,
// the browser's numbers and the verdicts. No browser, no database: catalogue_web_metrics.test.mjs runs them on samples.
// The same threshold philosophy as the Android part (catalogue_device_metrics.py): correctness fails (a second open is a
// delta, never a full download; the live change arrives without a full reload; the page never crashes or freezes),
// timings and memory are reported as numbers, and memory fails only when it grows without bound across repeated opens.

/** JS heap that grows like this across repeated opens is unbounded: every open above the one before, and the last at
 *  least 30 % and 10 MB above the first. A cold open starts a fresh page from the same saved copy, and a reload runs the
 *  same code again; a steady rise at every step is a leak or a copy that grows per open, a single jump is not. */
export const GROWTH = { ratio: 0.3, floorBytes: 10 * 1024 * 1024 };
/** A single main-thread task this long is a freeze, not jank: the page answers nothing for ten seconds. */
export const FREEZE_MS = 10_000;
/** The app's foreground safety sync: 15 minutes with 20 % jitter (workspaceSync.ts SYNC_INTERVAL), never before 12. */
export const EARLIEST_SAFETY_SYNC_S = 12 * 60;

const ARABIC = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9" };
const latin = (text) => String(text ?? "").replace(/[٠-٩]/g, (d) => ARABIC[d]);

export function summarize(values) {
  const data = values.filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
  if (!data.length) return { n: 0, median: null, min: null, max: null };
  const mid = data.length >> 1;
  const median = data.length % 2 ? data[mid] : (data[mid - 1] + data[mid]) / 2;
  return { n: data.length, median: Math.round(median * 10) / 10, min: data[0], max: data.at(-1) };
}

export function memoryGrowth(series, { ratio, floorBytes } = GROWTH) {
  const data = series.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (data.length < 3) return { n: data.length, first: data[0] ?? null, last: data.at(-1) ?? null, growth: null, growthPct: null, monotonic: false, unbounded: false };
  const growth = data.at(-1) - data[0];
  const monotonic = data.every((v, i) => i === 0 || v > data[i - 1]);
  return { n: data.length, first: data[0], last: data.at(-1), max: Math.max(...data), growth, growthPct: data[0] ? Math.round((1000 * growth) / data[0]) / 10 : null,
    monotonic, unbounded: monotonic && growth >= floorBytes && growth >= ratio * data[0] };
}

/** Rows of naturecare_private.acceptance_catalogue_calls for one window (see catalogue_device_metrics.classify_calls). */
export function classifyCalls(rows) {
  const syncs = rows.filter((r) => r.rpc === "catalogue_sync" || r.rpc === "supervisor_catalogue_sync");
  const legacy = rows.filter((r) => r.rpc === "commerce_catalog" || r.rpc === "supervisor_storefront_catalog");
  const complete = syncs.filter((r) => r.complete);
  const delta = syncs.filter((r) => !r.complete);
  const total = (key, among) => among.reduce((sum, r) => sum + Number(r[key] ?? 0), 0);
  const at = rows.map((r) => Number(r.at_ms)).filter(Number.isFinite);
  return { calls: rows.length, sync_calls: syncs.length, complete_calls: complete.length, delta_calls: delta.length, legacy_full_reads: legacy.length,
    full_download: complete.length > 0 || legacy.length > 0, bytes: total("bytes", rows), delta_bytes: total("bytes", delta), cards: total("cards", syncs),
    complete_cards: total("cards", complete), delta_cards: total("cards", delta), patch_rows: total("patch_rows", syncs), removed: total("removed", syncs),
    wait_answers: syncs.filter((r) => r.mode === "wait").length, server_full_docs: total("full_docs", syncs),
    server_ms: Math.round(rows.reduce((sum, r) => sum + Number(r.ms ?? 0), 0) * 10) / 10,
    first_at_ms: at.length ? Math.min(...at) : null, last_at_ms: at.length ? Math.max(...at) : null };
}

/** Whether a window's answers ended a sync run: a cursor, a wide event's wait, or the old full read. */
export function syncEnded(rows) {
  return rows.some((r) => r.has_cursor || r.mode === "wait" || r.rpc === "commerce_catalog" || r.rpc === "supervisor_storefront_catalog");
}

/** Long tasks ([start, duration] in ms, from PerformanceObserver) over 200 ms, and the longest. */
export function longTaskSummary(entries) {
  const over = entries.filter(([, duration]) => duration > 200).map(([, duration]) => duration);
  const all = entries.map(([, duration]) => duration);
  return { tasks: entries.length, over_200ms: over.length, over_200ms_total_ms: over.reduce((a, b) => a + b, 0), longest_ms: all.length ? Math.max(...all) : 0 };
}

export function numbersIn(texts) {
  const found = [];
  for (const text of texts) {
    for (const token of latin(text).match(/[0-9][0-9,٬]*/g) ?? []) {
      const digits = token.replace(/[^0-9]/g, "");
      if (digits) found.push(Number(digits));
    }
  }
  return found;
}

export function productsCount(texts) {
  for (const text of texts) {
    const m = /^\s*([0-9,٬]+)\s+منتج\s*$/.exec(latin(text));
    if (m) return Number(m[1].replace(/[^0-9]/g, ""));
  }
  return null;
}

export function verdicts(report) {
  const out = [];
  const opens = report.opens;
  if (opens) {
    const first = opens.first ?? {};
    out.push(["first open downloads the complete catalogue", (first.server?.complete_calls ?? 0) > 0, `complete answers ${first.server?.complete_calls}, cards ${first.server?.complete_cards}`]);
    out.push(["first open makes the catalogue usable", first.usable_ms != null, `usable after ${first.usable_ms} ms, ${first.listed} products listed`]);
    const s = opens.second?.server ?? {};
    out.push(["second open is a delta, never a full download", (s.sync_calls ?? 0) >= 1 && !s.full_download,
      `sync calls ${s.sync_calls}, complete ${s.complete_calls}, old full reads ${s.legacy_full_reads}, bytes ${s.bytes}`]);
    const later = [["second", opens.second ?? {}], ...["cold", "warm"].flatMap((kind) => (opens[kind] ?? []).map((r, i) => [`${kind} ${i + 1}`, r]))];
    const blank = later.filter(([, r]) => r.usable_ms == null).map(([name]) => name);
    out.push(["every later open makes the catalogue usable", !blank.length, blank.length ? `never usable: ${blank.join(", ")}` : `${later.length} opens`]);
    for (const kind of ["cold", "warm"]) {
      const runs = opens[kind] ?? [];
      const full = runs.flatMap((r, i) => (r.server?.full_download ? [i + 1] : []));
      out.push([`${kind} opens never download the full catalogue`, !full.length, full.length ? `full downloads at opens ${full}` : `${runs.length} opens`]);
      const growth = memoryGrowth(runs.map((r) => r.heap?.used_after_gc));
      out.push([`JS heap does not grow without bound across ${kind} opens`, !growth.unbounded, `${growth.first} → ${growth.last} bytes (${growth.growthPct} %)`]);
    }
  }
  const live = report.live;
  if (live) {
    const s = live.server ?? {};
    out.push(["the live change arrives as a delta after the sync trigger", (s.delta_calls ?? 0) >= 1 && !s.full_download,
      `delta calls ${s.delta_calls}, complete ${s.complete_calls}, old full reads ${s.legacy_full_reads}, patch rows ${s.patch_rows}, removed ${s.removed}, cards ${s.cards}`]);
    for (const [key, name] of [["hidden", "the hidden product leaves the list"], ["price", "the new price shows on the card"], ["availability", "the options that ran out show as out of stock"]]) {
      out.push([name, Boolean(live[key]?.ok), live[key]?.detail ?? ""]);
    }
    // The three changes land during a wide event (the owner's brief): a store-wide offer started in the same transaction.
    // A live run that did not start it is not a pass.
    out.push(["the store-wide offer started with the changes shows on an untouched card", Boolean(live.wide?.ok),
      live.wide ? live.wide.detail ?? "" : "not measured: the live run started no store-wide offer"]);
    const killed = live.killed;
    if (killed) {
      const k = killed.server ?? {};
      out.push(["the reopen after a kill is a delta, never a full download", (k.sync_calls ?? 0) >= 1 && !k.full_download,
        `${killed.method}; sync calls ${k.sync_calls}, complete ${k.complete_calls}, old full reads ${k.legacy_full_reads}, cards ${k.cards}, patch rows ${k.patch_rows}`]);
      for (const [key, name] of [["hidden", "after the reopen the product published again is listed"], ["price", "after the reopen the restored price shows"],
        ["availability", "after the reopen the options back in stock show as available"], ["wide", "after the reopen the store-wide offer that ended is gone from the card"]])
        out.push([name, Boolean(killed[key]?.ok), killed[key]?.detail ?? "not measured"]);
    }
  }
  const idle = report.idle;
  if (idle) {
    const s = idle.server ?? {};
    const seconds = idle.seconds ?? 0;
    out.push([`no catalogue call while idle in the foreground (${Math.round(seconds / 60)} min, under the ${EARLIEST_SAFETY_SYNC_S / 60}-minute earliest safety check)`,
      Boolean(idle.foreground) && (s.calls ?? 0) === 0 && seconds < EARLIEST_SAFETY_SYNC_S,
      `${s.calls} catalogue calls (${s.sync_calls} sync, ${s.legacy_full_reads} old full reads) in ${seconds} s; visible throughout: ${idle.foreground}`]);
  }
  const health = report.health;
  if (health) {
    out.push(["the page never crashes", !health.crashes, `${health.crashes} crashes`]);
    out.push(["no freeze (no single task of 10 s or more)", (health.longest_task_ms ?? 0) < FREEZE_MS, `longest task ${health.longest_task_ms} ms`]);
  }
  return out;
}

export function markdown(report) {
  const lines = [`## Catalogue at 5,200 products on the web${report.part ? ` — ${report.part}` : ""} (${report.browser ?? "Chromium"})`, ""];
  const profile = report.profile;
  if (profile) {
    const net = profile.network;
    lines.push(`Profile: ${profile.name} — ${profile.cpu > 1 ? `CPU ${profile.cpu}× slower` : "CPU not throttled"}, ${net
      ? `network ${net.latency_ms} ms latency, ${net.down_kbps} kbps down, ${net.up_kbps} kbps up` : "network not throttled"} (Chrome DevTools Protocol).`, "");
  }
  const seed = report.seed ?? {};
  if (seed.products) lines.push(`Seed: ${seed.products} products, ${seed.cards} cards, ${seed.media} images (URLs), ${seed.offers} offers.`, "");
  const mb = (bytes) => (bytes == null ? "" : (bytes / 1048576).toFixed(1));
  const opens = report.opens;
  if (opens) {
    lines.push("| Open | Usable (ms) | Sync calls | Complete | Bytes | JS heap after GC (MB) | Long tasks > 200 ms | Longest task (ms) |", "|---|---|---|---|---|---|---|---|");
    const row = (name, r) => lines.push(`| ${name} | ${r.usable_ms ?? ""} | ${r.server?.sync_calls ?? ""} | ${r.server?.complete_calls ?? ""} | ${r.server?.bytes ?? ""} | ${mb(r.heap?.used_after_gc)} | ${r.long?.over_200ms ?? ""} | ${r.long?.longest_ms ?? ""} |`);
    if (opens.first) row("first (sign-in, full download)", opens.first);
    if (opens.second) row("second (new browser, saved copy)", opens.second);
    for (const kind of ["cold", "warm"]) (opens[kind] ?? []).forEach((r, i) => row(`${kind} ${i + 1}`, r));
    for (const kind of ["cold", "warm"]) {
      const s = opens.summary?.[kind];
      if (s) lines.push("", `${kind[0].toUpperCase() + kind.slice(1)} opens: usable median ${s.usable.median} ms, max ${s.usable.max} ms; JS heap median ${mb(s.heap.median)} MB, max ${mb(s.heap.max)} MB.`);
    }
    lines.push("");
  }
  const live = report.live;
  if (live) {
    const s = live.server ?? {};
    lines.push(`Live change (hide, price, availability, during a store-wide offer) after ${live.away_s} s hidden: ${s.delta_calls} delta calls, ${s.bytes} bytes, ${s.patch_rows} patch rows, ${s.removed} removed, ${s.cards} cards; complete answers ${s.complete_calls}; visible after ${live.visible_ms} ms.`, "");
    if (live.back_to_delta_ms != null || live.hidden_gone_ms != null)
      lines.push(`Time to fresh after the page is shown again: first delta answer ${live.back_to_delta_ms} ms, the hidden product gone from the open search ${live.hidden_gone_ms} ms, all three changes confirmed ${live.visible_ms} ms.`, "");
    const killed = live.killed;
    if (killed) {
      const k = killed.server ?? {};
      lines.push(`Reopen after a kill (${killed.method}) with the change undone while it was gone: ${k.sync_calls} sync calls, ${k.complete_calls} complete, ${k.bytes} bytes, ${k.cards} cards, ${k.patch_rows} patch rows; first answer ${killed.reopen_to_delta_ms} ms after the start, all three confirmed ${killed.visible_ms} ms after it.`, "");
    }
  }
  const idle = report.idle;
  if (idle) lines.push(`Idle in the foreground for ${idle.seconds} s: ${idle.server?.calls ?? 0} catalogue calls (visible throughout: ${idle.foreground}; JS heap ${idle.heap?.start?.used_after_gc} → ${idle.heap?.end?.used_after_gc} bytes).`, "");
  lines.push("| Check | Result | Detail |", "|---|---|---|");
  for (const [name, ok, detail] of verdicts(report)) lines.push(`| ${name} | ${ok ? "✅" : "❌"} | ${String(detail).replaceAll("|", "/")} |`);
  lines.push("", "Timings and memory come from a CI runner's headless Chromium, so they are reported, not judged; only the correctness checks above, a freeze and unbounded heap growth fail the job.");
  return lines.join("\n") + "\n";
}
