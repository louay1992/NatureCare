import { downloadMediaURL, downloadUpload } from './console-downloads-feed.js';
import { escapeHTML as E } from './console-model.js';
import { createLeaveGuard, working } from './console-feedback.js';

const groups = [
  ['المسوّقة', {browse:'المعرض', catalog:'المنتجات', price:'التسعير', review:'مراجعة الأسعار',
    spf:'تفاصيل المنتج', basket:'السلّة', orders:'الطلبات', wallet:'الرصيد', plus:'مكافآتي',
    targets:'أهدافي', finish:'قصّة إنجازي', protect:'الأمان'}],
  ['مشرفة الفريق', {team:'فريقي', finance:'الأرباح', invite:'دعوة مسوّقة', switch:'إدارة الفرق',
    gift:'المكافآت', assist:'الدعم', newgoal:'تحدّي الفريق', social:'ربط صفحة', ads:'الإعلانات'}],
  ['دليل التثبيت', {test0:'تثبيت تطبيق المسوّقة', test1:'تثبيت تطبيق المشرفة'}],
];
const labels = Object.assign({}, ...groups.map(([, items]) => items));
const original = key => 'https://downloads.nature-care.net/screens/' + key + '.webp';
const icon = name => `<svg aria-hidden="true" class="icon"><use href="/console-assets/icons.svg#${name}"></use></svg>`;
const button = (action, glyph, text, primary = false) =>
  `<button type="button" class="ncdm-btn${primary?' ncdm-primary':''}" data-ncdm="${action}">${icon(glyph)}<span>${E(text)}</span></button>`;
const imageTypes = { 'image/png':'png', 'image/webp':'webp', 'image/jpeg':'jpg' };
const MiB = 1024 ** 2;

// Do not trust a renamed file. Playback/decoding is checked again in the preview before upload.
export async function checkDownloadMedia(file, video) {
  const limit = video ? 40 : 4;
  if (file.size < 12 || file.size > limit * MiB) throw Error(`يلزم اختيار ملف غير فارغ حجمه حتى ${limit} ميغابايت.`);
  const b = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  const ascii = (offset, length) => String.fromCharCode(...b.slice(offset, offset + length));
  const match = video
    ? file.type === 'video/mp4' && ascii(4,4) === 'ftyp' && /^(iso.|mp4[12]|avc1|M4V |dash|MSNV)/.test(ascii(8,4))
    : (file.type === 'image/jpeg' && b[0] === 255 && b[1] === 216 && b[2] === 255)
      || (file.type === 'image/png' && ascii(0,8) === '\x89PNG\r\n\x1a\n')
      || (file.type === 'image/webp' && ascii(0,4) === 'RIFF' && ascii(8,4) === 'WEBP');
  if (!match) throw Error(video ? 'يلزم اختيار فيديو MP4 متوافق مع المتصفّح.' : 'يلزم اختيار صورة سليمة بصيغة JPG أو PNG أو WebP.');
  return video ? 'mp4' : imageTypes[file.type];
}

export function mountDownloadMedia({host, content, changed, busy, notify, leaveGuard = createLeaveGuard()}) {
  const {screens, stories} = content;
  let key = 'browse', closeEditor, disposed = false;
  const find = selector => host.querySelector(selector);
  async function urlFor(id) {
    if (!id) return original(key);
    return downloadMediaURL(id);
  }
  function showScreen() {
    const id = screens[key], frame = find('.ncdm-phone');
    const preview = new Image();
    preview.alt = 'معاينة ' + labels[key];
    frame.replaceChildren(preview);
    frame.setAttribute('aria-busy', 'true');
    find('.ncdm-origin').textContent = id ? 'صورة مخصّصة' : 'الصورة الأصلية';
    find('[data-ncdm="restore"]').hidden = !id;
    const failed = () => {
      if (!frame.contains(preview)) return;
      frame.removeAttribute('aria-busy');
      frame.innerHTML = button('retry','arrows-clockwise','إعادة المعاينة');
    };
    preview.onerror = failed;
    preview.onload = () => frame.removeAttribute('aria-busy');
    urlFor(id).then(url => { if (host.contains(preview)) preview.src = url; }).catch(failed);
  }
  function render() {
    const options = groups.map(([title, list]) => `<optgroup label="${title}">${Object.entries(list).map(([value, label]) =>
      `<option value="${value}" ${value === key ? 'selected' : ''}>${label}${screens[value] ? ' • مخصّصة' : ''}</option>`).join('')}</optgroup>`).join('');
    const row = (item, index) => `<div class="ncdm-row"><div><strong>${E(item.title)}</strong>
      <small>${item.id ? index === -1 ? 'فيديو مرفق' : 'موافقة النشر مؤكّدة' : 'تظهر الجولة حاليًا بدل الفيديو'}</small></div>
      ${button('video'+ index,item.id ? 'pencil-simple':'upload-simple',item.id ? 'عرض وتعديل':'إضافة فيديو')}</div>`;
    host.innerHTML = `<div class="ncdm-wrap">
      <section class="ncdm-box"><h3>${icon('image')} صور التطبيقات <small>${Object.keys(screens).length} من ${Object.keys(labels).length} مخصّصة</small></h3>
        <div class="ncdm-gallery"><div class="ncdm-phone"></div><div>
          <label class="ncdm-label">شاشة العرض<select class="ncdm-screen">${options}</select></label>
          <strong class="ncdm-origin"></strong>
          <p>يلزم اختيار لقطة عمودية من التطبيق بنفس مواضع الأزرار حتى تبقى الجولة التفاعلية دقيقة. يلزم إخفاء أي بيانات شخصية قبل الرفع.</p>
          <div class="ncdm-actions">${button('screen','image','معاينة وتغيير',true)}${button('restore','clock-counter-clockwise','استعادة الأصل')}</div>
        </div></div>
      </section>
      <section class="ncdm-box"><h3>${icon('video')} كلمة المؤسّس وقصص النجاح</h3>
        ${content.hidden?.includes('voices') ? '<p>القسم مخفي عن الزوّار. يلزم إظهاره من ترتيب الأقسام عند جاهزيته.</p>' : ''}
        ${row(content.founder,-1)}
        <div class="ncdm-row"><strong>قصص النجاح · ${stories.length} من 6</strong>${stories.length < 6 ? button('new','plus','إضافة قصّة',true) : ''}</div>
        ${stories.map(row).join('')}
        <p>${stories.length ? 'تُحفظ النسخ السابقة حتى بعد إزالة الفيديو من المسوّدة.' : 'تظهر الأمثلة التوضيحية إلى أن تضيف قصّة بموافقة صاحبتها.'}</p>
      </section>
    </div>`;
    find('select').onchange = e => { key = e.target.value; showScreen(); };
    for (const edit of host.querySelectorAll('[data-ncdm^="video"]')) {
      const title = edit.closest('.ncdm-row').querySelector('strong').textContent;
      edit.setAttribute('aria-label', edit.textContent + ' · ' + title);
    }
    showScreen();
  }
  function edit(action) {
    const image = action === 'screen' || action === 'restore';
    const index = action === 'new' ? stories.length : Number(action.slice(5));
    const story = !image && index !== -1;
    const item = image ? {id:screens[key], title:labels[key]} : story ? stories[index] || {} : content.founder;
    const heading = image ? item.title : story ? item.id ? 'تعديل القصّة' : 'قصّة نجاح جديدة' : 'كلمة المؤسّس';
    const dialog = document.createElement('dialog');
    dialog.className = 'ncdm-editor';
    dialog.setAttribute('aria-labelledby','ncdm-heading');
    const d = selector => dialog.querySelector(selector);
    dialog.innerHTML = `<header><h3 id="ncdm-heading">${icon(image?'image':'video')}${E(heading)}</h3>${button('close','x','إغلاق')}</header>
      <div class="ncdm-body">
        <div class="ncdm-stage"></div>
        <small class="ncdm-meta" role="status" hidden></small>
        <div class="ncdm-actions">${button('pick','upload-simple',image ? 'اختيار صورة' : 'اختيار فيديو')}
          <input hidden type="file" accept="${image ? Object.keys(imageTypes).join(',') : 'video/mp4'}">
          <small>${image ? 'JPG، PNG أو WebP حتى 4 ميغابايت' : 'MP4 حتى 40 ميغابايت'}</small>
        </div>
        ${image ? '' : `<label class="ncdm-label">العنوان<input type="text" value="${E(item.title)}" required maxlength="80"></label>
          <label class="ncdm-label">الوصف <textarea rows="2" maxlength="450">${E(item.text)}</textarea></label>
          ${story ? '<label class="ncdm-consent"><input type="checkbox"> أؤكّد الحصول على موافقة صاحبة القصّة على نشر هذا الفيديو والنص.</label>' : ''}`}
        ${item.id ? button('remove','minus',image ? 'استعادة الصورة الأصلية' : 'إزالة من المسوّدة') : ''}
      </div>
      <footer>
        <div class="ncdm-message" role="alert" tabindex="-1" hidden></div>
        <div class="ncdm-meter" role="status" hidden><span></span><progress max="100"></progress></div>
        <div class="ncdm-actions">${button('save','check','تطبيق على المسوّدة',true)}${button('cancel','x','رجوع')}</div>
      </footer>`;
    host.append(dialog);
    const stage = d('.ncdm-stage'), picker = d('[type=file]'), save = d('[data-ncdm=save]');
    const message = d('.ncdm-message'), consent = d('[type=checkbox]'), title = d('[type=text]');
    const meter = d('.ncdm-meter'), meta = d('.ncdm-meta');
    let file, extension, localURL, upload, removing = false, generation = 0, typed = false;
    // What is typed here, or a chosen file, reaches the draft only with «تطبيق على المسوّدة».
    const unguard = leaveGuard.add('download-media', {scope:'download-media', dirty:() => typed || Boolean(file), discard() { typed = false; file = null; }});
    const viewport = window.visualViewport;
    function fit() {
      dialog.style.setProperty('--ncdm-height', (viewport?.height || innerHeight) + 'px');
      dialog.style.top = (viewport?.offsetTop || 0) + 'px';
    }
    function close() {
      if (closeEditor !== close) return;
      closeEditor = null;
      unguard();
      generation++;
      if (upload) { upload.abort(); busy(false); upload = null; }
      viewport?.removeEventListener('resize',fit);
      viewport?.removeEventListener('scroll',fit);
      d('video')?.pause();
      if (localURL) URL.revokeObjectURL(localURL);
      dialog.close();
      dialog.remove();
    }
    const leave = leaveGuard.window(dialog, {scope:'download-media', close, away:async () => { if (await leaveGuard.ask('download-media')) close(); }});
    // Its section was left.
    dialog.addEventListener('close', close);
    function error(text, field) {
      message.textContent = text;
      message.hidden = false;
      (field || message).focus();
    }
    function usePreview(url, ticket, candidate) {
      const media = document.createElement(image ? 'img' : 'video');
      if (image) media.alt = item.title;
      else { media.controls = true; media.playsInline = true; media.preload = 'metadata'; }
      media[image ? 'onload' : 'onloadedmetadata'] = () => {
        if (ticket !== generation) return;
        if (candidate) {
          const width = image ? media.naturalWidth : media.videoWidth;
          const height = image ? media.naturalHeight : media.videoHeight;
          if (!width || !height) { media.onerror(); return; }
          const size = candidate.size < MiB ? Math.ceil(candidate.size / 1024) + ' كيلوبايت' : (candidate.size / MiB).toFixed(1) + ' ميغابايت';
          meta.textContent = [width + ' × ' + height, size, image && width >= height ? 'الأفضل استخدام لقطة عمودية' : ''].filter(Boolean).join(' · ');
          meta.hidden = false;
          file = candidate;
          save.disabled = false;
          save.querySelector('span').textContent = 'رفع وإضافة للمسوّدة';
        }
        stage.removeAttribute('aria-busy');
      };
      media.onerror = () => {
        if (ticket === generation) {
          stage.removeAttribute('aria-busy');
          stage.textContent = 'المعاينة غير متاحة';
          meta.hidden = true;
          if (candidate) { file = null; save.disabled = true; }
          error(candidate ? 'تعذّرت قراءة الملف. يلزم اختيار ملف آخر.' : 'تعذّرت معاينة المرفق. يمكن إعادة فتحه أو اختيار بديل.');
        }
      };
      stage.replaceChildren(media);
      media.src = url;
    }
    async function choose(candidate) {
      const ticket = ++generation;
      save.disabled = true;
      file = null;
      meta.hidden = true;
      message.hidden = true;
      if (consent) consent.checked = false;
      d('video')?.pause();
      if (localURL) URL.revokeObjectURL(localURL);
      stage.textContent = 'جارٍ فحص الملف…';
      stage.setAttribute('aria-busy','true');
      try {
        const ext = await checkDownloadMedia(candidate,!image);
        if (ticket !== generation) return;
        extension = ext;
        localURL = URL.createObjectURL(candidate);
        usePreview(localURL,ticket,candidate);
      } catch (err) {
        if (ticket !== generation) return;
        stage.removeAttribute('aria-busy');
        stage.textContent = 'اختيار ملف آخر';
        error(err.message);
      }
    }
    function apply(id) {
      if (image) {
        if (id) screens[key] = id;
        else delete screens[key];
      } else if (story) {
        if (id) stories[index] = {id, title:title.value.trim(), text:d('textarea').value.trim(), consent:true};
        else stories.splice(index,1);
      } else {
        content.founder = id ? {id, title:title.value.trim(), text:d('textarea').value.trim()} :
          {id:'',title:'كلمة المؤسّس',text:''};
      }
      close();
      render();
      changed();
      notify('تمّ تعديل الوسائط. يلزم حفظ المسوّدة قبل النشر.');
      const target = image ? 'screen' : story && !id ? 'new' : 'video' + index;
      find(`[data-ncdm="${target}"]`)?.focus({preventScroll:true});
    }
    let giveBack = null;
    function lock(on) {
      busy(on);
      giveBack?.();
      giveBack = on ? working(save,'جارٍ الرفع…') : null;
      meter.hidden = !on;
      d('.ncdm-body').inert = on;
      save.disabled = on;
      d('[data-ncdm=cancel] span').textContent = on ? 'إلغاء الرفع' : 'رجوع';
    }
    async function commit() {
      if (upload || save.disabled) return;
      if (removing) { apply(''); return; }
      message.hidden = true;
      if (title && !title.value.trim()) return error('يلزم إضافة عنوان للفيديو.',title);
      if (consent && !consent.checked) return error('يلزم تأكيد موافقة صاحبة القصّة قبل الإضافة.',consent);
      if (!file) { if (item.id && !image) apply(item.id); return; }
      const path = crypto.randomUUID() + '.' + extension;
      const request = new AbortController();
      upload = request;
      lock(true);
      meter.querySelector('span').textContent = 'جارٍ تجهيز رفع آمن…';
      meter.querySelector('progress').removeAttribute('value');
      try {
        await downloadUpload(path, file, percent => {
          meter.querySelector('progress').value = percent;
          meter.querySelector('span').textContent = percent === 100 ? 'جارٍ تثبيت الملف…' : `جارٍ الرفع · ${percent}%`;
        }, request.signal);
      } catch (err) {
        if (request.signal.aborted) return;
        upload = null;
        lock(false);
        error(err.message);
        return;
      }
      if (request.signal.aborted) return;
      upload = null;
      lock(false);
      apply(path);
    }
    function confirmRemove() {
      removing = true;
      generation++;
      d('video')?.pause();
      d('.ncdm-body').hidden = true;
      save.disabled = false;
      save.querySelector('span').textContent = image ? 'استعادة الأصل' : 'تأكيد الإزالة';
      error(image ? 'استعادة الصورة الأصلية في المسوّدة؟' : 'إزالة الفيديو من المسوّدة؟ يبقى الموقع كما هو حتى تنشر التعديل.');
    }
    dialog.onclick = e => {
      const name = e.target.closest('[data-ncdm]')?.dataset.ncdm;
      if (name === 'cancel' || name === 'close') void leave();
      if (name === 'save') void commit();
      if (name === 'pick') picker.click();
      if (name === 'remove') confirmRemove();
    };
    dialog.oninput = () => { typed = true; };
    dialog.onkeydown = e => e.stopPropagation();
    picker.onchange = () => { if (picker.files[0]) void choose(picker.files[0]); picker.value = ''; };
    closeEditor = close;
    fit();
    viewport?.addEventListener('resize',fit);
    viewport?.addEventListener('scroll',fit);
    dialog.showModal();
    save.disabled = image || !item.id;
    if (action === 'restore') confirmRemove();
    else if (item.id || image) {
      stage.textContent = 'جارٍ تحميل المعاينة…';
      stage.setAttribute('aria-busy','true');
      const ticket = generation;
      urlFor(item.id).then(url => { if (ticket === generation) usePreview(url,ticket); }).catch(() => {
        if (ticket === generation) { stage.removeAttribute('aria-busy'); stage.textContent = 'المعاينة غير متاحة'; }
      });
    } else stage.innerHTML = icon('video') + '<span>سيظهر الفيديو هنا قبل رفعه</span>';
  }
  function click(e) {
    if (closeEditor || disposed) return;
    const trigger = e.target.closest('[data-ncdm]');
    if (!trigger || !host.contains(trigger)) return;
    if (trigger.dataset.ncdm === 'retry') showScreen();
    else if (trigger.dataset.ncdm !== 'close' && trigger.dataset.ncdm !== 'cancel') edit(trigger.dataset.ncdm);
  }
  host.addEventListener('click',click);
  render();
  return () => { disposed = true; closeEditor?.(); host.removeEventListener('click',click); };
}
