// MechLab service worker.
// Bump VERSION whenever app.js, styles.css or index.html change, so installed apps update.
const VERSION = 'mechlab-v7.3.1';
const SHELL = ['/', '/app.js', '/styles.css', '/manifest.json', '/workbook-editor-core.js', '/vendor/jszip.min.js', '/vendor/jspdf.umd.min.js', '/icons/icon-192.png', '/icons/icon-512.png'];
const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

self.addEventListener('install', event => {
    event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    // Shared data always comes from the server; the app keeps its own offline snapshot.
    if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return;

    // The Excel library never changes at a pinned version: cache first.
    if (req.url === XLSX_URL) {
        event.respondWith(
            caches.open(VERSION).then(cache => cache.match(req).then(hit => hit || fetch(req).then(res => {
                if (res.ok) cache.put(req, res.clone());
                return res;
            })))
        );
        return;
    }

    if (url.origin !== self.location.origin) return;

    // App files: network first so updates show at once, cache when offline.
    event.respondWith(
        fetch(req)
            .then(res => {
                if (res.ok && !res.redirected) {
                    const copy = res.clone();
                    caches.open(VERSION).then(cache => cache.put(req.mode === 'navigate' ? '/' : req, copy));
                }
                return res;
            })
            .catch(() => caches.match(req.mode === 'navigate' ? '/' : req).then(hit => hit || Response.error()))
    );
});
