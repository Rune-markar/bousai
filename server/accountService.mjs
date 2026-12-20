import {familyService} from './family.mjs';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { Buffer } from 'node:buffer';
import { parseStateData } from '../src/state.js';

const SESSION_MS = 12 * 60 * 60 * 1000;
const random = () => randomBytes(32).toString('base64url');
const digest = (value) => createHash('sha256').update(value).digest();
const fail = (status, code) => { throw Object.assign(new Error(code), { status }); };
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

// The adapter chooses the storage backend. Only a verified session supplies a data key.
export function createAccountService({ origin, store }) {
  const expectedOrigin = new URL(origin).origin;
  const rpID = new URL(expectedOrigin).hostname;
  const secure = expectedOrigin.startsWith('https:');
  const family=familyService(store);
  const sessions = store.expiring('sessions', 4096);
  const ceremonies = store.expiring('ceremonies', 1024);
  const rates = store.expiring('rates', 2048);
  const setCookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure ? '; Secure' : ''}`;
  const userFor = (req) => {
    const session = sessions.get(cookies(req, 'sonae_account'));
    const user = session && store.byId(session.userId);
    return user && !user.deleting && user.generation === session.generation && (!user.devices || user.devices.some(d=>d.id===session.device)) ? { user, session } : null;
  };
  const publicUser = (u) => ({ id: u.id, name: u.name });
  const issueSession = (req, user) => {
    const id = random();
    const device=random(),expiresAt=Date.now()+SESSION_MS;
    const previous=sessions.get(cookies(req,'sonae_account'));
    sessions.delete(cookies(req, 'sonae_account'));
    const agent=String(req.headers['user-agent']||'');
    const label=(agent.match(/Android|iPhone|iPad|Windows|Macintosh|Linux/i)?.[0]||'端末')+' '+(agent.match(/Firefox|Edg|Chrome|Safari/i)?.[0]||'ブラウザ');
    user.devices=[{id:device,label,expiresAt},...(user.devices||[]).filter(d=>d.expiresAt>Date.now()&&d.id!==previous?.device)].slice(0,20);
    store.put(user);
    sessions.set(id, { userId: user.id, generation: user.generation, device,expiresAt });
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
        const current=userFor(req);
        if(current?.user.devices){current.user.devices=current.user.devices.filter(d=>d.id!==current.session.device);store.put(current.user)}
        sessions.delete(cookies(req, 'sonae_account'));
        ceremonies.delete(cookies(req, 'sonae_account_ceremony'));
        reply(200, { ok: true }, setCookie('sonae_account', '', 0)); return true;
      }
      if (pathname === '/api/account/data') {
        const current = userFor(req);
        if (!current) fail(401, 'authentication_required');
        if (req.headers['x-sonae-user'] !== current.user.id) fail(409, 'account_changed');
        if (req.method === 'GET') { reply(200, { ...await store.load(current.user.id), userId: current.user.id }); return true; }
        if (req.method !== 'PUT') fail(405, 'method_not_allowed');
        const body = await bodyOf(req, 2 * 1024 * 1024);
        // Recheck after receiving the body: logout/recovery may have revoked this session.
        if (userFor(req)?.user.id !== current.user.id) fail(401, 'authentication_required');
        let state;
        try { state = parseStateData(JSON.stringify(body.state)); } catch { fail(400, 'invalid_state'); }
        const revision = await store.update(current.user.id, body.revision, state);
        if (revision === null) fail(409, 'revision_conflict');
        reply(200, { revision, userId: current.user.id }); return true;
      }
      if (req.method !== 'POST') fail(405, 'method_not_allowed');
      const rateKey = req.socket.remoteAddress || 'unknown';
      const rate = rates.get(rateKey) || { count: 0, expiresAt: Date.now() + 60000 };
      if (++rate.count > 120) fail(429, 'rate_limited');
      rates.set(rateKey, rate);
      if(['/api/account/family','/api/account/manage'].includes(pathname)){
        const body=await bodyOf(req,8192);
        const current=userFor(req);
        if(!current)fail(401,'authentication_required');
        const {user,session}=current;
        if(req.headers['x-sonae-user']!==user.id)fail(409,'account_changed');
        if(pathname.endsWith('/family')){reply(200,family(user,body));return true}
        const action=body?.action;
        if(action==='remove-key'){
          if(user.credentials.length<2)fail(409,'last_key');
          const index=user.credentials.findIndex(c=>c.id===body.id);
          if(index<0)fail(409,'key_changed');
          user.credentials.splice(index,1);
          store.put(user);
        }else if(action==='revoke'){
          if(!body.id||session.device===body.id)fail(400,'current_device');
          user.devices=(user.devices||[]).filter(d=>d.id!==body.id);
          store.put(user);
        }else if(action==='backup'){
          if(!Number.isSafeInteger(body.revision))fail(400,'invalid_revision');
          const state=await store.backups(user.id,body.revision);
          if(!state)fail(409,'missing_backup');
          reply(200,{state});return true;
        }else if(action==='delete'){
          if(store.family(user.id))fail(409,'leave_family_first');
          const [id,secret]=String(body.recoveryCode||'').split('.');
          if(id!==user.id||!secret||!timingSafeEqual(digest(secret),Buffer.from(user.recoveryHash,'hex')))fail(403,'recovery_invalid');
          user.generation++;user.deleting=true;user.devices=[];
          store.put(user);
          try{await store.erase(user.id)}catch(error){user.deleting=false;store.put(user);throw error}
          sessions.delete(cookies(req,'sonae_account'));
          reply(200,{removed:true},setCookie('sonae_account','',0));return true;
        }else if(action!=='read')fail(400,'unknown_action');
        reply(200,{keys:user.credentials.map(c=>({id:c.id,created:c.created})),devices:(user.devices||[]).filter(d=>d.expiresAt>Date.now()).map(d=>({...d,current:d.id===session.device})),backups:await store.backups(user.id)});
        return true;
      }
      if (pathname === '/api/account/register/options') {
        const body = await bodyOf(req);
        const current = userFor(req);
        let user; let kind = 'signup';
        if (body.backup === true) {
          if (!current) fail(401, 'authentication_required');
          user = current.user; kind = 'backup';
        } else if (body.recoveryCode) {
          if (current) fail(409, 'already_authenticated');
          const [id, secret] = String(body.recoveryCode).split('.');
          user = store.byId(id);
          if (!user || user.deleting || !secret || !timingSafeEqual(digest(secret), Buffer.from(user.recoveryHash, 'hex'))) fail(403, 'recovery_invalid');
          kind = 'recovery';
        } else {
          if (current) fail(409, 'already_authenticated');
          const name = typeof body.name === 'string' ? body.name.trim() : '';
          if (!name || name.length > 40) fail(400, 'invalid_name');
          if (store.count() >= 1000) fail(503, 'registration_full');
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
        let user = store.byId(ceremony.userId);
        if (ceremony.action === 'signup') {
          if (user || store.count() >= 1000) fail(409, 'registration_state_changed');
          user = { id: ceremony.userId, name: ceremony.name, generation: 0, credentials: [] };
        } else if (!user || user.deleting || user.generation !== ceremony.generation) fail(409, 'registration_state_changed');
        if (ceremony.action === 'backup' && userFor(req)?.user.id !== user.id) fail(401, 'authentication_required');
        const credential = result.registrationInfo.credential;
        if (store.byCredential(credential.id)) fail(409, 'credential_exists');
        if (ceremony.action === 'recovery') { user.credentials = []; user.devices=[]; user.generation += 1; }
        if (user.credentials.length >= 20) fail(409, 'credential_limit');
        user.credentials.push({ created:new Date().toISOString(), id: credential.id, publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter, transports: credential.transports || body.response?.transports || [] });
        let recoveryCode;
        if (ceremony.action !== 'backup') { const secret = random(); user.recoveryHash = digest(secret).toString('hex'); recoveryCode = `${user.id}.${secret}`; }
        reply(200, { user: publicUser(user), recoveryCode }, issueSession(req, user)); return true;
      }
      if (pathname === '/api/account/authenticate/options') {
        const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] });
        reply(200, options, startCeremony(req, { kind: 'authenticate', challenge: options.challenge })); return true;
      }
      if (pathname === '/api/account/authenticate/verify') {
        const body = await bodyOf(req); const ceremony = takeCeremony(req, 'authenticate');
        const user = store.byCredential(body.id);
        const credential = user?.credentials.find((c) => c.id === body.id);
        if (user?.deleting||!credential) fail(401, 'verification_failed');
        if (body.response?.userHandle !== Buffer.from(user.id).toString('base64url')) fail(401, 'verification_failed');
        const result = await verifyAuthenticationResponse({ response: body, expectedChallenge: ceremony.challenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true, credential: { ...credential, publicKey: new Uint8Array(Buffer.from(credential.publicKey, 'base64url')) } });
        if (!result.verified) fail(401, 'verification_failed');
        const latestUser = store.byId(user.id);
        if (latestUser?.generation !== user.generation) fail(409, 'registration_state_changed');
        const latestCredential = latestUser?.credentials.find((c) => c.id === credential.id);
        if (!latestCredential || latestCredential.counter !== credential.counter) fail(409, 'registration_state_changed');
        latestCredential.counter = result.authenticationInfo.newCounter;
        reply(200, { user: publicUser(latestUser) }, issueSession(req, latestUser)); return true;
      }
      fail(404, 'not_found');
    } catch (error) {
      // Do not log request bodies, recovery codes, or personal state.
      reply(error.status || 500, { error: error.status ? error.message : 'request_failed' });
    }
    return true;
  };
}
