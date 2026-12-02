import { defineConfig, enforceTdd } from '@nizos/probity'

// TDD is enforced on server-side code and its tests only.
// UI, styles, docs, migrations and apps are left out on purpose
// (design work is governed by docs/design-quality-standard.ar.md).
export default defineConfig({
  rules: [
    {
      files: ['netlify/**', 'tests/**', '!netlify/database/**'],
      rules: [enforceTdd()],
    },
  ],
})
