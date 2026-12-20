// This transport never imports native image dependencies or emits image URLs in CI logs.
import { execFile } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import { readFile, writeFile, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
const run = promisify(execFile);
const bucket = "catalogue-media";
const max = 50 * 1024 * 1024;
const hash = (b) => createHash("sha256").update(b).digest("hex");

export function client(origin, key, request = fetch) {
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin) || !key) throw Error("Missing worker configuration");
  const headers = { apikey: key, ...(key.startsWith("sb_secret_") ? {} : { Authorization: "Bearer " + key }) };
  const options = () => ({ redirect: "error", signal: AbortSignal.timeout(60000) });
  return {
    async rpc(name, args = {}) {
      const res = await request(origin + "/rest/v1/rpc/catalogue_cutout_" + name, {
        ...options(),
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      if (!res.ok) throw Error("Queue operation failed");
      return res.json();
    },
    async source(url) {
      const base = origin + "/storage/v1/object/public/" + bucket + "/";
      if (
        !url.startsWith(base) ||
        !/^([a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12})\.(png|webp|jpg|jpeg|avif)$/i.test(url.slice(base.length))
      )
        throw Error("Unsupported source");
      const res = await request(url, options());
      if (!res.ok || !res.body || Number(res.headers.get("content-length")) > max) throw Error("Source rejected");
      let total = 0;
      const parts = [];
      for await (const part of res.body) {
        total += part.length;
        if (total > max) throw Error("Source too large");
        parts.push(part);
      }
      return Buffer.concat(parts);
    },
    async upload(bytes) {
      const file = randomUUID() + ".webp";
      const res = await request(origin + "/storage/v1/object/" + bucket + "/" + file, {
        ...options(),
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "image/webp",
          "x-upsert": "false",
          "Cache-Control": "max-age=31536000",
        },
        body: bytes,
      });
      if (!res.ok) throw Error("Upload failed");
      return file;
    },
  };
}
export async function processImage(source, settings, models) {
  const dir = await mkdtemp(join(tmpdir(), "nc-cover-"));
  try {
    await writeFile(join(dir, "source"), source);
    await writeFile(join(dir, "settings.json"), JSON.stringify(settings ?? {}));
    await run(process.execPath, [fileURLToPath(new URL("process-one.mjs", import.meta.url)), resolve(models)], {
      cwd: dir,
      timeout: 150000,
      killSignal: "SIGKILL",
      env: { MALLOC_ARENA_MAX: "2", MALLOC_TRIM_THRESHOLD_: "1048576" },
    });
    const info = JSON.parse(await readFile(join(dir, "info.json"), "utf8"));
    const card = await readFile(join(dir, "card.webp")),
      master = await readFile(join(dir, "master.webp"));
    if (
      hash(source) !== info.sourceHash ||
      hash(master) !== info.masterHash ||
      hash(card) !== info.cardHash ||
      master.length > max
    )
      throw Error("Verification failed");
    return { info, master, card };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function consume(api, processOne) {
  const task = await api.rpc("claim");
  if (!task) return null;
  let step = "source",
    result;
  try {
    const data = await api.source(task.source);
    step = "processing";
    const { info, card, master } = await processOne(data, task.settings);
    step = "storage";
    const full = await api.upload(master);
    const small = await api.upload(card);
    result = { hash: info.sourceHash, master: full, card: small, issues: info.issues };
  } catch {
    result = { error: step };
  }
  // A lost response is ambiguous. Do not delete or retry a committed write.
  return api.rpc("finish", { p_ticket: task.ticket, p_result: result });
}
async function main() {
  if (
    process.env.GITHUB_REF !== "refs/heads/main" ||
    process.env.GITHUB_REPOSITORY !== "louay1992/NatureCare" ||
    !["workflow_dispatch", "schedule"].includes(process.env.GITHUB_EVENT_NAME)
  )
    throw Error("Only an enabled main worker can write");
  const config = await readFile(new URL("../../app-config.js", import.meta.url), "utf8");
  const api = client(config.match(/supabaseUrl:\s*"(https:\/\/[^"]+)"/)?.[1], process.env.CUTOUT_SERVICE_KEY);
  delete process.env.CUTOUT_SERVICE_KEY;
  if (process.argv[2] === "--probe") {
    console.log("due=" + ((await api.rpc("due")) === true));
    return;
  }
  if (!process.argv[2]) throw Error("Models missing");
  const start = Date.now(),
    counts = { applied: 0, review: 0, stale: 0, failed: 0, queued: 0 };
  for (let i = 0; i < 32 && Date.now() - start < 8 * 60 * 1000; i++) {
    const state = await consume(api, (s, v) => processImage(s, v, process.argv[2]));
    if (state === null) break;
    if (!Object.hasOwn(counts, state)) throw Error("Invalid job state");
    counts[state]++;
    if (counts.failed + counts.queued >= 3) break;
  }
  console.log(JSON.stringify(counts));
  if (counts.failed || counts.queued) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => {
    console.error("Catalogue cutout worker stopped. Check configuration, queue and storage.");
    process.exitCode = 1;
  });
}
