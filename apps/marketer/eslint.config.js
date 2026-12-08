const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");
// Node's own globals that eslint-config-expo leaves out (it already knows require, module, process and console).
const node = { __dirname: "readonly", __filename: "readonly", Buffer: "readonly", URL: "readonly", setImmediate: "readonly" };
module.exports = defineConfig([
  expo,
  // out/: the web export (scripts/build-marketer-web.cjs); never linted as source.
  { ignores: ["dist/**", "node_modules/**", "out/**", ".expo/**", "test-results/**"] },
  // Node scripts: the Expo config and plugins, the build helpers and the browser journeys (CommonJS, run by node).
  {
    files: ["app.config.js", "metro.config.js", "plugins/**/*.js", "build/**/*.cjs", "scripts/**/*.{js,cjs,mjs}", "tests/**/*.cjs"],
    languageOptions: { globals: node },
  },
  // The journeys import the console's modules inside the page (page.evaluate), from a URL the browser resolves.
  { files: ["tests/e2e/**/*.cjs"], rules: { "import/no-unresolved": "off" } },
  // The service worker: the build writes its precache list in place of this global (scripts/build-marketer-web.cjs).
  {
    files: ["web/sw.js"],
    languageOptions: { globals: { __NATURECARE_PRECACHE__: "readonly" } },
  },
  // The boot script runs before the bundle, in any browser that opens the page: plain ES5 on purpose.
  { files: ["web/boot.js"], rules: { "no-var": "off" } },
  // The acceptance build's stand-in for expo-notifications re-exports the module and replaces one of its functions.
  { files: ["tests/fixtures/notifications.acceptance.ts"], rules: { "import/export": "off" } },
]);
