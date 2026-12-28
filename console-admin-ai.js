import { date, escapeHTML as E, money, number, counted } from './console-model.js';
import { icon } from './console-views.js';
import { createAdminAiSettings } from './console-admin-ai-settings.js';

const prompts = {
  brief: ['موجز اليوم', 'موجز ما يحتاج تدخلي اليوم', 'chart-line-up'],
  order: ['محقّق الطلب', 'ما حالة الطلب المفتوح أمامي؟', 'package'],
  reply: ['مسودة رد', 'تجهيز مسودة رد للكابتن', 'note-pencil'],
  transfer: ['مسودة مناقلة', 'تجهيز مسودة مناقلة', 'warehouse'],
};
const errors = {
  sign_in: 'انتهت الجلسة. يلزم تسجيل الدخول مجددًا للمتابعة.',
  forbidden: 'صلاحيات حسابك الحالية لا تتيح الوصول للوكيل.',
  invalid_question: 'يلزم مراجعة السؤال أو كتابة رقم طلب واحد للمتابعة.',
  disabled: 'معاينة الوكيل متوقفة حاليًا.',
  model_pending: 'البحث بالويب بانتظار ربط موديل OpenAI.',
  unavailable: 'تعذّرت قراءة السجل الآن. يمكن إعادة المحاولة من هنا.',
};
const withOrderNumbers = text => E(text).replace(/#([0-9]+)/g, '<bdi dir="ltr">#$1</bdi>');
const button = (label, glyph, attrs, style = 'secondary') =>
  `<button class="button ${style}" type="button" ${attrs}>${icon(glyph)}<span>${E(label)}</span></button>`;

function panel() {
  const close = `<button type="button" class="icon-button ai-close" data-ai="close" aria-label="إغلاق وكيل NatureCare">${icon('x')}</button>`;
  const settings = `<button type="button" class="icon-button ai-close" data-ai="settings" aria-label="إعدادات الوكيل والاستهلاك" title="إعدادات الوكيل والاستهلاك" aria-expanded="false" aria-controls="admin-ai-settings" hidden>${icon('gear-six')}</button>`;
  return `<header class="ai-heading">
    <span class="ai-emblem"><img src="/console-assets/ads-flower.svg" width="32" height="32" alt=""></span>
    <div><h2 id="admin-ai-title" tabindex="-1">وكيل NatureCare</h2><p>الطلبات والمخزون ومتابعة الكباتن</p></div>
    <div class="ai-heading-actions">${settings}${close}</div>
  </header>
  <div class="ai-scroll">
    <section class="ai-welcome">
      <span class="ai-welcome-icon">${icon('leaf')}</span>
      <h3>ما المطلوب مراجعته اليوم؟</h3>
      <p class="ai-welcome-operations">يمكن السؤال عمّا يحتاج تدخلك، أو كتابة رقم طلب لمعرفة أين وصل.</p>
      <p class="ai-welcome-owner" hidden>يمكن السؤال عن عمل NatureCare أو عن أي موضوع، وطلب تحليل أو أفكار أو مسودة نص.</p>
      <div class="ai-starters">${Object.entries(prompts).map(([key, [label, , glyph]]) =>
        button(label, glyph, `data-ai-prompt="${key}"`)).join('')}</div>
    </section>
    <div class="ai-turns" role="log" aria-label="محادثة وكيل NatureCare" aria-live="polite" aria-relevant="additions text"></div>
  </div>
  <section id="admin-ai-settings" class="ai-settings" aria-labelledby="ai-settings-title" hidden></section>
  <form class="ai-composer">
    <div class="ai-context-row">
      <button type="button" class="button secondary ai-research" data-ai="research" aria-pressed="false" hidden>${icon('magnifying-glass')}<span>بحث بالويب</span></button>
      <span class="ai-context" hidden></span>
      <button type="button" class="button text" data-ai="clear" hidden>محادثة جديدة</button>
    </div>
    <label class="sr-only" for="console-ai-question">سؤالك للوكيل</label>
    <div class="ai-compose-field">
      <textarea id="console-ai-question" name="question" rows="2" maxlength="400" dir="auto" placeholder="مثلًا: التحقّق من الطلب ⁦#123⁩" aria-describedby="ai-input-hint"></textarea>
      <button class="button primary ai-send" type="submit" aria-label="إرسال السؤال">${icon('arrow-left')}</button>
    </div>
    <p id="ai-input-hint">يلزم استخدام رقم الطلب دون كتابة بيانات الزبون.</p>
  </form>`;
}

function webLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

function renderedAnswer(text, citations) {
  if (!Array.isArray(citations) || !citations.length) return withOrderNumbers(text);
  const links = citations.flatMap((source, i) => {
    const url = webLink(source?.url);
    const at = Number.isSafeInteger(source?.at) && source.at > 0 && source.at <= text.length ? source.at : text.length;
    return url ? [{ url, at, title: E(source.title || url), index: i + 1 }] : [];
  }).sort((a, b) => a.at - b.at);
  let html = '', last = 0;
  for (const link of links) {
    html += withOrderNumbers(text.slice(last, link.at)) + ` <a class="ai-citation" href="${E(link.url)}" target="_blank" rel="noopener noreferrer" aria-label="${link.title}" title="${link.title}">[${link.index}]</a>`;
    last = link.at;
  }
  return html + withOrderNumbers(text.slice(last));
}

function metricsView(metrics) {
  if (!metrics) return '';
  const { currency, created, delivered, collected, yesterday } = metrics;
  return `<section class="ai-metrics" aria-label="مقارنة اليوم بأمس">
    <h4>مقارنة بأمس حتى الساعة نفسها</h4>
    <div>${[['طلبات جديدة', number(created), number(yesterday.created)], ['طلبات مسلّمة', number(delivered), number(yesterday.delivered)],
      ['تحصيل الكباتن', money(collected, currency), money(yesterday.collected, currency)]].map(([label, today, previous]) =>
      `<div><span>${label}</span><b>${E(today)}</b><small>أمس ${E(previous)}</small></div>`).join('')}</div>
  </section>`;
}
function draftView(draft, turn) {
  if (draft.kind === 'reply') return `<div class="ai-draft">
    <label for="ai-draft-${turn}">نص المسودة</label>
    <textarea id="ai-draft-${turn}" rows="4" readonly>${E(draft.text)}</textarea>
    ${button('نسخ الرد', 'copy', `data-ai-copy="${turn}"`)}
  </div>`;
  if (draft.kind !== 'transfer' || !Array.isArray(draft.items)) return '';
  const shown = draft.items.slice(0, 5);
  return `<div class="ai-draft">
    <h4>${E(draft.fromName)} <span aria-hidden="true">←</span> ${E(draft.toName)}</h4>
    <dl>${shown.map(item => `<div><dt>${E(item.name)}</dt><dd>${counted(item.qty, 'قطعة')} من أصل ${counted(item.short, 'قطعة', 'ناقص', { after: true })}
      <small>المتاح في الرئيسي ${E(number(item.source_available))}</small></dd></div>`).join('')}</dl>
    ${draft.items.length > shown.length ? `<p>${counted(draft.items.length - shown.length, 'بند', 'آخر')} عند المراجعة.</p>` : ''}
    ${draft.skipped ? `<p>${E(number(draft.skipped))} من بنود النقص تحتاج مراجعة منفصلة بسبب التوريد الجاري أو عدم أهلية النقل.</p>` : ''}
  </div>`;
}

export function createAdminAi({ dialog, request, allowed, canManage, openSource }) {
  dialog.innerHTML = panel();
  const heading = dialog.querySelector('h2'), log = dialog.querySelector('.ai-turns'), scroll = dialog.querySelector('.ai-scroll');
  const composer = dialog.querySelector('form'), question = composer.elements.question, send = composer.querySelector('button[type="submit"]');
  const newChat = composer.querySelector('[data-ai="clear"]'), badge = composer.querySelector('.ai-context');
  const welcome = dialog.querySelector('.ai-welcome'), quickOrder = welcome.querySelector('[data-ai-prompt="order"]');
  const researchButton = composer.querySelector('[data-ai="research"]'), hint = composer.querySelector('#ai-input-hint');
  const controls = dialog.querySelector('#admin-ai-settings');
  const settingsButton = dialog.querySelector('[data-ai="settings"]');
  const settings = createAdminAiSettings({ view: controls, request, allowed: () => allowed() && canManage(),
    back: () => showChat(true) });
  const turnLimit = 12;
  let order = null, activeRead = null, activeTurn = null, reviewing = null, token = 0, turns = [], opener = null;
  let research = false;

  function sync() {
    const owner = dialog.open && canManage();
    settingsButton.hidden = !owner;
    researchButton.hidden = !owner;
    researchButton.disabled = Boolean(activeRead);
    researchButton.setAttribute('aria-pressed', String(research && owner));
    welcome.querySelector('.ai-welcome-owner').hidden = !owner;
    welcome.querySelector('.ai-welcome-operations').hidden = owner;
    question.maxLength = owner ? 1200 : 400;
    question.placeholder = owner ? 'مثلًا: تحليل مبيعات هذا الأسبوع، أو أفكار لحملة' : 'مثلًا: التحقّق من الطلب ⁦#123⁩';
    const hintText = research && owner ? 'البحث يستخدم سؤالك الحالي ومصادر ويب عامة.' :
      owner ? 'يمكن السؤال عن NatureCare أو عن أي موضوع، دون كتابة بيانات الزبائن.' : 'يلزم استخدام رقم الطلب دون كتابة بيانات الزبون.';
    if (hint.textContent !== hintText) hint.textContent = hintText;
    badge.hidden = !order?.number || research;
    badge.innerHTML = order?.number ? withOrderNumbers('الطلب #' + order.number) : '';
    welcome.hidden = turns.length > 0;
    newChat.hidden = !turns.length && !order;
    send.disabled = Boolean(activeRead);
    quickOrder.setAttribute('aria-label', order ? 'مراجعة الطلب الحالي' : 'محقّق الطلب');
  }
  function scrollToLatest(node) {
    if (!dialog.open) return;
    if (node) scroll.scrollTop = node.offsetTop;
    else scroll.scrollTop = scroll.scrollHeight;
  }
  function clear() {
    token++;
    activeRead?.abort();
    activeRead = null;
    activeTurn = null;
    reviewing = null;
    order = null;
    research = false;
    turns = [];
    question.value = '';
    log.replaceChildren();
    sync();
  }
  function reset() {
    opener = null;
    showChat();
    clear();
    if (dialog.open) dialog.close();
  }
  function close(restore = true) {
    if (!dialog.open) return;
    showChat();
    dialog.close();
    if (restore && opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
    else if (restore) {
      const value = opener?.dataset?.value;
      const fallback = value && document.querySelector(`#sheet [data-action="admin-ai-open"][data-value="${CSS.escape(value)}"]`);
      (fallback || document.querySelector('.ai-trigger'))?.focus({ preventScroll: true });
    }
    opener = null;
  }

  function showChat(focus = false) {
    if (controls.hidden) return;
    settings.close();
    settingsButton.setAttribute('aria-expanded', 'false');
    scroll.hidden = composer.hidden = false;
    if (focus) settingsButton.focus({ preventScroll: true });
  }

  function paint(turn) {
    const { response, article, id } = turn, area = article.querySelector('.ai-response');
    if (!response) {
      area.innerHTML = turn.error ? `<p role="alert">${E(turn.error)}</p>${turn.noRetry ? '' :
        button('إعادة المحاولة', 'arrows-clockwise', `data-ai-retry="${id}"`)}` :
        `<div class="ai-wait" role="status"><span aria-hidden="true"></span>${turn.body?.mode === 'research' ? 'جارٍ البحث في المصادر…' : 'جارٍ تجهيز الجواب…'}</div>`;
      return;
    }
    const actions = turn.links = [];
    const link = (a, primary = false) => {
      if (!a || typeof a.kind !== 'string' || typeof a.label !== 'string') return '';
      if (a.kind === 'reference') {
        const url = webLink(a.url);
        return url ? `<a class="button text" href="${E(url)}" target="_blank" rel="noopener noreferrer">${E(a.label)}</a>` : '';
      }
      return button(a.label, a.kind.startsWith('ask-') ? 'note-pencil' : 'arrow-left',
        `data-ai-link="${id}:${actions.push(a) - 1}"`, primary ? 'primary' : 'text');
    };
    area.innerHTML = `<div class="ai-answer-head"><h3 dir="auto">${withOrderNumbers(response.title)}</h3>
      ${response.at && date(response.at) !== '—' ? `<small>قراءة ${E(date(response.at))} بتوقيت دمشق</small>` : ''}</div>
      <p class="ai-answer-text" dir="auto">${renderedAnswer(response.lead, response.citations)}</p>
      ${metricsView(response.metrics)}
      ${response.evidence?.length ? `<ul class="ai-evidence">${response.evidence.map(item =>
        `<li><strong dir="auto">${E(item.title)}</strong><p dir="auto">${E(item.detail)}</p>${link(item.source)}</li>`).join('')}</ul>` : ''}
      ${response.draft ? draftView(response.draft, id) : ''}
      ${response.unavailable?.length ? `<p class="ai-incomplete">تعذّرت قراءة ${E(response.unavailable.join('، '))}.</p>` : ''}
      <div class="ai-actions">${(response.actions || []).map(a => link(a, a.kind.startsWith('review-'))).join('')}
        ${response.retry ? button(response.intent === 'brief' ? 'تحديث الموجز' : 'إعادة المحاولة', 'arrows-clockwise', `data-ai-retry="${id}"`) : ''}
      </div>
      <p class="ai-link-status" role="status"></p>`;
  }

  async function run(body, label, turn = null) {
    if (!allowed() || activeRead) return;
    if (!turn) {
      const article = document.createElement('article');
      const id = ++token;
      article.className = 'ai-turn';
      article.innerHTML = `<p class="ai-question" dir="auto">${withOrderNumbers(label)}</p><section class="ai-response" aria-label="رد الوكيل"></section>`;
      turn = { id, article, body, response: null, error: '' };
      turns.push(turn);
      log.append(article);
      if (turns.length > turnLimit) turns.shift().article.remove();
    }
    const controller = activeRead = new AbortController();
    activeTurn = turn;
    turn.response = null;
    turn.error = '';
    sync();
    paint(turn);
    scrollToLatest(turn.article);
    try {
      const response = await request(body, controller.signal);
      if (controller.signal.aborted || !allowed()) return;
      turn.response = response;
      if (response.order?.id) order = response.order;
    } catch (error) {
      if (controller.signal.aborted || !allowed()) return;
      turn.error = errors[error?.code] || errors.unavailable;
      turn.noRetry = ['sign_in', 'forbidden', 'invalid_question', 'disabled'].includes(error?.code);
      if (['sign_in', 'forbidden'].includes(error?.code)) {
        order = null;
        for (const previous of turns) if (previous !== turn) previous.article.remove();
        turns = [turn];
        turn.article.querySelector('.ai-question').textContent = 'التحقق من الجلسة';
        turn.body = null;
      }
    } finally {
      if (activeRead === controller) {
        activeRead = null;
        activeTurn = null;
        if (allowed()) {
          sync();
          paint(turn);
          if (turn.response && dialog.open) scrollToLatest(turn.article);
        }
      }
    }
  }

  function open(reference, trigger) {
    if (!allowed()) return;
    opener = trigger;
    if (!dialog.open) dialog.showModal();
    showChat();
    heading.focus({ preventScroll: true });
    sync();
    if (reference) {
      research = false;
      if (activeTurn) {
        activeRead.abort();
        activeRead = null;
        activeTurn.error = 'أُوقفت القراءة لفتح الطلب الجديد.';
        paint(activeTurn);
        activeTurn = null;
      }
      order = { id: reference };
      void run({ action: 'order', reference }, 'مراجعة حالة الطلب المفتوح');
    }
  }
  composer.addEventListener('submit', event => {
    event.preventDefault();
    const text = question.value.trim();
    if (!text || activeRead || !allowed()) return;
    question.value = '';
    if (research && canManage()) {
      void run({ question: text, mode: 'research' }, text);
      return;
    }
    const history = canManage() ? turns.slice(-2).flatMap(turn => turn.response?.intent === 'general' && turn.body?.question ?
      [{ question: turn.body.question.slice(0, 400), reply: turn.response.lead.slice(0, 850) }] : []) : [];
    const previous = canManage() ? turns.at(-1)?.response?.previous : undefined;
    void run({ question: text, ...(order ? { context: order.id } : {}), ...(history.length ? { history } : {}),
      ...(previous ? { previous } : {}) }, text);
  });
  question.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229 && matchMedia('(pointer:fine)').matches) {
      event.preventDefault();
      composer.requestSubmit();
    }
  });
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (controls.hidden) close();
    else showChat(true);
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('click', async event => {
    const target = event.target.closest('button');
    if (!target) {
      if (event.target === dialog) close();
      return;
    }
    if (target.dataset.ai === 'close') { close(); return; }
    if (target.dataset.ai === 'research') {
      if (!allowed() || !canManage() || activeRead) return;
      research = !research;
      sync();
      question.focus();
      return;
    }
    if (target.dataset.ai === 'settings') {
      if (!allowed() || !canManage()) return;
      if (controls.hidden) {
        scroll.hidden = composer.hidden = true;
        settingsButton.setAttribute('aria-expanded', 'true');
        settings.open();
      } else showChat(true);
      return;
    }
    if (target.dataset.ai === 'clear') { clear(); heading.focus(); return; }
    const prompt = target.dataset.aiPrompt;
    if (Object.hasOwn(prompts, prompt)) {
      research = false;
      sync();
      if (prompt === 'order' && !order) {
        // The agent's function knows its operational questions by these words (knownIntent in admin-ai/logic.js).
        question.value = 'التحقّق من الطلب #';
        question.focus();
      } else void run({ action: prompt, ...(order ? { context: order.id } : {}) }, prompts[prompt][1]);
      return;
    }
    const retry = turns.find(t => t.id === Number(target.dataset.aiRetry));
    if (retry?.body) { void run(retry.body, '', retry); return; }
    const copy = turns.find(t => t.id === Number(target.dataset.aiCopy));
    if (copy?.response?.draft?.text) {
      const message = copy.article.querySelector('.ai-link-status');
      try {
        await navigator.clipboard.writeText(copy.response.draft.text);
        message.textContent = 'نُسخت المسودة.';
      } catch {
        const input = copy.article.querySelector('textarea');
        input?.focus();
        input?.select();
        message.textContent = 'حدّدنا النص للنسخ.';
      }
      return;
    }
    if (!target.dataset.aiLink || !allowed() || reviewing) return;
    const [id, at] = target.dataset.aiLink.split(':').map(Number);
    const turn = turns.find(t => t.id === id), action = turn?.links?.[at];
    if (!action) return;
    if (action.kind === 'ask-reply' || action.kind === 'ask-transfer') {
      const key = action.kind === 'ask-reply' ? 'reply' : 'transfer';
      void run({ action: key, reference: action.order }, prompts[key][1]);
      return;
    }
    const status = turn.article.querySelector('.ai-link-status');
    const review = reviewing = Symbol();
    target.setAttribute('aria-disabled', 'true');
    status.textContent = 'جارٍ فتح السجل…';
    const current = () => reviewing === review && allowed() && dialog.open && turns.includes(turn);
    try {
      await openSource(action, turn.response, {
        current, leave: () => { if (!current()) return false; close(false); return true; },
        update: next => {
          if (!current()) return;
          turn.response = next;
          paint(turn);
          const message = turn.article.querySelector('.ai-link-status');
          message.textContent = 'تغيّرت البيانات. يلزم مراجعة المسودة المحدّثة قبل المتابعة.';
          message.tabIndex = -1;
          message.focus();
        },
      });
      if (current() && status.isConnected) status.textContent = '';
    } catch (error) {
      if (current()) status.textContent = errors[error?.code] || 'تعذّر فتح السجل. يمكن إعادة المحاولة.';
    } finally {
      target.removeAttribute('aria-disabled');
      if (reviewing === review) reviewing = null;
    }
  });

  sync();
  // An answer on its way, or a question not sent yet: they stay while its window is closed.
  return { open, close, reset, isOpen: () => dialog.open, get held() { return Boolean(activeRead || question.value.trim()); } };
}
