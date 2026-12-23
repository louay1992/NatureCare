// The service status page: asks /api/health on opening, on the button, and every 30 seconds while the page is on screen.
(() => {
  const $ = (id) => document.getElementById(id), page = document.querySelector('.health');
  const PARTS = {
    database: ['قاعدة البيانات', 'الطلبات والأرصدة والمنتجات'], accounts: ['الحسابات والدخول', 'تسجيل الدخول والجلسات'],
    files: ['الصور والملفات', 'صور المنتجات والمرفقات'], functions: ['خدمات الخادم', 'الرسائل والإشعارات والمساعد'],
    jobs: ['المهام المجدولة', 'المتابعات والتذكيرات الدورية'],
  };
  const STATES = { ok: ['يعمل', 'ok'], high: ['مزدحم', 'warn'], late: ['متأخر', 'warn'], unknown: ['غير معروف', ''], down: ['متوقف', 'down'] };
  const EVERY = 30000;
  let timer = 0, asking = false;

  function show(state, title, note) {
    page.dataset.state = state;
    // Written only when it changes, so a screen reader is not told the same line every 30 seconds.
    if ($('health-title').textContent !== title) $('health-title').textContent = title;
    if ($('health-note').textContent !== note) $('health-note').textContent = note;
  }
  function rows(parts) {
    $('health-parts').replaceChildren(...parts.filter((part) => PARTS[part.name]).map((part) => {
      const [name, about] = PARTS[part.name], [word, tone] = STATES[part.state] ?? STATES.unknown;
      const row = document.createElement('li'), text = document.createElement('div'), pill = document.createElement('span');
      const title = document.createElement('b'), small = document.createElement('small');
      title.textContent = name;
      small.textContent = part.state === 'down' || part.name === 'jobs' ? about : `${about} · أجاب خلال ${part.ms} مللي ثانية`;
      text.append(title, small);
      pill.className = 'pill'; pill.dataset.tone = tone; pill.textContent = word;
      row.append(text, pill);
      return row;
    }));
  }
  async function check() {
    if (asking) return;
    asking = true; clearTimeout(timer);
    $('health-refresh').disabled = true; $('health-refresh').textContent = 'نفحص…';
    try {
      const answer = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const health = await answer.json();
      if (!Array.isArray(health.parts)) throw Error('not a health answer');
      rows(health.parts);
      const weak = health.parts.filter((part) => part.state !== 'ok' && part.state !== 'unknown');
      if (!health.ok) show('down', 'الخدمة متوقفة الآن', 'لا يمكن استعمال التطبيقات حتى يعود الجزء المتوقف في القائمة.');
      else if (health.maintenance) show('warn', 'الخدمة في وضع الصيانة', 'التطبيقات متوقفة مؤقتًا بقرار من المالك.');
      else if (weak.length) show('warn', 'الخدمة تعمل مع ملاحظة', 'التطبيقات تعمل، وجزء واحد على الأقل يحتاج متابعة.');
      else show('ok', 'الخدمة تعمل', 'كل الأجزاء أجابت.');
    } catch {
      $('health-parts').replaceChildren();
      show('down', navigator.onLine === false ? 'لا يوجد اتصال بالإنترنت' : 'تعذّر إجراء الفحص',
        navigator.onLine === false ? 'تحقق من اتصال جهازك ثم أعد الفحص.' : 'لم يصل جواب من الموقع. أعد الفحص بعد دقيقة.');
    } finally {
      asking = false;
      $('health-refresh').disabled = false; $('health-refresh').textContent = 'افحص الآن';
      $('health-time').textContent = 'آخر فحص: ' + new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(new Date());
      if (!document.hidden) timer = setTimeout(check, EVERY);
    }
  }
  $('health-refresh').addEventListener('click', () => void check());
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else void check(); });
  void check();
})();
