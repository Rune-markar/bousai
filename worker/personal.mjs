import { DurableObject } from 'cloudflare:workers';
import { createAccountService } from '../server/accountService.mjs';
import { handleProductApi, handleProductImageApi } from '../server/productLookup.mjs';
import { directoryStore, householdStore } from './storage.mjs';

// Adapt the existing Node handlers without buffering unbounded uploads.
async function run(request, handler, arg) {
  const req = {
    method: request.method, headers: Object.fromEntries(request.headers),
    socket: { remoteAddress: request.headers.get('CF-Connecting-IP') || 'local' },
    async *[Symbol.asyncIterator]() {
      if (request.body) yield* request.body;
    },
  };
  const headers = new Headers();
  let response;
  const res = {
    statusCode: 200,
    setHeader: (key, value) => headers.set(key, value),
    end(body) { response = new Response(body, { status: res.statusCode, headers }); },
  };
  await handler(req, res, arg);
  return response;
}

export class AccountDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.handle = createAccountService({ origin: env.PASSKEY_ORIGIN, store: directoryStore(ctx.storage, env.HOUSEHOLDS) });
  }
  async account(request) {
    return run(request, this.handle, new URL(request.url).pathname);
  }
}

export class Household extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = householdStore(ctx.storage);
  }
  async backups(revision){return this.store.backups(revision)}
  async erase(){return this.store.erase()}
  async load() { return this.store.load(); }
  async update(revision, state) { return this.store.update(revision, state); }
}

async function route(request, env, url) {
  if (url.pathname.startsWith('/api/account/')) {
    return env.DIRECTORY.getByName('passkeys-v1').account(request);
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
  if (url.pathname === '/api/access-info') {
    const primary = url.origin + '/';
    return Response.json({ primary, urls: [primary], requiresHttps: false });
  }
  const match = url.pathname.match(/^\/api\/products\/(\d{8,14})$/);
  if (match) return run(request, handleProductApi, match[1]);
  if (url.pathname === '/api/product-image') return run(request, handleProductImageApi, url.searchParams.get('url'));
  if (url.pathname.startsWith('/api/')) return new Response(null, { status: 404 });
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!env.PASSKEY_ORIGIN || url.origin !== env.PASSKEY_ORIGIN) return new Response(null, { status: 421 });
    try {
      const result = await route(request, env, url);
      const response = new Response(result.body, result);
      response.headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob: https://images.openfoodfacts.org; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' https://world.openfoodfacts.org; media-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
      response.headers.set('X-Content-Type-Options', 'nosniff');
      response.headers.set('X-Robots-Tag', 'noindex, nofollow');
      response.headers.set('Referrer-Policy', 'no-referrer');
      response.headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), publickey-credentials-create=(self), publickey-credentials-get=(self)');
      response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      if (url.protocol === 'https:') response.headers.set('Strict-Transport-Security', 'max-age=31536000');
      return response;
    } catch {
      return Response.json({ error: 'service_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
