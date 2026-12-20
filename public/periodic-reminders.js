// Dates only. The worker never opens an account, household state, or login cache.
self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'sonae-review') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open('sonae-review-' + self.registration.scope);
      const today = new Date();
      const day = [
        today.getFullYear(),
        String(today.getMonth() + 1).padStart(2, '0'),
        String(today.getDate()).padStart(2, '0'),
      ].join('-');
      const keys = await cache.keys();
      for (const key of keys) {
        const schedule = await (await cache.match(key)).json();
        if (!schedule.dates?.includes(day)) continue;
        await self.registration.showNotification('そなえメモ', {
          body: '期限または点検の予定を確認してください。',
          tag: 'sonae-review-' + day,
          icon: new URL('favicon.svg', self.registration.scope).href,
        });
        break;
      }
    })(),
  );
});
