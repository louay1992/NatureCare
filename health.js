// The service status page: asks /api/health on opening, on the button, and every 30 seconds while the page is on screen.
(() => {
  const $ = (id) => document.getElementById(id), page = document.querySelector('.health'), button = $('health-refresh');
  const PARTS = {
    database: ['قاعدة البيانات', 'الطلبات والأرصدة والمنتجات'], accounts: ['الحسابات والدخول', 'تسجيل الدخول والجلسات'],
    files: ['الصور والملفات', 'صور المنتجات والمرفقات'], functions: ['خدمات الخادم', 'الرسائل والإشعارات والمساعد'],
    jobs: ['المهام المجدولة', 'المتابعات والتذكيرات الدورية'],
  };
  const STATES = { ok: ['يعمل', 'ok'], high: ['مزدحم', 'warn'], late: ['متأخر', 'warn'], unknown: ['غير معروف', 'idle'], down: ['متوقف', 'down'], wait: ['', 'wait'] };
  const ICONS = { ok: 'M3 8.5l3.2 3.2L13 5', warn: 'M8 4v4.2l2.6 1.6M8 1.8a6.2 6.2 0 1 1 0 12.4A6.2 6.2 0 0 1 8 1.8', down: 'M4 4l8 8M12 4l-8 8', idle: 'M4 8h8' };
  const EVERY = 30000;
  const clock = new Intl.DateTimeFormat('ar-SY-u-nu-latn', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  const names = (parts) => parts.map((part) => PARTS[part.name][0]).join('، ');
  let timer = 0, asking = false, answered = false, pressed = false;

  // `said` is what a screen reader hears: when the result changes, and after every press of the button.
  function show(state, title, note) {
    const changed = $('health-title').textContent !== title || $('health-note').textContent !== note;
    page.dataset.state = state;
    if (!changed && !pressed) return;
    $('health-title').textContent = title; $('health-note').textContent = note; document.title = `${title} · NatureCare`;
    $('health-said').textContent = '';
    setTimeout(() => { $('health-said').textContent = `${title}. ${note}`; }, 100);
  }
  function rows(parts) {
    $('health-parts').replaceChildren(...parts.map((part) => {
      const [name, about] = PARTS[part.name], [word, tone] = STATES[part.state] ?? STATES.unknown;
      const row = document.createElement('li'), text = document.createElement('div'), pill = document.createElement('span');
      const title = document.createElement('b'), small = document.createElement('small');
      title.textContent = name;
      small.textContent = part.state === 'ok' && part.ms >= 1000 ? `بطيء: أجاب بعد ${(part.ms / 1000).toFixed(1)} ثانية` : about;
      text.append(title, small);
      pill.className = 'pill'; pill.dataset.tone = tone;
      if (ICONS[tone]) pill.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${ICONS[tone]}"/></svg>`;
      pill.append(word);
      row.append(text, pill);
      return row;
    }));
  }
  async function check() {
    if (asking) return;
    asking = true; clearTimeout(timer);
    try {
      const answer = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const health = await answer.json();
      if (!Array.isArray(health.parts)) throw Error('not a health answer');
      const parts = health.parts.filter((part) => PARTS[part.name]);
      const down = parts.filter((part) => part.state === 'down'), weak = parts.filter((part) => ['down', 'high', 'late'].includes(part.state));
      const unknown = parts.filter((part) => !['ok', 'down', 'high', 'late'].includes(part.state));
      rows(parts); answered = true;
      $('health-time').textContent = 'آخر جواب: ' + clock.format(new Date());
      if (!health.ok) show('down', 'الخدمة متوقفة الآن', `متوقف: ${names(down)}. إن لم يعد خلال دقائق، افتح لوحة Supabase وتحقق من حالة المشروع.`);
      else if (health.maintenance) show('warn', 'الخدمة في وضع الصيانة', 'التطبيقات متوقفة مؤقتًا بقرار من المالك.');
      else if (weak.length) show('warn', 'الخدمة تعمل مع ملاحظة', `التطبيقات تعمل. يحتاج متابعة: ${names(weak)}.`);
      else if (unknown.length) show('ok', 'الخدمة تعمل', `لم تُعرف حالة: ${names(unknown)}.`);
      else show('ok', 'الخدمة تعمل', 'كل الأجزاء أجابت.');
    } catch {
      // No answer says nothing about the service: the last result stays, with its own time, under a neutral heading.
      if (!answered) rows(Object.keys(PARTS).map((name) => ({ name, state: 'unknown' })));
      if (navigator.onLine === false) show('idle', 'جهازك غير متصل بالإنترنت', answered ? 'القائمة من آخر جواب. نعيد الفحص عند عودة الاتصال.' : 'نعيد الفحص عند عودة الاتصال.');
      else show('idle', 'لم يكتمل الفحص', answered ? 'لم يصل جواب من الموقع، والقائمة من آخر جواب. نعيد المحاولة كل 30 ثانية.' : 'لم يصل جواب من الموقع. نعيد المحاولة كل 30 ثانية.');
    } finally {
      asking = pressed = false;
      button.removeAttribute('aria-disabled'); button.textContent = 'افحص الآن';
      if (!document.hidden) timer = setTimeout(() => void check(), EVERY);
    }
  }
  // Only a press changes the button, and it stays focusable: `disabled` would drop the keyboard's place. A press during a
  // check waits for that check's answer.
  button.addEventListener('click', () => {
    pressed = true; button.setAttribute('aria-disabled', 'true'); button.textContent = 'نفحص…';
    void check();
  });
  addEventListener('online', () => void check());
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else void check(); });
  rows(Object.keys(PARTS).map((name) => ({ name, state: 'wait' })));
  void check();
})();
