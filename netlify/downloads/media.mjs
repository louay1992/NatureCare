import {createHmac, randomBytes, timingSafeEqual} from 'node:crypto';

// Each ID is write-once. Chunk requests remain below the buffered function
// payload limit after base64 encoding. A manifest commits the complete upload.
const MB = 1024 * 1024, chunk = 3 * MB;
const mime = {mp4:'video/mp4', png:'image/png', jpg:'image/jpeg', webp:'image/webp'};
const pattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(mp4|png|webp|jpg)$/;
function check(ok, status=400) {
  if (!ok) throw Object.assign(Error('تعذّر فتح الملف أو التحقق منه. أعد رفع الصورة أو المقطع.'), {status});
}
function fileType(id) {
  const ext = typeof id === 'string' && id.match(pattern)?.[1];
  check(ext);
  return ext;
}
function matches(raw, type) {
  const data = Buffer.from(raw);
  if (type === 'mp4') return data.toString('ascii',4,8) === 'ftyp' && !/avif|heic|mif1/.test(data.toString('ascii',8,12));
  if (type === 'webp') return data.toString('ascii',0,4) === 'RIFF' && data.toString('ascii',8,12) === 'WEBP';
  return type === 'jpg' ? data.subarray(0,3).toString('hex') === 'ffd8ff' : data.subarray(0,8).toString('hex') === '89504e470d0a1a0a';
}
async function manifest(store, id) {
  fileType(id);
  const meta = await store.get(id + '/ready', {type:'json'});
  check(meta, 404);
  return meta;
}
export async function checkUploads(store, content) {
  const ids = [...new Set([...Object.values(content.screens || {}),content.founder?.id,...(content.stories || []).map(s=>s.id)].filter(Boolean))];
  for (let i = 0; i < ids.length; i += 6) {
    await Promise.all(ids.slice(i,i+6).map(id => manifest(store,id)));
  }
}
export async function upload(store, req, params) {
  const id = params.get('file'), type = fileType(id);
  const at = Number(params.get('at')), size = Number(params.get('size'));
  check(Number.isSafeInteger(size) && size >= 12 && size <= (type === 'mp4' ? 40 : 4)*MB
    && Number.isSafeInteger(at) && at % chunk === 0 && at >= 0 && at < size);
  const raw = await req.arrayBuffer();
  check(raw.byteLength === Math.min(chunk,size-at));
  if (!at) {
    check(matches(raw, type));
    const started = await store.setJSON(id+'/start', {size}, {onlyIfNew:true});
    check(started.modified,409);
  } else {
    const start = await store.get(id+'/start',{type:'json'});
    check(start?.size === size && await store.getMetadata(id+'/'+(at-chunk)));
  }
  const write = await store.set(id+'/'+at,raw,{onlyIfNew:true});
  check(write.modified,409);
  const complete = at + raw.byteLength === size;
  if (complete) {
    const done = await store.setJSON(id+'/ready', {size, key:randomBytes(32).toString('base64url')}, {onlyIfNew:true});
    check(done.modified,409);
  }
  return {complete};
}
function mac(key, id, until) {
  return createHmac('sha256',key).update(id+'|'+until).digest('hex');
}
export async function previewLink(store,id) {
  const {key} = await manifest(store,id);
  const until = Date.now() + 600000;
  return {link:'/api/download-page?media='+id+'&until='+until+'&ticket='+mac(key,id,until)};
}
export async function previewLinks(store, ids) {
  // The editor can contain 23 screens, the founder's video and six stories.
  check(Array.isArray(ids) && ids.length > 0 && ids.length <= 30);
  const unique = [...new Set(ids)];
  unique.forEach(fileType);
  const links = {};
  for (let at = 0; at < unique.length; at += 4) {
    await Promise.all(unique.slice(at, at + 4).map(async id => {
      links[id] = (await previewLink(store, id)).link;
    }));
  }
  return {links};
}
export async function serve(store, req, params, isLive) {
  const id = params.get('media'), type = fileType(id);
  const until = Number(params.get('until')), ticket = params.get('ticket');
  const temporary = params.has('ticket');
  if (!temporary) check(await isLive(id),404);
  const meta = await manifest(store,id);
  if (temporary) check(until > Date.now() && /^[a-f0-9]{64}$/.test(ticket)
    && timingSafeEqual(Buffer.from(ticket), Buffer.from(mac(meta.key,id,until))),403);
  const size = meta.size;
  const range = req.headers.get('range');
  const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  let first = 0, end = size-1;
  if (range) {
    if (match?.[1]) {
      first = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    } else if (match?.[2]) first = Math.max(0, size-Number(match[2]));
    else first = size;
    if (first > end) return new Response(null,{status:416,headers:{'content-range':'bytes */'+size}});
  }
  // MP4 players seek to the end for the movie index and request subsequent ranges.
  if (type === 'mp4' && (range || size > 16 * MB)) end = Math.min(end, first + chunk - 1);
  const partial = !!range || end < size-1;
  const headers = {'content-type':mime[type],'accept-ranges':'bytes','content-length':String(end-first+1),
    'cache-control':temporary ? 'private, no-store':'public, max-age=120, must-revalidate',
    'x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; sandbox"};
  if (partial) headers['content-range'] = 'bytes '+first+'-'+end+'/'+size;
  const init = {status:partial ? 206 : 200,headers};
  if (req.method === 'HEAD') return new Response(null,init);
  const pieces = [];
  for (let at = Math.floor(first/chunk)*chunk; at <= end; at += chunk) {
    const bytes = await store.get(id+'/'+at, {type:'arrayBuffer'});
    check(bytes,404);
    pieces.push(bytes.slice(Math.max(0,first-at),end+1-at));
  }
  return new Response(new Blob(pieces,{type:mime[type]}),init);
}
