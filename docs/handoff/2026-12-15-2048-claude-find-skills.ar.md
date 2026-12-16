# 2026-12-15 · Claude · #413 · تثبيت find-skills وسبع مهارات للمشروع

**ما تغيّر:**
- ثُبّتت مهارة `find-skills` (Vercel، رخصة MIT) من `vercel-labs/skills` عند الالتزام `589a5553`، بطلب المالك. هي المهارة العامة الوحيدة في ذلك المستودع، والباقي فيه أداة `skills` نفسها.
- بحثتُ بها في سجل skills.sh في مجالات المشروع، وثبّتُ ما اختاره المالك، كلها نسخًا في `.claude/skills` مطابقة لمصادرها:
  - `web-design-guidelines` (Vercel، MIT) و`accessibility` (Addy Osmani، MIT): مراجعة واجهات اللوحة والموقع وإمكانية الوصول.
  - `tdd` (Matt Pocock، MIT): دورة الاختبار أولًا.
  - `playwright-best-practices` (Currents، MIT): اختبارات المتصفح.
  - `expo-upgrade` (Expo، MIT): ترقية Expo في تطبيقي الكابتن والمسوّق.
  - `sentry-security-review` و`gha-security-review` (Sentry، Apache 2.0): مراجعة أمان الكود وسير عمل GitHub Actions. أُعيدت تسمية الأولى من `security-review` حتى لا تحجب أمر Claude Code المدمج.
  - `netlify-config` و`netlify-edge-functions` (Netlify، MIT): إعداد Netlify ودوال الحافة.
- أُضيفت مدخلاتها إلى `skills-lock.json` دون إعادة ترتيب المدخلات الأخرى، وأُضيف إلى `CLAUDE.md` متى تُستخدم كل مهارة وحدودها.

**ما مسّ الإنتاج:**
- لا شيء.

**ما بقي:**
- لا شيء. أي مهارة أخرى تقترحها `find-skills` لا تُثبَّت إلا بقرار المالك.

**اقتراحات:**
- `npx skills list` يُظهر مهارات Emil Kowalski مختلفة عن `skills-lock.json` على `main` قبل هذا التغيير. تُراجع ويُحدَّث قفلها أو تُعاد من مصدرها بقرار المالك.
