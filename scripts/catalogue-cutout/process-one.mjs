// Short-lived process. No access key and no image or model is sent to an inference API.
import { readFile, writeFile } from "node:fs/promises";
import { engine } from "./engine.mjs";
import { decode, derive } from "./matte.mjs";
const source = await readFile("source");
const image = await decode(source);
const infer = await engine(process.argv[2]);
const settings = JSON.parse(await readFile("settings.json", "utf8"));
const { master, card, info } = await derive(source, image, await infer(source), settings);
await writeFile("master.webp", master);
await writeFile("card.webp", card);
await writeFile("info.json", JSON.stringify(info));
