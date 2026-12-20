import { readFileSync } from 'node:fs';
function ocrAssets(base) {
  const assets = new Map(
    [
      'tesseract.js/dist/worker.min.js',
      'tesseract.js/dist/worker.min.js.LICENSE.txt',
      'tesseract.js/LICENSE.md',
      'tesseract.js-core/LICENSE',
      'tesseract.js-core/tesseract-core-lstm.wasm.js',
      '@tesseract.js-data/jpn/4.0.0_best_int/jpn.traineddata.gz',
    ].map((path) => ['ocr/' + path.split('/').pop(), new URL('node_modules/' + path, import.meta.url)]),
  );
  return {
    name: 'local-ocr',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url.slice(base.length);
        if (!assets.has(path)) return next();
        res.setHeader(
          'Content-Type',
          path.endsWith('.js') ? 'application/javascript' : 'application/octet-stream',
        );
        res.end(readFileSync(assets.get(path)));
      });
    },
    generateBundle() {
      for (const [fileName, path] of assets)
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path) });
    },
  };
}
import { createAccountHandler } from './server/accounts.mjs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { handleProductApi, handleProductImageApi } from './server/productLookup.mjs';
import { getAccessInfo } from './server/accessInfo.mjs';
import { createPasskeyAuthHandler } from './server/passkeyAuth.mjs';
import { resolveAppEnvironment } from './src/appEnvironment.js';

function productApiPlugin(environment) {
  const handlePasskeyAuth = createPasskeyAuthHandler();
  const handleAccounts = createAccountHandler();
  return {
    name: 'sonae-product-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const match = req.url?.match(/^\/api\/products\/([^/?]+)/);
        if (match && req.method === 'GET') return handleProductApi(req, res, decodeURIComponent(match[1]));
        const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        if (environment.id === 'personal') {
          if (await handleAccounts(req, res, requestUrl.pathname)) return;
          if (requestUrl.pathname.startsWith('/api/passkey/')) {
            res.statusCode = 404;
            res.end();
            return;
          }
        } else if (await handlePasskeyAuth(req, res, requestUrl.pathname)) return;
        if (requestUrl.pathname === '/api/product-image' && req.method === 'GET') {
          return handleProductImageApi(req, res, requestUrl.searchParams.get('url') || '');
        }
        if (requestUrl.pathname === '/api/access-info' && req.method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(getAccessInfo(req)));
          return;
        }
        return next();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const loadedEnvironment = loadEnv(mode, process.cwd(), '');
  const environment = resolveAppEnvironment(
    process.env.VITE_APP_ENV ||
      loadedEnvironment.VITE_APP_ENV ||
      (mode === 'demo' ? 'demo' : mode === 'personal' ? 'personal' : 'local'),
  );
  const appBase = process.env.APP_BASE || loadedEnvironment.APP_BASE || '/';

  return {
    base: appBase,
    define: { 'import.meta.env.VITE_APP_ENV': JSON.stringify(environment.id) },
    build: {
      outDir: environment.isDemo ? 'dist-demo' : environment.id === 'personal' ? 'dist-personal' : 'dist',
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-ui-runtime',
                test: /node_modules[\\/](?:react|react-dom|scheduler|lucide-react)[\\/]/,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    server: {
      port: environment.isDemo ? 5174 : environment.id === 'personal' ? 5175 : 5173,
      strictPort: true,
    },
    preview: {
      port: environment.isDemo ? 4174 : environment.id === 'personal' ? 4175 : 4173,
      strictPort: true,
    },
    plugins: [
      react(),
      ocrAssets(appBase),
      ...(environment.appApiEnabled ? [productApiPlugin(environment)] : []),
      VitePWA({
        scope: appBase,
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'characters/*.webp'],
        manifest: {
          id: `${appBase}?app-environment=${environment.id}`,
          name: `そなえメモ${environment.isDemo ? ' デモ' : ''}`,
          short_name: `そなえメモ${environment.isDemo ? ' Demo' : ''}`,
          description: '家庭の備蓄品の数量・期限・購入予定と、避難先や緊急連絡先を管理できます。',
          theme_color: '#153e38',
          background_color: '#f7f4ec',
          display: 'standalone',
          lang: 'ja',
          start_url: './',
          scope: './',
          icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
        },
        workbox: {
          importScripts: ['periodic-reminders.js'],
          cacheId: `sonae-note-${environment.id}`,
          globIgnores: ['ocr/**'],
          globPatterns: ['**/*.{js,css,html,svg,webp}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/images\.openfoodfacts\.org\//,
              handler: 'CacheFirst',
              options: {
                cacheName: `product-images-${environment.id}`,
                expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: ({ url }) =>
                url.pathname.includes('/api/products/') ||
                (url.origin === 'https://world.openfoodfacts.org' &&
                  url.pathname.includes('/api/v3/product/')),
              handler: 'NetworkFirst',
              options: {
                cacheName: `product-lookups-${environment.id}`,
                networkTimeoutSeconds: 5,
                expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
      }),
    ],
  };
});
