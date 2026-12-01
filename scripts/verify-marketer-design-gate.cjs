const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const recordPath = path.join(root, 'docs/marketer-audit-status.json');
const reportPath = path.join(root, 'docs/marketer-audit-checklist.ar.md');

function validateAudit(record, repository = root) {
  assert.equal(record.schema, 1, 'unsupported audit schema');
  assert.equal(record.minimum_implemented_before_update, 25, 'the owner requires at least 25 whole design items');
  assert.equal(record.total_requirements, 112, 'retain all original requirements');
  assert.equal(record.source.sha256, '1981867055c688b058e338e9dc8788508477fb659f2d7a6b64fa67ad292427e7', 'use the reviewed source');
  assert.equal(record.items.length, 112, 'retain every requirement, including unfinished ones');
  assert.deepEqual(record.items.map(item => item.id), Array.from({ length: 112 }, (_, i) => `M${String(i + 1).padStart(3, '0')}`), 'IDs must be unique, ordered and stable');
  for (const item of record.items) {
    assert.ok(['implemented', 'partial', 'pending'].includes(item.status), item.id + ': unknown status');
    for (const field of ['section', 'control', 'requirement', 'implemented', 'remaining', 'resume_when'])
      assert.ok(typeof item[field] === 'string' && item[field].trim(), item.id + ': missing ' + field);
    for (const file of [...item.code, ...item.evidence]) {
      assert.ok(!path.isAbsolute(file) && !file.split('/').includes('..'), item.id + ': use repository paths');
      assert.ok(fs.statSync(path.join(repository, file)).isFile(), item.id + ': missing ' + file);
    }
    if (item.status === 'implemented') {
      assert.ok(item.code.length > 0 && item.evidence.length > 0, item.id + ': implementation and acceptance evidence are required');
      assert.ok(item.evidence.every(file => /\btests\//.test(file)), item.id + ': evidence must link to executable tests');
    }
  }
  const implemented = record.items.filter(item => item.status === 'implemented').length;
  assert.ok(implemented >= 25, `only ${implemented} implemented items; an update requires at least 25`);
  return { implemented, partial: record.items.filter(item => item.status === 'partial').length,
    pending: record.items.filter(item => item.status === 'pending').length };
}

function renderAudit(record) {
  const counts = validateAudit(record);
  const cell = text => text.replaceAll('|', '\\|').replaceAll('\n', ' ');
  const link = file => `[${file.split('/').at(-1)}](../${file})`;
  const labels = { implemented: 'منفذ · متحقق آليًا', partial: 'جزئي · لا يحتسب', pending: 'غير منفذ · لا يحتسب' };
  const lines = [
    '# سجل تنفيذ ومتابعة مراجعة تطبيق المسوّقة', '',
    `**${record.reviewed_on} بتوقيت دمشق** · ${counts.implemented} بندًا منفذًا ومتحققًا آليًا، ${counts.partial} بندًا جزئيًا، ${counts.pending} بند غير منفذ، من أصل 112.`, '',
    '**شرط لؤي:** تنفيذ 25 بندًا كاملًا على الأقل قبل إخراج أي تحديث جديد. كل بند يحسب مرة واحدة؛ الأزرار الفرعية والمكونات المعاد استخدامها لا تزيد العدد. التحديث النهائي واحد، وأبنية الفحص الداخلية لا تُنشر للمستخدمين.', '',
    record.scope, '',
    'المنفذ يعني أن سلوك البند موجود في مصدر الفرع وله تحقق آلي في النطاق المذكور. لا يعني نشره في الإنتاج أو اجتياز بصمة/وجه أو TalkBack أو تطبيق خارجي على هاتف فعلي. البنود الجزئية لا تدخل ضمن الحد الأدنى حتى لو نُفذ معظمها.', '',
    `المصدر: [${record.source.filename}](https://chatgpt.com/library?file_id=${record.source.library_id}&account_id=personal)، المرجع الموحد ${record.source.design_reference_version}. بصمة المصدر SHA-256: \`${record.source.sha256}\`.`, '',
    '## دليل القبول التاريخي 1.2.6 ودفعة الواجهات #56', '',
    '- قبول1.2.6 المنشور: فحص المشروع و241 اختبار مستودع، وبوابة التسليم، وبناء اللوحة، وTypeScript وlint و50 اختبار مسوّقة. سجل التنفيذ والتسليم يحفظ أرقام التشغيل والبصمات.',
    '- نجحت رحلة المتصفح ببيانات معزولة على 360×720 و375×770 و430×932 و740×410؛ تشمل تقليل الحركة، الألوان السبعة، أكبر نص داخل التطبيق، عرض الحواف، التفضيلات، المنتج، السلة، فقد رد الإرسال، الإيصال، تسعير إضافات الكابتن، والقبض وتعديله وإلغاءه.',
    '- اختبار الخادم الحقيقي بالمخطط الكامل يثبت حجز كامل مبلغ القبض ومطابقة الكامل/الأجرة/الصافي، وعدم تكرار الصرف، ورفض تأكيد كابتن لمراجعة قديمة. اختبار اللوحة المنعزل مرتبط بالبند المالي.',
    '- اكتمل قبول Android والتوقيع والترقية من1.2.4 ونشر022/023/send-push في دفعة#51. تفاصيل دفعة الواجهات #56 ومرشحها1.2.7 وملاحظات الصور وحدود الهاتف الفعلي محفوظة في [تقرير الدفعة](marketer-interactive-127.ar.md). هذا دليل تاريخي؛ لا يثبت قبول الإصدار الحالي ولا يعيد عدّ الصفوف الكاملة.', '',
    '## طريقة المتابعة وإضافة واجهات', '',
    'حدّث الحالة وما نُفذ والمتبقي في [السجل الأصلي القابل للفحص](marketer-audit-status.json)، ثم شغّل `node scripts/verify-marketer-design-gate.cjs --write`. تحفظ أرقام M001–M112 ولا تستبدل حالة جزئية بمنفذة دون ربط الشيفرة والاختبار. تُفحص البوابة قبل التوقيع والإصدار وفي فحص التطبيق.', '',
    'عند إضافة واجهة للمشرفة أو المديرة أو غيرهما، ارجع إلى بند المكوّن المشترك ورابط مصدره ومعيار قبوله، ثم سجل اختبار صلاحية الدور الجديد مستقلًا. لا يرث الدور صلاحية مالية أو إدارية من تشابه الواجهة. البنود المعلقة بسبب قرار أو مزود أو هاتف تبقى مفتوحة إلى أن يتوفر سبب استكمالها.', '',
    '## البنود المنفذة المحتسبة', '',
    '| الرقم | البند | التنفيذ | الشيفرة والاختبار |', '| --- | --- | --- | --- |',
    ...record.items.filter(item => item.status === 'implemented').map(item => `| ${item.id} | ${cell(item.control)} | ${cell(item.implemented)} | ${[...item.code, ...item.evidence].map(link).join('، ')} |`), '',
    '## البنود المتبقية للمتابعة', '',
    '| الرقم | البند | الحالة | المطلوب لاستكماله |', '| --- | --- | --- | --- |',
    ...record.items.filter(item => item.status !== 'implemented').map(item => `| ${item.id} | ${cell(item.control)} | ${labels[item.status]} | ${cell(item.remaining)} |`), '',
    'المعيار الكامل الأصلي لكل بند محفوظ في سجل JSON مع موضعه في ملف المراجعة وروابط مكوناته. لا تُحذف حالة الانتظار عند بدء واجهة جديدة.', '',
  ];
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    const result = validateAudit(record);
    const report = renderAudit(record);
    if (process.argv.includes('--write')) fs.writeFileSync(reportPath, report);
    else assert.equal(fs.readFileSync(reportPath, 'utf8'), report, 'regenerate the audit checklist with --write');
    console.log(`Design gate: ${result.implemented}/25 required items; ${result.partial} partial and ${result.pending} pending retained.`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { validateAudit, renderAudit };
