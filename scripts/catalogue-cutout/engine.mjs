import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import * as ort from "onnxruntime-node";

export const models = [
  {
    name: "isnet-general-use",
    size: 1024,
    mean: [0.5, 0.5, 0.5],
    std: [1, 1, 1],
    sha: "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
  },
  {
    name: "u2net",
    size: 320,
    mean: [0.485, 0.456, 0.406],
    std: [0.229, 0.224, 0.225],
    sha: "8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491",
  },
];
export const inputOptions = { failOn: "warning", limitInputPixels: 24000000 };
export async function verify(file, expected) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest("hex") !== expected) throw Error("Unexpected model content");
}
export async function engine(directory, threads = 2) {
  sharp.cache(false);
  sharp.concurrency(1);
  const sessions = [];
  for (const model of models) {
    const file = join(directory, model.name + ".onnx");
    await verify(file, model.sha);
    const session = await ort.InferenceSession.create(file, {
      executionProviders: ["cpu"],
      intraOpNumThreads: threads,
      interOpNumThreads: 1,
      enableCpuMemArena: false,
      enableMemPattern: true,
      graphOptimizationLevel: "all",
    });
    sessions.push({ session, ...model });
  }
  return async function infer(source) {
    const maps = [];
    for (const { session, size, mean, std } of sessions) {
      const rgb = await sharp(source, inputOptions)
        .rotate()
        .toColourspace("srgb")
        .flatten({ background: "#ffffff" })
        .resize(size, size, { fit: "fill" })
        .raw()
        .toBuffer();
      const pixels = size * size,
        values = new Float32Array(pixels * 3);
      let max = 1;
      for (const x of rgb) if (x > max) max = x;
      for (let c = 0; c < 3; c++) {
        for (let i = 0; i < pixels; i++) values[c * pixels + i] = (rgb[i * 3 + c] / max - mean[c]) / std[c];
      }
      const input = new ort.Tensor("float32", values, [1, 3, size, size]);
      const name = session.outputNames[0];
      const out = await session.run({ [session.inputNames[0]]: input }, [name]);
      const data = out[name].data;
      if (data.length !== pixels) throw Error("Unexpected model dimensions");
      const mask = Buffer.alloc(pixels);
      for (let i = 0; i < pixels; i++) {
        if (!Number.isFinite(data[i])) throw Error("Invalid model result");
        mask[i] = Math.round(Math.max(0, Math.min(1, data[i])) * 255);
      }
      maps.push({ mask, size });
      out[name].dispose();
      input.dispose();
    }
    return maps;
  };
}
