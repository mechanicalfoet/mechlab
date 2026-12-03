const DESTINATION = 'https://mechanicalfoet-mechlab.pages.dev/';

self.addEventListener('install', event => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        await caches.delete('mechlab-pwa-v1');
        await self.registration.unregister();
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        await Promise.all(clients.map(client => client.navigate(DESTINATION)));
    })());
});