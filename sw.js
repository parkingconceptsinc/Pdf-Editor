// La versión antigua guardaba aquí su caché. Este archivo la retira y se desinstala.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.delete('pci-pdf-v2').then(()=>self.registration.unregister())));
