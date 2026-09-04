import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppServer } from './server.mjs';
import { createBoundedExpiringStore } from './server/passkeyAuth.mjs';

function get(port, path = '/', headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, headers, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

function post(port, path, body = {}, headers = {}) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = request({ hostname: '127.0.0.1', port, path, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload), ...headers }, agent: false }, (res) => {
      let responseBody = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { responseBody += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: responseBody }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

describe('production app server request validation', () => {
  let root;
  let server;
  let port;
  let originalSetupSecret;
  let passkeyStorePath;

  beforeEach(async () => {
    originalSetupSecret = process.env.PASSKEY_SETUP_SECRET;
    delete process.env.PASSKEY_SETUP_SECRET;
    root = await mkdtemp(join(tmpdir(), 'sonae-server-test-'));
    await writeFile(join(root, 'index.html'), '<!doctype html><title>fixture</title>', 'utf8');
    passkeyStorePath = join(root, 'private', 'passkeys.json');
    server = createAppServer({ root, passkeyStorePath });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    port = server.address().port;
  });

  afterEach(async () => {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    if (root) await rm(root, { recursive: true, force: true });
    if (originalSetupSecret === undefined) delete process.env.PASSKEY_SETUP_SECRET;
    else process.env.PASSKEY_SETUP_SECRET = originalSetupSecret;
  });

  it('returns 400 for malformed percent-encoding and remains available', async () => {
    const invalid = await get(port, '/%E0%A4%A');
    expect(invalid.status).toBe(400);

    const next = await get(port, '/');
    expect(next.status).toBe(200);
    expect(next.body).toContain('<title>fixture</title>');
  });

  it('returns 400 for an invalid Host header and remains available', async () => {
    const invalid = await get(port, '/', { Host: '[' });
    expect(invalid.status).toBe(400);

    const next = await get(port, '/');
    expect(next.status).toBe(200);
    expect(next.headers['content-security-policy']).toContain("img-src 'self' data: blob:");
    expect(next.body).toContain('<title>fixture</title>');
  });

  it('does not expose local application APIs when they are disabled for demo', async () => {
    await new Promise((resolve) => server.close(resolve));
    server = createAppServer({ root, appApiEnabled: false });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    port = server.address().port;

    const response = await get(port, '/api/access-info', { Accept: 'application/json' });

    expect(response.status).toBe(404);
    expect(response.body).toBe('Not found');
  });

  it('reports an unconfigured personal passkey store without exposing credentials', async () => {
    const response = await get(port, '/api/passkey/status', { Accept: 'application/json' });
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ enabled: true, configured: false, authenticated: false, authenticatedUntil: 0, bootstrapRequiresSecret: false, bootstrapAllowed: true, recoveryAllowed: false });
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('shows and accepts a configured setup secret on localhost', async () => {
    process.env.PASSKEY_SETUP_SECRET = 'a-long-setup-secret';
    const status = await get(port, '/api/passkey/status', { Accept: 'application/json' });
    expect(JSON.parse(status.body)).toMatchObject({ bootstrapRequiresSecret: true, bootstrapAllowed: true });

    const rejected = await post(port, '/api/passkey/register/options', { setupSecret: '' });
    expect(rejected.status).toBe(403);
    const accepted = await post(port, '/api/passkey/register/options', { setupSecret: 'a-long-setup-secret' });
    expect(accepted.status).toBe(200);
    expect(accepted.headers['set-cookie']?.[0]).toContain('sonae_ceremony=');
  });

  it('allows setup-secret recovery only when a configured secret matches', async () => {
    process.env.PASSKEY_SETUP_SECRET = 'a-long-recovery-secret';
    await mkdir(join(root, 'private'), { recursive: true });
    await writeFile(passkeyStorePath, JSON.stringify({
      version: 1,
      credentials: [{ id: 'credential-1', publicKey: 'AQ', counter: 0, transports: ['internal'] }],
    }), 'utf8');

    const status = await get(port, '/api/passkey/status', { Accept: 'application/json' });
    expect(JSON.parse(status.body)).toMatchObject({ configured: true, authenticated: false, recoveryAllowed: true });

    const normalRegistration = await post(port, '/api/passkey/register/options', {});
    expect(normalRegistration.status).toBe(403);
    expect(JSON.parse(normalRegistration.body)).toEqual({ error: 'authentication_required' });

    const rejectedRecovery = await post(port, '/api/passkey/register/options', { recovery: true, setupSecret: 'wrong' });
    expect(rejectedRecovery.status).toBe(403);
    expect(JSON.parse(rejectedRecovery.body)).toEqual({ error: 'setup_secret_required' });

    const acceptedRecovery = await post(port, '/api/passkey/register/options', { recovery: true, setupSecret: 'a-long-recovery-secret' });
    expect(acceptedRecovery.status).toBe(200);
    expect(acceptedRecovery.headers['set-cookie']?.[0]).toContain('sonae_ceremony=');
  });

  it('rejects oversized passkey bodies and remains available', async () => {
    const oversized = await post(port, '/api/passkey/authenticate/verify', { payload: 'x'.repeat(300 * 1024) });
    expect(oversized.status).toBe(413);

    const next = await get(port, '/api/passkey/status', { Accept: 'application/json' });
    expect(next.status).toBe(200);
  });

  it('rejects cross-origin passkey mutations', async () => {
    const response = await post(port, '/api/passkey/register/options', {}, { Origin: 'https://attacker.example' });
    expect(response.status).toBe(403);
    expect(JSON.parse(response.body)).toEqual({ error: 'origin_mismatch' });
  });
});

describe('bounded expiring passkey state', () => {
  it('prunes expired entries and evicts the oldest entry at its limit', () => {
    const store = createBoundedExpiringStore(2);
    store.set('expired', { expiresAt: 10 }, 0);
    store.set('first', { expiresAt: 100 }, 20);
    expect(store.size).toBe(1);

    store.set('second', { expiresAt: 100 }, 20);
    store.set('third', { expiresAt: 100 }, 20);
    expect(store.size).toBe(2);
    expect(store.get('first', 20)).toBeUndefined();
    expect(store.get('second', 20)).toEqual({ expiresAt: 100 });
    expect(store.get('third', 20)).toEqual({ expiresAt: 100 });
  });
});
