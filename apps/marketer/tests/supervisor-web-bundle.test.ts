// The supervisor app is built for Android only (build/supervisor-config.cjs, supervisor-apk.yml). The marketer web
// export must not carry its screens: Metro does not tree-shake, and App.tsx's import of SupervisorApp put the whole
// supervisor tree in the browser bundle, past its budget (deploy preview of #355 on 6845e3e9: 6,081,893 bytes against
// 6,081,740). On the web, the marketer build resolves that one import to a stub; phones and the supervisor build keep it.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const appFile = path.join(app, "src/live/App.tsx");
const stub = path.join(app, "src/live/supervisor/SupervisorApp.stub.tsx");

// argv: the command Metro runs under. The stub is installed by a web export only («expo export --platform web»).
function resolverFor(variant: string | undefined, argv = ["node", "expo", "export", "--platform", "web"]) {
  const key = require.resolve(path.join(app, "metro.config.js"));
  delete require.cache[key];
  const before = process.env.EXPO_PUBLIC_APP_VARIANT, command = process.argv;
  if (variant === undefined) delete process.env.EXPO_PUBLIC_APP_VARIANT; else process.env.EXPO_PUBLIC_APP_VARIANT = variant;
  process.argv = argv;
  try {
    const config = require(key);
    // No custom resolver at all is Metro's own resolution, the same as falling through to it.
    return (name: string, platform: string, origin = appFile) => {
      const context = { originModulePath: origin, resolveRequest: () => ({ type: "fallback" }) };
      return config.resolver.resolveRequest ? config.resolver.resolveRequest(context, name, platform) : context.resolveRequest();
    };
  } finally {
    process.argv = command;
    if (before === undefined) delete process.env.EXPO_PUBLIC_APP_VARIANT; else process.env.EXPO_PUBLIC_APP_VARIANT = before;
  }
}

test("the marketer web build takes a stub in place of the supervisor app", () => {
  assert.deepEqual(resolverFor(undefined)("./supervisor/SupervisorApp", "web"), { type: "sourceFile", filePath: stub });
});

test("phones, the supervisor build and every other import keep their modules", () => {
  assert.deepEqual(resolverFor(undefined)("./supervisor/SupervisorApp", "android"), { type: "fallback" });
  assert.deepEqual(resolverFor("supervisor")("./supervisor/SupervisorApp", "web"), { type: "fallback" });
  assert.deepEqual(resolverFor(undefined)("./supervisor/SupervisorApp", "web", path.join(app, "src/live/Other.tsx")), { type: "fallback" });
  assert.deepEqual(resolverFor(undefined)("./variant", "web"), { type: "fallback" });
  // An Android build or the dev server: the import resolves as it always did.
  assert.deepEqual(resolverFor(undefined, ["node", "expo", "export", "--platform", "android"])("./supervisor/SupervisorApp", "web"), { type: "fallback" });
});
