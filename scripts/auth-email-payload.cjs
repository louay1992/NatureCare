// The hosted Auth emails NatureCare sends: the invitation (owner's console invites, ads funding agencies) and the
// password link. The source is supabase/templates; this prints the settings the Supabase management API takes:
//   node scripts/auth-email-payload.cjs > payload.json
//   PATCH https://api.supabase.com/v1/projects/<ref>/config/auth with that body (preview first, then production).
const fs = require('node:fs');
const path = require('node:path');

const templates = path.join(__dirname, '..', 'supabase', 'templates');
const read = file => fs.readFileSync(path.join(templates, file), 'utf8');

function authEmailPayload() {
  return {
    mailer_subjects_invite: 'دعوة لإنشاء حسابك في NatureCare',
    mailer_templates_invite_content: read('invite.html'),
    mailer_subjects_recovery: 'تعيين كلمة مرور حسابك في NatureCare',
    mailer_templates_recovery_content: read('recovery.html'),
  };
}

module.exports = { authEmailPayload };

if (require.main === module) process.stdout.write(JSON.stringify(authEmailPayload()) + '\n');
