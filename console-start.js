// The first script of the console's pages, always at this address and never in a release (scripts/console-release.cjs).
// A script the page names may not arrive: the page is older than the site, or the connection dropped. The page is then asked
// for again, once. If that does not help, it says so in place of a waiting line that would never end.
(() => {
  const KEY = 'naturecare.console.asked-again';
  const FAILED = 'تعذّر تحميل اللوحة. يلزم التحقق من الإنترنت ثم إعادة المحاولة.';
  // When the styles did not arrive either. `:where` weighs nothing, so any style of the console wins.
  const PLAIN = `:where(body){margin:0;background:#f8fafc;color:#1e293b;font:15px/1.9 system-ui,sans-serif}
:where(.skip-link){position:absolute;top:-99px}
:where(.boot){box-sizing:border-box;min-height:100vh;padding:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center}
:where(.boot h1){margin:0;font:30px Arial,sans-serif;color:#086751}
:where(.boot p){margin:0}
:where([data-ask-again]){min-height:48px;min-width:160px;border:0;border-radius:10px;background:#086751;color:#fff;font:600 15px system-ui,sans-serif}
:where([data-ask-again][aria-disabled=true]){opacity:.55}`;
  let asked, started = false;

  const pause = ms => new Promise(done => setTimeout(done, ms, false));
  // The page is left only when the site answers: the browser's own error page would otherwise replace this one.
  const answers = () => Promise.race([
    fetch('/console-start.js', {method: 'HEAD', cache: 'no-store'}).then(response => response.ok, () => false),
    pause(8000),
  ]);

  // Once by itself, and never without storage: it could not tell the second time from the first.
  async function askAgain() {
    let first = false;
    try {
      const before = sessionStorage.getItem(KEY);
      sessionStorage.setItem(KEY, '1');
      first = !before;
    } catch { /* storage is off */ }
    if (!first || !await answers()) return false;
    location.reload();
    return true;
  }

  function say() {
    const line = document.querySelector('.boot p, #message');
    if (!line || document.querySelector('[data-ask-again]')) return;
    const flower = document.querySelector('.boot .nc-bloom'), again = document.createElement('button');
    const show = (text, trying) => {
      flower?.classList.toggle('nc-wait', trying);
      // Not `disabled`, which would take the keyboard off the button.
      again.setAttribute('aria-disabled', String(trying));
      line.textContent = text;
    };
    const plain = document.createElement('style');
    plain.textContent = PLAIN;
    document.head.prepend(plain);
    line.setAttribute('role', 'alert');
    again.type = 'button';
    again.className = 'button primary';
    again.dataset.askAgain = '';
    again.textContent = 'إعادة المحاولة';
    again.addEventListener('click', async () => {
      if (again.getAttribute('aria-disabled') === 'true') return;
      show('جارٍ إعادة المحاولة…', true);
      const seen = pause(600); // Without a connection the answer is immediate, and the press would seem to do nothing.
      if (await answers()) return location.reload();
      await seen;
      show(FAILED, false);
    });
    show(FAILED, false);
    line.after(again);
  }

  addEventListener('error', event => {
    const tag = event.target;
    // The console opens without a script marked data-optional.
    if (started || tag === window || tag.dataset?.optional !== undefined) return;
    // It opens without one of its styles too: only the style is asked for again, in its place.
    if (tag instanceof HTMLLinkElement && tag.relList.contains('stylesheet') && tag.dataset.again === undefined) {
      const style = tag.cloneNode();
      style.dataset.again = '';
      tag.replaceWith(style);
    }
    // `async` is true for a script that the running console added: it asks for its own again (console-live-view.js).
    if (!(tag instanceof HTMLScriptElement) || tag.async) return;
    asked ??= askAgain();
    asked.then(leaving => {
      if (leaving) return;
      if (document.readyState === 'loading') addEventListener('DOMContentLoaded', say, {once: true});
      else say();
    });
  }, true);

  addEventListener('load', () => {
    started = true;
    if (!asked) try { sessionStorage.removeItem(KEY); } catch { /* storage is off */ }
  });
})();
