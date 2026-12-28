// API v1. No supplied URL, token, raw query, provider response or exception is
// logged or returned. Only a private scheduler may process the dispatch queue.
// The authenticated owner's separate route can only refresh a product catalog.
import { businessRequestOrigin } from "../_shared/app-origins.ts";
import { corsHeaders } from "../_shared/admin-set-password.ts";
import { runtimeSettings } from "../_shared/runtime-settings.ts";
const products = Object.freeze({
  syriatel: 100000679, mtn: 100000680,
  syriatel_bill: 100000681, mtn_bill: 100000682,
  syriatel_cash: 100000683, mtn_cash: 100000684
});
const billNames = Object.freeze({
  syriatel_bill: "Syriatel لاحق الدفع · لاحق الدفع (فاتورة)",
  mtn_bill: "MTN لاحق الدفع · لاحق الدفع (فاتورة)"
});
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function units(value) {
  if (typeof value !== "string" && typeof value !== "number") return 0n;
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
    const hits = list.filter(x => x?.id === id || x?.id === String(id));
    const p = hits[0];
    if (hits.length !== 1 || p.available !== true || p.product_type !== "amount" ||
        !Array.isArray(p.params) || p.params.length !== 1 || typeof p.params[0] !== "string" ||
        typeof p.name !== "string" || !p.name.trim() || p.name.length > 180 || !units(p.price)) continue;
    if (billNames[service] && p.name !== billNames[service]) continue;
    const field = String(p.params[0]).trim();
    if (service === "mtn_cash" ? !/^رقم MTN كاش$/i.test(field) :
        service === "syriatel_cash" ? !/^رقم سير(?:يا|ي)تل كاش$/.test(field) : field !== "رقم الخط") continue;
    const {min:lower,max:upper} = p.qty_values || {};
    if (![lower,upper].every(x=>["string","number"].includes(typeof x) && /^[1-9][0-9]{0,8}$/.test(String(x)))) continue;
    const min = Math.max(service === "mtn_cash" || service === "mtn_bill" ? 100 : 10,Number(lower));
    const max = Math.min(5000,Number(upper));
    if (Number.isInteger(min) && Number.isInteger(max) && min <= max)
      result[service] = {name:p.name, price:String(p.price), min, max};
  }
  return result;
}
// For these transfer products replay_api may be a single reference.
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
// Status can shorten a verified catalog name. A bill still needs the
// postpaid qualifier. A prepaid alias needs a separate transfer reference.
function matchesProduct(job, r, order) {
  if (r.product_name === job.name) return true;
  if (!job.order || job.order !== order) return false;
  const carrier = {syriatel:"Syriatel",mtn:"MTN",syriatel_bill:"Syriatel",mtn_bill:"MTN"}[job.service];
  if (!carrier) return false;
  const expected = billNames[job.service] ?? carrier+" · مسبق الدفع (وحدات)";
  if (job.name !== expected) return false;
  if (billNames[job.service] && r.product_name === carrier+" لاحق الدفع") {
    return r.status === "wait" || r.status === "reject" ||
      (r.status === "accept" && !!transferReference(r.replay_api,job.phone));
  }
  if (r.product_name !== carrier) return false;
  if (r.status === "reject") return true;
  if (r.status !== "accept" || (job.service !== "syriatel" && job.service !== "mtn")) return false;
  const ref = transferReference(r.replay_api,job.phone);
  return !!ref && ref !== order;
}

// Do not persist provider text, numbers, references or secrets. Only an
// explicit line-type message can establish that the other option is needed.
function rejection(reply, service) {
  const value = Array.isArray(reply) && reply.length === 1 ? reply[0] : reply;
  if (typeof value !== "string" || service.endsWith("_cash")) return "reject";
  const reason = value.trim().replace(/[ً-ْ]/g,"").replace(/[.،!]$/,"");
  const opposite = service.endsWith("_bill") ? /^(?:هذا )?(?:الخط|الرقم) (?:من نوع )?مسبق الدفع$/
    : /^(?:هذا )?(?:الخط|الرقم) (?:من نوع )?(?:لاحق الدفع|فاتورة|فواتير)$/;
  return opposite.test(reason) ? "reject_line" : "reject";
}
export function check(job, body) {
  const rows = body?.data;
  if (body?.status !== "OK" || !Array.isArray(rows) || rows.length !== 1) return ["uncertain"];
  const r = rows[0];
  const order = validRef(r?.order_id,job.phone);
  if (!order || (job.order && job.order !== order) || (r.order_uuid != null && r.order_uuid !== job.id) ||
      !matchesProduct(job,r,order) || (r.product_id != null && r.product_id !== products[job.service] && r.product_id !== String(products[job.service])) ||
      (r.quantity !== job.quantity && r.quantity !== String(job.quantity)) || r.data?.playerId !== job.phone ||
      !["accept","reject","wait"].includes(r.status)) return ["mismatch"];
  // A verified rejection may carry a zero price. Only an acceptance posts a bill.
  if (r.status === "reject") return [rejection(r.replay_api,job.service),order,null];
  if (r.status === "wait") return ["wait",order,null];
  if (!units(r.price) || (r.currency != null && !["USD","SYP"].includes(r.currency))) return ["mismatch"];
  const reply = r.replay_api;
  // Don't display unstructured messages, OTPs or card codes as references.
  return [r.status,order,transferReference(reply,job.phone),String(r.price),r.currency ?? null];
}
// A lost newOrder response can leave a shortened status without a saved order number.
// Require the provider's explicit UUID AND product identity, plus the usual checks,
// and only pin the order number here. A separate read must confirm it before posting.
function recoverOrder(job,body) {
  if (!job.sent || job.order) return null;
  const row = body?.data?.[0];
  if (row?.order_uuid !== job.id || row.product_id == null || row.status !== "accept") return null;
  const candidate = validRef(row.order_id,job.phone);
  if (!candidate) return null;
  const [event,order,reference] = check({...job,order:candidate},body);
  return event === "accept" && reference && reference !== order ? order : null;
}

async function get(request, key, path, query = {}) {
  const url = new URL("https://api.mahataplus.com/client/api/"+path);
  url.search = new URLSearchParams(query).toString();
  const response = await request(url, {
    headers:{"api-token":key,Accept:"application/json"}, redirect:"error",
    cache:"no-store", signal:AbortSignal.timeout(path==="profile"?2400:7500)
  });
  if (!response.ok) throw new Error("provider unavailable");
  return response.json();
}
// No provider identity or diagnostic text crosses the private profile boundary.
export function profile(body) {
  if (!body || (body.status != null && body.status !== "OK") || body.error || body.code != null) return null;
  const item = body.data ?? body;
  const amount = item.balance;
  const currency = item.currency ?? body.currency ?? null;
  if (!["string","number"].includes(typeof amount) || !/^\d{1,12}(?:\.\d{1,12})?$/.test(String(amount)) ||
      (currency != null && !["SYP","USD"].includes(currency)) ||
      (body.currency != null && body.currency !== currency)) return null;
  return {balance:String(amount),currency};
}
async function readTarget(req,action,field) {
  if (req.method !== "POST" || !/^application\/json(?:;|$)/i.test(req.headers.get("content-type") || "")) return null;
  const reader = req.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(1024);
  let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    if (size+value.length > bytes.length) { void reader.cancel().catch(()=>{}); return null; }
    bytes.set(value,size);
    size += value.length;
  }
  const body = JSON.parse(new TextDecoder().decode(bytes.subarray(0,size)));
  return body?.action === action && Object.keys(body).length === 2 &&
    typeof body[field] === "string" && uuid.test(body[field]) ? body[field] : null;
}
export function handler({env, rpc, catalogTarget, request = fetch, pause = ms => new Promise(resolve=>setTimeout(resolve,ms))}) {
  function token(alias) {
    if (typeof alias !== "string" || !/^[A-Z][A-Z0-9_]{0,31}$/.test(alias)) return undefined;
    return env(alias === "PRIMARY" ? "MAHATAPLUS_API_TOKEN" : "MAHATAPLUS_API_TOKEN_"+alias)?.trim();
  }
  async function sync(alias) {
    const started = new Date().toISOString();
    const key = token(alias);
    // Fail closed on stale or invalid upstream data. No order may use a
    // cached price after a failed refresh.
    const data = key ? await get(request,key,"products").then(catalog).catch(()=>({})) : {};
    await rpc("telecom_catalog",{p_alias:alias,p_catalog:data,p_started:started});
    return data;
  }
  async function ownerCatalog(req) {
    const origin = businessRequestOrigin(req.headers.get("origin"),runtimeSettings({get:env}).appOrigin);
    if (!origin) return new Response(null,{status:403});
    const headers = corsHeaders(origin);
    const reply = status=>Response.json({ok:status===200},{status,headers});
    if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
    const jwt = /^Bearer (\S+)$/i.exec(req.headers.get("authorization") || "")?.[1];
    if (!jwt || req.headers.has("x-telecom-key")) return reply(403);
    const provider = await readTarget(req,"catalog","provider_id").catch(()=>null);
    if (!provider) return reply(400);
    let alias;
    try { alias = await catalogTarget(jwt,provider); }
    catch { return reply(403); }
    if (typeof alias !== "string" || !/^[A-Z][A-Z0-9_]{0,31}$/.test(alias)) return reply(403);
    try { return reply(Object.keys(await sync(alias)).length ? 200 : 503); }
    catch { return reply(503); }
  }
  async function scheduledCatalog(req) {
    // Single-use DB ticket for catalog synchronization only. It grants no
    // access to the queue even when financial transfers are enabled.
    const nonce = await readTarget(req,"catalog_tick","nonce").catch(()=>null);
    if (!nonce) return new Response(null,{status:403});
    try {
      const aliases = await rpc("telecom_consume_tick",{p_nonce:nonce});
      if (!Array.isArray(aliases) || !aliases.every(x=>typeof x === "string" && /^[A-Z][A-Z0-9_]{0,31}$/.test(x)))
        return new Response(null,{status:403});
      await Promise.all(aliases.map(sync));
      return new Response(null,{status:204});
    } catch { return new Response(null,{status:503}); }
  }
  return async function run(req) {
    if (req.method === "OPTIONS" || req.headers.has("authorization") || req.headers.has("origin"))
      return ownerCatalog(req);
    const reading = req.headers.has("x-telecom-profile-key");
    if (reading && req.headers.has("x-telecom-key")) return new Response(null,{status:403});
    if (!reading && !req.headers.has("x-telecom-key")) return scheduledCatalog(req);
    const expected = env("TELECOM_WORKER_SECRET");
    const provided = req.headers.get(reading ? "x-telecom-profile-key" : "x-telecom-key") || "";
    if (req.method !== "POST" || !/^[a-f0-9]{64}$/.test(provided)) return new Response(null,{status:403});
    let trusted = false;
    if (typeof expected === "string" && /^[a-f0-9]{64}$/.test(expected)) {
      let diff = 0;
      for (let i=0; i<64; i++) diff |= expected.charCodeAt(i)^provided.charCodeAt(i);
      trusted = diff === 0;
    }
    // Otherwise the key the schedule reads from Vault is checked in the database (yes or no only).
    if (!trusted) trusted = await rpc("telecom_worker_key",{p_key:provided}).catch(()=>false) === true;
    if (!trusted) return new Response(null,{status:403});
    if (reading) {
      try {
        const alias = req.headers.get("x-telecom-alias");
        const key = token(alias);
        const snapshot = key && profile(await get(request,key,"profile"));
        if (snapshot) return Response.json(snapshot,{headers:{"cache-control":"no-store"}});
      } catch { /* No fallback to a previous reading, catalog or queue. */ }
      return new Response(null,{status:503});
    }
    // The owner's console switch (connector live) and the database gates decide each send.
    // TELECOM_SEND_ENABLED=0 stays available as a server-side emergency stop.
    const live = env("TELECOM_SEND_ENABLED") !== "0";
    const cache = new Map();
    function refresh(alias) {
      if (!cache.has(alias)) cache.set(alias,sync(alias));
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
        if (!live) return finish("unsent");
        const item = (await refresh(job.alias))[job.service];
        if (!item || item.name !== job.name || units(item.price)!==units(job.unit) ||
            job.quantity < item.min || job.quantity > item.max) return finish("unsent");
        if (await rpc("telecom_begin_send",args) !== true) return;
        let body;
        try {
          body = await get(request,key,"newOrder/"+products[job.service]+"/params",{
            qty:String(job.quantity),playerId:job.phone,order_uuid:job.id
          });
        } catch { return finish("uncertain"); }
        if (body?.status === "ERROR" && !body.data && [100,"100"].includes(body.code)) {
          await finish("reject_unavailable");
          await rpc("telecom_recheck_funds",{p_alias:job.alias});
          return;
        }
        if (body?.status === "ERROR" && !body.data &&
            [106,107,109,110,112,113,114,120,121,122,123].includes(Number(body.code)))
          return finish([106,112,113].includes(Number(body.code)) ? "reject_amount"
            : [109,110].includes(Number(body.code)) ? "reject_unavailable" : "reject");
        const order = validRef(body?.data?.order_id,job.phone);
        const data = body?.data;
        if (body?.status !== "OK" || !order || data.data?.playerId !== job.phone ||
            (data.order_uuid != null && data.order_uuid !== job.id) ||
            (data.product_id != null && data.product_id !== products[job.service] && data.product_id !== String(products[job.service])) ||
            (data.quantity != null && data.quantity !== job.quantity && data.quantity !== String(job.quantity))) return finish("uncertain");
        // A provisional response is never proof of payment. Keep the same
        // lease and persist the external order before asking for the status.
        if (await rpc("telecom_record_order",{...args,p_order:order}) !== true) return;
        job = {...job,order};
      }
      // Only a new order receives a short burst. Subsequent claims, including
      // recovery after a lost response, can only read the original UUID.
      const start = Date.now();
      const delays = job.sent ? [0] : [0,1000,2000];
      for (const delay of delays) {
        if (delay) await pause(delay);
        let body;
        try { body = await get(request,key,"check",{orders:"["+job.id+"]",uuid:"1"}); }
        catch { return finish("uncertain"); }
        const [event,order,ref,total,currency] = check(job,body);
        if (event === "mismatch") {
          const recovered = recoverOrder(job,body);
          if (recovered) return finish("wait",recovered);
        }
        if (event === "accept") {
          await rpc("telecom_confirm_cost",{...args,p_order:order,p_ref:ref,p_total:total,p_currency:currency});
          // Already committed. Monitoring must never alter reconciliation.
          await rpc("telecom_recheck_funds",{p_alias:job.alias}).catch(()=>{});
          return;
        }
        if (event !== "wait" || delay === delays.at(-1) || Date.now()-start>4500)
          return finish(event,order,ref);
      }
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
