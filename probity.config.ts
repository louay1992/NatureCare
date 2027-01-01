import { defineConfig, enforceTdd } from '@nizos/probity'

// TDD is enforced on server-side code and its tests only.
// UI, styles, docs, migrations and apps are left out on purpose
// (design work is governed by docs/design-quality-standard.ar.md).
// The Android acceptance journeys (tests/acceptance/**) drive the apps' UI on an emulator, so they follow the
// UI exemption too (owner's decision, 3 December 2026): they are updated with the interface they test. So does the captain's
// device journey, which stands beside them in tests/ (owner's decision, 31 December 2026): this one file, by its name.
// So do the browser journeys that open the console (owner's decision, 27 December 2026): only the files named here, with
// their three shared fixtures. Every other test stays under the rule, the console's unit tests (*.test.cjs) included, but for
// the nine of CONSOLE_UNITS (owner's decision, 28 December 2026): they describe the console's interface and its files.
const CONSOLE_JOURNEYS = [
  'console-*-browser', 'console-real-client', 'console-live-harness', 'console-peer-browser-fixture',
  'ambience-console-browser', 'backup-center-browser', 'club-centre-browser', 'club-console-browser', 'design-studio-browser',
  'express-browser', 'goal-wizard-browser', 'goals-admin-browser', 'intro-center-browser', 'monthly-activity-admin-browser',
  'personal-returns-console-browser', 'plus-draw-admin-browser', 'staff-flow-e2e-browser', 'standalone-console-browser',
  'telecom-console-browser',
].map(name => `!tests/${name}.cjs`)
const CONSOLE_UNITS = [
  'console-brand-motion', 'console-invest', 'console-notes', 'console-parts', 'console-sheets', 'console-work-views',
  'marketer-app-links', 'console-decision-reply', 'console-push-page',
].map(name => `!tests/${name}.test.cjs`)

export default defineConfig({
  rules: [
    {
      files: ['netlify/**', 'tests/**', '!netlify/database/**', '!tests/acceptance/**', '!tests/captain-transfer-android.py', ...CONSOLE_JOURNEYS, ...CONSOLE_UNITS],
      rules: [enforceTdd()],
    },
  ],
})
