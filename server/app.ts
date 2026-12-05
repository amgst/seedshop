// The SeedShop API as a plain Express app: every /api/* route, no listen().
//
// - On Vercel, api/index.mjs exports it as a single serverless function
//   (the same pattern as the other Wbify apps).
// - Locally and in Docker, server.ts wraps it with the Vite dev server or the
//   static build and calls listen().
//
// Nothing is kept between requests: sessions live in the sealed session token
// (server/tokenStore.ts), and imports run as short batches that the browser
// drives one after another (see the /api/shopify/import/* routes).
import 'dotenv/config';
import express from 'express';
import { CATALOG, getCatalogSummary } from './catalog.ts';
import { getTemplateDetailFrom, queryCatalogProducts } from '../src/shared/catalogQuery.ts';
import {
  exchangeAuthCodeForOfflineToken,
  exchangeIdTokenForOfflineToken,
  refreshOfflineToken,
  verifyShopifyIdToken,
} from './embedded.ts';
import {
  addProductsToShopifyCollection,
  checkSeedShopOwnership,
  sanitizeBatchId,
  createOrGetShopifyCollection,
  createCoffeePurchase,
  getSeedShopStats,
  listSeedShopCollections,
  recordImportedCounts,
  listSeedShopProducts,
  deleteShopifyCollection,
  deleteShopifyProduct,
  importProductToShopify,
  isValidShopDomain,
  normalizeShopDomain,
  SHOPIFY_API_VERSION,
  verifyShopifyHmac,
  verifyShopifyStoreConnection,
  verifyShopifyWebhookHmac,
} from './shopify.ts';
import {
  signOAuthState,
  signSessionToken,
  verifyOAuthState,
  verifySessionToken,
  type ShopSession,
} from './tokenStore.ts';
import type {
  CleanupResourceInput,
  CleanupResultItem,
  DemoProduct,
  ImportItemResult,
} from '../src/shared/types.ts';

const COOKIE_NAME = 'demodata_shopify_session';
// Response header that carries a renewed SeedShop session after a token refresh.
const SESSION_REFRESH_HEADER = 'X-SeedShop-Session';
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;
const DEFAULT_SCOPES = 'read_products,write_products,read_inventory,write_inventory,read_files,write_files';

// Each batch request must finish well inside the function time limit (60s).
const MAX_PRODUCTS_PER_BATCH = 5;
const MAX_COLLECTIONS_PER_BATCH = 10;

// Price of the optional "buy SeedShop a coffee" one-time charge, in USD.
const COFFEE_PRICE_USD = Number(process.env.COFFEE_PRICE_USD) > 0 ? Number(process.env.COFFEE_PRICE_USD) : 4;

/** Adds this batch's newly created items to the lifetime stats; never fails the import. */
async function recordBatch(session: ShopSession, results: ImportItemResult[]): Promise<void> {
  const created = (type: 'product' | 'collection') =>
    results.filter((r) => r.resourceType === type && r.status === 'imported').length;
  try {
    await recordImportedCounts(session.shopDomain, session.accessToken, {
      productsImported: created('product'),
      collectionsImported: created('collection'),
    });
  } catch (err) {
    console.error('Failed to record SeedShop import stats:', err);
  }
}

function getAppBaseUrl(req?: express.Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && envUrl.startsWith('http')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'localhost:3000';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return `http://localhost:${Number(process.env.PORT) || 3000}`;
}

function getMediaBaseUrl(overrideUrl: unknown, req?: express.Request): string {
  if (typeof overrideUrl === 'string' && overrideUrl.startsWith('https://')) {
    return overrideUrl.replace(/\/+$/, '');
  }
  const cdnUrl = process.env.CDN_BASE_URL;
  if (cdnUrl && cdnUrl.startsWith('https://')) {
    return cdnUrl.replace(/\/+$/, '');
  }
  return getAppBaseUrl(req);
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    try {
      out[key] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      // ignore malformed cookie values
    }
  }
  return out;
}

function extractSession(req: express.Request): ShopSession | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const session = verifySessionToken(authHeader.slice('Bearer '.length).trim());
    if (session) return session;
  }
  const cookieToken = parseCookies(req.headers.cookie)[COOKIE_NAME];
  return cookieToken ? verifySessionToken(cookieToken) : null;
}

function setSessionCookie(res: express.Response, sessionToken: string): void {
  res.setHeader(
    'Set-Cookie',
    [
      `${COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
      'Path=/',
      'HttpOnly',
      'SameSite=None',
      'Secure',
      'Partitioned',
      `Max-Age=${7 * 24 * 60 * 60}`,
    ].join('; ')
  );
}

function clearSessionCookie(res: express.Response): void {
  res.setHeader(
    'Set-Cookie',
    [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=None', 'Secure', 'Partitioned', 'Max-Age=0'].join('; ')
  );
}

function requireShopifySession(req: express.Request, res: express.Response): ShopSession | null {
  const session = extractSession(req);
  if (!session) {
    res.status(401).json({ error: 'No connected Shopify store session. Connect a store first.' });
    return null;
  }
  return session;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

function optionalString(value: unknown, max = 120): string | undefined {
  return typeof value === 'string' && value ? value.slice(0, max) : undefined;
}

function validateCustomProductPayload(raw: unknown): DemoProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.id !== 'string' || typeof p.title !== 'string') return null;
  const priceNum = Number(p.price);
  if (!Number.isFinite(priceNum) || priceNum < 0) return null;
  const category = String(p.category || 'Fashion');
  const validCat = ['Fashion', 'Electronics', 'Furniture', 'Beauty', 'Home Decor', 'Digital Print'].includes(category)
    ? (category as DemoProduct['category'])
    : 'Fashion';
  const sku = String(p.sku || `CUSTOM-${p.id.slice(-6).toUpperCase()}`);
  const img = Array.isArray(p.imagePaths) && typeof p.imagePaths[0] === 'string'
    ? p.imagePaths[0]
    : typeof p.imageUrl === 'string' && p.imageUrl
      ? p.imageUrl
      : '/media/images/demo_fashion_apparel_1795857725011.jpg';

  return {
    id: p.id.slice(0, 128),
    handle: p.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '-' + p.id.slice(-4),
    title: p.title.slice(0, 180),
    description: typeof p.description === 'string' ? p.description.slice(0, 2000) : p.title,
    price: priceNum,
    category: validCat,
    productType: typeof p.productType === 'string' ? p.productType.slice(0, 100) : validCat,
    vendor: typeof p.vendor === 'string' ? p.vendor.slice(0, 100) : 'SeedShop Custom',
    sku,
    options: [{ name: 'Title', values: ['Default Title'] }],
    variants: [
      {
        id: `${p.id}-v1`,
        title: 'Default Title',
        sku,
        price: priceNum.toFixed(2),
        optionValues: { Title: 'Default Title' },
        inventoryQuantity: 25,
      },
    ],
    imagePaths: [img],
    tags: Array.isArray(p.tags) ? p.tags.filter((t): t is string => typeof t === 'string').slice(0, 10) : [],
    status: p.status === 'DRAFT' ? 'DRAFT' : 'ACTIVE',
    collectionSlugs: [],
    isCustom: true,
  };
}

function validCustomProducts(value: unknown): DemoProduct[] {
  return (Array.isArray(value) ? value : [])
    .map((item) => validateCustomProductPayload(item))
    .filter((p): p is DemoProduct => p !== null);
}

export function createApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);

  // Allow the Shopify admin to frame the app (required for embedded apps).
  app.use((_req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      'frame-ancestors https://admin.shopify.com https://*.myshopify.com https://*.spin.dev;'
    );
    next();
  });

  // Shopify mandatory compliance & uninstall webhooks (raw body needed for the HMAC).
  // Sessions are stateless, so there is nothing stored server-side to delete:
  // once the app is uninstalled, Shopify revokes the access token inside any
  // remaining session token and it stops working.
  app.post('/api/webhooks/shopify', express.raw({ type: '*/*' }), (req, res) => {
    const apiSecret = process.env.SHOPIFY_API_SECRET || '';
    const hmacHeader = String(req.headers['x-shopify-hmac-sha256'] || '');
    const topic = String(req.headers['x-shopify-topic'] || '');
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

    if (!apiSecret || !verifyShopifyWebhookHmac(rawBody, hmacHeader, apiSecret)) {
      return res.status(401).json({ error: 'Invalid Shopify webhook HMAC signature' });
    }
    return res.status(200).json({ received: true, topic });
  });

  app.use(express.json({ limit: '2mb' }));

  // Expiring offline tokens last about an hour. Shortly before the access token in a
  // session expires, trade its refresh token for a new one, let this request carry the
  // fresh session, and hand that session back to the browser (header + cookie).
  app.use('/api/shopify', async (req, res, next) => {
    const session = extractSession(req);
    if (!session?.refreshToken || !session.accessTokenExpiresAt) return next();
    if (session.accessTokenExpiresAt - Date.now() > TOKEN_REFRESH_MARGIN_MS) return next();
    try {
      const fresh = await refreshOfflineToken(session.shopDomain, session.refreshToken);
      const sessionToken = signSessionToken(session.meta, fresh.accessToken, fresh);
      req.headers.authorization = `Bearer ${sessionToken}`;
      res.setHeader(SESSION_REFRESH_HEADER, sessionToken);
      setSessionCookie(res, sessionToken);
    } catch (err) {
      console.error(`Shopify token refresh failed for ${session.shopDomain}:`, err);
    }
    return next();
  });

  // ---------------------------------------------------------
  // Shopify auth & connection
  // ---------------------------------------------------------
  app.get('/api/shopify/config', (req, res) => {
    const baseUrl = getAppBaseUrl(req);
    res.json({
      oauthConfigured: Boolean(process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET),
      apiVersion: SHOPIFY_API_VERSION,
      scopes: process.env.SHOPIFY_SCOPES || DEFAULT_SCOPES,
      callbackUrl: `${baseUrl}/api/shopify/auth/callback`,
      webhookUrl: `${baseUrl}/api/webhooks/shopify`,
      defaultMediaBaseUrl: getMediaBaseUrl(undefined, req),
    });
  });

  app.get('/api/shopify/auth/url', (req, res) => {
    const shopDomain = normalizeShopDomain(String(req.query.shop || ''));
    if (!isValidShopDomain(shopDomain)) {
      return res.status(400).json({
        error: 'Please enter a valid Shopify store domain (e.g., my-dev-store.myshopify.com).',
      });
    }

    const clientId = process.env.SHOPIFY_API_KEY;
    if (!clientId || !process.env.SHOPIFY_API_SECRET) {
      return res.status(400).json({
        error:
          'Shopify Partner App OAuth credentials (SHOPIFY_API_KEY and SHOPIFY_API_SECRET) are not set in environment secrets. You can either add them or connect directly with a Shopify Custom App Admin API token.',
      });
    }

    const redirectUri = `${getAppBaseUrl(req)}/api/shopify/auth/callback`;
    const params = new URLSearchParams({
      client_id: clientId,
      scope: process.env.SHOPIFY_SCOPES || DEFAULT_SCOPES,
      redirect_uri: redirectUri,
      state: signOAuthState(shopDomain),
    });
    return res.json({ url: `https://${shopDomain}/admin/oauth/authorize?${params.toString()}`, redirectUri });
  });

  const handleOAuthCallback = async (req: express.Request, res: express.Response) => {
    try {
      const code = String(req.query.code || '');
      const shopDomain = normalizeShopDomain(String(req.query.shop || ''));
      if (!code || !isValidShopDomain(shopDomain)) {
        return res.status(400).send('Invalid Shopify OAuth callback parameters.');
      }

      const verifiedState = verifyOAuthState(String(req.query.state || ''));
      if (!verifiedState || verifiedState.shopDomain !== shopDomain) {
        return res.status(403).send('Invalid or expired OAuth state parameter.');
      }

      const clientSecret = process.env.SHOPIFY_API_SECRET || '';
      if (!verifyShopifyHmac(req.query as Record<string, unknown>, clientSecret)) {
        return res.status(403).send('Invalid Shopify OAuth HMAC signature.');
      }

      let offline;
      try {
        offline = await exchangeAuthCodeForOfflineToken(shopDomain, code);
      } catch (err) {
        return res.status(502).send(`Failed to exchange Shopify OAuth code: ${errorMessage(err)}`);
      }

      const storeMeta = await verifyShopifyStoreConnection(shopDomain, offline.accessToken, 'oauth', offline.scope);
      const sessionToken = signSessionToken(storeMeta, offline.accessToken, offline);
      setSessionCookie(res, sessionToken);

      // Escape "<" so store names can never close the script tag.
      const safePayload = JSON.stringify({ type: 'SHOPIFY_OAUTH_SUCCESS', sessionToken, store: storeMeta }).replace(
        /</g,
        '\\u003c'
      );

      return res.send(`
        <!doctype html>
        <html>
          <body style="font-family: system-ui, sans-serif; padding: 32px; text-align: center; color: #1a1c1e;">
            <h2>Store Connected</h2>
            <p>SeedShop is connected. This window will close automatically.</p>
            <script>
              (function() {
                var data = ${safePayload};
                if (window.opener) {
                  window.opener.postMessage(data, window.location.origin);
                  window.close();
                } else {
                  window.location.href = '/';
                }
              })();
            </script>
          </body>
        </html>
      `);
    } catch (err) {
      return res.status(500).send(`Shopify OAuth error: ${errorMessage(err)}`);
    }
  };

  app.get(['/api/shopify/auth/callback', '/api/shopify/auth/callback/'], handleOAuthCallback);

  app.post('/api/shopify/connect-token', async (req, res) => {
    try {
      const shopDomain = normalizeShopDomain(String(req.body?.shopDomain || ''));
      const accessToken = String(req.body?.accessToken || '').trim();

      if (!isValidShopDomain(shopDomain)) {
        return res.status(400).json({
          error: 'Enter a valid Shopify domain ending in .myshopify.com (e.g., acme-dev.myshopify.com).',
        });
      }
      if (!accessToken || accessToken.length < 16) {
        return res.status(400).json({ error: 'Enter a valid Shopify Admin API access token (starts with shpat_).' });
      }

      const storeMeta = await verifyShopifyStoreConnection(
        shopDomain,
        accessToken,
        'custom_app_token',
        'read_products,write_products'
      );
      const sessionToken = signSessionToken(storeMeta, accessToken);
      setSessionCookie(res, sessionToken);
      return res.json({ sessionToken, store: storeMeta });
    } catch (err) {
      return res.status(400).json({ error: errorMessage(err) || 'Unable to verify Shopify store credentials.' });
    }
  });

  // Embedded launch: App Bridge session token -> offline access token -> SeedShop session.
  app.post('/api/shopify/embedded/session', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
    const verified = idToken ? verifyShopifyIdToken(idToken) : null;
    if (!verified) {
      return res.status(401).json({ error: 'Invalid or missing Shopify session token.' });
    }

    try {
      const offline = await exchangeIdTokenForOfflineToken(verified.shopDomain, idToken);
      const storeMeta = await verifyShopifyStoreConnection(
        verified.shopDomain,
        offline.accessToken,
        'oauth',
        offline.scope
      );
      const sessionToken = signSessionToken(storeMeta, offline.accessToken, offline);
      setSessionCookie(res, sessionToken);
      return res.json({ connected: true, store: storeMeta, sessionToken });
    } catch (err) {
      console.error('Embedded token exchange failed:', err);
      return res.status(502).json({ error: errorMessage(err) || 'Shopify token exchange failed.' });
    }
  });

  app.get('/api/shopify/session', (req, res) => {
    const session = extractSession(req);
    return res.json(session ? { connected: true, store: session.meta } : { connected: false, store: null });
  });

  app.post('/api/shopify/disconnect', (_req, res) => {
    clearSessionCookie(res);
    return res.json({ disconnected: true });
  });

  // ---------------------------------------------------------
  // Demo catalog
  // ---------------------------------------------------------
  app.get('/api/catalog/summary', (_req, res) => {
    res.json(getCatalogSummary());
  });

  app.get('/api/catalog/products', (req, res) => {
    res.json(
      queryCatalogProducts(CATALOG, {
        search: String(req.query.search || ''),
        category: String(req.query.category || 'All'),
        productType: String(req.query.productType || 'All'),
        status: String(req.query.status || 'All'),
        idsOnly: req.query.idsOnly === 'true',
        page: Number(req.query.page || 1),
        limit: Number(req.query.limit || 24),
      })
    );
  });

  app.get('/api/catalog/products/:id', (req, res) => {
    const product = CATALOG.products.find((p) => p.id === req.params.id);
    return product ? res.json(product) : res.status(404).json({ error: 'Demo product not found' });
  });

  app.get('/api/catalog/collections', (_req, res) => {
    res.json({ items: CATALOG.collections });
  });

  app.get('/api/catalog/templates', (_req, res) => {
    res.json({ items: CATALOG.templates });
  });

  app.get('/api/catalog/templates/:id', (req, res) => {
    const detail = getTemplateDetailFrom(CATALOG, req.params.id);
    return detail ? res.json(detail) : res.status(404).json({ error: 'Store template not found' });
  });

  // ---------------------------------------------------------
  // Shopify import (browser-driven batches)
  //
  // 1. POST /import/plan              -> what to import, in order
  // 2. POST /import/collections-batch -> create collections (template/collection imports)
  // 3. POST /import/products-batch    -> import up to 5 products per call
  // 4. POST /import/link              -> add imported products to a collection
  //
  // Every call is short and self-contained, so it fits a serverless time limit,
  // and progress lives in the browser instead of server memory.
  // ---------------------------------------------------------
  app.post('/api/shopify/import/plan', (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const kind = String(req.body?.kind || '');
    const summarize = (p: DemoProduct) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      collectionSlugs: p.collectionSlugs,
    });

    if (kind === 'products') {
      const idSet = new Set(stringArray(req.body?.productIds));
      const builtIn = CATALOG.products.filter((p) => idSet.has(p.id));
      const custom = validCustomProducts(req.body?.customProducts);
      const total = builtIn.length + custom.length;
      if (total === 0) {
        return res.status(400).json({ error: 'Select at least one product to import.' });
      }
      return res.json({
        jobType: total === 1 ? 'single' : 'bulk',
        collections: [],
        products: builtIn.map(summarize),
        customProducts: custom,
        totalCount: total,
      });
    }

    if (kind === 'template') {
      const template = CATALOG.templates.find((t) => t.id === String(req.body?.templateId || ''));
      if (!template) return res.status(404).json({ error: 'Store template not found.' });
      const collections = CATALOG.collections.filter((c) => c.templateId === template.id);
      const prodSet = new Set(template.productIds);
      const products = CATALOG.products.filter((p) => prodSet.has(p.id));
      return res.json({
        jobType: 'template',
        templateId: template.id,
        templateName: template.name,
        templateTag: template.id,
        collections: collections.map((c) => ({ id: c.id, title: c.title, slug: c.slug, category: c.category })),
        products: products.map(summarize),
        customProducts: [],
        totalCount: collections.length + products.length,
      });
    }

    if (kind === 'collection') {
      const collection = CATALOG.collections.find((c) => c.id === String(req.body?.collectionId || ''));
      if (!collection) return res.status(404).json({ error: 'Collection not found.' });
      const template = CATALOG.templates.find((t) => t.id === collection.templateId);
      const tplProdSet = new Set(template?.productIds || []);
      const products = CATALOG.products.filter(
        (p) => tplProdSet.has(p.id) && p.collectionSlugs.includes(collection.slug)
      );
      return res.json({
        jobType: 'collection',
        templateId: template?.id,
        templateName: collection.title,
        templateTag: template?.id,
        collections: [
          { id: collection.id, title: collection.title, slug: collection.slug, category: collection.category },
        ],
        products: products.map(summarize),
        customProducts: [],
        totalCount: 1 + products.length,
      });
    }

    return res.status(400).json({ error: 'Unknown import kind.' });
  });

  app.post('/api/shopify/import/collections-batch', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const ids = stringArray(req.body?.collectionIds).slice(0, MAX_COLLECTIONS_PER_BATCH);
    const templateName = optionalString(req.body?.templateName);
    const batchId = sanitizeBatchId(req.body?.batchId);
    const mediaBaseUrl = getMediaBaseUrl(req.body?.mediaBaseUrl, req);
    const results: ImportItemResult[] = [];
    const collectionGids: Record<string, string> = {};
    let throttleRemaining: number | undefined;

    for (const id of ids) {
      const col = CATALOG.collections.find((c) => c.id === id);
      if (!col) continue;
      try {
        const out = await createOrGetShopifyCollection({
          shopDomain: session.shopDomain,
          accessToken: session.accessToken,
          collection: col,
          mediaBaseUrl,
          batchId,
        });
        collectionGids[col.slug] = out.shopifyGid;
        throttleRemaining = out.throttleRemaining ?? throttleRemaining;
        results.push({
          resourceType: 'collection',
          demoKey: col.id,
          title: col.title,
          category: col.category,
          templateName,
          status: out.status,
          shopifyResourceId: out.shopifyNumericId,
          shopifyGid: out.shopifyGid,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          resourceType: 'collection',
          demoKey: col.id,
          title: col.title,
          category: col.category,
          templateName,
          status: 'failed',
          errorMessage: errorMessage(err),
          timestamp: new Date().toISOString(),
        });
      }
    }

    await recordBatch(session, results);
    return res.json({ results, collectionGids, throttleRemaining });
  });

  app.post('/api/shopify/import/products-batch', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const idSet = new Set(stringArray(req.body?.productIds));
    const builtIn = CATALOG.products.filter((p) => idSet.has(p.id));
    const products = [...builtIn, ...validCustomProducts(req.body?.customProducts)].slice(0, MAX_PRODUCTS_PER_BATCH);
    const templateTag = optionalString(req.body?.templateTag, 64);
    const templateName = optionalString(req.body?.templateName);
    const batchId = sanitizeBatchId(req.body?.batchId);
    const mediaBaseUrl = getMediaBaseUrl(req.body?.mediaBaseUrl, req);
    const results: ImportItemResult[] = [];
    let throttleRemaining: number | undefined;

    for (const product of products) {
      try {
        const out = await importProductToShopify({
          shopDomain: session.shopDomain,
          accessToken: session.accessToken,
          product,
          mediaBaseUrl,
          templateTag,
          batchId,
        });
        throttleRemaining = out.throttleRemaining ?? throttleRemaining;
        results.push({
          resourceType: 'product',
          demoKey: product.id,
          title: product.title,
          category: product.category,
          templateName,
          status: out.status,
          shopifyResourceId: out.shopifyNumericId,
          shopifyGid: out.shopifyGid,
          warningMessage: out.warningMessage,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          resourceType: 'product',
          demoKey: product.id,
          title: product.title,
          category: product.category,
          templateName,
          status: 'failed',
          errorMessage: errorMessage(err),
          timestamp: new Date().toISOString(),
        });
      }
    }

    await recordBatch(session, results);
    return res.json({ results, throttleRemaining });
  });

  app.post('/api/shopify/import/link', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const collectionGid = String(req.body?.collectionGid || '');
    const productGids = stringArray(req.body?.productGids).slice(0, 250);
    if (!collectionGid.startsWith('gid://shopify/Collection/')) {
      return res.status(400).json({ error: 'Invalid collection id.' });
    }
    try {
      await addProductsToShopifyCollection(session.shopDomain, session.accessToken, collectionGid, productGids);
      return res.json({ linked: productGids.length });
    } catch (err) {
      return res.status(502).json({ error: errorMessage(err) });
    }
  });

  // What SeedShop has created in the connected store, read from Shopify itself
  // (products tagged demodata-app, collections with SeedShop's marker), so the
  // Import History survives reloads and devices without any saved state.
  app.get('/api/shopify/imported-resources', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;
    try {
      const [products, collections] = await Promise.all([
        listSeedShopProducts(session.shopDomain, session.accessToken),
        listSeedShopCollections(session.shopDomain, session.accessToken, CATALOG.collections),
      ]);
      const templateNames = new Map(CATALOG.templates.map((t) => [t.id, t.name]));
      const productCategories = new Map(CATALOG.products.map((p) => [p.id, p.category]));
      const collectionCategories = new Map(CATALOG.collections.map((c) => [c.id, c.category]));
      const resources = [...collections, ...products].map((item) => ({
        ...item,
        category:
          (item.resourceType === 'product'
            ? productCategories.get(item.demoKey)
            : collectionCategories.get(item.demoKey)) || '',
        templateName: item.templateId ? templateNames.get(item.templateId) : undefined,
      }));
      return res.json({ resources });
    } catch (err) {
      return res.status(502).json({ error: errorMessage(err) || 'Failed to load SeedShop items from Shopify.' });
    }
  });

  app.post('/api/shopify/cleanup', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const resources = Array.isArray(req.body?.resources) ? (req.body.resources as CleanupResourceInput[]) : [];
    if (resources.length === 0) {
      return res.status(400).json({ error: 'No SeedShop resources selected for cleanup.' });
    }

    const results: CleanupResultItem[] = [];
    for (const item of resources) {
      if (!item || !item.shopifyResourceId || !item.resourceType) continue;
      try {
        // Never delete anything SeedShop didn't create, whatever the browser asked for.
        const ownership = await checkSeedShopOwnership(
          session.shopDomain,
          session.accessToken,
          item.resourceType,
          item.shopifyResourceId
        );
        if (ownership !== 'owned') {
          results.push({
            resourceType: item.resourceType,
            shopifyResourceId: item.shopifyResourceId,
            title: item.title,
            ...(ownership === 'missing'
              ? { status: 'not_found' as const }
              : { status: 'failed' as const, errorMessage: 'Not created by SeedShop, so it was left unchanged.' }),
          });
          continue;
        }
        const outcome =
          item.resourceType === 'collection'
            ? await deleteShopifyCollection(session.shopDomain, session.accessToken, item.shopifyResourceId)
            : await deleteShopifyProduct(session.shopDomain, session.accessToken, item.shopifyResourceId);
        results.push({
          resourceType: item.resourceType,
          shopifyResourceId: item.shopifyResourceId,
          title: item.title,
          status: outcome,
        });
      } catch (err) {
        results.push({
          resourceType: item.resourceType,
          shopifyResourceId: item.shopifyResourceId,
          title: item.title,
          status: 'failed',
          errorMessage: errorMessage(err),
        });
      }
    }
    return res.json({ results });
  });

  // Lifetime imported / removed / live counts, plus coffee purchases.
  app.get('/api/shopify/stats', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;
    try {
      const stats = await getSeedShopStats(session.shopDomain, session.accessToken, CATALOG.collections);
      return res.json({
        ...stats,
        coffee: {
          ...stats.coffee,
          priceUsd: COFFEE_PRICE_USD,
          // Shopify billing works only for the installed app, not custom app tokens.
          available: session.meta.connectionMethod === 'oauth',
        },
      });
    } catch (err) {
      return res.status(502).json({ error: errorMessage(err) || 'Failed to load SeedShop stats.' });
    }
  });

  // Starts the optional one-time "buy SeedShop a coffee" charge.
  app.post('/api/billing/coffee', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;
    if (session.meta.connectionMethod !== 'oauth') {
      return res.status(400).json({ error: 'Install SeedShop from Shopify to buy a coffee.' });
    }
    const apiKey = process.env.SHOPIFY_API_KEY || '';
    const storeHandle = session.shopDomain.replace(/\.myshopify\.com$/, '');
    // After approving, Shopify sends the merchant back to SeedShop's Settings page in the admin.
    const returnUrl = apiKey
      ? `https://admin.shopify.com/store/${storeHandle}/apps/${apiKey}/settings`
      : `${getAppBaseUrl(req)}/settings`;
    try {
      const confirmationUrl = await createCoffeePurchase(
        session.shopDomain,
        session.accessToken,
        COFFEE_PRICE_USD,
        returnUrl
      );
      return res.json({ confirmationUrl });
    } catch (err) {
      return res.status(502).json({ error: errorMessage(err) || 'Failed to start the coffee purchase.' });
    }
  });

  // Unknown API routes answer with JSON, so the frontend never mistakes them for the SPA.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}

export default createApp();
