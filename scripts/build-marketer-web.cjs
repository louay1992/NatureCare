// Production marketer web: the marketer app exported for the browser, served under /marketer and opened on its own
// domain (web.nature-care.net, netlify.toml). Runs after build-web.cjs, once apps/marketer has its dependencies.
// Netlify deploy previews use the separate shared preview variant. Production stays on app-config.js.
// Besides the export: the page's boot splash, fonts and boot script (finishPage), the manifest and its screenshots, the
// iPhone startup images, the offline page and the service worker (apps/marketer/web/sw.js), and the build stamp the app
// reads to offer an update (build.json).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const app = path.join(root, 'apps/marketer');
const dist = path.join(root, 'dist');
const output = path.join(dist, 'marketer');
const staging = path.join(app, 'out/marketer-web');

const MARKETER_WEB_ORIGIN = 'https://web.nature-care.net';
const THEME = '#063B1D';
// The main bundle without lucide's unused icons is about 5 MB (apps/marketer/build/lucide-web-subset.cjs); with every
// icon it was 7.1 MB. Past this the build stops, so the first load on a phone cannot creep back up unnoticed.
// 5.6 → 5.7 MB with the Apple round (8 December 2026): main alone was 5.58 MB (5,853,341 bytes), and the pass's
// physics, press feedback, layer motion and sheet drag add about 75 KB (5,930,009 bytes merged). A deliberate step,
// for the owner to confirm, not a drift.
// 5.7 → 5.8 MB with the one-time code (9 December 2026): the 3×2 code field, its flip, sliding-puzzle and merge motion,
// the code, reset and two-step screens add about 66 KB (5,996,164 bytes). Again a deliberate step, not a drift.
// 5.8 → 6 MB with the brand motion and transition login (owner's decision, 18 December 2026): the traced-flower logo
// and screen transitions (#470) with the transition-access sign-in (#471) put the deploy-preview bundle at 5.80 MB.
const BUNDLE_BUDGET = 6 * 1024 * 1024;
// iPhones (portrait CSS size and pixel ratio) whose home-screen launch shows a startup image before the page paints.
const IPHONES = [[320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3],
  [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3], [420, 912, 3]];
const startupImages = () => IPHONES.map(([w, h, r]) => ({ w, h, r, href: `/marketer/icons/startup-${w}x${h}@${r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)` }));

function productionBackend() {
  const scope = {};
  vm.runInNewContext(fs.readFileSync(path.join(root, 'app-config.js'), 'utf8'), scope);
  const { supabaseUrl, supabaseAnonKey } = scope.DELIVERY_CONFIG || {};
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(supabaseUrl || '') || !String(supabaseAnonKey).startsWith('sb_publishable_'))
    throw Error('The marketer web needs the production backend and its publishable key from app-config.js');
  return { supabaseUrl, supabaseAnonKey };
}

const manifest = {
  name: 'NatureCare',
  short_name: 'NatureCare',
  description: 'تطبيق مسوّقات NatureCare على الويب: الطلبات والأرباح والمنتجات والمشاركة، بملء الشاشة وبإشعارات.',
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
  // Android Chrome's richer install dialog (narrow: phones, wide: computers). Captured from this build with a fake server:
  // CAPTURE_SCREENSHOTS=1 node tests/e2e/web-pwa.cjs … (apps/marketer).
  screenshots: [
    { src: '/marketer/screenshots/narrow-home.png', sizes: '824x1830', type: 'image/png', form_factor: 'narrow', label: 'الرئيسية: طلباتك وأرباحك في مكان واحد' },
    { src: '/marketer/screenshots/narrow-catalog.png', sizes: '824x1830', type: 'image/png', form_factor: 'narrow', label: 'المنتجات: اختاري وشاركي بلمسة' },
    { src: '/marketer/screenshots/wide-home.png', sizes: '1280x800', type: 'image/png', form_factor: 'wide', label: 'NatureCare على الكمبيوتر' },
  ],
  categories: ['business', 'shopping'],
  // Lets Chromium answer «is it installed?» (navigator.getInstalledRelatedApps), so the invitation hides once it is.
  related_applications: [{ platform: 'webapp', url: MARKETER_WEB_ORIGIN + '/marketer/manifest.webmanifest' }],
  prefer_related_applications: false,
};

// The browser's colour starts as the splash's; the app then follows the screen and theme (src/live/web/pwa.web.ts).
// The iPhone status bar style is read once at launch: «default» keeps dark text readable on the ivory screens.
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
// No grey flash on a tap (the app draws its own press states), and no text inflation when the phone turns: her text
// size is the app's own setting and the browser's zoom.
const TOUCH_STYLE = '<style id="naturecare-touch">'
  + 'html,body{overscroll-behavior:none}'
  + 'html{-webkit-text-size-adjust:100%;text-size-adjust:100%}'
  + '*{-webkit-tap-highlight-color:transparent}'
  + 'img{-webkit-touch-callout:none;-webkit-user-drag:none}'
  + '[role="button"]:not(:has(input,textarea)),[role="tab"],[role="switch"],[role="checkbox"],[role="radio"]'
  + '{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}'
  + 'input,textarea{-webkit-user-select:text;user-select:text}'
  + '</style>';

// The first paint, before any script: the phones' splash (the marketer bag on forest green), the same size and place as
// the iPhone startup image, so launch, page and app hand over without a flash. The mark eases in, then breathes on the kit's clock (the app's loader continues the same breath, plan 031), while a
// gold line runs right to left under it; a sentence appears only if opening takes long. Still with reduced motion. The
// app fades it out once its fonts are ready (src/live/web/pwa.web.ts), as the phones hide their splash.
const BOOT_STYLE = '<style id="naturecare-boot">'
  + 'html{background:' + THEME + '}'
  + '#nc-boot{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;'
  + 'background:' + THEME + ';transition:opacity .2s cubic-bezier(.16,1,.3,1),visibility 0s linear .2s}'
  + '#nc-boot.nc-boot-done{opacity:0;visibility:hidden;pointer-events:none}'
  + '.nc-boot-mark{width:156px;height:156px;animation:nc-boot-in .28s cubic-bezier(.16,1,.3,1) both,nc-boot-breathe 3.2s cubic-bezier(.37,0,.63,1) .28s infinite}'
  + '.nc-boot-mark img{display:block;width:100%;height:100%;-webkit-user-drag:none}'
  + '.nc-boot-line{position:absolute;top:calc(50% + 112px);width:116px;height:3px;border-radius:3px;background:rgba(232,199,122,.2);overflow:hidden;opacity:0;animation:nc-boot-fade .4s ease-out .45s forwards}'
  + '.nc-boot-line i{display:block;width:40%;height:100%;border-radius:3px;background:#e8c77a;animation:nc-boot-sweep 1.25s cubic-bezier(.65,0,.35,1) infinite}'
  + '.nc-boot-slow{position:absolute;left:24px;right:24px;bottom:calc(env(safe-area-inset-bottom) + 48px);margin:0;direction:rtl;text-align:center;'
  + 'font:16px/1.7 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:rgba(255,250,240,.82);opacity:0;animation:nc-boot-fade .5s ease-out 12s forwards}'
  + '@keyframes nc-boot-in{from{opacity:0;transform:scale(.88)}to{opacity:1;transform:none}}'
  + '@keyframes nc-boot-breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.035)}}'
  + '@keyframes nc-boot-sweep{from{transform:translateX(250%)}to{transform:translateX(-100%)}}'
  + '@keyframes nc-boot-fade{to{opacity:1}}'
  + '@media (prefers-reduced-motion:reduce){#nc-boot{transition:none}.nc-boot-mark,.nc-boot-line i{animation:none}'
  + '.nc-boot-line{animation:none;opacity:1}.nc-boot-line i{width:100%;opacity:.55}.nc-boot-slow{animation:nc-boot-fade 0s 12s forwards}}'
  + '</style>';
const BOOT_MARKUP = '<div id="nc-boot" role="progressbar" aria-label="جارٍ فتح NatureCare…" aria-busy="true">'
  + '<div class="nc-boot-mark"><img src="/marketer/icons/boot-mark.png" alt="" width="156" height="156"></div>'
  + '<div class="nc-boot-line" aria-hidden="true"><i></i></div>'
  + '<p class="nc-boot-slow">يستغرق الفتح وقتًا أطول من المعتاد… تأكّدي من الاتصال، وسيكمل وحده.</p></div>';

const attribute = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// Arabic from the first paint (lang only: the app lays itself out right to left on an LTR root, as on the phones, and
// dir="rtl" mirrored again every sheet react-native-web portals to <body>), the safe areas of a notched phone, the
// home-screen identity, the boot splash, the Arabic fonts asked for at once, and the boot script before the bundle.
function finishPage(html, commit, { fonts = [], boot = null, startup = [] } = {}) {
  let page = html.replace(/<html lang="[^"]*">/, '<html lang="ar">');
  page = page.replace(/<title>[^<]*<\/title>/, '<title>NatureCare</title>');
  // interactive-widget=resizes-content: Android Chrome shrinks the layout for the on-screen keyboard (like adjustResize),
  // so sheets and footers end above it; iPhone Safari ignores it and the app reads the visual viewport instead
  // (packages/naturecare-ui/src/keyboard.ts). Zoom stays available: the fields are 16 px, so Safari never zooms on focus.
  page = page.replace(/<meta name="viewport" content="[^"]*"\s*\/?>/, '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">');
  const preload = fonts.map((href) => '<link rel="preload" href="' + attribute(href) + '" as="font" type="font/ttf" crossorigin>').join('');
  const splash = startup.map((s) => '<link rel="apple-touch-startup-image" href="' + attribute(s.href) + '" media="' + attribute(s.media) + '">').join('');
  const script = boot ? '<script src="' + attribute(boot) + '"></script>' : '';
  page = page.replace('</head>', HEAD + preload + splash + TOUCH_STYLE + BOOT_STYLE + '<meta name="source-commit" content="' + commit + '">' + script + '</head>');
  const body = /<body[^>]*>/.exec(page);
  if (!page.includes('<html lang="ar">') || !page.includes('viewport-fit=cover') || !page.includes('rel="manifest"') || !body)
    throw Error('Unexpected marketer web page: the Expo template changed');
  return page.slice(0, body.index + body[0].length) + BOOT_MARKUP + page.slice(body.index + body[0].length);
}

// The service worker (apps/marketer/web/sw.js, served as /marketer/sw.js) with its version and the files it keeps at install.
const WORKER = 'web/sw.js';
function workerSource(precache, version) {
  const source = fs.readFileSync(path.join(app, WORKER), 'utf8');
  if (!source.includes('"__NATURECARE_VERSION__"') || !source.includes('__NATURECARE_PRECACHE__')) throw Error('sw.js lost its build placeholders');
  return source.replace('"__NATURECARE_VERSION__"', JSON.stringify(version)).replace('__NATURECARE_PRECACHE__', JSON.stringify(precache));
}

const hashOf = (text) => crypto.createHash('sha256').update(text).digest('hex');
const filesUnder = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
  .map((e) => path.join(e.parentPath ?? e.path, e.name));

/** The splash mark, and each iPhone's startup image: the mark at 156 points on forest green, exactly as the boot. */
async function brandImages(icons) {
  const sharp = require(path.join(app, 'node_modules/sharp'));
  const splash = path.join(app, 'assets/marketer-splash.png');
  await sharp(splash).resize(312, 312).png({ compressionLevel: 9 }).toFile(path.join(icons, 'boot-mark.png'));
  for (const { w, h, r, href } of startupImages()) {
    const side = Math.round(156 * r);
    const mark = await sharp(splash).resize(side, side).png().toBuffer();
    await sharp({ create: { width: w * r, height: h * r, channels: 3, background: THEME } })
      .composite([{ input: mark, left: Math.round((w * r - side) / 2), top: Math.round((h * r - side) / 2) }])
      .png({ compressionLevel: 9, palette: true }).toFile(path.join(icons, path.basename(href)));
  }
}

async function build() {
  if (path.relative(root, output) !== path.join('dist', 'marketer')) throw Error('Unsafe marketer web output path');
  if (!fs.existsSync(dist)) throw Error('Run npm run build first: the marketer web goes inside dist/');
  const preview = require('./shared-preview-config.cjs').loadDeployPreview();
  const backend = preview || productionBackend();
  const origin = preview ? preview.appOrigin : MARKETER_WEB_ORIGIN;
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const env = { ...process.env, EXPO_NO_TELEMETRY: '1', NATURECARE_MARKETER_WEB: '1',
    EXPO_PUBLIC_SUPABASE_URL: backend.supabaseUrl, EXPO_PUBLIC_SUPABASE_KEY: backend.supabaseAnonKey,
    EXPO_PUBLIC_SOURCE_COMMIT: commit };
  for (const name of ['NATURECARE_SHARED_PREVIEW', 'EXPO_PUBLIC_MARKETER_PREVIEW', 'EXPO_PUBLIC_ACCEPTANCE_LOCAL', 'EXPO_PUBLIC_TSA_REVIEW']) delete env[name];
  if (preview) {
    delete env.NATURECARE_MARKETER_WEB;
    delete env.GOOGLE_SERVICES_FILE;
    env.NATURECARE_SHARED_PREVIEW = '1';
    env.EXPO_PUBLIC_MARKETER_PREVIEW = '1';
    if (process.env.CONTEXT === 'deploy-preview') env.EXPO_PUBLIC_TSA_REVIEW = '1';
    const consoleConfig = {};
    vm.runInNewContext(fs.readFileSync(path.join(dist, 'app-config.js'), 'utf8'), consoleConfig);
    if (consoleConfig.DELIVERY_CONFIG?.supabaseUrl !== preview.supabaseUrl || !consoleConfig.DELIVERY_CONFIG?.preview)
      throw Error('Console and marketer must both use the isolated preview');
  }
  fs.rmSync(staging, { recursive: true, force: true });
  // --clear: Metro's transform cache does not follow the app config it inlines (backend, build commit), so a cache left by
  // another build (a preview, an earlier commit) could ship its values in the production page.
  execFileSync(process.execPath, [path.join(app, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--clear', '--max-workers', '2', '--output-dir', path.relative(app, staging)],
    { cwd: app, env, stdio: 'inherit' });
  fs.rmSync(output, { recursive: true, force: true });
  fs.cpSync(staging, output, { recursive: true });
  // Only the sales host rewrites its exact association URL here. Keep the root captain statement separate.
  fs.copyFileSync(path.join(app, 'web/android-assetlinks.json'), path.join(output, 'android-assetlinks.json'));
  const rel = (file) => '/marketer/' + path.relative(output, file).split(path.sep).join('/');

  // The bundle stays within its budget (the lucide subset, metro.config.js).
  const bundles = filesUnder(path.join(output, '_expo/static/js/web'));
  const main = bundles.find((file) => /[\\/]index-[0-9a-f]+\.js$/.test(file));
  if (!main) throw Error('The marketer web bundle is missing');
  const size = fs.statSync(main).size;
  if (size > BUNDLE_BUDGET)
    throw Error(`The marketer web bundle is ${(size / 1048576).toFixed(2)} MB, over its ${(BUNDLE_BUDGET / 1048576).toFixed(1)} MB budget`);

  fs.mkdirSync(path.join(output, 'icons'), { recursive: true });
  for (const icon of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'])
    fs.copyFileSync(path.join(app, 'web', icon), path.join(output, 'icons', icon));
  await brandImages(path.join(output, 'icons'));
  fs.cpSync(path.join(app, 'web/screenshots'), path.join(output, 'screenshots'), { recursive: true });

  const assets = filesUnder(path.join(output, 'assets'));
  const font = (name) => {
    const file = assets.find((f) => new RegExp('[\\\\/]' + name + '\\.[0-9a-f]+\\.ttf$').test(f));
    if (!file) throw Error('The marketer web lost its font ' + name);
    return rel(file);
  };
  const fonts = [font('Arabic-Regular'), font('Arabic-Bold')];
  const bootSource = fs.readFileSync(path.join(app, 'web/boot.js'), 'utf8');
  const boot = '/marketer/boot.' + hashOf(bootSource).slice(0, 12) + '.js';
  fs.writeFileSync(path.join(output, path.basename(boot)), bootSource);
  fs.writeFileSync(path.join(output, 'offline.html'), fs.readFileSync(path.join(app, 'web/offline.html'), 'utf8')
    .replace('__ARABIC_REGULAR__', fonts[0]).replace('__ARABIC_BOLD__', fonts[1]));

  const page = path.join(output, 'index.html');
  fs.writeFileSync(page, finishPage(fs.readFileSync(page, 'utf8'), commit, { fonts, boot, startup: startupImages() }));
  fs.writeFileSync(path.join(output, 'manifest.webmanifest'), JSON.stringify(preview ? { ...manifest, name: 'معاينة NatureCare', start_url: '/marketer/', scope: '/marketer/', related_applications: [] } : manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(output, 'build.json'), JSON.stringify({ schema: 1, sourceCommit: commit, origin,
    backend: backend.supabaseUrl, version: require(path.join(app, 'app.json')).expo.version }, null, 2) + '\n');

  // The service worker keeps the page, the offline page, the boot script, every bundle, font and image of the app, and
  // the icons it shows; its version follows their content, so a deploy that changes them installs a new worker.
  const precache = ['/marketer/index.html', '/marketer/offline.html', boot, ...bundles.map(rel), ...assets.map(rel),
    '/marketer/icons/icon-192.png', '/marketer/icons/boot-mark.png'];
  const version = hashOf([commit, ...precache, fs.readFileSync(page, 'utf8'), fs.readFileSync(path.join(app, WORKER), 'utf8')].join('\n')).slice(0, 16);
  fs.writeFileSync(path.join(output, path.basename(WORKER)), workerSource(precache, version));

  // Every bundle and asset must sit under /marketer, the only path the domain's rules pass through.
  const html = fs.readFileSync(page, 'utf8');
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g))
    if (!url.startsWith('/marketer/')) throw Error('Marketer web reference outside /marketer: ' + url);
  for (const url of precache) if (!fs.existsSync(path.join(output, url.slice('/marketer/'.length)))) throw Error('Precached file missing: ' + url);
  console.log(`Marketer web: bundle ${(size / 1048576).toFixed(2)} MB, ${precache.length} files kept offline, worker ${version}`);
}

if (require.main === module) build().catch((problem) => { console.error(problem); process.exit(1); });
module.exports = { finishPage, workerSource, manifest, startupImages, MARKETER_WEB_ORIGIN, THEME };
