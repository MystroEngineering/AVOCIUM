// Rend l'application installable. Aucune donnée du cabinet n'est mise en cache sur l'appareil.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate') event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>AVOCIUM</title><p style="font:18px sans-serif;padding:2rem">Pas de connexion. Réessayez dans un instant.<br>لا يوجد اتصال. أعد المحاولة بعد قليل.</p>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
