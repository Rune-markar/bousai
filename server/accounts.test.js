import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAccountHandler } from './accounts.mjs';
import { createAppServer } from '../server.mjs';
import { createDefaultState } from '../src/state.js';

vi.mock('@simplewebauthn/server', () => ({
  generateRegistrationOptions: vi.fn(async (options) => ({ challenge: 'registration-challenge', user: { id: Buffer.from(options.userID).toString('base64url'), name: options.userName } })),
  verifyRegistrationResponse: vi.fn(async ({ response }) => ({ verified: response.proof !== 'invalid', registrationInfo: { credential: { id: response.id, publicKey: new Uint8Array([1, 2, 3]), counter: 0 } } })),
  generateAuthenticationOptions: vi.fn(async (options) => ({ challenge: 'auth-challenge', allowCredentials: options.allowCredentials })),
  verifyAuthenticationResponse: vi.fn(async ({ response }) => ({ verified: response.proof !== 'invalid', authenticationInfo: { newCounter: 0 } })),
}));
const origin = 'https://sonae.test';
let directory; let server; let base;
const client = () => {
  const jar = new Map();
  return { jar, async call(path, method = 'GET', body, userId, headers = {}) {
    const res = await fetch(`${base}/api/account/${path}`, { method, headers: { Origin: origin, Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), 'Content-Type': 'application/json', ...(userId ? { 'X-Sonae-User': userId } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const raw of res.headers.getSetCookie()) { const [pair] = raw.split(';'); const [k, v] = pair.split('='); jar.set(k, v); }
    return { status: res.status, headers: res.headers, body: await res.json() };
  } };
};
async function register(c, name, credentialId, extra = {}) {
  const options = await c.call('register/options', 'POST', { name, ...extra });
  expect(options.status).toBe(200);
  const result = await c.call('register/verify', 'POST', { id: credentialId });
  expect(result.status).toBe(200);
  return result.body;
}
async function login(c, user, id) {
  const options = await c.call('authenticate/options', 'POST');
  expect(options.body.allowCredentials).toEqual([]);
  return c.call('authenticate/verify', 'POST', { id, response: { userHandle: Buffer.from(user.id).toString('base64url') } });
}
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'sonae-accounts-test-'));
  server = createAppServer({ accountMode: true, accountOptions: { directory, origin } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => { await new Promise((resolve) => server.close(resolve)); await rm(directory, { recursive: true, force: true }); });

describe('account authorization and persistence', () => {
  it('requires login and a same-origin mutation', async () => {
    const c = client();
    expect((await c.call('data')).status).toBe(401);
    expect((await c.call('register/options', 'POST', { name: 'A' }, undefined, { Origin: 'https://evil.test' })).status).toBe(403);
    expect((await c.call('register/options', 'POST', { name: 'A' }, undefined, { Origin: '' })).status).toBe(403);
    expect((await c.call('register/options', 'POST', { name: ' ' })).status).toBe(400);
  });
  it('isolates same-name accounts, rejects account IDs from another session, and persists across login', async () => {
    const a = client(); const b = client();
    const [alice, bob] = await Promise.all([register(a, '同じ名前', 'alice-key'), register(b, '同じ名前', 'bob-key')]);
    expect(alice.user.id).not.toBe(bob.user.id);
    const state = createDefaultState(); state.household = 7;
    expect((await a.call('data', 'PUT', { revision: 0, state }, alice.user.id)).status).toBe(200);
    expect((await b.call('data', 'GET', undefined, bob.user.id)).body.state).toBeNull();
    expect((await b.call('data', 'GET', undefined, alice.user.id)).status).toBe(409);
    expect((await b.call('data', 'PUT', { revision: 0, state, userId: alice.user.id }, alice.user.id)).status).toBe(409);
    const anotherDevice = client();
    expect((await login(anotherDevice, alice.user, 'alice-key')).status).toBe(200);
    expect((await anotherDevice.call('data', 'GET', undefined, alice.user.id)).body.state.household).toBe(7);
    expect((await anotherDevice.call('data', 'GET', undefined, alice.user.id)).headers.get('cache-control')).toBe('no-store');
  });
  it('preserves a Japanese name split across request chunks', async () => {
    const handler = createAccountHandler({ directory, origin });
    const bytes = Buffer.from(JSON.stringify({ name: '家族用' }));
    const split = bytes.indexOf('家') + 1;
    const req = {
      method: 'POST', headers: { origin }, socket: {},
      async *[Symbol.asyncIterator]() { yield bytes.subarray(0, split); yield bytes.subarray(split); },
    };
    const res = { setHeader: vi.fn(), end: vi.fn() };
    await handler(req, res, '/api/account/register/options');
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.end.mock.calls[0][0]).user.name).toMatch(/^家族用 /);
  });
  it('round trips a large household record with six photo entries and Japanese notes', async () => {
    const a = client();
    const { user } = await register(a, '家族', 'photo-key');
    const state = createDefaultState();
    state.contact.note = '家族の連絡先と集合場所'.repeat(3200);
    state.householdTools.photos = Array.from({ length: 6 }, (_, i) => ({
      place: '棚' + i, image: 'data:image/jpeg;base64,/9j/' + 'A'.repeat(60000),
    }));
    expect((await a.call('data', 'PUT', { revision: 0, state }, user.id)).status).toBe(200);
    const saved = (await a.call('data', 'GET', undefined, user.id)).body.state;
    expect(saved.contact.note === state.contact.note).toBe(true);
    expect(saved.householdTools.photos).toEqual(state.householdTools.photos);
  });
  it('refuses stale revisions instead of overwriting another device', async () => {
    const a = client(); const { user } = await register(a, 'A', 'a-key');
    const results = await Promise.all([a.call('data', 'PUT', { revision: 0, state: createDefaultState() }, user.id), a.call('data', 'PUT', { revision: 0, state: createDefaultState() }, user.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await a.call('data', 'GET', undefined, user.id)).body.revision).toBe(1);
  });
  it('rejects invalid data and unverified registration without creating an account', async () => {
    const a = client(); await a.call('register/options', 'POST', { name: 'A' });
    expect((await a.call('register/verify', 'POST', { id: 'bad', proof: 'invalid' })).status).toBe(400);
    expect((await a.call('status')).body.user).toBeNull();
    const { user } = await register(a, 'A', 'a-key');
    expect((await a.call('data', 'PUT', { revision: 0, state: {} }, user.id)).status).toBe(400);
    expect((await a.call('data', 'PUT', { revision: 0, state: { ...createDefaultState(), note: 'x'.repeat(2100000) } }, user.id)).status).toBe(413);
  });
  it('binds discoverable credentials to their actual user handle', async () => {
    const a = client(); const { user } = await register(a, 'A', 'a-key');
    const b = client(); await b.call('authenticate/options', 'POST');
    expect((await b.call('authenticate/verify', 'POST', { id: 'a-key', response: { userHandle: 'someone-else' } })).status).toBe(401);
    expect((await login(b, user, 'a-key')).status).toBe(200);
  });
  it('only adds backup passkeys to the authenticated account', async () => {
    const a = client(); const alice = await register(a, 'A', 'a-key');
    const unauth = client(); expect((await unauth.call('register/options', 'POST', { backup: true, userId: alice.user.id })).status).toBe(401);
    const backup = await register(a, '', 'a-backup', { backup: true, userId: 'arbitrary' });
    expect(backup.user.id).toBe(alice.user.id); expect(backup.recoveryCode).toBeUndefined();
    expect((await login(unauth, alice.user, 'a-backup')).status).toBe(200);
  });
  it('recovery is per user, rotates the code, revokes lost keys and old sessions, and retains data', async () => {
    const a = client(); const b = client();
    const alice = await register(a, 'A', 'a-key'); const bob = await register(b, 'B', 'b-key');
    await a.call('data', 'PUT', { revision: 0, state: createDefaultState() }, alice.user.id);
    const recovery = client();
    const wrong = `${bob.user.id}.${alice.recoveryCode.split('.')[1]}`;
    expect((await recovery.call('register/options', 'POST', { recoveryCode: wrong })).status).toBe(403);
    const restored = await register(recovery, '', 'a-restored', { recoveryCode: alice.recoveryCode });
    expect(restored.user.id).toBe(alice.user.id); expect(restored.recoveryCode).not.toBe(alice.recoveryCode);
    expect((await a.call('data', 'GET', undefined, alice.user.id)).status).toBe(401);
    expect((await recovery.call('data', 'GET', undefined, alice.user.id)).body.revision).toBe(1);
    expect((await b.call('status')).body.user.id).toBe(bob.user.id);
    const other = client(); expect((await login(other, alice.user, 'a-key')).status).toBe(401);
    expect((await other.call('register/options', 'POST', { recoveryCode: alice.recoveryCode })).status).toBe(403);
    const stored = await readFile(join(directory, 'accounts.json'), 'utf8');
    expect(stored).not.toContain(restored.recoveryCode.split('.')[1]);
  });
  it('logout revokes the server session and outstanding registration ceremony', async () => {
    const a = client(); const { user } = await register(a, 'A', 'a-key');
    const oldCookie = a.jar.get('sonae_account');
    await a.call('register/options', 'POST', { backup: true }); await a.call('logout', 'POST');
    expect((await a.call('register/verify', 'POST', { id: 'late' })).status).toBe(400);
    a.jar.set('sonae_account', oldCookie);
    expect((await a.call('data', 'GET', undefined, user.id)).status).toBe(401);
  });
});

describe('家族と本人管理',()=>{
 it('招待の使い回しと権限外の購入、重複入庫を拒否し、共有を個人用から分離する',async()=>{
 const a=client(),b=client(),c=client();
 const alice=await register(a,'管理者','a'),bob=await register(b,'閲覧者','b'),other=await register(c,'他','c');
 const send=(who,id,action,g,fields={})=>who.call('family','POST',{action,groupId:g?.id,revision:g?.revision,...fields},id);
 const admin=(...args)=>send(a,alice.user.id,...args),member=(...args)=>send(b,bob.user.id,...args);
 const group=(await admin('create')).body.group;
 const {code}= (await admin('invite',group,{role:'viewer'})).body;
 const joined=(await member('join',null,{code})).body.group;
 expect((await send(c,other.user.id,'join',null,{code})).status).toBe(403);
 expect((await member('invite',joined,{role:'editor'})).status).toBe(403);
 expect((await member('add',joined,{name:'水',stock:2,buy:3,unit:'本'})).status).toBe(403);
 const g=(await admin('role',joined,{memberId:bob.user.id,role:'editor'})).body.group;
 const shared=(await member('add',g,{name:'水',stock:2,buy:3,unit:'本',owner:bob.user.id,due:'2027-01-01',note:'非公開'})).body.group;
 expect(JSON.stringify(shared)).not.toContain('非公開');
 const id=shared.items[0].id;
 const responses=await Promise.all([admin('buy',shared,{id}),member('buy',shared,{id})]);
 expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
 const after=(await admin('read')).body.group;
 expect(after.items[0]).toMatchObject({stock:5,buy:0});
 expect((await member('buy',after,{id})).status).toBe(409);
 expect((await a.call('data','GET',undefined,alice.user.id)).body.state).toBeNull();
 expect((await admin('remove',after,{memberId:bob.user.id})).status).toBe(200);
 expect((await member('read')).body.group).toBeNull();
 });
 it('保存世代3件を維持し、本人以外の参照を拒否し、退会時に消去する',async()=>{
 const a=client(),b=client();
 const {user,recoveryCode}=await register(a,'本人','a');
 const other=await register(b,'別人','b');
 const manage=(action,data={})=>a.call('manage','POST',{action,...data},user.id);
 for(let i=0;i<6;i++)expect((await a.call('data','PUT',{revision:i,state:{...createDefaultState(),household:i+1}},user.id)).status).toBe(200);
 expect((await manage('read')).body.backups.map(b=>b.revision)).toEqual([5,4,3]);
 expect((await manage('backup',{revision:4})).body.state.household).toBe(4);
 expect((await manage('backup',{revision:1})).status).toBe(409);
 expect((await b.call('manage','POST',{action:'backup',revision:4},user.id)).status).toBe(409);
 expect((await manage('delete',{recoveryCode:other.recoveryCode})).status).toBe(403);
 expect((await manage('delete',{recoveryCode})).status).toBe(200);
 expect((await a.call('status')).body.user).toBeNull();
 await expect(readFile(join(directory,user.id+'.json'))).rejects.toThrow();
 expect((await login(a,user,'a')).status).toBe(401);
 });
 it('端末を個別に停止し最後のパスキーを残す',async()=>{
 const a=client(),b=client();
 const {user}=await register(a,'本人','a');
 const manage=(action,data={})=>a.call('manage','POST',{action,...data},user.id);
 expect((await manage('remove-key',{id:'a'})).status).toBe(409);
 await register(a,'本人','a2',{backup:true});
 await login(b,user,'a');
 const result=(await manage('read')).body;
 expect(result.devices).toHaveLength(2);
 expect(result.keys).toHaveLength(2);
 expect((await manage('revoke',{id:result.devices.find(d=>!d.current).id})).status).toBe(200);
 expect((await b.call('status')).body.user).toBeNull();
 expect((await manage('remove-key',{id:'a'})).status).toBe(200);
 expect((await login(b,user,'a')).status).toBe(401);
 });
});
