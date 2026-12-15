import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { createBoundedExpiringStore } from './passkeyAuth.mjs';
import { parseStateData } from '../src/state.js';

const SESSION_MS = 12 * 60 * 60 * 1000;
const random = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest();
const fail = (status, code) => { throw Object.assign(new Error(code), { status }); };
const read = (path, fallback) => existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
const write = (path, value) => {
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
  renameSync(temporary, path);
};
const cookies = (req, key) => String(req.headers.cookie || '').split(';').map((v) => v.trim()).find((v) => v.startsWith(`${key}=`))?.slice(key.length + 1);
const bodyOf = async (req, limit = 256 * 1024) => {
  const chunks = []; let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    if (bytes > limit) fail(413, 'body_too_large');
    chunks.push(part);
  }
  // A network chunk can end in the middle of a UTF-8 character.
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)) || '{}'); } catch { fail(400, 'invalid_json'); }
};

// One Node process owns this directory. Account IDs come only from verified sessions.
export function createAccountHandler({ directory = resolve(process.env.ACCOUNT_DATA_DIR || '.data/accounts'), origin = process.env.PASSKEY_ORIGIN || 'http://localhost:5175' } = {}) {
  const expectedOrigin = new URL(origin).origin;
  const rpID = new URL(expectedOrigin).hostname;
  const secure = expectedOrigin.startsWith('https:');
  const authFile = join(directory, 'accounts.json');
  const sessions = createBoundedExpiringStore(4096);
  const ceremonies = createBoundedExpiringStore(1024);
  const rates = createBoundedExpiringStore(2048);
  const db = () => read(authFile, { version: 1, users: [] });
  const save = (value) => { mkdirSync(directory, { recursive: true, mode: 0o700 }); write(authFile, value); };
  const setCookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
  const userFor = (req, store = db()) => {
    const session = sessions.get(cookies(req, 'sonae_account'));
    const user = session && store.users.find((u) => u.id === session.userId && u.generation === session.generation);
    return user ? { user, session } : null;
  };
  const publicUser = (u) => ({ id: u.id, name: u.name });
  const issueSession = (req, user) => {
    sessions.delete(cookies(req, 'sonae_account'));
    const id = random();
    sessions.set(id, { userId: user.id, generation: user.generation, expiresAt: Date.now() + SESSION_MS });
    return setCookie('sonae_account', id, SESSION_MS / 1000);
  };
  const startCeremony = (req, value) => {
    ceremonies.delete(cookies(req, 'sonae_account_ceremony'));
    const id = random(); ceremonies.set(id, { ...value, expiresAt: Date.now() + 300000 });
    return setCookie('sonae_account_ceremony', id, 300);
  };
  const takeCeremony = (req, kind) => {
    const id = cookies(req, 'sonae_account_ceremony'); const value = ceremonies.get(id); ceremonies.delete(id);
    if (!value || value.kind !== kind) fail(400, 'ceremony_expired');
    return value;
  };
  return async (req, res, pathname) => {
    if (!pathname.startsWith('/api/account/')) return false;
    const reply = (status, data, cookie) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (cookie) res.setHeader('Set-Cookie', cookie);
      res.end(JSON.stringify(data));
    };
    try {
      if (!['GET', 'POST', 'PUT'].includes(req.method)) fail(405, 'method_not_allowed');
      if (req.method !== 'GET' && req.headers.origin !== expectedOrigin) fail(403, 'origin_mismatch');
      if (pathname === '/api/account/status' && req.method === 'GET') {
        const current = userFor(req);
        reply(200, { user: current ? publicUser(current.user) : null, expiresAt: current?.session.expiresAt || 0 }); return true;
      }
      if (pathname === '/api/account/logout' && req.method === 'POST') {
        sessions.delete(cookies(req, 'sonae_account'));
        ceremonies.delete(cookies(req, 'sonae_account_ceremony'));
        reply(200, { ok: true }, setCookie('sonae_account', '', 0)); return true;
      }
      if (pathname === '/api/account/data') {
        const current = userFor(req);
        if (!current) fail(401, 'authentication_required');
        if (req.headers['x-sonae-user'] !== current.user.id) fail(409, 'account_changed');
        const path = join(directory, `${current.user.id}.json`);
        if (req.method === 'GET') { reply(200, { ...read(path, { revision: 0, state: null }), userId: current.user.id }); return true; }
        if (req.method !== 'PUT') fail(405, 'method_not_allowed');
        const body = await bodyOf(req, 2 * 1024 * 1024);
        // Recheck after receiving the body: logout/recovery may have revoked this session.
        if (userFor(req)?.user.id !== current.user.id) fail(401, 'authentication_required');
        let state;
        try { state = parseStateData(JSON.stringify(body.state)); } catch { fail(400, 'invalid_state'); }
        const previous = read(path, { revision: 0, state: null });
        if (body.revision !== previous.revision) fail(409, 'revision_conflict');
        const next = { revision: previous.revision + 1, state, updatedAt: new Date().toISOString() };
        write(path, next); reply(200, { revision: next.revision, userId: current.user.id }); return true;
      }
      if (req.method !== 'POST') fail(405, 'method_not_allowed');
      const rateKey = req.socket.remoteAddress || 'unknown';
      const rate = rates.get(rateKey) || { count: 0, expiresAt: Date.now() + 60000 };
      if (++rate.count > 120) fail(429, 'rate_limited');
      rates.set(rateKey, rate);
      if (pathname === '/api/account/register/options') {
        const body = await bodyOf(req);
        const store = db(); const current = userFor(req, store);
        let user; let kind = 'signup';
        if (body.backup === true) {
          if (!current) fail(401, 'authentication_required');
          user = current.user; kind = 'backup';
        } else if (body.recoveryCode) {
          if (current) fail(409, 'already_authenticated');
          const [id, secret] = String(body.recoveryCode).split('.');
          user = store.users.find((u) => u.id === id);
          if (!user || !secret || !timingSafeEqual(digest(secret), Buffer.from(user.recoveryHash, 'hex'))) fail(403, 'recovery_invalid');
          kind = 'recovery';
        } else {
          if (current) fail(409, 'already_authenticated');
          const name = typeof body.name === 'string' ? body.name.trim() : '';
          if (!name || name.length > 40) fail(400, 'invalid_name');
          if (store.users.length >= 1000) fail(503, 'registration_full');
          user = { id: randomBytes(16).toString('hex'), name, generation: 0, credentials: [] };
        }
        if (user.credentials.length >= 20 && kind === 'backup') fail(409, 'credential_limit');
        const options = await generateRegistrationOptions({ rpName: 'そなえメモ', rpID, userID: new TextEncoder().encode(user.id), userName: `${user.name} (${user.id.slice(0, 6)})`, userDisplayName: user.name, attestationType: 'none', supportedAlgorithmIDs: [-7, -257], authenticatorSelection: { residentKey: 'required', userVerification: 'required' }, excludeCredentials: kind === 'recovery' ? [] : user.credentials.map(({ id, transports }) => ({ id, transports })) });
        reply(200, options, startCeremony(req, { kind: 'register', action: kind, userId: user.id, name: user.name, generation: user.generation, challenge: options.challenge })); return true;
      }
      if (pathname === '/api/account/register/verify') {
        const body = await bodyOf(req); const ceremony = takeCeremony(req, 'register');
        const result = await verifyRegistrationResponse({ response: body, expectedChallenge: ceremony.challenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true, supportedAlgorithmIDs: [-7, -257] });
        if (!result.verified) fail(400, 'verification_failed');
        const store = db();
        let user = store.users.find((u) => u.id === ceremony.userId);
        if (ceremony.action === 'signup') {
          if (user || store.users.length >= 1000) fail(409, 'registration_state_changed');
          user = { id: ceremony.userId, name: ceremony.name, generation: 0, credentials: [] };
          store.users.push(user);
        } else if (!user || user.generation !== ceremony.generation) fail(409, 'registration_state_changed');
        if (ceremony.action === 'backup' && userFor(req, store)?.user.id !== user.id) fail(401, 'authentication_required');
        const credential = result.registrationInfo.credential;
        if (store.users.some((u) => u.credentials.some((c) => c.id === credential.id))) fail(409, 'credential_exists');
        if (ceremony.action === 'recovery') { user.credentials = []; user.generation += 1; }
        if (user.credentials.length >= 20) fail(409, 'credential_limit');
        user.credentials.push({ id: credential.id, publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter, transports: credential.transports || body.response?.transports || [] });
        let recoveryCode;
        if (ceremony.action !== 'backup') { const secret = random(); user.recoveryHash = digest(secret).toString('hex'); recoveryCode = `${user.id}.${secret}`; }
        save(store); reply(200, { user: publicUser(user), recoveryCode }, issueSession(req, user)); return true;
      }
      if (pathname === '/api/account/authenticate/options') {
        const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] });
        reply(200, options, startCeremony(req, { kind: 'authenticate', challenge: options.challenge })); return true;
      }
      if (pathname === '/api/account/authenticate/verify') {
        const body = await bodyOf(req); const ceremony = takeCeremony(req, 'authenticate');
        const store = db(); const user = store.users.find((u) => u.credentials.some((c) => c.id === body.id));
        const credential = user?.credentials.find((c) => c.id === body.id);
        if (!credential) fail(401, 'verification_failed');
        if (body.response?.userHandle !== Buffer.from(user.id).toString('base64url')) fail(401, 'verification_failed');
        const result = await verifyAuthenticationResponse({ response: body, expectedChallenge: ceremony.challenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true, credential: { ...credential, publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64url')) } });
        if (!result.verified) fail(401, 'verification_failed');
        const latest = db(); const latestUser = latest.users.find((u) => u.id === user.id && u.generation === user.generation);
        const latestCredential = latestUser?.credentials.find((c) => c.id === credential.id);
        if (!latestCredential || latestCredential.counter !== credential.counter) fail(409, 'registration_state_changed');
        latestCredential.counter = result.authenticationInfo.newCounter;
        save(latest); reply(200, { user: publicUser(latestUser) }, issueSession(req, latestUser)); return true;
      }
      fail(404, 'not_found');
    } catch (error) {
      // Do not log request bodies, recovery codes, or personal state.
      reply(error.status || 500, { error: error.status ? error.message : 'request_failed' });
    }
    return true;
  };
}
