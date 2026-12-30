// Installable online-only portfolio demo. No fetch handler, Cache Storage, background sync, or private response caching.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
