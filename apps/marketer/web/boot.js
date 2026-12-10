// The marketer web's first script (web.nature-care.net), before the bundle. A file, not an inline script: the site's CSP
// allows scripts from its own origin only. Copied with a hashed name by scripts/build-marketer-web.cjs.
// - Chromium (Android Chrome, Samsung Internet, Edge, desktop Chrome) offers to install once, often before the app has
//   started: the offer is kept here (its own bar is not shown) so the app's install sheet can open it from her tap
//   (src/live/web/install.ts). An install is noted, so the invitation never comes back.
// - The service worker (/marketer/sw.js, scope "/") is registered once the page has loaded, so it never competes with
//   the bundle; only where the app is the site's root (a deploy preview serves this build under /marketer/).
(function () {
  var KEY = "naturecare-install-invite";
  var state = window.__naturecareInstall = window.__naturecareInstall || { prompt: null, installed: false, registration: null, listeners: [] };
  function emit() {
    for (var i = 0; i < state.listeners.length; i++) {
      try { state.listeners[i](); } catch (problem) { /* a listener's failure never stops the others */ }
    }
  }
  try {
    var search = window.location.search || "";
    if (/[?&]nc-update=/.test(search)) {
      var rest = search.slice(1).split("&").filter(function (part) { return part && part.indexOf("nc-update=") !== 0; }).join("&");
      window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : "") + (window.location.hash || ""));
    }
  } catch (problem) { /* an address that cannot change keeps the mark: the app ignores it */ }
  // The HTML and its entry script can cross a deployment boundary on the first visit, before a worker is installed.
  // Retry only the initial bundle and keep the marker until it loads, including when storage is unavailable.
  var retriedEntry = false;
  function entryScript(event) {
    var target = event.target;
    if (!target || target.tagName !== "SCRIPT" || !target.src) return false;
    try {
      var url = new URL(target.src, window.location.href);
      return url.origin === window.location.origin && /^\/marketer\/_expo\/static\/js\/web\/index-[0-9a-f]+\.js$/.test(url.pathname);
    } catch (problem) { return false; }
  }
  window.addEventListener("error", function (event) {
    if (retriedEntry || !entryScript(event) || window.navigator.onLine === false) return;
    var url = new URL(window.location.href);
    if (url.searchParams.has("nc-retry")) return;
    retriedEntry = true;
    url.searchParams.set("nc-retry", "1");
    url.searchParams.set("nc-update", String(Date.now()));
    window.location.replace(url.href);
  }, true);
  document.addEventListener("load", function (event) {
    if (!entryScript(event)) return;
    var url = new URL(window.location.href);
    if (!url.searchParams.has("nc-retry")) return;
    url.searchParams.delete("nc-retry");
    url.searchParams.delete("nc-update");
    try { window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash); } catch (problem) {}
  }, true);
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    state.prompt = event;
    // Chromium offers only while the app is not installed: an earlier install was removed (or was only a shortcut), so
    // the invitation and «تثبيت التطبيق» come back.
    state.installed = false;
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved && saved.installed) {
        saved.installed = false;
        localStorage.setItem(KEY, JSON.stringify(saved));
      }
    } catch (problem) { /* storage refused */ }
    emit();
  });
  window.addEventListener("appinstalled", function () {
    state.prompt = null;
    state.installed = true;
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
      saved.installed = true;
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch (problem) { /* storage refused: the app still hears it below */ }
    emit();
  });
  var worker = window.navigator && window.navigator.serviceWorker;
  if (worker && window.location.pathname.indexOf("/marketer/") !== 0) {
    window.addEventListener("load", function () {
      worker.register("/marketer/sw.js", { scope: "/", updateViaCache: "none" }).then(function (registration) {
        state.registration = registration;
        emit();
      }, function () { /* no worker (private window, refused): the app works online as before */ });
    });
  }
})();
