// Prefer service-worker notifications, supported by mobile browsers. A failed
// notification must never prevent inventory persistence or navigation.
export async function showDeviceNotification(title, options) {
  if (!globalThis.Notification || Notification.permission !== 'granted') return false;
  try {
    const registration = await navigator.serviceWorker?.getRegistration?.();
    if (registration?.active && typeof registration.showNotification === 'function') {
      await registration.showNotification(title, options);
    } else {
      new Notification(title, options);
    }
    return true;
  } catch { return false; }
}
