import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';

const CEREMONY_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const BODY_LIMIT = 256 * 1024;
const MAX_CEREMONIES = 256;
const MAX_SESSIONS = 256;

export function createBoundedExpiringStore(limit) {
  const entries = new Map();
  const prune = (now = Date.now()) => {
    for (const [key, value] of entries) {
      if (!value || value.expiresAt <= now) entries.delete(key);
    }
  };
  return {
    get(key, now = Date.now()) {
      const value = entries.get(key);
      if (!value || value.expiresAt <= now) {
        if (value) entries.delete(key);
        return undefined;
      }
      return value;
    },
    set(key, value, now = Date.now()) {
      prune(now);
      entries.delete(key);
      while (entries.size >= limit) entries.delete(entries.keys().next().value);
      entries.set(key, value);
    },
    delete(key) { return entries.delete(key); },
    get size() { return entries.size; },
  };
}

const json = (res, statusCode, body, extraHeaders = {}) => {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end(JSON.stringify(body));
};

const firstHeader = (value) => String(Array.isArray(value) ? value[0] : value || '').split(',')[0].trim();
const requestOrigin = (req) => {
  if (process.env.PASSKEY_ORIGIN) return new URL(process.env.PASSKEY_ORIGIN).origin;
  const host = firstHeader(req.headers['x-forwarded-host']) || firstHeader(req.headers.host);
  const protocol = firstHeader(req.headers['x-forwarded-proto']) || (host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https');
  return `${protocol}://${host}`;
};
const rpIDFor = (req) => process.env.PASSKEY_RP_ID || new URL(requestOrigin(req)).hostname;
const isLocalRequest = (req) => ['localhost', '127.0.0.1', '::1'].includes(new URL(requestOrigin(req)).hostname);
const cookieValue = (req, name) => String(req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) || '';
const cookie = (name, value, { maxAge = SESSION_TTL_MS / 1000, secure = true } = {}) => `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(maxAge)}${secure ? '; Secure' : ''}`;
const token = () => randomBytes(32).toString('base64url');
const hash = (value) => createHash('sha256').update(String(value)).digest();

const parseBody = (req) => new Promise((resolveBody, reject) => {
  let raw = '';
  let size = 0;
  let exceeded = false;
  req.on('data', (chunk) => {
    if (exceeded) return;
    size += Buffer.byteLength(chunk);
    if (size > BODY_LIMIT) {
      exceeded = true;
      raw = '';
      reject(Object.assign(new Error('body_too_large'), { statusCode: 413 }));
      return;
    }
    raw += chunk;
  });
  req.on('end', () => {
    if (exceeded) return;
    try { resolveBody(raw ? JSON.parse(raw) : {}); } catch { reject(Object.assign(new Error('invalid_json'), { statusCode: 400 })); }
  });
  req.on('error', reject);
});

const defaultStorePath = resolve(process.env.PASSKEY_STORE_PATH || '.data/passkeys.json');
const loadStore = (storePath = defaultStorePath) => {
  if (!existsSync(storePath)) return { version: 1, credentials: [] };
  const parsed = JSON.parse(readFileSync(storePath, 'utf8'));
  if (parsed?.version !== 1 || !Array.isArray(parsed.credentials)) throw new Error('Invalid passkey store');
  return parsed;
};
const saveStore = (store, storePath = defaultStorePath) => {
  mkdirSync(dirname(storePath), { recursive: true, mode: 0o700 });
  const temporary = `${storePath}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, storePath);
};
const credentialForVerify = (entry) => ({
  id: entry.id,
  publicKey: new Uint8Array(Buffer.from(entry.publicKey, 'base64url')),
  counter: entry.counter,
  transports: entry.transports,
});
const setupAllowed = (req, provided) => {
  const expected = process.env.PASSKEY_SETUP_SECRET;
  if (!expected) return isLocalRequest(req);
  const a = hash(provided || '');
  const b = hash(expected);
  return timingSafeEqual(a, b);
};
const sameOrigin = (req) => !req.headers.origin || new URL(req.headers.origin).origin === requestOrigin(req);

export function createPasskeyAuthHandler({ storePath = defaultStorePath } = {}) {
  const ceremonies = createBoundedExpiringStore(MAX_CEREMONIES);
  const sessions = createBoundedExpiringStore(MAX_SESSIONS);
  const authenticatedUntil = (req) => {
    const id = cookieValue(req, 'sonae_session');
    const current = sessions.get(id);
    if (!current) return 0;
    const expiresAt = Date.now() + SESSION_TTL_MS;
    sessions.set(id, { expiresAt });
    return expiresAt;
  };
  const issueSession = () => {
    const id = token();
    const expiresAt = Date.now() + SESSION_TTL_MS;
    sessions.set(id, { expiresAt });
    return { id, expiresAt };
  };
  const issueCeremony = (req, value) => {
    const previousId = cookieValue(req, 'sonae_ceremony');
    if (previousId) ceremonies.delete(previousId);
    const id = token();
    ceremonies.set(id, { ...value, expiresAt: Date.now() + CEREMONY_TTL_MS });
    return id;
  };

  return async function handlePasskeyAuth(req, res, pathname) {
    if (!pathname.startsWith('/api/passkey/')) return false;
    try {
      const store = loadStore(storePath);
      const configured = store.credentials.length > 0;
      const secure = requestOrigin(req).startsWith('https://');
      if (req.method === 'GET' && pathname === '/api/passkey/status') {
        const sessionExpiresAt = configured ? authenticatedUntil(req) : 0;
        const setupSecretConfigured = Boolean(process.env.PASSKEY_SETUP_SECRET);
        json(res, 200, {
          enabled: true,
          configured,
          authenticated: Boolean(sessionExpiresAt),
          authenticatedUntil: sessionExpiresAt,
          bootstrapRequiresSecret: !configured && setupSecretConfigured,
          bootstrapAllowed: !configured && (isLocalRequest(req) || setupSecretConfigured),
          recoveryAllowed: configured && setupSecretConfigured,
        });
        return true;
      }
      if (req.method !== 'POST' || !sameOrigin(req)) { json(res, sameOrigin(req) ? 405 : 403, { error: sameOrigin(req) ? 'method_not_allowed' : 'origin_mismatch' }); return true; }

      if (pathname === '/api/passkey/register/options') {
        const body = await parseBody(req);
        const authenticated = configured && Boolean(authenticatedUntil(req));
        const recoveryAuthorized = configured && body.recovery === true && Boolean(process.env.PASSKEY_SETUP_SECRET) && setupAllowed(req, body.setupSecret);
        if (configured ? !authenticated && !recoveryAuthorized : !setupAllowed(req, body.setupSecret)) { json(res, 403, { error: configured && !body.recovery ? 'authentication_required' : 'setup_secret_required' }); return true; }
        const options = await generateRegistrationOptions({
          rpName: 'そなえメモ', rpID: rpIDFor(req), userName: 'owner', userDisplayName: 'そなえメモ管理者',
          userID: new TextEncoder().encode('sonae-owner'), attestationType: 'none', supportedAlgorithmIDs: [-7, -257],
          excludeCredentials: store.credentials.map(({ id, transports }) => ({ id, transports })),
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        });
        const ceremonyId = issueCeremony(req, { type: 'register', challenge: options.challenge, configuredAtIssue: configured, recoveryAuthorized });
        json(res, 200, options, { 'Set-Cookie': cookie('sonae_ceremony', ceremonyId, { maxAge: CEREMONY_TTL_MS / 1000, secure }) });
        return true;
      }
      if (pathname === '/api/passkey/register/verify') {
        const body = await parseBody(req);
        const ceremonyId = cookieValue(req, 'sonae_ceremony');
        const ceremony = ceremonies.get(ceremonyId);
        ceremonies.delete(ceremonyId);
        if (!ceremony || ceremony.type !== 'register') { json(res, 400, { error: 'ceremony_expired' }); return true; }
        if (ceremony.configuredAtIssue !== configured || (configured && !ceremony.recoveryAuthorized && !authenticatedUntil(req))) { json(res, 409, { error: 'registration_state_changed' }); return true; }
        const verification = await verifyRegistrationResponse({ response: body, expectedChallenge: ceremony.challenge, expectedOrigin: requestOrigin(req), expectedRPID: rpIDFor(req), requireUserVerification: true, supportedAlgorithmIDs: [-7, -257] });
        if (!verification.verified) { json(res, 400, { error: 'verification_failed' }); return true; }
        const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
        if (!store.credentials.some((entry) => entry.id === credential.id)) store.credentials.push({ id: credential.id, publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter, transports: body.response?.transports || credential.transports || [], credentialDeviceType, credentialBackedUp, createdAt: new Date().toISOString() });
        saveStore(store, storePath);
        const session = issueSession();
        json(res, 200, { verified: true }, { 'Set-Cookie': cookie('sonae_session', session.id, { secure }) });
        return true;
      }
      if (pathname === '/api/passkey/authenticate/options') {
        if (!configured) { json(res, 409, { error: 'not_configured' }); return true; }
        const options = await generateAuthenticationOptions({ rpID: rpIDFor(req), userVerification: 'required', allowCredentials: store.credentials.map(({ id, transports }) => ({ id, transports })) });
        const ceremonyId = issueCeremony(req, { type: 'authenticate', challenge: options.challenge });
        json(res, 200, options, { 'Set-Cookie': cookie('sonae_ceremony', ceremonyId, { maxAge: CEREMONY_TTL_MS / 1000, secure }) });
        return true;
      }
      if (pathname === '/api/passkey/authenticate/verify') {
        const body = await parseBody(req);
        const ceremonyId = cookieValue(req, 'sonae_ceremony'); const ceremony = ceremonies.get(ceremonyId); ceremonies.delete(ceremonyId);
        const entry = store.credentials.find((item) => item.id === body.id);
        if (!ceremony || ceremony.type !== 'authenticate' || !entry) { json(res, 400, { error: 'ceremony_expired' }); return true; }
        const verification = await verifyAuthenticationResponse({ response: body, expectedChallenge: ceremony.challenge, expectedOrigin: requestOrigin(req), expectedRPID: rpIDFor(req), credential: credentialForVerify(entry), requireUserVerification: true });
        if (!verification.verified) { json(res, 401, { error: 'verification_failed' }); return true; }
        entry.counter = verification.authenticationInfo.newCounter; entry.lastUsedAt = new Date().toISOString(); saveStore(store, storePath);
        const session = issueSession();
        json(res, 200, { verified: true }, { 'Set-Cookie': cookie('sonae_session', session.id, { secure }) });
        return true;
      }
      if (pathname === '/api/passkey/logout') {
        sessions.delete(cookieValue(req, 'sonae_session'));
        json(res, 200, { locked: true }, { 'Set-Cookie': cookie('sonae_session', '', { maxAge: 0, secure }) });
        return true;
      }
      json(res, 404, { error: 'not_found' }); return true;
    } catch (error) {
      console.error('Passkey request failed', error);
      json(res, error.statusCode || 500, { error: error.message === 'invalid_json' ? 'invalid_json' : 'passkey_request_failed' });
      return true;
    }
  };
}
