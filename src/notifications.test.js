import { afterEach, expect, it, vi } from 'vitest';
import { showDeviceNotification } from './notifications.js';
afterEach(() => vi.unstubAllGlobals());
it('uses the active service worker even if the mobile constructor throws', async () => {
  const showNotification = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('Notification', Object.assign(function () { throw new TypeError('mobile'); }, { permission: 'granted' }));
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ active: {}, showNotification }) } });
  expect(await showDeviceNotification('test', { body: 'notice' })).toBe(true);
  expect(showNotification).toHaveBeenCalledWith('test', { body: 'notice' });
});
it('catches rejected worker notifications and permission failures', async () => {
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ active: {}, showNotification: async () => { throw new Error('denied'); } }) } });
  expect(await showDeviceNotification('test')).toBe(false);
  Notification.permission = 'denied';
  expect(await showDeviceNotification('test')).toBe(false);
});
