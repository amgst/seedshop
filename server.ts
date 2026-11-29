import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { CATALOG, getCatalogSummary, PRODUCT_MEDIA_SPECS } from './server/catalog.ts';
import { renderUniqueProductImage } from './server/imageRenderer.ts';
import { getTemplateDetailFrom, queryCatalogProducts } from './src/shared/catalogQuery.ts';
import { exchangeIdTokenForOfflineToken, verifyShopifyIdToken } from './server/embedded.ts';
import {
  addProductsToShopifyCollection,
  createOrGetShopifyCollection,
  deleteShopifyCollection,
  deleteShopifyProduct,
  importProductToShopify,
  isValidShopDomain,
  normalizeShopDomain,
  verifyShopifyHmac,
  verifyShopifyStoreConnection,
  verifyShopifyWebhookHmac,
} from './server/shopify.ts';
import {
  deleteShopSession,
  getShopCredentials,
  saveShopSession,
  signOAuthState,
  signSessionToken,
  verifyOAuthState,
  verifySessionToken,
} from './server/tokenStore.ts';
import type {
  CleanupResourceInput,
  CleanupResultItem,
  DemoProduct,
  ImportItemResult,
  ImportJobProgress,
} from './src/shared/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const COOKIE_NAME = 'demodata_shopify_session';

const activeJobs = new Map<string, ImportJobProgress>();

function getAppBaseUrl(req?: express.Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && envUrl.startsWith('http')) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return `http://localhost:${PORT}`;
}

function getMediaBaseUrl(overrideUrl?: string, req?: express.Request): string {
  if (overrideUrl && overrideUrl.startsWith('https://')) {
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
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function extractSessionShop(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const verified = verifySessionToken(token);
    if (verified) return verified.shopDomain;
    // Inside the Shopify admin, App Bridge attaches its own session token.
    const embedded = verifyShopifyIdToken(token);
    if (embedded) return embedded.shopDomain;
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[COOKIE_NAME];
  if (cookieToken) {
    const verified = verifySessionToken(cookieToken);
    if (verified) return verified.shopDomain;
  }
  return null;
}

function setSessionCookie(res: express.Response, sessionToken: string): void {
  const cookieParts = [
    `${COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    `Max-Age=${7 * 24 * 60 * 60}`,
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function clearSessionCookie(res: express.Response): void {
  const cookieParts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    'Max-Age=0',
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function requireShopifySession(
  req: express.Request,
  res: express.Response
): { shopDomain: string; accessToken: string } | null {
  const shopDomain = extractSessionShop(req);
  if (!shopDomain) {
    res.status(401).json({ error: 'No connected Shopify store session. Connect a store first.' });
    return null;
  }
  const creds = getShopCredentials(shopDomain);
  if (!creds) {
    res.status(401).json({ error: 'Shopify store session expired or disconnected. Please reconnect.' });
    return null;
  }
  return { shopDomain: creds.meta.shopDomain, accessToken: creds.accessToken };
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
  const img = typeof p.imagePaths === 'object' && Array.isArray(p.imagePaths) && typeof p.imagePaths[0] === 'string'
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

async function runProductImportJob(params: {
  jobId: string;
  shopDomain: string;
  accessToken: string;
  products: DemoProduct[];
  mediaBaseUrl: string;
  templateTag?: string;
  templateName?: string;
}) {
  const job = activeJobs.get(params.jobId);
  if (!job) return;

  for (const product of params.products) {
    job.currentItemTitle = product.title;
    try {
      const res = await importProductToShopify({
        shopDomain: params.shopDomain,
        accessToken: params.accessToken,
        product,
        mediaBaseUrl: params.mediaBaseUrl,
        templateTag: params.templateTag,
      });

      const item: ImportItemResult = {
        resourceType: 'product',
        demoKey: product.id,
        title: product.title,
        category: product.category,
        templateName: params.templateName,
        status: res.status,
        shopifyResourceId: res.shopifyNumericId,
        shopifyGid: res.shopifyGid,
        warningMessage: res.warningMessage,
        timestamp: new Date().toISOString(),
      };
      job.results.push(item);
      job.throttleRemaining = res.throttleRemaining;

      if (res.status === 'imported') {
        job.successCount++;
      } else {
        job.skippedDuplicatesCount++;
      }
    } catch (err) {
      job.failedCount++;
      job.results.push({
        resourceType: 'product',
        demoKey: product.id,
        title: product.title,
        category: product.category,
        templateName: params.templateName,
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
    } finally {
      job.processedCount++;
    }
  }

  job.currentItemTitle = undefined;
  job.completedAt = new Date().toISOString();
  job.status =
    job.failedCount === 0
      ? 'completed'
      : job.successCount > 0 || job.skippedDuplicatesCount > 0
        ? 'completed_with_errors'
        : 'failed';
}

async function runTemplateOrCollectionImportJob(params: {
  jobId: string;
  shopDomain: string;
  accessToken: string;
  collections: typeof CATALOG.collections;
  products: DemoProduct[];
  mediaBaseUrl: string;
  templateId?: string;
  templateName?: string;
}) {
  const job = activeJobs.get(params.jobId);
  if (!job) return;

  const collectionGidsBySlug = new Map<string, string>();
  const productGidsByCollectionSlug = new Map<string, string[]>();

  // Step 1: Create Collections
  for (const col of params.collections) {
    job.currentItemTitle = `Collection: ${col.title}`;
    try {
      const colRes = await createOrGetShopifyCollection({
        shopDomain: params.shopDomain,
        accessToken: params.accessToken,
        collection: col,
        mediaBaseUrl: params.mediaBaseUrl,
      });
      collectionGidsBySlug.set(col.slug, colRes.shopifyGid);
      productGidsByCollectionSlug.set(col.slug, []);
      job.throttleRemaining = colRes.throttleRemaining;

      job.results.push({
        resourceType: 'collection',
        demoKey: col.id,
        title: col.title,
        category: col.category,
        templateName: params.templateName,
        status: colRes.status,
        shopifyResourceId: colRes.shopifyNumericId,
        shopifyGid: colRes.shopifyGid,
        timestamp: new Date().toISOString(),
      });
      if (colRes.status === 'imported') {
        job.successCount++;
      } else {
        job.skippedDuplicatesCount++;
      }
    } catch (err) {
      job.failedCount++;
      job.results.push({
        resourceType: 'collection',
        demoKey: col.id,
        title: col.title,
        category: col.category,
        templateName: params.templateName,
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
    } finally {
      job.processedCount++;
    }
  }

  // Step 2: Import Products
  for (const product of params.products) {
    job.currentItemTitle = product.title;
    try {
      const prodRes = await importProductToShopify({
        shopDomain: params.shopDomain,
        accessToken: params.accessToken,
        product,
        mediaBaseUrl: params.mediaBaseUrl,
        templateTag: params.templateId,
      });

      job.throttleRemaining = prodRes.throttleRemaining;

      for (const slug of product.collectionSlugs) {
        const list = productGidsByCollectionSlug.get(slug);
        if (list) {
          list.push(prodRes.shopifyGid);
        }
      }

      job.results.push({
        resourceType: 'product',
        demoKey: product.id,
        title: product.title,
        category: product.category,
        templateName: params.templateName,
        status: prodRes.status,
        shopifyResourceId: prodRes.shopifyNumericId,
        shopifyGid: prodRes.shopifyGid,
        warningMessage: prodRes.warningMessage,
        timestamp: new Date().toISOString(),
      });

      if (prodRes.status === 'imported') {
        job.successCount++;
      } else {
        job.skippedDuplicatesCount++;
      }
    } catch (err) {
      job.failedCount++;
      job.results.push({
        resourceType: 'product',
        demoKey: product.id,
        title: product.title,
        category: product.category,
        templateName: params.templateName,
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
    } finally {
      job.processedCount++;
    }
  }

  // Step 3: Associate products with their collections
  for (const [slug, colGid] of collectionGidsBySlug.entries()) {
    const productGids = productGidsByCollectionSlug.get(slug) || [];
    if (productGids.length > 0) {
      job.currentItemTitle = `Linking products to ${slug}`;
      try {
        await addProductsToShopifyCollection(
          params.shopDomain,
          params.accessToken,
          colGid,
          productGids
        );
      } catch (err) {
        console.error(`Failed linking products to collection ${slug}:`, err);
      }
    }
  }

  job.currentItemTitle = undefined;
  job.completedAt = new Date().toISOString();
  job.status =
    job.failedCount === 0
      ? 'completed'
      : job.successCount > 0 || job.skippedDuplicatesCount > 0
        ? 'completed_with_errors'
        : 'failed';
}

async function startServer() {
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

  // Serve unique per-product rendered studio JPEGs for UI and Shopify HTTPS media fetch
  app.get('/media/images/product/:filename', async (req, res) => {
    const safeName = path.basename(req.params.filename);
    const match = /^([a-z0-9-]+?)(-alt)?(?:-v\d+)?\.jpg$/i.exec(safeName);
    if (!match) {
      return res.status(400).send('Invalid product image filename');
    }

    const productId = match[1];
    const isAlt = Boolean(match[2]);
    const spec = PRODUCT_MEDIA_SPECS.get(productId);
    if (!spec) {
      return res.status(404).send('Product media spec not found');
    }

    try {
      const buf = await renderUniqueProductImage(productId, spec, isAlt);
      if (!buf) {
        return res.status(404).send('Base studio image not found');
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (err) {
      console.error(`Failed rendering product image ${safeName}:`, err);
      return res.status(500).send('Failed rendering product image');
    }
  });

  // Serve generated studio product images for both UI and Shopify HTTPS media fetch
  app.get('/media/images/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9_\-\.]+\.(jpg|jpeg|png|webp)$/i.test(safeName)) {
      return res.status(400).send('Invalid filename');
    }

    const devPath = path.resolve(process.cwd(), 'src/assets/images', safeName);
    const distPath = path.resolve(process.cwd(), 'dist/src/assets/images', safeName);
    const resolved = fs.existsSync(devPath) ? devPath : fs.existsSync(distPath) ? distPath : null;

    if (!resolved) {
      return res.status(404).send('Image not found');
    }

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.sendFile(resolved);
  });

  // Shopify Mandatory Compliance & Uninstall Webhooks (must read raw body for HMAC)
  app.post(
    '/api/webhooks/shopify',
    express.raw({ type: 'application/json' }),
    (req, res) => {
      const apiSecret = process.env.SHOPIFY_API_SECRET || '';
      const hmacHeader = String(req.headers['x-shopify-hmac-sha256'] || '');
      const topic = String(req.headers['x-shopify-topic'] || '');
      const shopDomainHeader = normalizeShopDomain(
        String(req.headers['x-shopify-shop-domain'] || '')
      );

      if (apiSecret && !verifyShopifyWebhookHmac(req.body as Buffer, hmacHeader, apiSecret)) {
        return res.status(401).json({ error: 'Invalid Shopify webhook HMAC signature' });
      }

      if (topic === 'app/uninstalled' || topic === 'shop/redact') {
        if (isValidShopDomain(shopDomainHeader)) {
          deleteShopSession(shopDomainHeader);
        }
      }

      return res.status(200).json({ received: true, topic });
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // ---------------------------------------------------------
  // Shopify Auth & Connection Routes
  // ---------------------------------------------------------
  app.get('/api/shopify/config', (req, res) => {
    const baseUrl = getAppBaseUrl(req);
    const oauthConfigured = Boolean(
      process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET
    );
    res.json({
      oauthConfigured,
      apiVersion: '2025-01',
      scopes: process.env.SHOPIFY_SCOPES || 'read_products,write_products,read_inventory,write_inventory,read_files,write_files',
      callbackUrl: `${baseUrl}/api/shopify/auth/callback`,
      webhookUrl: `${baseUrl}/api/webhooks/shopify`,
      defaultMediaBaseUrl: getMediaBaseUrl(undefined, req),
    });
  });

  app.get('/api/shopify/auth/url', (req, res) => {
    const rawShop = String(req.query.shop || '');
    const shopDomain = normalizeShopDomain(rawShop);
    if (!isValidShopDomain(shopDomain)) {
      return res.status(400).json({
        error: 'Please enter a valid Shopify store domain (e.g., my-dev-store.myshopify.com).',
      });
    }

    const clientId = process.env.SHOPIFY_API_KEY;
    const clientSecret = process.env.SHOPIFY_API_SECRET;
    if (!clientId || !clientSecret) {
      return res.status(400).json({
        error:
          'Shopify Partner App OAuth credentials (SHOPIFY_API_KEY and SHOPIFY_API_SECRET) are not set in environment secrets. You can either add them or connect directly with a Shopify Custom App Admin API token.',
      });
    }

    const baseUrl = getAppBaseUrl(req);
    const redirectUri = `${baseUrl}/api/shopify/auth/callback`;
    const scopes =
      process.env.SHOPIFY_SCOPES ||
      'read_products,write_products,read_inventory,write_inventory,read_files,write_files';
    const state = signOAuthState(shopDomain);

    const params = new URLSearchParams({
      client_id: clientId,
      scope: scopes,
      redirect_uri: redirectUri,
      state,
    });

    const url = `https://${shopDomain}/admin/oauth/authorize?${params.toString()}`;
    return res.json({ url, redirectUri });
  });

  const handleOAuthCallback = async (req: express.Request, res: express.Response) => {
    try {
      const code = String(req.query.code || '');
      const rawShop = String(req.query.shop || '');
      const state = String(req.query.state || '');
      const shopDomain = normalizeShopDomain(rawShop);

      if (!code || !isValidShopDomain(shopDomain)) {
        return res.status(400).send('Invalid Shopify OAuth callback parameters.');
      }

      const verifiedState = verifyOAuthState(state);
      if (!verifiedState || verifiedState.shopDomain !== shopDomain) {
        return res.status(403).send('Invalid or expired OAuth state parameter.');
      }

      const clientId = process.env.SHOPIFY_API_KEY || '';
      const clientSecret = process.env.SHOPIFY_API_SECRET || '';
      if (!verifyShopifyHmac(req.query as Record<string, unknown>, clientSecret)) {
        return res.status(403).send('Invalid Shopify OAuth HMAC signature.');
      }

      const tokenRes = await fetch(`https://${shopDomain}/admin/oauth/access_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
        }),
      });

      if (!tokenRes.ok) {
        const errText = await tokenRes.text();
        return res.status(502).send(`Failed to exchange Shopify OAuth code: ${errText}`);
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token?: string;
        scope?: string;
      };
      if (!tokenJson.access_token) {
        return res.status(502).send('Shopify did not return an access token.');
      }

      const storeMeta = await verifyShopifyStoreConnection(
        shopDomain,
        tokenJson.access_token,
        'oauth',
        tokenJson.scope || ''
      );

      saveShopSession(storeMeta, tokenJson.access_token);
      const sessionToken = signSessionToken(storeMeta.shopDomain);
      setSessionCookie(res, sessionToken);

      const safePayload = JSON.stringify({
        type: 'SHOPIFY_OAUTH_SUCCESS',
        sessionToken,
        store: storeMeta,
      });

      return res.send(`
        <!doctype html>
        <html>
          <body style="font-family: system-ui, sans-serif; padding: 32px; text-align: center; color: #1a1c1e;">
            <h2>Store Connected</h2>
            <p>SeedShop connected to ${storeMeta.shopDomain}. This window will close automatically.</p>
            <script>
              (function() {
                var data = ${safePayload};
                if (window.opener) {
                  window.opener.postMessage(data, '*');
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
      return res
        .status(500)
        .send(`Shopify OAuth error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  app.get(['/api/shopify/auth/callback', '/api/shopify/auth/callback/'], handleOAuthCallback);

  app.post('/api/shopify/connect-token', async (req, res) => {
    try {
      const rawShop = String(req.body?.shopDomain || '');
      const accessToken = String(req.body?.accessToken || '').trim();
      const shopDomain = normalizeShopDomain(rawShop);

      if (!isValidShopDomain(shopDomain)) {
        return res.status(400).json({
          error: 'Enter a valid Shopify domain ending in .myshopify.com (e.g., acme-dev.myshopify.com).',
        });
      }

      if (!accessToken || accessToken.length < 16) {
        return res.status(400).json({
          error: 'Enter a valid Shopify Admin API access token (starts with shpat_).',
        });
      }

      const storeMeta = await verifyShopifyStoreConnection(
        shopDomain,
        accessToken,
        'custom_app_token',
        'read_products,write_products'
      );

      saveShopSession(storeMeta, accessToken);
      const sessionToken = signSessionToken(storeMeta.shopDomain);
      setSessionCookie(res, sessionToken);

      return res.json({ sessionToken, store: storeMeta });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to verify Shopify store credentials.',
      });
    }
  });

  // Embedded launch: App Bridge session token -> stored offline token -> SeedShop session.
  app.post('/api/shopify/embedded/session', async (req, res) => {
    const authHeader = req.headers.authorization || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
    const verified = idToken ? verifyShopifyIdToken(idToken) : null;
    if (!verified) {
      return res.status(401).json({ error: 'Invalid or missing Shopify session token.' });
    }

    try {
      // Exchange on every launch so a reinstall never leaves a revoked token behind.
      const existing = getShopCredentials(verified.shopDomain);
      try {
        const { accessToken, scope } = await exchangeIdTokenForOfflineToken(verified.shopDomain, idToken);
        const storeMeta = existing
          ? { ...existing.meta, scopes: scope || existing.meta.scopes, connectionMethod: 'oauth' as const }
          : await verifyShopifyStoreConnection(verified.shopDomain, accessToken, 'oauth', scope);
        saveShopSession(storeMeta, accessToken);
      } catch (exchangeErr) {
        if (!existing) throw exchangeErr;
        console.warn('Token exchange failed; keeping the stored session:', exchangeErr);
      }
      const creds = getShopCredentials(verified.shopDomain);
      if (!creds) {
        return res.status(500).json({ error: 'Could not store the Shopify session.' });
      }
      return res.json({
        connected: true,
        store: creds.meta,
        sessionToken: signSessionToken(creds.meta.shopDomain),
      });
    } catch (err) {
      console.error('Embedded token exchange failed:', err);
      return res.status(502).json({
        error: err instanceof Error ? err.message : 'Shopify token exchange failed.',
      });
    }
  });

  app.get('/api/shopify/session', (req, res) => {
    const shopDomain = extractSessionShop(req);
    if (!shopDomain) {
      return res.json({ connected: false, store: null });
    }
    const creds = getShopCredentials(shopDomain);
    if (!creds) {
      return res.json({ connected: false, store: null });
    }
    return res.json({ connected: true, store: creds.meta });
  });

  app.post('/api/shopify/disconnect', (req, res) => {
    const shopDomain = extractSessionShop(req);
    if (shopDomain) {
      deleteShopSession(shopDomain);
    }
    clearSessionCookie(res);
    return res.json({ disconnected: true });
  });

  // ---------------------------------------------------------
  // Product Catalog, Collections & Store Templates Routes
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
    if (!product) {
      return res.status(404).json({ error: 'Demo product not found' });
    }
    return res.json(product);
  });

  app.get('/api/catalog/collections', (_req, res) => {
    res.json({ items: CATALOG.collections });
  });

  app.get('/api/catalog/templates', (_req, res) => {
    res.json({ items: CATALOG.templates });
  });

  app.get('/api/catalog/templates/:id', (req, res) => {
    const detail = getTemplateDetailFrom(CATALOG, req.params.id);
    if (!detail) {
      return res.status(404).json({ error: 'Store template not found' });
    }
    return res.json(detail);
  });

  // ---------------------------------------------------------
  // Real Shopify Admin GraphQL Import & Cleanup Routes
  // ---------------------------------------------------------
  app.post('/api/shopify/import/products', (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const productIds = Array.isArray(req.body?.productIds)
      ? req.body.productIds.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const customProductsRaw: unknown[] = Array.isArray(req.body?.customProducts)
      ? (req.body.customProducts as unknown[])
      : [];
    const customBaseUrl = typeof req.body?.mediaBaseUrl === 'string' ? req.body.mediaBaseUrl : undefined;
    const mediaBaseUrl = getMediaBaseUrl(customBaseUrl, req);

    const idSet = new Set(productIds);
    const selectedBuiltIn = CATALOG.products.filter((p) => idSet.has(p.id));
    const selectedCustom = customProductsRaw
      .map((item) => validateCustomProductPayload(item))
      .filter((p: DemoProduct | null): p is DemoProduct => p !== null);

    const allToImport = [...selectedBuiltIn, ...selectedCustom];
    if (allToImport.length === 0) {
      return res.status(400).json({ error: 'Select at least one product to import.' });
    }

    const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
    const job: ImportJobProgress = {
      jobId,
      shopDomain: session.shopDomain,
      jobType: allToImport.length === 1 ? 'single' : 'bulk',
      status: 'running',
      totalCount: allToImport.length,
      processedCount: 0,
      successCount: 0,
      failedCount: 0,
      skippedDuplicatesCount: 0,
      results: [],
      startedAt: new Date().toISOString(),
    };
    activeJobs.set(jobId, job);

    void runProductImportJob({
      jobId,
      shopDomain: session.shopDomain,
      accessToken: session.accessToken,
      products: allToImport,
      mediaBaseUrl,
    });

    return res.status(202).json({ jobId, totalCount: allToImport.length });
  });

  app.post('/api/shopify/import/template', (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const templateId = String(req.body?.templateId || '');
    const template = CATALOG.templates.find((t) => t.id === templateId);
    if (!template) {
      return res.status(404).json({ error: 'Store template not found.' });
    }

    const customBaseUrl = typeof req.body?.mediaBaseUrl === 'string' ? req.body.mediaBaseUrl : undefined;
    const mediaBaseUrl = getMediaBaseUrl(customBaseUrl, req);

    const collections = CATALOG.collections.filter((c) => c.templateId === template.id);
    const prodSet = new Set(template.productIds);
    const products = CATALOG.products.filter((p) => prodSet.has(p.id));
    const totalCount = collections.length + products.length;

    const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
    const job: ImportJobProgress = {
      jobId,
      shopDomain: session.shopDomain,
      jobType: 'template',
      templateId: template.id,
      templateName: template.name,
      status: 'running',
      totalCount,
      processedCount: 0,
      successCount: 0,
      failedCount: 0,
      skippedDuplicatesCount: 0,
      results: [],
      startedAt: new Date().toISOString(),
    };
    activeJobs.set(jobId, job);

    void runTemplateOrCollectionImportJob({
      jobId,
      shopDomain: session.shopDomain,
      accessToken: session.accessToken,
      collections,
      products,
      mediaBaseUrl,
      templateId: template.id,
      templateName: template.name,
    });

    return res.status(202).json({ jobId, totalCount });
  });

  app.post('/api/shopify/import/collection', (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const collectionId = String(req.body?.collectionId || '');
    const collection = CATALOG.collections.find((c) => c.id === collectionId);
    if (!collection) {
      return res.status(404).json({ error: 'Collection not found.' });
    }

    const customBaseUrl = typeof req.body?.mediaBaseUrl === 'string' ? req.body.mediaBaseUrl : undefined;
    const mediaBaseUrl = getMediaBaseUrl(customBaseUrl, req);

    const template = CATALOG.templates.find((t) => t.id === collection.templateId);
    const tplProdSet = new Set(template?.productIds || []);
    const products = CATALOG.products.filter(
      (p) => tplProdSet.has(p.id) && p.collectionSlugs.includes(collection.slug)
    );
    const totalCount = 1 + products.length;

    const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
    const job: ImportJobProgress = {
      jobId,
      shopDomain: session.shopDomain,
      jobType: 'collection',
      templateId: template?.id,
      templateName: collection.title,
      status: 'running',
      totalCount,
      processedCount: 0,
      successCount: 0,
      failedCount: 0,
      skippedDuplicatesCount: 0,
      results: [],
      startedAt: new Date().toISOString(),
    };
    activeJobs.set(jobId, job);

    void runTemplateOrCollectionImportJob({
      jobId,
      shopDomain: session.shopDomain,
      accessToken: session.accessToken,
      collections: [collection],
      products,
      mediaBaseUrl,
      templateId: template?.id,
      templateName: collection.title,
    });

    return res.status(202).json({ jobId, totalCount });
  });

  app.get('/api/shopify/import/jobs/:jobId', (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const job = activeJobs.get(req.params.jobId);
    if (!job || job.shopDomain !== session.shopDomain) {
      return res.status(404).json({ error: 'Import job not found.' });
    }
    return res.json(job);
  });

  app.post('/api/shopify/cleanup', async (req, res) => {
    const session = requireShopifySession(req, res);
    if (!session) return;

    const resources = Array.isArray(req.body?.resources)
      ? (req.body.resources as CleanupResourceInput[])
      : [];

    if (resources.length === 0) {
      return res.status(400).json({ error: 'No SeedShop resources selected for cleanup.' });
    }

    const results: CleanupResultItem[] = [];
    for (const item of resources) {
      if (!item || !item.shopifyResourceId || !item.resourceType) continue;
      try {
        const outcome =
          item.resourceType === 'collection'
            ? await deleteShopifyCollection(
                session.shopDomain,
                session.accessToken,
                item.shopifyResourceId
              )
            : await deleteShopifyProduct(
                session.shopDomain,
                session.accessToken,
                item.shopifyResourceId
              );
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
          errorMessage: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return res.json({ results });
  });

  // Frontend serving (Vite dev middleware or production static build)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SeedShop server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SeedShop server:', err);
  process.exit(1);
});
