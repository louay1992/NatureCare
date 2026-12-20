import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { models, verify } from "./engine.mjs";
const folder = process.argv[2];
if (!folder) throw Error("Model directory required");
await mkdir(folder, { recursive: true });
for (const { name, sha } of models) {
  const file = join(folder, name + ".onnx");
  try {
    await verify(file, sha);
    continue;
  } catch {
    /* A corrupt cache entry is never executed. */
  }
  const temp = file + ".part";
  try {
    execFileSync("curl", [
      "--proto",
      "=https",
      "--proto-redir",
      "=https",
      "--fail",
      "--location",
      "--silent",
      "--max-time",
      "180",
      "--retry",
      "2",
      "-o",
      temp,
      "https://github.com/danielgatis/rembg/releases/download/v0.0.0/" + name + ".onnx",
    ]);
    await verify(temp, sha);
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}
