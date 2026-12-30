import script from "../../../../.expo/plus-tearDocument.js";

// The document is static. The host supplies the signed-in account's ticket
// through the bridge only after ready, never by interpolating it into markup.
export const tearDocument = `<!doctype html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:">
<style>html,body,main{position:absolute;inset:0;margin:0;background:transparent}</style>
</head><body><main></main><script>
${script}
const surface = mountTear(document.querySelector("main").attachShadow({mode:"open"}),
  text => window.ReactNativeWebView.postMessage(text));
window.addEventListener("message", event => {
  if (event.source === window) surface.receive(event.data);
});
window.addEventListener("pagehide", () => surface.leave(), {once:true});
</script></body></html>`;
