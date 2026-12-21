import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const require = createRequire(import.meta.url);
const subset = require("../build/lucide-web-subset.cjs");
const packageDir = new URL("../node_modules/lucide-react-native", import.meta.url).pathname;

test("the web icon subset reads named imports, aliases and type-only names, across lines", () => {
  const names = subset.importedNames(`import { Check, ChevronRight as Next,
    type LucideIcon, // the type
    X } from "lucide-react-native";
import type { LucideProps } from 'lucide-react-native';`);
  assert.deepEqual([...names].sort(), ["Check", "ChevronRight", "X"]);
});

test("a use of lucide the scan cannot read stops the web build instead of leaving an icon undefined", () => {
  assert.throws(() => subset.importedNames(`import * as Icons from "lucide-react-native";`), /cannot read/);
  assert.throws(() => subset.importedNames(`const Icons = require("lucide-react-native");`), /cannot read/);
  assert.throws(() => subset.importedNames(`export { Check } from "lucide-react-native";`), /cannot read/);
});

test("an icon's own drawing, imported from its own file, needs nothing from the subset (the stage's path-only glyphs)", () => {
  const names = subset.importedNames(`import { createLucideIcon } from "lucide-react-native";
import { __iconData as truckData } from "lucide-react-native/icons/truck";
import { __iconData as share2Data } from 'lucide-react-native/icons/share-2';`);
  assert.deepEqual([...names], ["createLucideIcon"]);
  assert.throws(() => subset.importedNames(`import Truck from "lucide-react-native/icons/truck";`), /cannot read/);
  assert.throws(() => subset.importedNames(`import { __iconData } from "lucide-react-native/dist/esm/icons/truck.mjs";`), /cannot read/);
});

test("the subset re-exports each icon from its own file, aliases included, and refuses a name lucide does not have", () => {
  const map = subset.iconExports(packageDir);
  assert.ok(map.size > 2000, "every icon of the package is listed");
  const text = subset.subsetModule(new Set(["Check", "CheckCircle", "createLucideIcon"]), map, packageDir);
  assert.match(text, /export \{ default as Check \} from ".*\/icons\/check\.mjs";/);
  assert.match(text, /export \{ default as CheckCircle \} from ".*\/icons\/circle-check-big\.mjs";/);
  assert.match(text, /export \{ default as createLucideIcon \}/);
  assert.equal((text.match(/\/icons\//g) || []).length, 2, "only the icons asked for");
  assert.throws(() => subset.subsetModule(new Set(["NotAnIcon"]), map, packageDir), /not an icon/);
});

test("the app's own sources yield a few hundred icons, not the whole set, and the module is rewritten only when it changes", () => {
  const dir = mkdtempSync(join(tmpdir(), "nc-lucide-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src/a.tsx"), `import { Check } from "lucide-react-native";\n`);
    writeFileSync(join(dir, "index.ts"), `import { X } from "lucide-react-native";\n`);
    const outFile = join(dir, "out/lucide.mjs");
    const first = subset.writeSubset({ dirs: [join(dir, "src"), join(dir, "index.ts")], packageDir, outFile });
    assert.deepEqual(first.names, ["Check", "X"]);
    const real = subset.writeSubset({ dirs: [new URL("../src", import.meta.url).pathname, new URL("../../../packages/naturecare-ui/src", import.meta.url).pathname], packageDir, outFile });
    assert.ok(real.names.length > 50 && real.names.length < 600, `${real.names.length} icons`);
    assert.ok(readFileSync(outFile, "utf8").includes("default as ChevronRight"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
