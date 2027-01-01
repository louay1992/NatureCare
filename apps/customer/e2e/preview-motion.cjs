// Offline store only. Pass the preview, a directory of untouched originals named
// <photo key>.webp and optionally a NEW output file. No uploads or HTTP access.
// Delta frames have offsets within their canvas. Preserve the complete WebP
// stream instead of resizing each rectangle as though it were a whole photo.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

function animated(bytes) {
  return bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 16) === "WEBPVP8X" && Boolean(bytes[20] & 2);
}

function check(input, originals, output) {
  const bytes = fs.readFileSync(input);
  const html = bytes.toString("utf8");
  const prefix = "data:image/webp;base64,";
  const start = html.indexOf("window.pics4=");
  assert.ok(start >= 0 && start === html.lastIndexOf("window.pics4="), "Expected one offline image index");
  const end = html.indexOf("};", start);
  assert.ok(end > start, "Incomplete photo index");
  const images = JSON.parse(html.slice(start + "window.pics4=".length, end + 1));
  const changed = [];
  let count = 0;
  const index = html.slice(start, end + 2).replace(/"(pic[a-f0-9]{14})":"(data:image\/webp;base64,[A-Za-z0-9+/=]+)"/g,
    (entry, id, uri) => {
      assert.equal(images[id], uri);
      delete images[id];
      const embedded = Buffer.from(uri.slice(prefix.length), "base64");
      const source = path.join(originals, id + ".webp");
      const raw = fs.existsSync(source) ? fs.readFileSync(source) : null;
      if (!animated(embedded) && !(raw && animated(raw))) return entry;
      assert.ok(raw && animated(raw), "Missing animated original for " + id);
      assert.equal(raw.readUInt32LE(4) + 8, raw.length, "Incomplete original for " + id);
      count++;
      if (raw.equals(embedded)) return entry;
      changed.push(id);
      return '"' + id + '":"' + prefix + raw.toString("base64") + '"';
    });
  assert.deepEqual(Object.keys(images), [], "Unrecognized entries in the photo index");
  assert.ok(count > 0, "No animated products to verify");
  if (!output) assert.equal(changed.length, 0, "Altered animations: " + changed.join(", "));
  else fs.writeFileSync(output, html.slice(0, start) + index + html.slice(end + 2), { flag: "wx" });
  console.log(count + " animations checked, " + changed.length + " originals restored");
}

check(...process.argv.slice(2));
