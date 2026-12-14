// API v1. No supplied URL, token, raw query, provider response or exception is
// logged or returned. This worker is invoked by a private scheduler only.
const products = Object.freeze({
  syriatel: 100000679, mtn: 100000680, syriatel_cash: 100000683, mtn_cash: 100000684
});
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function units(value) {
  const match = /^(\d{1,12})(?:\.(\d{1,12}))?$/.exec(String(value));
  return match ? BigInt(match[1] + (match[2] || "").padEnd(12,"0")) : 0n;
}
function validRef(value, phone) {
  if (typeof value !== "string" && !Number.isSafeInteger(value)) return null;
  const ref = String(value);
  return /^[\w.:/-]{1,120}$/.test(ref) && !ref.replace(/\D/g,"").includes(phone.slice(1)) ? ref : null;
}
export function catalog(list) {
  if (!Array.isArray(list)) return {};
  const result = {};
  for (const [service, id] of Object.entries(products)) {
    const hits = list.filter(x => Number(x?.id) === id);
    const p = hits[0];
    if (hits.length !== 1 || p.available !== true || p.product_type !== "amount" ||
        !Array.isArray(p.params) || p.params.length !== 1 ||
        typeof p.name !== "string" || !p.name.trim() || p.name.length > 180 || !units(p.price)) continue;
    const field = String(p.params[0]).trim();
    if (service === "mtn_cash" ? !/^رقم MTN كاش$/i.test(field) :
        service === "syriatel_cash" ? !/^رقم سير(?:يا|ي)تل كاش$/.test(field) : field !== "رقم الخط") continue;
    const min = Math.max(service === "mtn_cash" ? 100 : 10,Number(p.qty_values?.min));
    const max = Math.min(5000,Number(p.qty_values?.max));
    if (Number.isInteger(min) && Number.isInteger(max) && min <= max)
      result[service] = {name:p.name, price:String(p.price), min, max};
  }
  return result;
}
// For these four transfer products replay_api may be a single reference.
// Keep leading zeroes. No searching through arbitrary text, codes or phone numbers.
export function transferReference(payload, phone) {
  const value = Array.isArray(payload) && payload.length === 1 ? payload[0] : payload;
  if (value && typeof value === "object")
    return validRef(value.transfer_id ?? value.transaction_id, phone);
  if (typeof value !== "string" && !Number.isSafeInteger(value)) return null;
  const text = String(value).trim();
  const labelled = /^(?:رقم (?:العملية|التحويل)|transaction id|transfer id)\s*[:#-]\s*([A-Za-z0-9_/-]{4,60})$/i.exec(text);
  return validRef(labelled?.[1] ?? (/^\d{7,32}$/.test(text) ? text : null), phone);
}
function check(job, body) {
  const rows = body?.data;
  if (body?.status !== "OK" || !Array.isArray(rows) || rows.length !== 1) return ["uncertain"];
  const r = rows[0];
  const order = validRef(r?.order_id,job.phone);
  if (!order || (job.order && job.order !== order) || (r.order_uuid != null && r.order_uuid !== job.id) ||
      r.product_name !== job.name || (r.product_id != null && Number(r.product_id) !== products[job.service]) ||
      String(r.quantity) !== String(job.quantity) || r.data?.playerId !== job.phone ||
      !["accept","reject","wait"].includes(r.status) || !units(job.unit) ||
      units(r.price) !== units(job.unit)*BigInt(job.quantity)) return ["mismatch"];
  const reply = r.replay_api;
  // Don't display unstructured messages, OTPs or card codes as references.
  const ref = r.status === "accept" ? transferReference(reply, job.phone) : null;
  return [r.status,order,ref];
}
async function get(request, key, path, query = {}) {
  const url = new URL("https://api.mahataplus.com/client/api/"+path);
  url.search = new URLSearchParams(query).toString();
  const response = await request(url, {
    headers:{"api-token":key,Accept:"application/json"}, redirect:"error",
    cache:"no-store", signal:AbortSignal.timeout(7500)
  });
  if (!response.ok) throw new Error("provider unavailable");
  return response.json();
}
export function handler({env, rpc, request = fetch}) {
  return async function run(req) {
    const expected = env("TELECOM_WORKER_SECRET");
    const provided = req.headers.get("x-telecom-key") || "";
    if (req.method !== "POST" || !expected || !/^[a-f0-9]{64}$/.test(expected) || provided.length !== 64)
      return new Response(null,{status:403});
    let diff = 0;
    for (let i=0; i<64; i++) diff |= expected.charCodeAt(i)^provided.charCodeAt(i);
    if (diff) return new Response(null,{status:403});
    const live = env("TELECOM_SEND_ENABLED") === "1";
    const cache = new Map();
    function token(alias) {
      if (!/^[A-Z][A-Z0-9_]{0,31}$/.test(alias)) return undefined;
      return env(alias === "PRIMARY" ? "MAHATAPLUS_API_TOKEN" : "MAHATAPLUS_API_TOKEN_"+alias)?.trim();
    }
    function refresh(alias) {
      if (!cache.has(alias)) cache.set(alias,(async () => {
        const key = token(alias);
        const data = live && key ? await get(request,key,"products").then(catalog).catch(()=>({})) : {};
        await rpc("telecom_catalog",{p_alias:alias,p_catalog:data});
        return data;
      })());
      return cache.get(alias);
    }
    async function work(job) {
      const args = {p_id:job.id,p_lease:job.lease};
      const finish = (p_event,p_order=null,p_ref=null) =>
        rpc("telecom_complete",{...args,p_event,p_order,p_ref});
      const key = token(job.alias);
      if (!key || !uuid.test(job.id) || !Object.hasOwn(products,job.service) || !/^09\d{8}$/.test(job.phone) ||
          !Number.isSafeInteger(job.quantity) || job.quantity<=0 || !units(job.unit))
        return finish(job.sent ? "uncertain" : "unsent");
      if (!job.sent) {
        const item = (await refresh(job.alias))[job.service];
        if (!live || !item || item.name !== job.name || units(item.price)!==units(job.unit) ||
            job.quantity < item.min || job.quantity > item.max) return finish("unsent");
        if (await rpc("telecom_begin_send",args) !== true) return;
        let body;
        try {
          body = await get(request,key,"newOrder/"+products[job.service]+"/params",{
            qty:String(job.quantity),playerId:job.phone,order_uuid:job.id
          });
        } catch { return finish("uncertain"); }
        if (body?.status === "ERROR" && !body.data &&
            [100,106,107,109,110,112,113,114,120,121,122,123].includes(Number(body.code)))
          return finish("reject");
        const order = validRef(body?.data?.order_id,job.phone);
        if (body?.status !== "OK" || !order || body.data.data?.playerId !== job.phone) return finish("uncertain");
        // Even an immediate 'accept' must pass the authoritative check.
        return finish("wait",order);
      }
      let body;
      try { body = await get(request,key,"check",{orders:"["+job.id+"]",uuid:"1"}); }
      catch { return finish("uncertain"); }
      return finish(...check(job,body));
    }
    try {
      const jobs = await rpc("telecom_claim",{});
      const results = await Promise.allSettled(jobs.map(work));
      const channels = await rpc("telecom_channels",{});
      await Promise.all(channels.map(refresh));
      return new Response(null,{status:results.some(x=>x.status==="rejected") ? 503 : 204});
    } catch { return new Response(null,{status:503}); }
  };
}
