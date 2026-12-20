const {test} = require('node:test');
const assert = require('node:assert/strict');

test('download editor accepts matching signatures only and rejects oversized files before reading',async () => {
  const {checkDownloadMedia} = await import('../console-downloads-media.js');
  // These are only preflight headers. The browser also has to decode the selection before upload.
  for (const [header,type,ext] of [
    ['\xff\xd8\xff','image/jpeg','jpg'], ['\x89PNG\r\n\x1a\n','image/png','png'],
    ['RIFF0000WEBP','image/webp','webp'], ['0000ftypisom','video/mp4','mp4'],
  ]) {
    const file = new File([Buffer.from(header,'latin1'), Buffer.alloc(20)],'media',{type});
    assert.equal(await checkDownloadMedia(file,ext === 'mp4'),ext);
    await assert.rejects(checkDownloadMedia(file,ext !== 'mp4'));
  }
  for (const [header,type] of [['<svg></svg> ','image/png'], ['0000ftypavif','video/mp4']]) {
    await assert.rejects(checkDownloadMedia(new File([header],'media',{type}),type === 'video/mp4'));
  }
  for (const video of [true,false]) {
    await assert.rejects(checkDownloadMedia({size:(video ? 40 : 4)*1024**2+1},video),/ميغابايت/);
  }
});

test('download editor uploads in order and accepts a file only after the last piece is committed',async t => {
  const {initDownloadClient,downloadUpload} = await import('../console-downloads-feed.js');
  initDownloadClient({auth:{getSession:async () => ({data:{session:{access_token:'fixture'}}})}});
  const chunk = 3*1024**2;
  const id = crypto.randomUUID()+'.mp4', file = new Blob([Buffer.alloc(chunk+12345)]);
  const requests = [], progress = [];
  let committed = true;
  t.mock.method(globalThis,'fetch',async (path,init) => {
    const query = new URL(path,'https://example.test').searchParams;
    assert.equal(query.get('file'),id);
    assert.equal(Number(query.get('size')),file.size);
    assert.equal(init.method,'POST');
    assert.equal(init.headers.authorization,'Bearer fixture');
    requests.push([Number(query.get('at')),init.body.size]);
    return Response.json({complete:committed && Number(query.get('at')) === chunk});
  });
  assert.equal(await downloadUpload(id,file,n=>progress.push(n)),id);
  assert.deepEqual(requests,[[0,chunk],[chunk,12345]]);
  assert.equal(progress.at(-1),100);
  committed = false;
  await assert.rejects(downloadUpload(id,file),/لم يكتمل/);
});
