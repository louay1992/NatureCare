import fs from 'node:fs';
import path from 'node:path';

const prefix = '/captain-app/';
const origin = 'https://captain.nature-care.net';
const backend = 'https://kppfaheorfkpifihjcpw.supabase.co';

export function exportEnv(env, commit) {
  if (env.CONTEXT !== 'production' || !/^[0-9a-f]{40}$/.test(commit) ||
      (env.COMMIT_REF && env.COMMIT_REF !== commit))
    throw Error('Captain web needs the production checkout at the deploy commit');
  return {
    ...env, EXPO_NO_TELEMETRY: '1', EXPO_NO_DOTENV: '1', EXPO_PUBLIC_SOURCE_COMMIT: commit,
    CAPTAIN_WEB_PRODUCTION: '1', CAPTAIN_PREVIEW: '0', CAPTAIN_QUICK_PREVIEW: '0',
    NATURECARE_SHARED_PREVIEW: '0', CAPTAIN_WEB_DEPLOY_PREVIEW: '0', EXPO_PUBLIC_ACCEPTANCE_LOCAL: '0',
    EXPO_PUBLIC_PEER_REVIEW: '0', EXPO_PUBLIC_TSA_REVIEW: '0', EXPO_PUBLIC_KIT_GALLERY: '0',
  };
}

export function preparePage(dir, commit) {
  const page = path.join(dir, 'index.html');
  const html = fs.readFileSync(page, 'utf8');
  const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  if (!html.includes('<html lang="en">') || !html.includes('shrink-to-fit=no') || !assets.length ||
      assets.some(file => !file.startsWith(prefix) || file.includes('..') ||
        !fs.existsSync(path.join(dir, file.slice(prefix.length)))))
    throw Error('Unexpected Expo page or misplaced captain assets');
  // Scan lazy chunks too. A review build, stale transform cache or missing real auth must fail publication.
  const js = fs.readdirSync(dir, { recursive: true }).filter(file => file.endsWith('.js'))
    .map(file => fs.readFileSync(path.join(dir, file), 'utf8')).join('\n');
  if (![commit, backend, 'sb-captain-native-auth', 'captain_sale_directory', 'captain_quick_count_enabled']
        .every(value => js.includes(value)) ||
      /TEST-ONLY-NOT-A-WALLET|demo-sender@example\.test|preview-fixture|sb_publishable_peer_acceptance_local_only|hhlxiiflagorbnodmhed/.test(js))
    throw Error('Captain web is not the expected live app');
  // The legacy /captain.html installation keeps its own identity and scope.
  const name = 'كابتن NatureCare';
  const theme = '#0A4A24';
  const icons = [192, 512].map(size => {
    const file = 'captain-' + size + '.png';
    fs.copyFileSync(new URL('../../apps/captain/assets/' + file, import.meta.url), path.join(dir, file));
    return { src: prefix + file, sizes: size + 'x' + size, type: 'image/png' };
  });
  fs.writeFileSync(path.join(dir, 'manifest.webmanifest'), JSON.stringify({
    id: prefix, start_url: prefix, scope: prefix, name, short_name: 'الكابتن',
    lang: 'ar', dir: 'rtl', display: 'standalone', theme_color: theme, background_color: '#FFFFFF', icons,
  }) + '\n');
  const install = '<link rel="manifest" href="' + prefix + 'manifest.webmanifest">' +
    '<link rel="apple-touch-icon" href="' + icons[0].src + '">' +
    '<meta name="theme-color" content="' + theme + '">' +
    '<meta name="mobile-web-app-capable" content="yes">' +
    '<meta name="apple-mobile-web-app-capable" content="yes">' +
    '<meta name="apple-mobile-web-app-title" content="' + name + '">';
  // React Native lays out the RTL rows itself, including portal sheets mounted directly in body.
  const stamp = '<meta name="source-commit" content="' + commit + '"><meta name="robots" content="noindex,nofollow">';
  fs.writeFileSync(page, html.replace('<html lang="en">', '<html lang="ar">')
    .replace('shrink-to-fit=no', 'shrink-to-fit=no, viewport-fit=cover')
    .replace('</head>', stamp + install + '</head>')
    .replace(/<noscript>[^<]*<\/noscript>/, '<noscript>فعّل JavaScript لتشغيل تطبيق الكابتن.</noscript>'));
  fs.writeFileSync(path.join(dir, 'build.json'), JSON.stringify({ schema: 1, sourceCommit: commit, origin, baseUrl: prefix }) + '\n');
}
