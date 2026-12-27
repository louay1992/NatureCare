// Separate owner scope. Do not copy upstream text or amounts to the lock screen.
self.addEventListener('push',event=>{
 event.waitUntil(self.registration.showNotification('تنبيه خدمات الاتصالات',{
  body:'يلزم مراجعة رصيد الخدمات في لوحة المالك.',tag:'telecom-owner',icon:'/icons/admin-192.png'
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil(self.clients.openWindow('/console.html#telecom'));
});
