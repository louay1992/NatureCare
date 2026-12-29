// Bundle local WebView graphics at Metro startup. The browser imports the same
// modules normally. No eval, external script requests or account data in the bundle.
const fs = require("node:fs");
const path = require("node:path");
module.exports = function generatePlusSources(root) {
  const dir = path.join(root, ".expo");
  fs.mkdirSync(dir, {recursive:true});
  // Package the Android updater's isolated local document, also on a clean Metro start.
  require("./update-surface.cjs")(root, dir);
  for (const name of ["plates","drawDocument","gardenScene"]) {
    const input=path.join(root,"src/live/plus/unified",name+".js");
    if (!fs.existsSync(input)) continue;
    const source=fs.readFileSync(input,"utf8").replace(/^export (?=(?:function|const) )/gm,"");
    const out=path.join(dir,"plus-"+name+".js");
    const body="module.exports="+JSON.stringify(source)+";\n";
    if(!fs.existsSync(out)||fs.readFileSync(out,"utf8")!==body)fs.writeFileSync(out,body);
  }
};

// ESLint resolves native imports before Metro has run in a clean checkout.
if (require.main === module) module.exports(path.resolve(__dirname, ".."));
