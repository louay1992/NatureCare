// The first script of the console's pages, always at this address and never in a release (scripts/console-release.cjs).
// A file the page names may not arrive: the page is older than the site, or the connection dropped. The page is then asked for
// again, once. If that does not help, it says so in place of a waiting line that would never end.
(() => {
  const KEY = 'naturecare.console.asked-again';
  let failed = false, leaving = false, started = false;

  // Never twice in a row, nor without a connection: the browser's own error page would replace this one.
  function askAgain() {
    try {
      if (!navigator.onLine || sessionStorage.getItem(KEY)) return false;
      sessionStorage.setItem(KEY, '1');
    } catch { return false; }
    leaving = true;
    location.reload();
    return true;
  }

  function say() {
    const line = document.querySelector('.boot p, #message');
    if (!line || line.nextElementSibling?.matches('[data-ask-again]')) return;
    document.querySelector('.boot .nc-wait')?.classList.remove('nc-wait');
    line.setAttribute('role', 'alert');
    line.textContent = 'تعذّر تحميل اللوحة. تحقّق من الإنترنت ثم أعد المحاولة.';
    const again = document.createElement('button');
    again.type = 'button';
    again.className = 'button primary';
    again.dataset.askAgain = '';
    again.textContent = 'إعادة المحاولة';
    again.addEventListener('click', () => { again.disabled = true; location.reload(); });
    line.after(again);
  }

  addEventListener('error', event => {
    const tag = event.target, script = tag instanceof HTMLScriptElement;
    if (started || leaving || !(script || (tag instanceof HTMLLinkElement && tag.relList.contains('stylesheet')))) return;
    const first = !failed;
    failed = true;
    if (first && askAgain()) return;
    // The console works without one of its styles.
    if (!script) return;
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', say, {once: true});
    else say();
  }, true);

  addEventListener('load', () => {
    started = true;
    if (!failed) try { sessionStorage.removeItem(KEY); } catch { /* storage is off: askAgain never asks either */ }
  });
})();
