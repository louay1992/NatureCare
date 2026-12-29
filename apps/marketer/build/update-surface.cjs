// Inline the approved graphics at build time. The WebView never resolves file:// or HTTP resources.
const fs = require("node:fs");
const path = require("node:path");

module.exports = function bundleUpdater(root, dir) {
  const assets = path.join(root, "assets/updates");
  const read = name => fs.readFileSync(path.join(assets, name));
  const data = (name, type) => "data:" + type + ";base64," + read(name).toString("base64");
  // Prefer the owner's transparent original, without resizing or re-encoding its pixels.
  const original = ["258338.png", "258338.webp"].find(name => fs.existsSync(path.join(assets, name)));
  const flower = original ? data(original, original.endsWith(".png") ? "image/png" : "image/webp")
    : data("bloom.webp", "image/webp");
  if (!original) console.warn("Bloom V9: using the approved preview texture. High-resolution artwork pending.");
  const html = read("bloom-v9.html").toString("utf8")
    .replace("@@FLOWER@@", flower)
    .replace("@@FOREST@@", data("forest.jpg", "image/jpeg"))
    .replace("@@WORDMARK@@", data("wordmark.woff2", "font/woff2"));
  const file = path.join(dir, "bloom-v9.js");
  const body = "module.exports=" + JSON.stringify({ html, flower }) + ";\n";
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== body) fs.writeFileSync(file, body);
};
