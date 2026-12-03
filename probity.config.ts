import { defineConfig, enforceTdd } from '@nizos/probity'

// TDD is enforced on server-side code and its tests only.
// UI, styles, docs, migrations and apps are left out on purpose
// (design work is governed by docs/design-quality-standard.ar.md).
// The Android acceptance journeys (tests/acceptance/**) drive the apps' UI on an emulator, so they follow the
// UI exemption too (owner's decision, 3 December 2026): they are updated with the interface they test.
export default defineConfig({
  rules: [
    {
      files: ['netlify/**', 'tests/**', '!netlify/database/**', '!tests/acceptance/**'],
      rules: [enforceTdd()],
    },
  ],
})
