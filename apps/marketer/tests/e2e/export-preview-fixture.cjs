// The configuration uses reviewed public preview inputs. Browser tests intercept all HTTP with fixtures.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const backend = require('../../../../config/shared-preview.public.json');
const project = require('../../preview-project.json');
const result = spawnSync('npx', ['--no-install', 'expo', 'export', '--clear', '--platform', 'web', '--max-workers', '1', '--output-dir', 'out/preview-web'], {
    stdio: 'inherit', env: { ...process.env,
      EXPO_PUBLIC_MARKETER_PREVIEW: '1',
      EXPO_PUBLIC_SUPABASE_URL: backend.supabaseUrl,
      EXPO_PUBLIC_SUPABASE_KEY: backend.supabaseAnonKey,
      MARKETER_PREVIEW_EXPO_PROJECT_ID: project.projectId,
      GOOGLE_SERVICES_FILE: path.resolve(__dirname, '../../firebase-preview.public.json'),
    },
  });
if (result.status !== 0) process.exitCode = result.status || 1;
