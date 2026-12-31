// Bundle local art once per Metro startup. No user data in the script or the HTML.
const fs = require("node:fs");
const path = require("node:path");
module.exports = function bundlePrize(root) {
  fs.mkdirSync(path.join(root, ".expo"), { recursive: true });
  function emit(file, value) {
    const target = path.join(root, ".expo", file);
    const source = "module.exports=" + JSON.stringify(value) + ";\n";
    if (!fs.existsSync(target) || fs.readFileSync(target, "utf8") !== source) fs.writeFileSync(target, source);
  }
  const uri = (file, type) => "data:" + type + ";base64," + fs.readFileSync(path.join(root, "assets", file)).toString("base64");
  const art = {
    regular: uri("fonts/Arabic-Regular.ttf", "font/ttf"),
    bold: uri("fonts/Arabic-Bold.ttf", "font/ttf"),
    display: uri("fonts/PlayfairDisplay-Bold.ttf", "font/ttf"),
    stage: uri("jasmine/home/stage.webp", "image/webp"),
    jasmine: uri("jasmine/marks/jasmine.webp", "image/webp"),
    petal: uri("jasmine/marks/petal.webp", "image/webp"),
    celebration: uri("goals/celebration.mp3", "audio/mpeg"),
  };
  emit("goal-art.js", art);
  const scene = fs
    .readFileSync(path.join(root, "src/live/goals/tear/goalScene.js"), "utf8")
    .replace(/^import art from .*goal-art.js["'];?$/m, "const art=" + JSON.stringify(art) + ";")
    .replace("export function mountGoal", "function mountGoal");
  if (/^(import |export )/m.test(scene) || /<\/script/i.test(scene)) throw Error("Invalid goal scene");
  emit("goal-scene.js", scene);
};
