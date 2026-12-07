// Production marketer web: the marketer app exported for the browser, served under /marketer and opened on its own
// domain (web.nature-care.net, netlify.toml). Runs after build-web.cjs, once apps/marketer has its dependencies.
// The backend is the production one from app-config.js; there is no preview or acceptance variant of this build.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const app = path.join(root, 'apps/marketer');
const dist = path.join(root, 'dist');
const output = path.join(dist, 'marketer');
const staging = path.join(app, 'out/marketer-web');

const MARKETER_WEB_ORIGIN = 'https://web.nature-care.net';
const THEME = '#063B1D';

function productionBackend() {
  const scope = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'app-config.js'), 'utf8'), scope);
  const { supabaseUrl, supabaseAnonKey } = scope.DELIVERY_CONFIG || {};
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl || '') || !String(supabaseAnonKey).startsWith('sb_publishable_'))
    throw Error('The marketer web needs the production backend and its publishable key from app-config.js');
  return { supabaseUrl, supabaseAnonKey };
}

const manifest = {
  name: 'مسوّقة NatureCare',
  short_name: 'NatureCare',
  description: 'تطبيق مسوّقات NatureCare على الويب',
  lang: 'ar',
  dir: 'rtl',
  id: '/marketer/',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: THEME,
  theme_color: THEME,
  icons: [
    { src: '/marketer/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/marketer/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/marketer/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

const HEAD = [
  '<meta name="theme-color" content="' + THEME + '">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="NatureCare">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<link rel="manifest" href="/marketer/manifest.webmanifest">',
  '<link rel="apple-touch-icon" href="/marketer/icons/apple-touch-icon.png">',
  '<link rel="icon" type="image/png" sizes="192x192" href="/marketer/icons/icon-192.png">',
].join('');

// Touch as in the phone app: no browser pull-to-refresh or rubber band behind the app (its lists refresh themselves,
// packages/naturecare-ui/src/RefreshControl.web.tsx), no «Save image» callout on a long press, and a long press on a
// control selects nothing (a control that holds a text field is left alone: Safari would not let her type in it).
const TOUCH_STYLE = '<style id="naturecare-touch">'
  + 'html,body{overscroll-behavior:none}'
  + 'img{-webkit-touch-callout:none;-webkit-user-drag:none}'
  + '[role="button"]:not(:has(input,textarea)),[role="tab"],[role="switch"],[role="checkbox"],[role="radio"]'
  + '{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}'
  + 'input,textarea{-webkit-user-select:text;user-select:text}'
  + '</style>';

// Arabic and right-to-left from the first paint, the safe areas of a notched phone, and the home-screen identity.
function finishPage(html, commit) {
  let page = html.replace(/<html lang="[^"]*">/, '<html lang="ar" dir="rtl">');
  // interactive-widget=resizes-content: Android Chrome shrinks the layout for the on-screen keyboard (like adjustResize),
  // so sheets and footers end above it; iPhone Safari ignores it and the app reads the visual viewport instead
  // (packages/naturecare-ui/src/keyboard.ts). Zoom stays available: the fields are 16 px, so Safari never zooms on focus.
  page = page.replace(/<meta name="viewport" content="[^"]*"\s*\/?>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">');
  page = page.replace('</head>', HEAD + TOUCH_STYLE + '<meta name="source-commit" content="' + commit + '"></head>');
  if (!page.includes('dir="rtl"') || !page.includes('viewport-fit=cover') || !page.includes('rel="manifest"'))
    throw Error('Unexpected marketer web page: the Expo template changed');
  return page;
}

function build() {
  if (path.relative(root, output) !== path.join('dist', 'marketer')) throw Error('Unsafe marketer web output path');
  if (!fs.existsSync(dist)) throw Error('Run npm run build first: the marketer web goes inside dist/');
  const backend = productionBackend();
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const env = { ...process.env, EXPO_NO_TELEMETRY: '1', NATURECARE_MARKETER_WEB: '1',
    EXPO_PUBLIC_SUPABASE_URL: backend.supabaseUrl, EXPO_PUBLIC_SUPABASE_KEY: backend.supabaseAnonKey,
    EXPO_PUBLIC_SOURCE_COMMIT: commit };
  for (const name of ['NATURECARE_SHARED_PREVIEW', 'EXPO_PUBLIC_MARKETER_PREVIEW', 'EXPO_PUBLIC_ACCEPTANCE_LOCAL']) delete env[name];
  fs.rmSync(staging, { recursive: true, force: true });
  execFileSync(process.execPath, [path.join(app, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--output-dir', path.relative(app, staging)],
    { cwd: app, env, stdio: 'inherit' });
  fs.rmSync(output, { recursive: true, force: true });
  fs.cpSync(staging, output, { recursive: true });
  const page = path.join(output, 'index.html');
  fs.writeFileSync(page, finishPage(fs.readFileSync(page, 'utf8'), commit));
  fs.mkdirSync(path.join(output, 'icons'), { recursive: true });
  for (const icon of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'])
    fs.copyFileSync(path.join(app, 'web', icon), path.join(output, 'icons', icon));
  fs.writeFileSync(path.join(output, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'build.json'), JSON.stringify({ schema: 1, sourceCommit: commit, origin: MARKETER_WEB_ORIGIN,
    backend: backend.supabaseUrl, version: require(path.join(app, 'app.json')).expo.version }, null, 2) + '\n');
  // Every bundle and asset must sit under /marketer, the only path the domain's rules pass through.
  const html = fs.readFileSync(page, 'utf8');
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g))
    if (!url.startsWith('/marketer/')) throw Error('Marketer web reference outside /marketer: ' + url);
}

if (require.main === module) build();
module.exports = { finishPage, manifest, MARKETER_WEB_ORIGIN, THEME };
