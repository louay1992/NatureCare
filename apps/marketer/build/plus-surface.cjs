// Bundle local WebView graphics at Metro startup. The browser imports the same
// modules normally. No eval, external script requests or account data in the bundle.
const fs = require("node:fs");
const path = require("node:path");
module.exports = function generatePlusSources(root) {
  require("./goal-prize.cjs")(root);
  const dir = path.join(root, ".expo");
  fs.mkdirSync(dir, {recursive:true});
  // Package the Android updater's isolated local document, also on a clean Metro start.
  require("./update-surface.cjs")(root, dir);
  // Use the exact installed Arabic fonts and shared artwork on the canvas,
  // even in an offline native WebView with file access disabled.
  const data = (file, type) => "data:" + type + ";base64," +
    fs.readFileSync(path.join(root, "assets", file)).toString("base64");
  const art = () => {
    const table = {
      regular: data("fonts/Arabic-Regular.ttf", "font/ttf"),
      bold: data("fonts/Arabic-Bold.ttf", "font/ttf"),
      display: data("fonts/PlayfairDisplay-Bold.ttf", "font/ttf"),
      stage: data("jasmine/home/stage.webp", "image/webp"),
    };
    for (const key of ["leaf", "package", "petal", "jasmine"]) {
      table[key] = data("jasmine/marks/" + key + ".webp", "image/webp");
    }
    const value = JSON.stringify(table);
    const file = path.join(dir, "plus-tearArt.js");
    const body = "module.exports=" + value + ";\n";
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== body) fs.writeFileSync(file, body);
    return value;
  };
  for (const name of ["plates","drawDocument","gardenScene","tearDocument"]) {
    const input=path.join(root,"src/live/plus/unified",name+".js");
    if (!fs.existsSync(input)) continue;
    let source=fs.readFileSync(input,"utf8").replace(/^export (?=(?:function|const) )/gm,"");
    if (name === "tearDocument") {
      const assets = art();
      source = source.replace(/^import art from .*plus-tearArt.js["'];?$/m, "const art=" + assets + ";");
      if (/^import /m.test(source)) throw Error("Unresolved ticket document dependency");
    }
    const out=path.join(dir,"plus-"+name+".js");
    const body="module.exports="+JSON.stringify(source)+";\n";
    if(!fs.existsSync(out)||fs.readFileSync(out,"utf8")!==body)fs.writeFileSync(out,body);
  }
};

// ESLint resolves native imports before Metro has run in a clean checkout.
if (require.main === module) module.exports(path.resolve(__dirname, ".."));
