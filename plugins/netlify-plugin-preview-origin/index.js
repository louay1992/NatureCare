import preview from "../../scripts/shared-preview-config.cjs";

// Netlify applies the global header to every context. Only a verified deploy
// preview may replace the two production connections with its own origin.
export function onPreBuild({ netlifyConfig }) {
  const target = preview.loadDeployPreview();
  if (!target) return;
  const values = netlifyConfig.headers.find(h => h.for === "/*" &&
    Object.keys(h.values).some(key => key.toLowerCase() === "content-security-policy"))?.values;
  const policy = Object.keys(values || {}).find(key => key.toLowerCase() === "content-security-policy");
  const current = values?.[policy] || "";
  const sources = current.match(/(?:https|wss):\/\/[a-z0-9]{20}\.supabase\.co/g) || [];
  const https = sources.find(url => url.startsWith("https:"));
  if (!https || sources.length !== 2 || !sources.includes(https.replace(/^https:/, "wss:")))
    throw Error("Expected one Supabase origin with HTTPS and WSS in the site policy");
  values[policy] = current.replaceAll(new URL(https).host, new URL(target.supabaseUrl).host);
}
