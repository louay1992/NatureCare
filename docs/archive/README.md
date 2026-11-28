# الأرشيف

وثائق تصف أجزاء **أُخرجت من التشغيل**. تبقى للتاريخ فقط، ولا تصف النظام الحالي. لا تعتمد عليها في أي قرار.

| الوثيقة | تخص | لماذا أُرشفت |
| --- | --- | --- |
| `admin-mobile-redesign.md`, `admin-workspace-redesign.md` | لوحة الإدارة القديمة (`admin.html`) | حُذفت اللوحة، وحلّت محلها `console.html` |
| `unified-administration.ar.md` | محاولة توحيد لوحتي الإدارة | استُبدلت ببناء اللوحة المستقلة (`naturecare-dashboard-rebuild.ar.md`) |
| `native-host-1.2.0.md`, `native-fcm-1.1.0.md`, `in-app-updates-1.4.0.md`, `native-channel-bootstrap-fix.md`, `notification-permissions.md`, `notification-diagnostics-fix.md`, `chrome-provider-1.0.2.md` | تطبيقا Android القديمان (مضيف WebView، الإصدارات 1.x) | سُحب مصدر المضيف، وحلّ محله تطبيق الكابتن `apps/captain` |

سُحب مصدر مضيف WebView (المجلد `android/` ومسار بنائه واختباراته). صفحة الكابتن على الويب (`captain.html`) وجسرها (`native-push.js` و`app-updates.js`) ما زالا في المستودع لأن تثبيتات 1.x القديمة، إن وُجدت، تعتمد عليهما؛ سحبهما قرار منتج مستقل.
