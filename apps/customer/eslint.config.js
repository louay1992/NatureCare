const { defineConfig } = require("eslint/config");
const expo = require("eslint-config-expo/flat");
const node = { __dirname: "readonly", __filename: "readonly", Buffer: "readonly", URL: "readonly" };
module.exports = defineConfig([
  expo,
  { ignores: ["dist/**", "node_modules/**", "out/**", ".expo/**", "test-results/**"] },
  { files: ["*.config.js", "scripts/**/*.cjs", "tests/**/*.cjs", "e2e/**/*.cjs"], languageOptions: { globals: node } },
]);
