import { describe, expect, it } from 'vitest';
import { getAccessInfo } from './accessInfo.mjs';

describe('mobile account access', () => {
  it('does not advertise localhost or HTTP LAN URLs as mobile passkey endpoints', () => {
    const result = getAccessInfo({ headers: { host: 'localhost:4195' } }, { interfaces: { WiFi: [{ family: 'IPv4', internal: false, address: '192.168.1.20' }] }, publicUrl: '' });
    expect(result).toEqual({ primary: '', urls: [], requiresHttps: true });
  });
  it('preserves a configured HTTPS public path', () => {
    expect(getAccessInfo({ headers: { host: 'localhost:4173' } }, { publicUrl: 'https://sonae.example/app/' }).primary).toBe('https://sonae.example/app/');
  });
  it('uses the HTTPS proxy origin', () => {
    expect(getAccessInfo({ headers: { host: 'app:4175', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'sonae.example' } }, { publicUrl: '' }).primary).toBe('https://sonae.example/');
  });
});
