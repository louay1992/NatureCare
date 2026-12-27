// Compile the same scoped editor theme for both renderers. Only the native
// WebView needs the source as text. Web imports editor.js normally under CSP.
const fs = require("node:fs");
const path = require("node:path");
function build(root) {
  const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
  const icons = {};
  for (const name of "leaf search x plus minus gift tags percent badge-percent check circle-check sparkles package-open chevron-left chevron-right arrow-up arrow-down arrow-left eye eye-off image upload grip-vertical trash pencil images panels-top-left layers list-ordered undo-2 rotate-ccw wallet copy calendar-clock link layout-grid chevron-down heart".split(
    " ",
  )) {
    const raw = read("node_modules/lucide-react-native/dist/esm/icons", name + ".mjs");
    const paths = require("json5").parse(raw.match(/const __iconData = ([\s\S]*?);\n/)[1]).node;
    icons[name] = paths
      .map(
        ([tag, props]) =>
          "<" +
          tag +
          " " +
          Object.entries(props)
            .filter(([k]) => k !== "key")
            .map(([k, v]) => k + '="' + v + '"')
            .join(" ") +
          "/>",
      )
      .join("");
  }
  const dir = path.join(root, "node_modules/.naturecare");
  fs.mkdirSync(dir, { recursive: true });
  const theme = { icons, css: read("studio/editor.css") };
  for (const [name, content] of Object.entries({ "studio-theme": theme, "studio-native": read("studio/editor.js") })) {
    const file = path.join(dir, name + ".js");
    const body = "module.exports=" + JSON.stringify(content) + ";\n";
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== body) fs.writeFileSync(file, body);
  }
}
module.exports = build;

// CI can check a clean install before Metro has exported any platform.
if (require.main === module) build(path.resolve(__dirname, ".."));
