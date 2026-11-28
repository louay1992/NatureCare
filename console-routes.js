// Operations share the existing transaction handlers with the installed administrative app.
export const OPERATIONS = [
  ['new','إنشاء طلب','plus','تشغيل الطلبات'],
  ['orders','تنفيذ طلبات التوصيل','package','تشغيل الطلبات'],
  ['home','متابعة التوصيل وتعديلات الأسعار','clock-counter-clockwise','تشغيل الطلبات'],
  ['ship','طلبات الشحن','package','الشحن'],
  ['carriers','شركات الشحن والتحصيل','users-three','الشحن'],
  ['customers','دليل العملاء','users-three','التشغيل'],
  ['captains','الكباتن والعهد والدفعات','wallet','التشغيل'],
  ['marketers','حسابات المسوّقات ودفعاتهن','users-three','التشغيل'],
  ['warehouses','إدارة المستودعات','warehouse','التشغيل'],
  ['stock','الفواتير والنقل والجرد','warehouse','التشغيل'],
  ['products','تسعير المنتجات وحالتها','leaf','التشغيل'],
  ['stats','إحصائيات المبيعات','squares-four','التقارير'],
  ['profit','تقرير الربحية','wallet','التقارير'],
  ['subscription','اشتراك الشركة','shield-check','إدارة النظام'],
  ['settings','إعدادات التشغيل والصلاحيات','gear-six','إدارة النظام']
];
export function workPath(key) {
  if (!OPERATIONS.some(([id]) => id === key)) throw Error('قسم غير معروف');
  return '/console/work/' + key;
}
export function allowedOperations(access) {
  if (access?.role === 'full') return OPERATIONS;
  if (access?.role !== 'staff') return [];
  const permissions = access.perms || [];
  return OPERATIONS.filter(([id]) => id === 'settings' ||
    (id === 'new' && permissions.includes('create_orders')) ||
    (id === 'orders' && permissions.includes('view_orders')));
}
export const workRoute = key => 'work-' + key;
