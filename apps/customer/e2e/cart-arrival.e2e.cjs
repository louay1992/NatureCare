// Run independently of an exported store. Exercise actual Web Animations and browser media queries.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), ts = require("typescript");
const { chromium } = require("playwright");

test("one product flight with one valid landing, no stale landing after an interruption", async () => {
  const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath:process.env.CHROMIUM } : {});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setContent('<main data-page="home"><article><div class="photo"><img width="90" height="90" ' +
      'src="data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'40\' height=\'40\'/%3E"></div>' +
      '<button id="add">أضف</button></article></main><nav id="dock" style="position:fixed;bottom:45px;left:177px">' +
      '<span class="mark" style="display:block;width:35px;height:35px"></span></nav>');
    const source = fs.readFileSync(path.resolve(__dirname,"../src/cartArrival.ts"),"utf8");
    const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
    await page.addScriptTag({content:"window.exports = {};"+js});
    await page.evaluate(() => {
      const mark = document.querySelector(".mark"), control = document.querySelector("#add");
      window.out = {landings:0, settled:0, stopped:0};
      mark.addEventListener("nc:land",e => {
        window.out.landings++;
        e.detail(() => window.out.stopped++);
      });
      window.go = () => {
        window.current = window.exports.travel(control,mark,{key:"id:one",qty:1},()=>window.out.settled++,()=>{ window.current = null; });
      };
    });
    const photo = page.getByTestId("petal");
    await page.evaluate(() => { window.go(); window.current.update({key:"id:one",qty:3}); });
    assert.deepEqual(await photo.evaluateAll(nodes=>nodes.map(n=>[n.dataset.qty,n.tagName,n.src===document.querySelector(".photo img").src])),
      [["3","IMG",true]]);
    await page.waitForFunction(() => window.out.landings === 1);
    assert.equal(await photo.count(),0);
    await page.evaluate(() => { window.current.cancel(); window.go(); window.current.cancel(); window.go(); window.dispatchEvent(new PopStateEvent("popstate")); });
    await page.evaluate(() => { window.go(); document.querySelector("nav").inert = true; });
    await page.waitForFunction(() => !window.current);
    await page.evaluate(() => { document.querySelector("nav").inert = false; window.go(); });
    await page.emulateMedia({ reducedMotion:"reduce" });
    await page.waitForFunction(() => !window.current);
    await page.evaluate(() => window.go());
    assert.equal(await photo.count(),0);
    await page.waitForTimeout(550);
    assert.deepEqual(await page.evaluate(() => window.out),{landings:1,settled:5,stopped:1});
    assert.deepEqual(errors,[]);
  } finally {
    await browser.close();
  }
});
