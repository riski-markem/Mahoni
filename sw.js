'use strict';

const PREFIX = 'kasir-mahoni-space:' + self.registration.scope + ':';
const CACHE_NAME = PREFIX + 'v12';
const SHELL = [
  './',
  'index.html', 'css/desk.css', 'js/components/desk.js', 'icons/menu.png',
  'css/base.css',
  'css/layout.css',
  'css/components.css',
  'css/catalog.css',
  'css/media-badges.css',
  'css/cart-payment.css',
  'css/auth-sheet.css',
  'css/inventory.css',
  'css/reports.css',
  'css/navigation-modal.css',
  'css/responsive.css',
  'css/print-layout.css',
  'css/subviews.css',
  'css/members.css',
  'css/print-documents.css',
  'js/core/firebase-config.js',
  'js/core/config.js',
  'js/core/state.js',
  'js/core/storage.js',
  'js/core/cloud.js',
  'js/vendor/qrcode.js',
  'js/utils/helpers.js',
  'js/utils/money.js',
  'js/utils/photo.js',
  'js/utils/export.js',
  'js/components/ui.js',
  'js/components/templates.js',
  'js/components/navigation.js',
  'js/features/auth.js',
  'js/features/backup.js',
  'js/features/cart.js',
  'js/features/catalog.js',
  'js/features/consignment.js',
  'js/features/debt.js',
  'js/features/inventory.js',
  'js/features/members.js',
  'js/features/payment.js',
  'js/features/pin.js',
  'js/features/print.js',
  'js/features/pwa.js',
  'js/features/reports.js',
  'js/features/shift.js',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png'
];

const assets = new Set(SHELL.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(Array.from(assets, url => new Request(url, { cache: 'reload' })))
  ));
});

// Biarkan tab kasir lama menyelesaikan sesi sebelum versi berikutnya mengambil alih.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE_NAME) await caches.delete(key);
      // Cache lama tanpa penanda scope bisa digunakan instalasi lain. Biarkan tetap terpisah.
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  if (!assets.has(url.href)) return;
  event.respondWith((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(url.href);
      if (hit) return hit;
    } catch (err) {
      // Muat dari jaringan jika penyimpanan browser tidak tersedia.
    }
    return fetch(request);
  })());
});
