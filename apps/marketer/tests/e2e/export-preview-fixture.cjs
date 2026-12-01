// Synthetic build inputs for UI/configuration validation ONLY. Never a deployable preview environment.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'preview-fixture-'));
const file = path.join(dir, 'firebase.json');
fs.writeFileSync(file, JSON.stringify({ project_info: { project_id: 'naturecare-a7173' }, client: [{ client_info: { android_client_info: { package_name: 'net.naturecare.marketer.preview' } } }] }));
try {
  const result = spawnSync('npx', ['--no-install', 'expo', 'export', '--clear', '--platform', 'web', '--max-workers', '1', '--output-dir', 'out/preview-web'], {
    stdio: 'inherit', env: { ...process.env,
      EXPO_PUBLIC_MARKETER_PREVIEW: '1',
      EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
      EXPO_PUBLIC_SUPABASE_KEY: 'sb_publishable_ABCDEFGHIJKLMNOPQRSTUVWX',
      MARKETER_PREVIEW_EXPO_PROJECT_ID: '12345678-1234-1234-1234-123456789012',
      GOOGLE_SERVICES_FILE: file,
    },
  });
  if (result.status !== 0) process.exitCode = result.status || 1;
} finally { fs.rmSync(dir, { recursive: true, force: true }); }
