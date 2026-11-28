const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');
module.exports = defineConfig([
  expo,
  { ignores: ['dist/**', 'android/**', 'out/**', 'test-results/**'] },
  { files: ['tests/*.cjs','*.js','plugins/*.js'], languageOptions: { globals: {require:'readonly',module:'readonly',__dirname:'readonly',process:'readonly',Buffer:'readonly',console:'readonly'} } }
]);
