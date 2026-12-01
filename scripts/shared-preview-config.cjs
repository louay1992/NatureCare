const fs = require('node:fs');
const path = require('node:path');
const PREVIEW_REF = 'hhlxiiflagorbnodmhed';
const PREVIEW_ORIGIN = 'https://naturecare-quick-preview.louay-darweesh.chatgpt.site';
function validatePreview(value) {
  if (value.projectRef !== PREVIEW_REF || value.supabaseUrl !== `https://${PREVIEW_REF}.supabase.co`
      || value.appOrigin !== PREVIEW_ORIGIN || !/^sb_publishable_/.test(value.supabaseAnonKey || ''))
    throw Error('Shared preview must use the isolated preview project and its public key');
  return {...value, preview:true, sessionNamespace:`naturecare-preview-${PREVIEW_REF}`};
}
function loadPreview() {
  return validatePreview(JSON.parse(fs.readFileSync(path.join(__dirname, '../config/shared-preview.public.json'), 'utf8')));
}
module.exports = {loadPreview, validatePreview, PREVIEW_REF, PREVIEW_ORIGIN};
