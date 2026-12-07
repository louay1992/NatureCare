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
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    state.prompt = event;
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
