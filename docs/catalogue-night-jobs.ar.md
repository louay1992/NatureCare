# مهام الكتالوج الليلية: خطة التفعيل والمراقبة والإيقاف

**الحالة: لا شيء مفعّل.** الترحيلات لا تجدول شيئاً. التفعيل خطوة منفصلة تنتظر قرار المالك بعد تقرير القبول.

## 1. المهام ومواعيدها

`pg_cron` يعمل بتوقيت UTC. دمشق UTC+3 طوال السنة (لا توقيت صيفي منذ 2022)، فلا يتغيّر الجدول بين الفصول.

| المهمة في `cron.job` | دمشق | UTC (cron) | ما تفعله |
|---|---|---|---|
| `naturecare-catalogue-nightly` | 03:30 | `30 0 * * *` | ترتيب «الأكثر طلباً»، وإنهاء شارة «جديد» المنتهية، ثم الجزء 0 من المطابقة، ثم نهاية الليلة (وسوم التوفر) |
| `naturecare-catalogue-nightly-1` | 03:31 | `31 0 * * *` | الجزء 1 من المطابقة، بجلسة موازية |
| `naturecare-catalogue-prune` | 04:20 | `20 1 * * *` | طي الفروق الأقدم من سبعة أيام في السجل المضغوط، وحذف النسخ المحفوظة القديمة |

المواعيد المتباعدة ليست هي الحماية. لو تأخرت الليلة أو شُغّلت مهمة بيدك في أي وقت، تبقى المهام صحيحة (القسم 6).

## 2. قبل التفعيل

كل هذه الشروط معاً:
1. وافق المالك على تفعيل المهام نصاً، بعد تقرير القبول.
2. ترحيلات الكتالوج الثمانية (`20261222100000` إلى `20261222104500`) ثم `20261222123000_catalogue_night_locks.sql` مطبّقة على
   القاعدة. لا تُفعَّل المهام بالثمانية وحدها.
3. الاستعلام التالي يعيد `t` في الأعمدة الثلاثة:

```sql
select to_regprocedure('cron.schedule(text,text,text)') is not null as pg_cron,
  to_regprocedure('naturecare_private.catalogue_reconcile_end(timestamptz,integer,integer)') is not null as night_locks,
  not exists (select 1 from cron.job where jobname like 'naturecare-catalogue-%') as nothing_scheduled;
```

## 3. التفعيل

نهاراً، بحساب مالك القاعدة:

```sql
select naturecare_private.catalogue_jobs_schedule();
select jobname, schedule, command, active from cron.job where jobname like 'naturecare-catalogue-%' order by 1;
```

- الأول يعيد 3، والثاني يعرض المهام الثلاث بمواعيد الجدول أعلاه.
- الأمر قابل للإعادة، ولا يمس مهمة أخرى.
- الليلة الأولى تسجّل البصمات فقط، فلا يظهر فيها انحراف.
- إذا كبر الكتالوج أو عدد الفرق واقتربت الليلة من 25 دقيقة: `catalogue_jobs_schedule(3)` يقسمها على ثلاث جلسات.
- يُسجَّل التفعيل في `docs/handoff/` مع وقته ونتيجة الاستعلامين.

## 4. المراقبة

صباح أول ثلاث ليالٍ، ثم مرة في الأسبوع. الاستعلامات قراءة فقط.

**أ. هل نجحت المهام، وكم أخذت؟**

```sql
select j.jobname, d.status, d.start_time at time zone 'Asia/Damascus' as damascus,
  round(extract(epoch from d.end_time - d.start_time) / 60, 1) as minutes, left(d.return_message, 200) as message
from cron.job_run_details d join cron.job j using (jobid)
where j.jobname like 'naturecare-catalogue-%' and d.start_time > now() - interval '3 days' order by d.start_time desc;
```

**ب. هل انتهت الليلة، ومتى؟**

```sql
select r.shard, r.started_at at time zone 'Asia/Damascus' as started, r.finished_at at time zone 'Asia/Damascus' as finished,
  round(extract(epoch from r.finished_at - r.started_at) / 60, 1) as minutes,
  (select count(*) from naturecare_private.catalogue_reconcile_overdue) as left_for_next_night
from naturecare_private.catalogue_reconcile_runs r order by r.shard;
```

**ج. ماذا سجّلت؟**

```sql
select lane, detail ->> 'state' as state, detail ->> 'step' as step, count(*), max(at) at time zone 'Asia/Damascus' as last
from naturecare_private.catalogue_drift where at > now() - interval '1 day' group by 1, 2, 3 order by 1;
```

**د. التوقف المتبادل، وحجم السجل**

```sql
select (select deadlocks from pg_stat_database where datname = current_database()) as deadlocks,
  (select count(*) from naturecare_private.catalogue_changes) as log_rows,
  (select min(at) from naturecare_private.catalogue_changes) as oldest_row,
  (select reconciled_at from naturecare_private.catalogue_log_state) as last_night;
```

**هـ. أثناء الليلة: هل ينتظر طلبٌ إحدى المهام؟** يجب أن يعود فارغاً، أو بانتظار دون ثانية.

```sql
select w.pid, now() - w.query_start as waiting_for, left(w.query, 80) as waiting, left(b.query, 80) as held_by
from pg_stat_activity w cross join lateral unnest(pg_blocking_pids(w.pid)) x(pid) join pg_stat_activity b on b.pid = x.pid
where b.query ilike '%naturecare_private.catalogue_%' and w.query not ilike '%naturecare_private.catalogue_%';
```

| ما تراه | المعنى | الفعل |
|---|---|---|
| `succeeded` للثلاث، والليلة دون 25 دقيقة، و(ج) فارغ | سليم | لا شيء |
| `error` بالحالة `55P03` والخطوة `end`، والليلة انتهت | طلب أمسك صفاً أكثر من دقيقة، ثم أُعيدت المحاولة ونجحت | راقب، ولا توقف |
| `shard`، أو `left_for_next_night` أكبر من 0 | جلسة لم تكمل جزأها، والليلة التالية تكمله | إن تكرر ليلتين فأوقف وراجع |
| الليلة بين 25 و45 دقيقة | تجاوزت الهدف، والنتائج صحيحة | جدولة بثلاث جلسات |
| **`failed` لأي مهمة، أو `finished_at` فارغ بعد 04:15** | لم تكتمل | **أوقف** ثم راجع الرسالة |
| **حالة `40P01`، أو زاد `deadlocks` في ليلة** | توقف متبادل، ويجب ألا يحدث | **أوقف** وأبلغ |
| **`card` أو `label` في (ج)** | بطاقة أو وسم تغيّر دون سجل. المطابقة صحّحته، لكن مصدر الكتابة مجهول | حتى 20 صفاً: ابحث عن المصدر. **أكثر من 20: أوقف** |
| **طلب ينتظر مهمة أكثر من ثانيتين في (هـ)** | تعطيل للطلبات | **أوقف فوراً** |

## 5. الإيقاف والاستئناف والتراجع

**إيقاف فوري:** الأول يمنع أي تشغيل قادم، والثاني يوقف ما يعمل الآن.

```sql
select naturecare_private.catalogue_jobs_unschedule();
select pid, left(query, 80) as job, pg_cancel_backend(pid) as cancelled from pg_stat_activity
where pid <> pg_backend_pid() and state <> 'idle' and (query ilike 'call naturecare_private.catalogue_nightly%'
  or query ilike 'call naturecare_private.catalogue_reconcile%' or query ilike 'select naturecare_private.catalogue_prune%');
```

إذا بقيت مهمة بعد عشر ثوانٍ، يُعاد الثاني بـ `pg_terminate_backend` بدل `pg_cancel_backend`. كل خطوة معاملة مستقلة، فلا يبقى
قفل ولا نصف نتيجة.

**حال النظام والمهام متوقفة:** الأسعار والعروض والمخزون والتوفر تصل كالمعتاد، فهي لا تعتمد على الليل. يبقى ترتيب «الأكثر طلباً»
على آخر ليلة، وتبقى شارة «جديد» بعد موعدها، وينمو السجل حتى يُشغَّل التقليم. من يعود بعد غياب يأخذ الفروق كما هي.

**إكمال ليلة انقطعت:** إذا شُغّلت خلال ثلاث ساعات من بدايتها، تكمل من حيث توقفت ولا تعيد ما أُنجز. كل سطر في جلسة، معاً:

```sql
call naturecare_private.catalogue_nightly(2);
call naturecare_private.catalogue_reconcile(null, 1, 2);
```

بعد ثلاث ساعات، أو إن لم يشغّلها أحد، تنجز الليلة التالية العمل كله.

**التراجع:** `catalogue_jobs_unschedule()` يكفي للرجوع عن التفعيل. التراجع عن مزامنة الكتالوج كلها ملف منفصل،
`docs/verification/catalogue-delta-rollback.sql`، ويوقف المهام أيضاً. لا يُشغَّل إلا بقرار المالك.

## 6. لماذا لا تتعارض المهام

**ما كان يحدث:** لنهاية الليلة وللتقليم مساران يتقاطعان، وكل منهما يمسك ما يطلبه الآخر.

| الترتيب | نهاية الليلة (`catalogue_reconcile_labels` ثم `catalogue_reconcile`) | التقليم (`catalogue_prune`) |
|---|---|---|
| 1 | قفل ذاكرة الوسوم العام `naturecare.catalogue_label_cache` | قفل التقليم `naturecare-catalogue-prune` |
| 2 | كل صفوف `catalogue_label_cache` **بترتيب المعرّف** | صفوف السجل القديمة، ثم **صف `catalogue_log_state`** |
| 3 | **صف `catalogue_log_state`** | نسخ العروض الواسعة، ثم صفوف `catalogue_label_cache` **بترتيب التخزين** (`snap = null`) |
| 4 | — | صفوف ذاكرة البطاقات وعدّاداتها، والمزامنات تكتبها أيضاً |

نتج عن ذلك ثلاث دورات، وأُعيد إنتاج كل واحدة منها خطأً `40P01` على PostgreSQL 17:
1. الليل يمسك الوسوم ويطلب صف الحالة، والتقليم يمسك صف الحالة ويطلب وسماً. ترتيب صفوف الوسوم وحده لا يحل هذه.
2. كل منهما يمسك وسوماً يطلبها الآخر، لاختلاف الترتيب.
3. مزامنة مسوّقة تمسك صفاً من ذاكرة البطاقات وتطلب التالي، والتقليم بالعكس. هنا قد يفشل طلب المستخدمة نفسه.

**الإصلاح** (`20261222123000_catalogue_night_locks.sql`):
- نهاية الليلة والتقليم يأخذان قفلاً واحداً قبل أن يمسكا شيئاً، فلا يتداخلان.
- التقليم لا ينتظر أي صف تمسكه مزامنة: يأخذ المتاح ويترك الباقي. المتروك صار غير صالح للقراءة بعلامة السجل، ويأخذه التقليم
  التالي.
- مطابقة فريق يوقفها قفل تُعاد فوراً حتى ثلاث مرات. ونهاية الليلة تُعاد حتى عشر مرات. إن فشلت كلها سجّل `pg_cron` فشلاً صريحاً.
- ليلة قُتلت في منتصفها تكمل من حيث توقفت.

## 7. القياس

محلي: PostgreSQL 17، أربع أنوية مشتركة مع أعمال أخرى، بيانات اصطناعية. الأزمنة تتغيّر مع المعالج، ولم تُقَس على Supabase.

**الليلة عند 5,200 منتج و400 جمهور**، وبجانبها بائعتان تحفظان طلبات، وأربع مزامنات، وتعديلات أسعار ومخزون، ودفعات وسوم.
قيست على أجزاء، ومجموع أزمنتها 18.1 دقيقة مقابل هدف 25:

| الجزء | الزمن | الجماهير |
|---|---:|---:|
| الترتيب وشارة «جديد» | 46 s | — |
| المطابقة، جلستان معاً: 1 و2 من 8 | 293 s | 98 |
| 3 و4 | 195 s | 76 |
| 5 و6 | 236 s | 110 |
| 0 و7، ثم نهاية الليلة (3.2 s) | 315 s | 116 |

**أطول ما انتظره المستخدم أثناء ذلك:**

| | بلا مهام | أثناء الليلة | أثناء تقليم متكرر |
|---|---:|---:|---:|
| حفظ طلب، الوسيط / الأطول | 215 / 439 ms | 209–272 / 794 ms | 202 / 367 ms |
| جواب مزامنة، الوسيط / الأطول | 67 / 908 ms | 64–85 / 1,297 ms | 59 / 761 ms |
| أطول انتظار قفل لطلب | 84 ms | 325 ms، خلف طلب آخر | 111 ms، خلف طلب آخر |
| أطول انتظار قفل لمزامنة | 0 | 0 | 238 ms، خلف التقليم |

**المهمتان ملتصقتان 60 ثانية** (نهاية الليلة وتقليم لا يحتفظ بشيء، بلا توقف):

| | قبل | بعد |
|---|---:|---:|
| توقف متبادل `40P01` | 48 (31 للتقليم، و17 لنهاية الليلة) | 0 |
| انحراف وسوم كاذب | 1 | 0 |

**كل الأعمال معاً على كتالوج الاختبار الصغير** (الترتيب، وجلستا المطابقة، ونهاية «جديد»، والتقليم، ودفعات الوسوم، ومزامنات
الدورين، وحفظ الطلبات، مع قتل الجلستين كل ثالث جولة):

| | قبل، 4 جولات | بعد، 22 جولة |
|---|---:|---:|
| توقف متبادل `40P01` | 5 | 0 |
| ليالٍ / تقليم | 10 / 247 | 58 / 2,775 |
| طلبات مقبولة / مزامنات | 108 / 278 | 507 / 1,451 |
| أطول حفظ طلب / مزامنة | 1,012 / 2,570 ms | 960 / 2,477 ms |

بعد كل جولة طابقت النتائج حساباً من الصفر، ولم يضع طلب ولا تعديل.

الأدوات: `scripts/perf/catalogue-night-live.cjs` للقياس، و`tests/catalogue-night-locks.cjs` للتزامن على PostgreSQL 17،
و`tests/catalogue-night-return.test.cjs` للعودة بعد 6 و7 و8 أيام.

## 8. حدود معروفة

- لم تُشغَّل المهام عبر `pg_cron` حقيقي ولا على Supabase. الاختبارات تنادي الأوامر نفسها مباشرة.
- إضافة فريق جديد من اللوحة أثناء حساب الترتيب (نحو 46 ثانية في القياس) تنتظره، وقد تتجاوز مهلة 8 ثوانٍ فتُعاد. لا أثر على
  الطلبات. هذا قائم من قبل ولم يتغيّر.
