import {checkUploads, previewLink, previewLinks, serve, upload} from './media.mjs';

const page = 'https://downloads.nature-care.net';
const web = 'https://web.nature-care.net';
const dashboard = 'https://dashboard.nature-care.net';
const json = (body,status=200) => Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const fail = (status=403) => json({error:status===403 ? 'هذه العملية متاحة للإدارة الكاملة بحساب نشط فقط.' : 'تعذّر إتمام الطلب. تحقّق من البيانات وأعد المحاولة.'},status);

async function assigned(rpc, role) {
  if (!['marketer','supervisor'].includes(role)) return false;
  const [session, profile] = await Promise.all([rpc('marketer_session_check'),rpc('staff_my_profile')]);
  if (session?.otp_required !== false || profile?.role !== role || profile.sales_title !== null || profile.must_change_password !== false) return false;
  if (role === 'marketer') return profile.membership === 'approved';
  const staff = await rpc('supervisor_session');
  return staff?.state === 'active' && Array.isArray(staff.teams) && staff.teams.some(team => typeof team?.id==='string' && team.id.trim());
}
export function authRpc(target, token, request=fetch) {
  return async name => {
    if (!/^Bearer [^\s]{12,8192}$/.test(token || '')) return null;
    const res = await request(target.supabaseUrl+'/rest/v1/rpc/'+name, {
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{authorization:token,apikey:target.supabaseAnonKey,'content-type':'application/json'},body:'{}'
    });
    return res.ok ? res.json() : null;
  };
}
// A fixed public source only. Never forward a browser's URL, cookies or token.
// An invalid 200 must reach the client as invalid data, not trigger offline pins.
async function releases() {
  const upstream = await fetch('https://raw.githubusercontent.com/louay1992/NatureCare/approved-downloads/downloads.json', {
    signal: AbortSignal.timeout(3000), credentials:'omit', redirect:'error', cache:'no-store',
  });
  if (upstream.status !== 200) return fail(503);
  if (Number(upstream.headers.get('content-length')) > 8192) return json(null);
  const bytes = await upstream.arrayBuffer();
  if (bytes.byteLength > 8192) return json(null);
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes));
    return json(data?.schema === 1 && data.apps?.marketer && data.apps?.supervisor ? data : null);
  } catch { return json(null); }
}
async function handle(req,{db,storage,rpc,production}) {
  const {origin,searchParams:params} = new URL(req.url);
  const visitor = req.headers.get('origin');
  const get = req.method === 'GET' || req.method === 'HEAD';
  async function query(sql, args=[]) {
    return (await db().query(sql,args)).rows[0]?.result;
  }
  if (get && params.has('releases')) {
    if (params.size !== 1 || params.get('releases') !== '1') return fail(400);
    return releases();
  }
  if (get && params.has('media')) {
    return serve(storage(),req,params,id => query('select $1 = any(download_page.published_files()) as result',[id]));
  }
  if (get && params.get('live') === '1') return json(await query('select download_page.download_page_live() as result'));
  if (req.method !== 'POST') return fail(405);
  const mime = req.headers.get('content-type')?.split(';')[0];
  const file = params.has('file');
  if (mime !== (file ? 'application/octet-stream' : 'application/json')) return fail(415);
  const raw = file ? '' : await req.text();
  if (raw.length > 48000) return fail(413);
  const body = file ? {} : JSON.parse(raw);
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400);
  if (body.mediaIds !== undefined && Object.keys(body).length !== 1) return fail(400);
  if (body.event !== undefined) {
    const {event,device,role='',id} = body;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
        || typeof role !== 'string' || typeof device !== 'string' || typeof event !== 'string') return fail(400);
    if (event === 'download') {
      if (visitor !== (production ? web : origin) || device !== 'android' || !await assigned(rpc, role)) return fail();
    } else if (visitor !== (production ? page : origin) || !['visit','access'].includes(event) || role) return fail();
    const counted = await query('select download_page.download_page_event($1,$2,$3,$4::uuid) as result',[event,device,role,id]);
    return json({counted});
  }
  // Browsers must post from their own console. Neither the public Site nor a
  // user-selected origin may submit a privileged request or read a draft.
  if (visitor !== origin || (production && ![dashboard,'https://naturecare-operations.netlify.app'].includes(origin))) return fail();
  const [access, subscription] = await Promise.all([rpc('my_access'),rpc('subscription_access')]);
  if (access?.role !== 'full' || subscription?.schema !== 1 || subscription.allowed !== true) return fail();
  if (file) return json(await upload(storage(),req,params));
  if (body.mediaIds !== undefined) return json(await previewLinks(storage(),body.mediaIds));
  if (body.media) return json(await previewLink(storage(),body.media));
  const {p_action:action, p_expected:expected=null, p_content:content=null, p_version:version=null} = body;
  if (!['read','save','restore','publish'].includes(action) || [expected,version].some(n=>n!==null && (!Number.isSafeInteger(n) || n<0 || n>2147483647))) return fail(400);
  const payload = content === null ? null : JSON.stringify(content);
  if (action === 'save') {
    if (!content) return fail(400);
    await query('select download_page.validate($1::jsonb) as result',[payload]);
    await checkUploads(storage(),content);
  }
  return json(await query('select download_page.download_page_manage($1,$2::integer,$3::jsonb,$4::integer) as result',
    [action,expected,payload,version]));
}

export async function downloadRequest(req, deps) {
  const origin = req.headers.get('origin');
  const self = new URL(req.url).origin;
  const cors = deps.production && (origin === page || origin === web);
  if (origin && origin !== self && !cors) return fail();
  let result;
  try {
    result = req.method === 'OPTIONS' ? new Response(null,{status:204}) : await handle(req,deps);
  } catch (error) {
    if (['PT400','PT404','PT409'].includes(error.code)) result = json({error:error.message},Number(error.code.slice(2)));
    else if ([400,403,404,409].includes(error.status)) result = json({error:error.message},error.status);
    else if (error instanceof SyntaxError) result = fail(400);
    else result = fail(503);
  }
  result.headers.set('vary','Origin');
  if (cors) {
    result.headers.set('access-control-allow-origin', origin);
    result.headers.set('access-control-allow-methods','GET, HEAD, POST, OPTIONS');
    result.headers.set('access-control-allow-headers',origin===web?'authorization, content-type':'content-type, range');
    result.headers.set('access-control-expose-headers','Content-Range, Accept-Ranges');
    result.headers.set('access-control-max-age','600');
  }
  return result;
}
