const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const {execFileSync}=require('node:child_process');
const {textSizeStyles,textSizeScript}=require('./console-text-size.cjs');
const {withoutNotes}=require('./console-notes.cjs');
const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:__dirname,encoding:'utf8'}).trim();
const sourceBuild=Number(execFileSync('git',['show','-s','--format=%ct','HEAD'],{cwd:__dirname,encoding:'utf8'}).trim());
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const deployPreview = require('./shared-preview-config.cjs').loadDeployPreview();
const productionAdminAi = process.env.CONTEXT === 'production' && process.env.NATURECARE_ADMIN_AI_ENABLED === '1';
const captainFiles = [
  'diagnostics-core.js', 'diagnostics-bootstrap.js', 'captain.html', 'live-core.js', 'captain-live.js', 'captain-app.js', 'captain.css', 'manifest-captain.json',
  'app-config.js', 'auth-session.js', 'native-push.js', 'app-updates.js', 'app-updates.css',
  'push-client.js', 'push-diagnostics.js', 'notification-center.js', 'notification-center.css',
  'mobile-ui.js', 'mobile.css', 'app-refresh.js', 'app-refresh.css', 'offline-data.js',
  'offline-data.css', 'subscription-access.js', 'subscription-access.css', 'sw.js',
  'vendor/supabase.js', 'vendor/SUPABASE-LICENSE.txt', 'vendor/supabase-version.json',
];
const files = ['order/index.html','order/review.css','order/review.js','order/page.js','order/page.css', ...captainFiles, 'index.html', '.well-known/assetlinks.json',
  'syrian-mobile.js',
  'owner-operations.js', 'owner-invitations.js', 'owner.html', 'owner-app.js', 'owner-dashboard.js',
  'owner.css', 'owner-mfa.js', 'owner-cache.html', 'owner-cache.js', 'subscription-utils.js',
  'admin-subscription.css', 'account-setup.html', 'account-setup.js', 'account-setup.css'];
files.push('console-format.js','console-search.js','console-postponed.js','console-contact.js','console-followup-result.js','console-customer.css');
files.push('console-parts.js','console-state.js','console-home-work.js','console-drafts.js');
files.push('console-list-work.js','console-shortcuts.js','console-list-work.css');
files.push('console-sort.js','console-sort.css','console-list-steps.js');
files.push('console-order-steps.js','console-captain-choice.js','console-step-window.js','console-order-steps.css');
files.push('console-product-prices.js','console-product-prices.css');
files.push('console-pickup-cash.js','console-pickup-choice.js','console-pickup-cash.css');
files.push('console-links.js','console-filters.js');
files.push('console-version.js','console-version.css');
files.push('console-launch.js','console-kept.js','catalogue-planning.js','console-launch.css');
files.push('console-express.js','console-express-settings.js','console-express.css');
files.push('console-gallery-plans.js','console-gallery-plans.css');
files.push('console-customer-thresholds.js');
files.push('console-grants.js','console-access-sets.js','console-access-sets.css');
files.push('console-order-page.js','console-number-orders.js','console-number-orders.css');
files.push('console-speed.js','vendor/web-vitals.js','vendor/WEB-VITALS-LICENSE.txt','vendor/web-vitals-version.json');
files.push('console-record-bar.js','console-way.js','console-queue.js','console-audit.js','console-decisions.js');
files.push('console-waiting.js','console-notices.js','console-notices.css');
files.push('console-live.js','console-live-view.js','console-live.css','console-home-live.js');
files.push('console-feedback.js','console-errors.js','console-access.js','console-feedback.css');
files.push('console-runout.js','console-stock-days.js','console-stock-days.css','console-leadership-api.js');
files.push('console-decision-reply.js','console-decision-reply.css');
files.push('console-pass.js','console-pass-page.js','console-pass.css');
files.push('console-evening.js','console-evening-page.js','console-evening.css');
files.push('console-sheets.js','console-results.js','console-phone-lists.js','console-phone-lists.css');
files.push('console-daily-search.js','console-picker.js','console-daily-sequence.js','console-team-work.js','console-team-work.css','console-daily-home.js','console-daily-home.css','console-daily-nav.js','console-daily-nav.css','console-daily-profile.js','console-daily-profile.css','console-daily-tables.js','console-daily-tables.css','console-daily-views.js','console-daily-views.css');
files.push('console-presentation.js','console-presentation.css','console-records-polish.css','console-overview.css');
files.push('console-coverage.js','console-shipping.js','console-invest.js','console-invest-views.js','console-invest-sheets.js','console-invest-product.js','console-peer-reports.js','console-peer-transfers.js','console-diagnostics.js','diagnostics.html','diagnostics-page.js','console-inventory.js','console-stock.js','console-invoice-editor.js','console-transfers.js','console-supply.js','console-availability.js','console-wait-supply.js','console.html', 'console.css', 'console-admin-ai.css', 'console-admin-ai.js', 'console-admin-ai-settings.js', 'console-app.js', 'console-model.js', 'console-data.js', 'console-permissions.js',
  'mobile-number.js','staff-fields.js', 'staff-access.html','staff-access.js','marketer-app-links.js','console-forms.js', 'console-supervisor-pricing.js', 'console-order-create.js', 'console-views.js', 'console-profitability.js', 'console-profitability.css', 'console-financial-statements.js', 'console-custody-reconciliation.js', 'console-custody-export.js', 'console-custody-followups.js', 'console-custody-reconciliation.css', 'console-users.js', 'console-teams.js', 'console-leadership.js', 'console-leadership.css', 'console-orders.js', 'console-personal-returns.js', 'console-order-returns.js', 'console-exchanges.js', 'console-exchange-views.js', 'console-exchanges.css', 'console-catalogue.js', 'console-gallery.js', 'catalogue-cover.js', 'console-home.js', 'console-practice.js', 'console-training.html',
  'console-training.js', 'console-training.css', 'console-home-cards.js', 'console-sales-programme.js', 'console-club-api.js', 'console-club-views.js', 'console-club-centre.js', 'console-prize-config.js', 'console-monthly-activity.js', 'console-monthly-activity-views.js', 'console-goal-wizard.js', 'console-goals-admin.js', 'console-goals-admin-views.js', 'console-ad-funding.js', 'console-ad-creative.js', 'console-ad-partner-kit.js', 'console-ad-partner-space.js', 'console-ad-partner-accounts.js', 'console-ad-partner-calculator.js', 'console-branding.js', 'console-captain-ops.js', 'console-captain-requests.js', 'console-incentives.js', 'console-incentive-settings.js','console-otp-window.js', 'console-transition.js', 'console-ambience.js', 'console-ambience-art.js', 'console-ambience-core.js', 'console-ui.js', 'console-pager.js', 'console-charts.js', 'console-shell.js', 'manifest-console.json');
files.push('console-excel.js','console-excel-worker.js','console-thumbnail-worker.js','console-financial-export.js','console-financial-print.js','console-financial-print.html');
files.push('console-intros.js','console-intros.css');
files.push('console-plus-draw.js','console-plus-draw-editor.js','console-plus-draw-art.js','console-plus-draw.css');
files.push('console-backups.js','console-backups.css');
files.push('console-start.js','console-tsa.js','console-tsa.css');
if(deployPreview) files.push('tsa-review/index.html','tsa-review/review.js','tsa-review/review.css',
  ...fs.readdirSync(path.join(root,'tsa-review/tour')).map(name=>'tsa-review/tour/'+name));
files.push('owner-health.js','owner-health.css','packages/naturecare-ui/src/app-timing.js');
files.push('health.html','health.js','health.css');
files.push('packages/naturecare-ui/src/limited-fetch.js','console-webp.js');
files.push('console-nature-ai.js','console-nature-ai.css');
files.push('console-downloads.js','console-downloads.css','console-downloads-feed.js','console-downloads-media.js','console-downloads-media.css');
files.push('console-push-sw.js','console-push.js','console-push.css');
files.push('console-telecom-sw.js','console-telecom.js','console-telecom-views.js','console-telecom-pricing.js','console-telecom.css');
for (const file of fs.readdirSync(path.join(root,'console-assets'),{withFileTypes:true})) {
  if (file.isFile()) files.push('console-assets/'+file.name);
}
files.push('console-assets/telecom/mtn.webp','console-assets/telecom/syriatel.png');
for (let i=0; i<8; i++) files.push('packages/naturecare-ui/src/studio/plate-'+i+'.webp');
files.push('packages/naturecare-ui/src/studio/design-art.js','packages/naturecare-ui/src/studio/studio-scenes.webp','console-design-studio.js','console-design-studio.css');
// The seasonal scenes the console previews (console-ambience-art.js imports them at the same relative path): every
// .js file of the shared description, so a new scene file ships without touching this list.
const ambienceDir = 'packages/naturecare-ui/src/ambience';
for (const name of fs.readdirSync(path.join(root, ambienceDir)).sort()) if (name.endsWith('.js')) files.push(ambienceDir + '/' + name);
const { FLOWER_VIEWBOX, FLOWER_GREEN, FLOWER_PETALS } = require('../packages/naturecare-ui/src/flower.ts');
const adsFlower = 'console-assets/ads-flower.svg';
for (const name of fs.readdirSync(path.join(root, 'icons'))) if (name.endsWith('.png')) files.push('icons/' + name);
// Netlify can restore files added to a previous publish directory. Rebuild our generated output.
if (path.relative(root, output) !== 'dist' || (fs.existsSync(output) && fs.lstatSync(output).isSymbolicLink())) throw new Error('Unsafe web output path');
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
// The notes of the console's styles are for whoever edits them: a fifth of what the first visit would carry.
const withoutStyleNotes=text=>text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/\n?/g,part=>part.startsWith('/*')?'':part);
const sourceOf=file=>fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r\n','\n');
const scripts=withoutNotes(Object.fromEntries(files.filter(file=>/^console[^/]*\.js$/.test(file)).map(file=>[file,sourceOf(file)])));
for (const file of files) {
  const destination = path.join(output, file);
  const source = path.join(root, file === 'diagnostics-core.js' ? 'supabase/functions/_shared/diagnostics-core.js' : file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  const sized=/^console[^/]*\.css$/.test(file)?text=>textSizeStyles(withoutStyleNotes(text)):file in scripts?()=>textSizeScript(scripts[file]):text=>text;
  if(/\.(html|js|css|json|txt)$/.test(file))fs.writeFileSync(destination,sized(fs.readFileSync(source,'utf8').replaceAll('\r\n','\n')));
  else fs.copyFileSync(source, destination);
  if(file.endsWith('.html')){
    const adminAiMeta=file==='console.html'&&productionAdminAi
      ? '<meta name="naturecare-admin-ai-origin" content="https://dashboard.nature-care.net">' : '';
    const metadata=`<meta name="source-commit" content="${sourceCommit}"><meta name="diagnostics-build" content="${sourceBuild}">${adminAiMeta}`;
    fs.writeFileSync(destination,fs.readFileSync(destination,'utf8').replace('</head>',metadata+'</head>'));
  }
}
// Set the target before hashing the offline captain shell.
if (deployPreview) {
  fs.writeFileSync(path.join(output, 'app-config.js'), 'globalThis.DELIVERY_CONFIG = Object.freeze(' + JSON.stringify(deployPreview) + ');\n');
}
// Render the same traced logo used in the apps from its shared source.
fs.writeFileSync(path.join(output, adsFlower), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${FLOWER_VIEWBOX}"><path fill="${FLOWER_GREEN}" fill-rule="evenodd" d="${FLOWER_PETALS}"/></svg>
`);
files.push(adsFlower,'order/flower.svg','order/config.js');
fs.copyFileSync(path.join(output, adsFlower),path.join(output,'order/flower.svg'));
fs.copyFileSync(path.join(output,'app-config.js'),path.join(output,'order/config.js'));
fs.copyFileSync(require.resolve('exceljs/dist/exceljs.min.js'),path.join(output,'vendor/exceljs.min.js'));
fs.copyFileSync(require.resolve('exceljs/LICENSE'),path.join(output,'vendor/EXCELJS-LICENSE.txt'));
files.push('vendor/exceljs.min.js','vendor/EXCELJS-LICENSE.txt');
const shellFiles = [...captainFiles, ...files.filter(name => name.startsWith('icons/captain-')).sort()];
const hash = createHash('sha256');
for (const name of shellFiles) hash.update(name + '\n').update(fs.readFileSync(path.join(output, name)));
const version = hash.digest('hex');
const page = path.join(output, 'captain.html');
fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace('content="__APP_BUILD__"', 'content="' + version + '"'));
const captain = {version, files: shellFiles.map(name => ({
  url: '/' + name, sha256: createHash('sha256').update(fs.readFileSync(path.join(output, name))).digest('hex'),
}))};
for (const [name, data] of Object.entries({
  'app-version.json': {schema: 1, captain: version},
  'offline-shell-manifest.json': {schema: 1, captain},
})) {
  fs.writeFileSync(path.join(output, name), JSON.stringify(data) + '\n');
  files.push(name);
}
function verify(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) verify(absolute);
    else if (!files.includes(path.relative(output, absolute).split(path.sep).join('/'))) throw new Error('Unexpected file in web output: ' + entry.name);
  }
}
verify(output);
console.log('Prepared ' + files.length + ' public assets in dist/');
