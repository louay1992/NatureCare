#!/usr/bin/env node
/* A portable visual report made from reviewed recordings of the actual app. No feature simulation or live API.
 * Build only after final QA:
 *   node scripts/build-peer-review.cjs --reviewed --transcode
 * Or select exact reviewed artifacts in a manifest:
 *   {reviewed:true, capturedAt:"...", sourceCommit:"...", groups:[{id:"cash",title:"...",summary:"...",
 *     images:[{path:"/absolute/shot.png",title:"...",caption:"..."}]}],
 *     videos:[{path:"/absolute/run.webm",title:"...",poster:"/absolute/shot.png"}]}
 *   node scripts/build-peer-review.cjs --manifest /absolute/review.json --transcode
 * --list prints discovered inputs without creating a finished report. Relative manifest paths resolve beside it.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const repo = path.resolve(__dirname, '..');
const workspace = path.dirname(repo);
const defaultOutput = path.join(workspace, 'NatureCare-Peer-Operations-Preview.html');
const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webm': 'video/webm', '.mp4': 'video/mp4', '.ttf': 'font/ttf' };
const bytesAt = file => { const stat = fs.statSync(file); if (!stat.isFile() || !stat.size) throw Error('Empty or invalid artifact: ' + file); return fs.readFileSync(file); };
const uri = (file, bytes = bytesAt(file)) => { const type = mime[path.extname(file).toLowerCase()]; if (!type) throw Error('Unsupported artifact type: ' + file); return `data:${type};base64,${bytes.toString('base64')}`; };
const actualFile = (directory, name) => { const file = path.join(directory, name); return fs.existsSync(file) && fs.statSync(file).isFile() && fs.statSync(file).size ? file : null; };

function discover({ appDirectory = path.join(repo, 'apps/captain/test-results/peer-quality'), consoleDirectory = path.join(workspace, 'peer-review-media') } = {}) {
  const images = (directory, entries) => entries.flatMap(([name, title, caption]) => {
    const file = actualFile(directory, name);
    return file ? [{ path: file, title, caption }] : [];
  });
  const motionDirectory = path.join(repo, 'apps/captain/test-results/peer-motion');
  const videos = fs.existsSync(appDirectory) ? fs.readdirSync(appDirectory).filter(name => /\.(webm|mp4)$/i.test(name))
    .map(name => actualFile(appDirectory, name)).filter(Boolean).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs) : [];
  let acceptance;
  const evidenceFile = actualFile(appDirectory, 'evidence.json');
  if (evidenceFile) acceptance = JSON.parse(fs.readFileSync(evidenceFile, 'utf8'));
  const recordedPath = acceptance?.passed === true && (acceptance.video_path || acceptance.recording);
  if (recordedPath) {
    const recorded = path.resolve(appDirectory, recordedPath);
    bytesAt(recorded);
    videos.splice(0, videos.length, recorded);
  } else if (acceptance?.passed === false) videos.splice(0);
  return {
    reviewed: false,
    capturedAt: acceptance?.created_at || null,
    sourceCommit: acceptance?.source_commit || null,
    exportIndexSha256: acceptance?.export_index_sha256 || null,
    groups: [
      { id: 'cash', title: 'التحويلات المالية', summary: 'اختيار المستلم، مراجعة المبلغ، ثم تأكيد الاستلام وإيصال العملية.', images: images(appDirectory, [
        ['01-cash-home-375.png', 'مدخل واضح من الحساب', 'الوارد والصادر ورصيد العهدة في مكان واحد.'],
        ['02-cash-review-exact-cents.png', 'مراجعة المبلغ قبل الإرسال', 'تظهر القيمة والعملة والمستلم قبل تثبيت الطلب.'],
        ['03-cash-sent-pending.png', 'طلب مرسل بانتظار الاستلام', 'يبقى الحجز ظاهراً حتى تأكيد الكابتن المستلم.'],
        ['04-cash-receive-review.png', 'تأكيد الاستلام الفعلي', 'مراجعة المبلغ قبل اعتماد نقل العهدة.'],
        ['05-cash-accepted-receipt.png', 'إيصال استلام معتمد', 'رقم ثابت وحالة واضحة بعد تأكيد العملية.'],
        ['06-cash-masked-receipt.png', 'خصوصية المبالغ', 'خيار إخفاء المبلغ يحافظ على وضوح الحالة والمرجع.'],
        ['14-proof-local-selection.png', 'مرفق استلام اختياري', 'اختيار المرفق ومراجعته قبل حفظه.'],
        ['15-proof-saved-private.png', 'المرفق محفوظ مع العملية', 'يمكن فتحه من التفاصيل وفق صلاحية الحساب.'],
      ]) },
      { id: 'stock', title: 'المناقلات المخزنية', summary: 'منتجات مصوّرة، كميات واضحة، وسلة مخصصة لمراجعة المناقلة.', images: images(appDirectory, [
        ['07-stock-basket.png', 'سلة المناقلة', 'البحث واختيار المنتجات والكميات المتاحة.'],
        ['08-stock-review.png', 'مراجعة المنتجات', 'تُراجع البنود والكمية والمستلم قبل الإرسال.'],
        ['09-stock-accepted-receipt.png', 'إيصال استلام البضاعة', 'تظهر نتيجة الموافقة في السجل المشترك.'],
      ]) },
      { id: 'cooperation', title: 'طلبات التعاون', summary: 'اطلب بضاعة من زميل، وتابع مراجعتها وتجهيز مناقلتها وإعادة الطلب من السجل.', images: images(appDirectory, [
        ['16-stock-request-pending-provider.png', 'طلب البضاعة مرسل', 'يراجع الكابتن المزوّد التوفر قبل التجهيز.'],
        ['17-provider-fulfillment-review.png', 'مراجعة تجهيز الطلب', 'تأكيد الكميات قبل إنشاء المناقلة وحجزها.'],
        ['18-stock-request-converted.png', 'تحويل الطلب إلى مناقلة', 'يبقى استلام البضاعة خطوة مستقلة حتى تصل إلى المستودع.'],
        ['19-repeat-draft-current-stock.png', 'إعادة الطلب من السجل', 'تفتح مسودة بالكميات الحالية قبل إرسال عملية جديدة.'],
      ]) },
      { id: 'admin', title: 'لوحة الإدارة', summary: 'متابعة التحويلات والمناقلات والاختلافات من اللوحة نفسها.', images: images(consoleDirectory, [
        ['console-peer-cash.png', 'متابعة التحويلات المالية', 'حالات العمليات وفلاترها ومؤشرات المتابعة.'],
        ['console-peer-cash-receipt.png', 'مطابقة وإيصال التحويل', 'تفاصيل العملية وسجل إجراءاتها.'],
        ['console-peer-stock-detail.png', 'تفاصيل المناقلة المخزنية', 'المنتجات والكميات وحالة الاستلام.'],
        ['console-peer-375.png', 'اللوحة على شاشة ضيقة', 'عرض متكيف بالعربية.'],
        ['console-peer-captain-policy.png', 'قواعد كل كابتن', 'تفعيل المسارات وضبط حدود التحويل بحسب تفويض الإدارة.'],
        ['console-peer-collaboration-report.png', 'تقارير التعاون', 'ملخص عمليات الكباتن والعهدة والمنتجات المتناقلة.'],
        ['console-peer-report-375.png', 'التقارير على الهاتف', 'الفلاتر والملخصات والتفاصيل في عرض ضيق.'],
      ]) },
      { id: 'quality', title: 'المظهر والقراءة', summary: 'لقطات من المظهر الليلي والخط الكبير وتقليل الحركة والعرض الأفقي.', images: [
        ...images(appDirectory, [
          ['10-night-large-dense-reduced-360.png', 'ليل عميق وخط كبير', 'عرض ضيق مع كثافة مدمجة وحركة مخفضة.'],
          ['11-night-large-receipt-360.png', 'قراءة الإيصال', 'المبلغ والمرجع والحالة بتدرج واضح.'],
          ['12-landscape-812.png', 'العرض الأفقي', 'عرض الرحلة مع مساحة شاشة مختلفة.'],
          ['20-landscape-form-accessible.png', 'حقول متاحة في العرض الأفقي', 'الوصول إلى حقل المبلغ وإجراء المراجعة في النافذة.'],
          ['13-offline-readonly.png', 'عند انقطاع الاتصال', 'تظل المعلومات مقروءة، ويحتاج الإرسال والتأكيد إلى عودة الاتصال.'],
        ]),
        ...images(motionDirectory, [
          ['maximum-money-after-fix-360-night-large.png', 'الأرقام الطويلة كاملة', 'تكييف حجم الخط يحفظ كل خانات المبلغ والعملة.'],
          ['logo-reduced-during-wait.png', 'انتظار بهوية NatureCare', 'الشعار الحقيقي ثابت عند تفعيل تقليل الحركة.'],
        ]),
      ] },
    ],
    videos: videos.length ? [{ path: videos[0], title: 'شاهد رحلة التشغيل', caption: 'تسجيل فعلي للتحويل المالي والمناقلة المخزنية؛ يمكنك الإيقاف والتقديم والرجوع.', poster: actualFile(appDirectory, '01-cash-home-375.png') }] : [],
  };
}

function readManifest(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')), directory = path.dirname(path.resolve(file));
  const resolve = value => value ? path.resolve(directory, value) : value;
  return {
    ...data,
    groups: (data.groups || []).map(group => ({ ...group, images: (group.images || []).map(image => ({ ...image, path: resolve(image.path) })) })),
    videos: (data.videos || []).map(video => ({ ...video, path: resolve(video.path), poster: resolve(video.poster) })),
  };
}

function buildReport(manifest, { output = defaultOutput, transcode = false, videoOutput } = {}) {
  if (manifest.reviewed !== true) throw Error('Final QA artifacts must be explicitly marked reviewed before building.');
  if (!Array.isArray(manifest.groups) || !Array.isArray(manifest.videos)) throw Error('A reviewed image/video manifest is required.');
  const ids = new Set();
  for (const group of manifest.groups) {
    if (!/^[a-z][a-z0-9-]*$/.test(group.id) || ids.has(group.id) || group.id === 'motion') throw Error('Invalid, reserved or duplicate group id.');
    ids.add(group.id);
  }
  for (const id of ['cash', 'stock', 'cooperation', 'admin']) if (!manifest.groups.find(group => group.id === id)?.images?.length) throw Error('Reviewed screenshots are missing for ' + id);
  if (!manifest.videos.length) throw Error('An actual reviewed recording is required.');
  const evidence = [];
  const embedImage = item => {
    const bytes = bytesAt(item.path), type = mime[path.extname(item.path).toLowerCase()];
    if (!type?.startsWith('image/')) throw Error('Screenshot must be an image: ' + item.path);
    evidence.push({ kind: 'image', name: path.basename(item.path), bytes: bytes.length, sha256: sha(bytes) });
    return { ...item, data: uri(item.path, bytes) };
  };
  const groups = manifest.groups.filter(group => group.images?.length).map(group => ({ ...group, images: group.images.map(embedImage) }));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'naturecare-peer-report-'));
  let videos;
  try {
    videos = manifest.videos.map((item, index) => {
      const original = bytesAt(item.path), sourceHash = sha(original);
      let file = item.path;
      if (transcode && path.extname(file).toLowerCase() !== '.mp4') {
        file = path.join(temp, `recording-${index + 1}.mp4`);
        const run = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', item.path,
          '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-c:v', 'libx264', '-preset', 'medium', '-crf', '24',
          '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', file], { encoding: 'utf8', maxBuffer: 1024 * 1024 });
        if (run.status !== 0) throw Error('Could not prepare the actual recording as H.264: ' + (run.stderr || run.error?.message || 'ffmpeg failed'));
      }
      const bytes = bytesAt(file);
      if (!mime[path.extname(file).toLowerCase()]?.startsWith('video/')) throw Error('Recording must be a video: ' + file);
      evidence.push({ kind: 'video', name: path.basename(item.path), source_bytes: original.length, source_sha256: sourceHash,
        embedded_bytes: bytes.length, embedded_sha256: sha(bytes), format: mime[path.extname(file).toLowerCase()] });
      if (videoOutput) {
        const parsed = path.parse(path.resolve(videoOutput));
        const target = index ? path.join(parsed.dir, `${parsed.name}-${index + 1}${path.extname(file)}`) : path.join(parsed.dir, `${parsed.name}${path.extname(file)}`);
        fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, bytes);
      }
      return { ...item, data: uri(file, bytes), type: mime[path.extname(file).toLowerCase()], posterData: item.poster ? uri(item.poster) : groups[0].images[0].data };
    });
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  const regular = uri(path.join(repo, 'apps/captain/assets/fonts/Alexandria-Regular.ttf'));
  const bold = uri(path.join(repo, 'apps/captain/assets/fonts/Alexandria-Bold.ttf'));
  const logo = uri(path.join(repo, 'apps/captain/assets/captain-192.png'));
  const date = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { timeZone: 'Asia/Damascus', dateStyle: 'long' }).format(new Date(manifest.capturedAt || Date.now()));
  const tabs = [...groups.map(group => ({ id: group.id, title: group.title })), { id: 'motion', title: 'الحركة والتشغيل' }];
  const cards = group => group.images.map((item, index) => `<article class="shot-card"><button class="shot" type="button" data-image="${group.id}-${index}" aria-label="تكبير: ${escape(item.title)}"><img src="${item.data}" alt="${escape(item.title)}" loading="lazy" decoding="async"><span class="expand" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M7 17 17 7M7 7h10v10"/></svg></span></button><div class="caption"><h3>${escape(item.title)}</h3>${item.caption ? `<p>${escape(item.caption)}</p>` : ''}</div></article>`).join('');
  const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>NatureCare · معاينة عمليات الكباتن</title>
<style>
@font-face{font-family:NC;src:url(${regular}) format('truetype');font-weight:400;font-display:swap}@font-face{font-family:NC;src:url(${bold}) format('truetype');font-weight:700;font-display:swap}
:root{--bg:#f6f7f2;--card:#fff;--ink:#14301f;--muted:#4a6253;--line:#dce5d8;--green:#0f4a2b;--soft:#e3efe2;--gold:#d4aa5c;--focus:#806327;--shadow:0 8px 30px #0b341d0c;--radius:24px;color-scheme:light}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.85 NC,system-ui,sans-serif}button,a,video{font:inherit}button,a{-webkit-tap-highlight-color:transparent}button{cursor:pointer}button:focus-visible,a:focus-visible,video:focus-visible{outline:3px solid var(--focus);outline-offset:4px}.wrap{width:min(1200px,100%);margin-inline:auto;padding-inline:clamp(16px,4vw,40px)}.top{padding-block:22px 18px;border-bottom:1px solid var(--line)}.brand{display:flex;gap:12px;align-items:center}.brand img{width:52px;height:52px;border-radius:16px}.brand strong{font-size:20px}.brand small{display:block;color:var(--muted);font-size:13px}.status{margin-inline-start:auto;background:var(--soft);border:1px solid var(--line);border-radius:100px;padding:5px 14px;font-size:13px;color:var(--green);white-space:nowrap}.intro{padding-block:26px 18px;display:flex;gap:30px;align-items:flex-start;justify-content:space-between}.intro h1{font-size:clamp(27px,4vw,40px);line-height:1.6;margin:0 0 8px;max-width:760px;letter-spacing:-.4px}.intro p{color:var(--muted);margin:0;max-width:720px}.intro .play{flex-shrink:0;margin-top:12px}.play{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:48px;border:1px solid var(--green);border-radius:16px;background:var(--green);color:#fff;padding:10px 20px;text-decoration:none;font-weight:700}.play:active{opacity:.85;transform:scale(.98)}.play-icon{font-size:16px}.note{display:flex;gap:10px;align-items:center;color:var(--green);font-size:13px;padding:10px 14px;background:var(--soft);border-radius:14px;margin-block:0 22px}.note-dot{width:7px;height:7px;flex:0 0 7px;border-radius:50%;background:var(--green)}.tabs-shell{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);z-index:10}.tabs{display:flex;gap:8px;overflow:auto;padding-block:12px;scrollbar-width:thin}.tab{min-height:48px;white-space:nowrap;border:1px solid var(--line);background:var(--card);color:var(--muted);padding:8px 18px;border-radius:16px;font-weight:700;transition:background .16s,color .16s}.tab[aria-selected=true]{color:var(--green);background:var(--soft);border-color:var(--green)}main{padding-block:24px 32px}.section-head{display:flex;gap:20px;justify-content:space-between;align-items:flex-start;margin-block:0 18px}.section-head h2{font-size:23px;margin:0 0 4px}.section-head p{margin:0;color:var(--muted);max-width:820px}.section-head .count{color:var(--muted);font-size:13px;white-space:nowrap;margin-top:10px}.gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;align-items:start}.shot-card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;box-shadow:var(--shadow)}.shot{display:block;width:100%;padding:0;border:0;border-bottom:1px solid var(--line);background:#e9eee5;position:relative;min-height:200px;overflow:hidden}.shot img{display:block;width:100%;height:420px;object-fit:contain;object-position:top center;transition:transform .2s ease}.shot:active img{transform:scale(.985)}.expand{position:absolute;inset-inline-start:12px;bottom:12px;background:var(--card);color:var(--green);border:1px solid var(--line);border-radius:12px;width:34px;height:34px;display:grid;place-items:center;box-shadow:var(--shadow);font-family:system-ui}.caption{padding:14px 16px 16px}.caption h3{margin:0 0 3px;font-size:16px}.caption p{margin:0;color:var(--muted);font-size:14px}.gallery.admin{grid-template-columns:repeat(2,minmax(0,1fr))}.gallery.admin .shot img{height:360px}.video-card{display:grid;grid-template-columns:minmax(260px,460px) minmax(0,1fr);gap:28px;align-items:center;padding:22px;background:var(--card);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);margin-bottom:18px}.video-card video{display:block;width:100%;max-height:74svh;min-height:260px;background:#0b1410;border-radius:18px}.video-text h3{margin:0 0 8px;font-size:23px}.video-text p{margin:0 0 16px;color:var(--muted)}.video-points{list-style:none;padding:0;margin:0;display:grid;gap:12px}.video-points li{padding-right:18px;position:relative}.video-points li:before{content:"";position:absolute;right:0;top:.72em;width:6px;height:6px;border-radius:50%;background:var(--gold)}footer{border-top:1px solid var(--line);padding-block:20px 28px;color:var(--muted);font-size:13px}footer strong{color:var(--ink)}footer p{margin:6px 0}footer .stamp{font-size:12px}.panel[hidden]{display:none}.panel:not([hidden]){animation:appear .2s ease-out}@keyframes appear{from{opacity:.6;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}dialog{border:1px solid var(--line);border-radius:24px;background:var(--card);color:var(--ink);padding:0;max-width:min(96vw,1320px);width:min(96vw,1320px);max-height:94svh;box-shadow:0 24px 100px #0006}dialog::backdrop{background:#03130dc4;backdrop-filter:blur(6px)}.zoom-head{display:grid;gap:8px;padding:12px 18px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--card);z-index:1}.zoom-heading{display:flex;align-items:center;gap:12px}.zoom-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.zoom-tools button{min-width:44px;min-height:44px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--green);padding:4px 12px}.zoom-tools button:disabled{opacity:.45;cursor:default}.zoom-tools output{font:13px system-ui,sans-serif;color:var(--muted);margin-inline-start:auto}.zoom-head h2{font-size:17px;margin:0;flex:1}.close{min-width:48px;min-height:48px;border:1px solid var(--line);border-radius:14px;background:var(--soft);color:var(--green);font-size:25px;line-height:1}.zoom-body{padding:12px;max-height:74svh;overflow:auto;background:var(--bg)}.zoom-body img{display:block;width:auto;max-width:100%;height:auto;max-height:none;margin-inline:auto}.zoom-caption{padding:8px 20px 16px;font-size:14px;color:var(--muted);margin:0}.skip{position:absolute;top:-100px;right:16px;z-index:30;padding:12px;background:var(--card);color:var(--green)}.skip:focus{top:12px}
@media(max-width:900px){.gallery{grid-template-columns:repeat(2,minmax(0,1fr))}.video-card{grid-template-columns:minmax(0,1fr);gap:18px}.video-card video{max-height:64svh}.intro{gap:16px}.intro .play{max-width:180px}}@media(max-width:560px){.top{padding-block:16px}.brand img{width:44px;height:44px}.brand strong{font-size:17px}.status{padding:3px 10px;font-size:12px}.intro{display:block;padding-block:20px 16px}.intro .play{margin-top:16px;max-width:none}.intro h1{font-size:27px}.tabs{padding-block:10px;gap:6px}.tab{padding:8px 14px;font-size:14px}.section-head{display:block}.section-head .count{display:none}.gallery,.gallery.admin{grid-template-columns:minmax(0,1fr);gap:16px}.shot img{height:min(124vw,500px)}.gallery.admin .shot img{height:auto;max-height:500px}.video-card{padding:14px}.video-text h3{font-size:20px}.note{align-items:flex-start}.note-dot{margin-top:9px}}
@media(max-height:500px){.zoom-body{max-height:54svh}}
@media(prefers-color-scheme:dark){:root{--bg:#0b1410;--card:#14211b;--ink:#eef3ec;--muted:#a9bab0;--line:#31483a;--green:#9bd6b0;--soft:#1d3127;--gold:#e2bd73;--focus:#e2bd73;--shadow:0 8px 30px #0002;color-scheme:dark}.play{background:#2e7d55;border-color:#2e7d55;color:#fff}.shot{background:#0e1b14}}@media(prefers-reduced-motion:reduce){*,*:before,*:after{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
</style></head><body><a class="skip" href="#content">انتقل إلى المعاينة</a><header class="top"><div class="wrap brand"><img src="${logo}" alt="شعار كابتن NatureCare"><div><strong>NatureCare</strong><small>معاينة تشغيل ببيانات تجريبية معزولة</small></div><span class="status">جاهز للمراجعة</span></div></header>
<div class="wrap"><section class="intro"><div><h1>عمليات أوضح بين الكباتن.</h1><p>رحلتا نقل العهدة المالية ومناقلة المنتجات، من الاختيار والمراجعة إلى الاستلام والإيصال، مع متابعة الإدارة.</p></div><button class="play" type="button" data-open-video><svg class="play-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m8 5 11 7-11 7Z"/></svg>شاهد الحركة</button></section><div class="note"><span class="note-dot" aria-hidden="true"></span><span>الصور والتسجيل مأخوذة من الواجهة الفعلية. افتح أي لقطة لتكبيرها، أو شغّل الفيديو لمراجعة الحركة.</span></div></div>
<nav class="tabs-shell" aria-label="أقسام المعاينة"><div class="wrap tabs" role="tablist" aria-label="مسارات العمل">${tabs.map((tab, index) => `<button type="button" role="tab" class="tab" id="tab-${tab.id}" aria-controls="panel-${tab.id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}" data-tab="${tab.id}">${escape(tab.title)}</button>`).join('')}</div></nav>
<main class="wrap" id="content" tabindex="-1">${groups.map((group, index) => `<section class="panel" role="tabpanel" id="panel-${group.id}" aria-labelledby="tab-${group.id}" ${index ? 'hidden' : ''}><div class="section-head"><div><h2>${escape(group.title)}</h2><p>${escape(group.summary || '')}</p></div><span class="count">${group.images.length} لقطات فعلية</span></div><div class="gallery ${group.id === 'admin' ? 'admin' : ''}">${cards(group)}</div></section>`).join('')}
<section class="panel" role="tabpanel" id="panel-motion" aria-labelledby="tab-motion" hidden><div class="section-head"><div><h2>الحركة كما ظهرت أثناء التشغيل</h2><p>تسجيل الرحلة الفعلية؛ حركة الإرسال تختلف عن اعتماد الاستلام، وتظهر النتيجة بعد نجاح العملية.</p></div></div>${videos.map(video => `<article class="video-card"><video controls playsinline preload="metadata" poster="${video.posterData}" aria-label="${escape(video.title || 'تسجيل التشغيل')}"><source src="${video.data}" type="${video.type}">متصفحك لا يدعم عرض الفيديو المضمّن.</video><div class="video-text"><h3>${escape(video.title || 'تسجيل التشغيل')}</h3><p>${escape(video.caption || 'تسجيل فعلي من الواجهة ببيانات تجريبية معزولة.')}</p><ul class="video-points"><li>اختيار المستلم ومراجعة المبلغ أو سلة المنتجات.</li><li>طلب معلّق واضح، ثم تأكيد الاستلام والإيصال.</li><li>انتقالات الشاشات والأيقونات والانتظار وظهور النتيجة.</li></ul></div></article>`).join('')}</section></main>
<footer><div class="wrap"><strong>حدود هذه المعاينة</strong><p>هذه صفحة تعرض أدلة تشغيل مصوّرة، ولا تنفذ عمليات مالية أو مخزنية. لا تثبت الصور والتسجيل تثبيت Android أو لوحة مفاتيحه أو TalkBack أو أداء هاتف فعلي.</p><p class="stamp">${escape(date)} · بتوقيت دمشق · NatureCare</p></div></footer>
<dialog id="zoom" aria-labelledby="zoom-title"><div class="zoom-head"><div class="zoom-heading"><h2 id="zoom-title"></h2><button class="close" type="button" aria-label="إغلاق الصورة">×</button></div><div class="zoom-tools"><button type="button" data-zoom="in" aria-label="تكبير الصورة">+</button><button type="button" data-zoom="out" aria-label="تصغير الصورة">−</button><button type="button" data-zoom="actual" aria-label="عرض الصورة بحجمها الأصلي">100%</button><button type="button" data-zoom="fit">احتواء</button><output id="zoom-level" aria-label="نسبة عرض الصورة"></output></div></div><div class="zoom-body" tabindex="0" role="region" aria-label="الصورة المكبرة القابلة للتمرير"><img id="zoom-image" alt=""></div><p class="zoom-caption" id="zoom-caption"></p></dialog>
<script>
(()=>{const tabs=Array.from(document.querySelectorAll('[data-tab]')),panels=Array.from(document.querySelectorAll('[role="tabpanel"]')),dialog=document.getElementById('zoom'),zoomImage=document.getElementById('zoom-image'),zoomBody=dialog.querySelector('.zoom-body');let previous=null;
function activate(id,focus){tabs.forEach(tab=>{const selected=tab.dataset.tab===id;tab.setAttribute('aria-selected',String(selected));tab.tabIndex=selected?0:-1;if(selected&&focus)tab.focus()});panels.forEach(panel=>panel.hidden=panel.id!=='panel-'+id);if(id!=='motion')document.querySelectorAll('video').forEach(v=>v.pause())}
tabs.forEach((tab,index)=>{tab.addEventListener('click',()=>activate(tab.dataset.tab,false));tab.addEventListener('keydown',event=>{let next;if(event.key==='ArrowLeft')next=(index+1)%tabs.length;if(event.key==='ArrowRight')next=(index+tabs.length-1)%tabs.length;if(event.key==='Home')next=0;if(event.key==='End')next=tabs.length-1;if(next!==undefined){event.preventDefault();activate(tabs[next].dataset.tab,true)}})});
document.querySelector('[data-open-video]').addEventListener('click',()=>{activate('motion',true);document.querySelector('.tabs-shell').scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})});
function zoom(mode){if(!zoomImage.naturalWidth)return;const fit=Math.min(zoomImage.naturalWidth,zoomBody.clientWidth-24),current=zoomImage.getBoundingClientRect().width;let next=mode==='fit'?fit:mode==='actual'?zoomImage.naturalWidth:current*(mode==='in'?1.4:1/1.4);next=Math.max(fit,Math.min(zoomImage.naturalWidth*4,next));zoomImage.style.maxWidth='none';zoomImage.style.width=next+'px';document.getElementById('zoom-level').textContent=Math.round(next/zoomImage.naturalWidth*100)+'%';dialog.querySelector('[data-zoom="out"]').disabled=next<=fit+1;dialog.querySelector('[data-zoom="in"]').disabled=next>=zoomImage.naturalWidth*4-1;if(mode==='fit'){zoomBody.scrollTop=0;zoomBody.scrollLeft=0}}
dialog.querySelectorAll('[data-zoom]').forEach(button=>button.addEventListener('click',()=>zoom(button.dataset.zoom)));zoomImage.addEventListener('load',()=>zoom('fit'));
document.querySelectorAll('[data-image]').forEach(button=>button.addEventListener('click',()=>{const img=button.querySelector('img'),card=button.closest('article');zoomImage.style.width='';zoomImage.style.maxWidth='100%';zoomImage.src=img.src;zoomImage.alt=img.alt;document.getElementById('zoom-title').textContent=card.querySelector('h3').textContent;document.getElementById('zoom-caption').textContent=card.querySelector('.caption p')?.textContent||'';previous=button;dialog.showModal();requestAnimationFrame(()=>zoom('fit'))}));
dialog.querySelector('.close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close()}});dialog.addEventListener('close',()=>{zoomImage.removeAttribute('src');previous?.focus()});
})();
</script></body></html>`;
  fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
  fs.writeFileSync(output, html);
  const result = bytesAt(output);
  return { output: path.resolve(output), size_bytes: result.length, sha256: sha(result), screenshots: groups.reduce((n, group) => n + group.images.length, 0), videos: videos.length, captured_at: manifest.capturedAt || null, source_commit: manifest.sourceCommit || null, export_index_sha256: manifest.exportIndexSha256 || null, evidence };
}

function main(argv) {
  const options = {}; const allowed = new Set(['--manifest', '--output', '--video-output', '--app-directory', '--console-directory']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help') { console.log('Build reviewed actual UI screenshots and video into one self-contained HTML report.\n\nnode scripts/build-peer-review.cjs --reviewed --transcode\nnode scripts/build-peer-review.cjs --manifest /absolute/reviewed.json --transcode\n\nOptions: --list, --reviewed, --transcode, --output, --video-output, --app-directory, --console-directory'); return; }
    if (['--reviewed', '--transcode', '--list'].includes(arg)) options[arg.slice(2)] = true;
    else if (allowed.has(arg) && argv[i + 1] && !argv[i + 1].startsWith('--')) options[arg.slice(2)] = path.resolve(argv[++i]);
    else throw Error('Unknown or incomplete option: ' + arg);
  }
  const manifest = options.manifest ? readManifest(options.manifest) : discover({ appDirectory: options['app-directory'], consoleDirectory: options['console-directory'] });
  if (options.list) { console.log(JSON.stringify(manifest, null, 2)); return; }
  if (options.reviewed) manifest.reviewed = true;
  console.log(JSON.stringify(buildReport(manifest, { output: options.output || defaultOutput, transcode: !!options.transcode, videoOutput: options['video-output'] }), null, 2));
}
if (require.main === module) { try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; } }
module.exports = { discover, readManifest, buildReport };
