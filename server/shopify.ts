import crypto from 'node:crypto';
import type {
  DemoCollection,
  DemoProduct,
  ShopifyStoreConnection,
} from '../src/shared/types.ts';

// Keep in step with [webhooks] api_version in shopify.app.toml.
export const SHOPIFY_API_VERSION = '2026-10';
const SHOP_DOMAIN_REGEX = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

export function normalizeShopDomain(input: string): string {
  let clean = input.trim().toLowerCase();
  clean = clean.replace(/^https?:\/\//, '');
  clean = clean.split('/')[0] || '';
  if (clean && !clean.includes('.')) {
    clean = `${clean}.myshopify.com`;
  }
  return clean;
}

export function isValidShopDomain(shopDomain: string): boolean {
  return (
    shopDomain.length >= 15 &&
    shopDomain.length <= 128 &&
    SHOP_DOMAIN_REGEX.test(shopDomain)
  );
}

export function verifyShopifyHmac(query: Record<string, unknown>, apiSecret: string): boolean {
  const hmac = typeof query.hmac === 'string' ? query.hmac : '';
  if (!hmac || !apiSecret) return false;

  const entries = Object.entries(query)
    .filter(([key]) => key !== 'hmac' && key !== 'signature')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, val]) => `${key}=${Array.isArray(val) ? val.join(',') : String(val ?? '')}`)
    .join('&');

  const computed = crypto.createHmac('sha256', apiSecret).update(entries).digest('hex');
  const hmacBuf = Buffer.from(hmac, 'utf8');
  const computedBuf = Buffer.from(computed, 'utf8');
  if (hmacBuf.length !== computedBuf.length) return false;
  return crypto.timingSafeEqual(hmacBuf, computedBuf);
}

export function verifyShopifyWebhookHmac(rawBody: Buffer, hmacHeader: string, apiSecret: string): boolean {
  if (!hmacHeader || !apiSecret) return false;
  const computed = crypto
    .createHmac('sha256', apiSecret)
    .update(rawBody)
    .digest('base64');
  const a = Buffer.from(hmacHeader, 'utf8');
  const b = Buffer.from(computed, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GraphQLResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: { code?: string } }>;
  extensions?: {
    cost?: {
      requestedQueryCost?: number;
      actualQueryCost?: number;
      throttleStatus?: {
        maximumAvailable: number;
        currentlyAvailable: number;
        restoreRate: number;
      };
    };
  };
}

export async function shopifyGraphQL<T>(
  shopDomain: string,
  accessToken: string,
  query: string,
  variables?: Record<string, unknown>,
  maxRetries = 4
): Promise<{ data: T; throttleRemaining?: number }> {
  if (!isValidShopDomain(shopDomain)) {
    throw new Error(`Invalid Shopify store domain: ${shopDomain}`);
  }

  const endpoint = `https://${shopDomain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Shopify-Access-Token': accessToken,
      },
      body: JSON.stringify({ query, variables }),
    });

    if (response.status === 401 || response.status === 403) {
      const detail = (await response.text().catch(() => '')).slice(0, 500);
      const requestId = response.headers.get('x-request-id') || 'n/a';
      console.error(
        `Shopify ${response.status} on ${shopDomain} (request ${requestId}): ${detail}`
      );
      throw new Error(
        `Shopify authentication failed (${response.status}). Check your store permissions and access token.` +
          (detail ? ` Shopify said: ${detail}` : '') +
          ` (request ${requestId})`
      );
    }

    if (response.status === 429 || response.status >= 500) {
      if (attempt < maxRetries) {
        const retryAfter = Number(response.headers.get('Retry-After') || '0');
        const backoff = retryAfter > 0 ? retryAfter * 1000 : 600 * Math.pow(2, attempt) + Math.random() * 250;
        await sleep(backoff);
        continue;
      }
      throw new Error(`Shopify API returned HTTP ${response.status} after ${maxRetries + 1} attempts.`);
    }

    const payload = (await response.json()) as GraphQLResponse<T>;

    const throttle = payload.extensions?.cost?.throttleStatus;
    const isThrottled = payload.errors?.some(
      (e) => e.extensions?.code === 'THROTTLED' || e.message.toLowerCase().includes('throttled')
    );

    if (isThrottled && attempt < maxRetries) {
      const waitMs = throttle
        ? Math.ceil(((250 - Math.min(250, throttle.currentlyAvailable)) / Math.max(1, throttle.restoreRate)) * 1000) + 250
        : 800 * Math.pow(2, attempt);
      await sleep(waitMs);
      continue;
    }

    if (payload.errors && payload.errors.length > 0) {
      throw new Error(payload.errors.map((e) => e.message).join('; '));
    }

    if (!payload.data) {
      throw new Error('Empty GraphQL response from Shopify.');
    }

    // Proactive leaky-bucket pacing to prevent hitting 429 during large bulk imports
    if (throttle && throttle.currentlyAvailable < 220) {
      const needed = 300 - throttle.currentlyAvailable;
      const paceMs = Math.min(2500, Math.ceil((needed / Math.max(1, throttle.restoreRate)) * 1000));
      await sleep(paceMs);
    }

    return {
      data: payload.data,
      throttleRemaining: throttle?.currentlyAvailable,
    };
  }

  throw new Error('Shopify API request failed after retries.');
}

export async function verifyShopifyStoreConnection(
  shopDomain: string,
  accessToken: string,
  connectionMethod: 'oauth' | 'custom_app_token',
  scopes = 'read_products,write_products'
): Promise<ShopifyStoreConnection> {
  const query = `
    query VerifyShop {
      shop {
        name
        myshopifyDomain
        currencyCode
        plan {
          publicDisplayName
        }
      }
    }
  `;

  const { data } = await shopifyGraphQL<{
    shop: {
      name: string;
      myshopifyDomain: string;
      currencyCode: string;
      plan?: { publicDisplayName?: string };
    };
  }>(shopDomain, accessToken, query);

  return {
    shopDomain: data.shop.myshopifyDomain || shopDomain,
    shopName: data.shop.name,
    currencyCode: data.shop.currencyCode,
    planName: data.shop.plan?.publicDisplayName,
    scopes,
    connectionMethod,
    connectedAt: new Date().toISOString(),
  };
}

/** Every product SeedShop creates carries this tag. */
export const SEEDSHOP_PRODUCT_TAG = 'demodata-app';
/** Collections SeedShop creates carry this app-owned metafield (set to true). */
const SEEDSHOP_COLLECTION_MARKER = { namespace: '$app', key: 'created' };
/** Products created by one import run carry this tag prefix plus the run's batch id. */
const SEEDSHOP_BATCH_TAG_PREFIX = 'demodata-batch:';
/** Collections created by one import run carry the run's batch id in this app-owned metafield. */
const SEEDSHOP_COLLECTION_BATCH = { namespace: '$app', key: 'batch' };

/** Batch ids are generated by the browser; keep only a short, tag-safe form. */
export function sanitizeBatchId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const clean = value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean || undefined;
}

function toGid(type: 'Product' | 'Collection', idOrGid: string): string {
  return idOrGid.startsWith('gid://') ? idOrGid : `gid://shopify/${type}/${idOrGid}`;
}

export interface SeedShopStoreItem {
  resourceType: 'product' | 'collection';
  shopifyGid: string;
  title: string;
  /** Catalog id (products: from the demodata-id tag; collections: matched by handle). */
  demoKey: string;
  templateId?: string;
  /** The import run that created it; missing for items created before batches were recorded. */
  batchId?: string;
  createdAt: string;
}

const MAX_LISTED_PRODUCTS = 2500;

/** Lists the products in the store that SeedShop created (tagged demodata-app). */
export async function listSeedShopProducts(shopDomain: string, accessToken: string): Promise<SeedShopStoreItem[]> {
  const query = `
    query ListSeedShopProducts($cursor: String, $searchQuery: String!) {
      products(first: 250, after: $cursor, query: $searchQuery) {
        nodes { id title tags createdAt }
        pageInfo { hasNextPage endCursor }
      }
    }
  `;
  const items: SeedShopStoreItem[] = [];
  type ProductPage = {
    products: {
      nodes: Array<{ id: string; title: string; tags: string[]; createdAt: string }>;
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
    };
  };
  let cursor: string | null = null;
  do {
    const page: { data: ProductPage } = await shopifyGraphQL<ProductPage>(shopDomain, accessToken, query, {
      cursor,
      searchQuery: `tag:'${SEEDSHOP_PRODUCT_TAG}'`,
    });
    const data = page.data;
    for (const node of data.products.nodes) {
      if (!node.tags.includes(SEEDSHOP_PRODUCT_TAG)) continue;
      const tagValue = (prefix: string) =>
        node.tags.find((t) => t.startsWith(prefix))?.slice(prefix.length) || undefined;
      items.push({
        resourceType: 'product',
        shopifyGid: node.id,
        title: node.title,
        demoKey: tagValue('demodata-id:') || '',
        templateId: tagValue('demodata-template:'),
        batchId: tagValue(SEEDSHOP_BATCH_TAG_PREFIX),
        createdAt: node.createdAt,
      });
    }
    cursor = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
  } while (cursor && items.length < MAX_LISTED_PRODUCTS);
  return items;
}

/**
 * Lists the catalog collections in the store that SeedShop created. Collections have
 * no tags, so this looks up the catalog handles and keeps those with SeedShop's marker.
 */
export async function listSeedShopCollections(
  shopDomain: string,
  accessToken: string,
  catalogCollections: Array<{ id: string; slug: string; templateId?: string }>
): Promise<SeedShopStoreItem[]> {
  const query = `
    query ListSeedShopCollections($searchQuery: String!) {
      collections(first: 50, query: $searchQuery) {
        nodes {
          id
          title
          handle
          updatedAt
          marker: metafield(namespace: "${SEEDSHOP_COLLECTION_MARKER.namespace}", key: "${SEEDSHOP_COLLECTION_MARKER.key}") { value }
          batch: metafield(namespace: "${SEEDSHOP_COLLECTION_BATCH.namespace}", key: "${SEEDSHOP_COLLECTION_BATCH.key}") { value }
        }
      }
    }
  `;
  const bySlug = new Map(catalogCollections.map((c) => [c.slug, c]));
  const items: SeedShopStoreItem[] = [];
  const slugs = [...bySlug.keys()];
  for (let i = 0; i < slugs.length; i += 25) {
    const searchQuery = slugs
      .slice(i, i + 25)
      .map((slug) => `handle:'${slug}'`)
      .join(' OR ');
    const { data } = await shopifyGraphQL<{
      collections: {
        nodes: Array<{
          id: string;
          title: string;
          handle: string;
          updatedAt: string;
          marker: { value: string } | null;
          batch: { value: string } | null;
        }>;
      };
    }>(shopDomain, accessToken, query, { searchQuery });
    for (const node of data.collections.nodes) {
      const source = bySlug.get(node.handle);
      if (!source || node.marker?.value !== 'true') continue;
      items.push({
        resourceType: 'collection',
        shopifyGid: node.id,
        title: node.title,
        demoKey: source.id,
        templateId: source.templateId,
        batchId: node.batch?.value || undefined,
        createdAt: node.updatedAt,
      });
    }
  }
  return items;
}

/**
 * Checks that a product or collection was created by SeedShop before it is deleted.
 * Returns 'missing' when it no longer exists.
 */
export async function checkSeedShopOwnership(
  shopDomain: string,
  accessToken: string,
  resourceType: 'product' | 'collection',
  idOrGid: string
): Promise<'owned' | 'not_owned' | 'missing'> {
  if (resourceType === 'product') {
    const { data } = await shopifyGraphQL<{ product: { tags: string[] } | null }>(
      shopDomain,
      accessToken,
      `query CheckSeedShopProduct($id: ID!) { product(id: $id) { tags } }`,
      { id: toGid('Product', idOrGid) }
    );
    if (!data.product) return 'missing';
    return data.product.tags.includes(SEEDSHOP_PRODUCT_TAG) ? 'owned' : 'not_owned';
  }
  const { data } = await shopifyGraphQL<{ collection: { marker: { value: string } | null } | null }>(
    shopDomain,
    accessToken,
    `query CheckSeedShopCollection($id: ID!) {
      collection(id: $id) {
        marker: metafield(namespace: "${SEEDSHOP_COLLECTION_MARKER.namespace}", key: "${SEEDSHOP_COLLECTION_MARKER.key}") { value }
      }
    }`,
    { id: toGid('Collection', idOrGid) }
  );
  if (!data.collection) return 'missing';
  return data.collection.marker?.value === 'true' ? 'owned' : 'not_owned';
}

export async function findExistingProductByDemoId(
  shopDomain: string,
  accessToken: string,
  demoId: string,
  handle: string
): Promise<{ id: string; title: string } | null> {
  const query = `
    query FindDuplicateProduct($searchQuery: String!) {
      products(first: 1, query: $searchQuery) {
        nodes {
          id
          title
          handle
        }
      }
    }
  `;

  const searchQuery = `tag:'demodata-id:${demoId}' OR handle:'${handle}'`;
  const { data } = await shopifyGraphQL<{
    products: { nodes: Array<{ id: string; title: string }> };
  }>(shopDomain, accessToken, query, { searchQuery });

  return data.products.nodes[0] || null;
}

export async function findExistingCollectionByHandle(
  shopDomain: string,
  accessToken: string,
  handle: string
): Promise<{ id: string; title: string } | null> {
  const query = `
    query FindCollection($searchQuery: String!) {
      collections(first: 1, query: $searchQuery) {
        nodes {
          id
          title
          handle
        }
      }
    }
  `;

  const { data } = await shopifyGraphQL<{
    collections: { nodes: Array<{ id: string; title: string }> };
  }>(shopDomain, accessToken, query, { searchQuery: `handle:'${handle}'` });

  return data.collections.nodes[0] || null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function importProductToShopify(params: {
  shopDomain: string;
  accessToken: string;
  product: DemoProduct;
  mediaBaseUrl: string;
  templateTag?: string;
  batchId?: string;
}): Promise<{
  status: 'imported' | 'skipped_duplicate';
  shopifyGid: string;
  shopifyNumericId: string;
  warningMessage?: string;
  throttleRemaining?: number;
}> {
  const { shopDomain, accessToken, product, mediaBaseUrl, templateTag, batchId } = params;

  // 1. Duplicate check
  const existing = await findExistingProductByDemoId(
    shopDomain,
    accessToken,
    product.id,
    product.handle
  );
  if (existing) {
    return {
      status: 'skipped_duplicate',
      shopifyGid: existing.id,
      shopifyNumericId: existing.id.split('/').pop() || existing.id,
    };
  }

  // 2. Create base product with productOptions
  const tags = [
    ...product.tags,
    'demodata-app',
    `demodata-id:${product.id}`,
    ...(templateTag ? [`demodata-template:${templateTag}`] : []),
    ...(batchId ? [`${SEEDSHOP_BATCH_TAG_PREFIX}${batchId}`] : []),
  ];

  const productOptions = product.options.slice(0, 3).map((opt) => ({
    name: opt.name,
    values: opt.values.map((val) => ({ name: val })),
  }));

  const createMutation = `
    mutation CreateDemoProduct($product: ProductCreateInput!) {
      productCreate(product: $product) {
        product {
          id
          title
          handle
          options {
            id
            name
            optionValues {
              id
              name
            }
          }
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const createRes = await shopifyGraphQL<{
    productCreate: {
      product?: { id: string; title: string; handle: string };
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(shopDomain, accessToken, createMutation, {
    product: {
      title: product.title,
      handle: product.handle,
      descriptionHtml: `<p>${escapeHtml(product.description)}</p>`,
      vendor: product.vendor,
      productType: product.productType,
      status: product.status,
      tags,
      productOptions: productOptions.length > 0 ? productOptions : undefined,
    },
  });

  if (createRes.data.productCreate.userErrors.length > 0 || !createRes.data.productCreate.product) {
    const errMsg = createRes.data.productCreate.userErrors.map((e) => e.message).join('; ') || 'Unknown productCreate error';
    throw new Error(errMsg);
  }

  const createdProduct = createRes.data.productCreate.product;
  let lastThrottle = createRes.throttleRemaining;
  const warnings: string[] = [];

  // 3. Create variants via productVariantsBulkCreate
  if (product.variants.length > 0) {
    const variantsInput = product.variants.map((v) => ({
      price: v.price,
      compareAtPrice: v.compareAtPrice || undefined,
      inventoryItem: {
        sku: v.sku,
        tracked: false,
      },
      optionValues: Object.entries(v.optionValues).map(([optionName, name]) => ({
        optionName,
        name,
      })),
    }));

    const bulkVariantsMutation = `
      mutation CreateProductVariants($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
        productVariantsBulkCreate(
          productId: $productId
          strategy: REMOVE_STANDALONE_VARIANT
          variants: $variants
        ) {
          productVariants {
            id
            sku
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    try {
      const varRes = await shopifyGraphQL<{
        productVariantsBulkCreate: {
          userErrors: Array<{ field?: string[]; message: string }>;
        };
      }>(shopDomain, accessToken, bulkVariantsMutation, {
        productId: createdProduct.id,
        variants: variantsInput,
      });
      lastThrottle = varRes.throttleRemaining ?? lastThrottle;
      if (varRes.data.productVariantsBulkCreate.userErrors.length > 0) {
        warnings.push(
          `Variants: ${varRes.data.productVariantsBulkCreate.userErrors.map((e) => e.message).join('; ')}`
        );
      }
    } catch (err) {
      warnings.push(`Variants skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 4. Attach product media from publicly reachable HTTPS mediaBaseUrl
  const cleanBase = mediaBaseUrl.replace(/\/+$/, '');
  const isPublicHttps = cleanBase.startsWith('https://') && !cleanBase.includes('localhost');

  if (isPublicHttps && product.imagePaths.length > 0) {
    const mediaInputs = product.imagePaths.map((p) => ({
      originalSource: p.startsWith('http') ? p : `${cleanBase}${p.startsWith('/') ? '' : '/'}${p}`,
      alt: product.title,
      mediaContentType: 'IMAGE',
    }));

    const mediaMutation = `
      mutation AttachProductMedia($product: ProductUpdateInput!, $media: [CreateMediaInput!]!) {
        productUpdate(product: $product, media: $media) {
          product {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    try {
      const mediaRes = await shopifyGraphQL<{
        productUpdate: {
          userErrors: Array<{ field?: string[]; message: string }>;
        };
      }>(shopDomain, accessToken, mediaMutation, {
        product: { id: createdProduct.id },
        media: mediaInputs,
      });
      lastThrottle = mediaRes.throttleRemaining ?? lastThrottle;
      if (mediaRes.data.productUpdate.userErrors.length > 0) {
        warnings.push(
          `Media note: ${mediaRes.data.productUpdate.userErrors.map((e) => e.message).join('; ')}`
        );
      }
    } catch (err) {
      warnings.push(`Media note: ${err instanceof Error ? err.message : String(err)}`);
    }
  } else if (product.imagePaths.length > 0) {
    warnings.push('Media skipped because a public HTTPS CDN/APP_URL is required by Shopify.');
  }

  return {
    status: 'imported',
    shopifyGid: createdProduct.id,
    shopifyNumericId: createdProduct.id.split('/').pop() || createdProduct.id,
    warningMessage: warnings.length > 0 ? warnings.join(' | ') : undefined,
    throttleRemaining: lastThrottle,
  };
}

export async function createOrGetShopifyCollection(params: {
  shopDomain: string;
  accessToken: string;
  collection: DemoCollection;
  mediaBaseUrl: string;
  batchId?: string;
}): Promise<{
  status: 'imported' | 'skipped_duplicate';
  shopifyGid: string;
  shopifyNumericId: string;
  throttleRemaining?: number;
}> {
  const { shopDomain, accessToken, collection, mediaBaseUrl, batchId } = params;

  const existing = await findExistingCollectionByHandle(shopDomain, accessToken, collection.slug);
  if (existing) {
    return {
      status: 'skipped_duplicate',
      shopifyGid: existing.id,
      shopifyNumericId: existing.id.split('/').pop() || existing.id,
    };
  }

  const cleanBase = mediaBaseUrl.replace(/\/+$/, '');
  const isPublicHttps = cleanBase.startsWith('https://') && !cleanBase.includes('localhost');
  const imageInput = isPublicHttps
    ? {
        src: `${cleanBase}${collection.imagePath}`,
        altText: collection.title,
      }
    : undefined;

  const mutation = `
    mutation CreateDemoCollection($input: CollectionInput!) {
      collectionCreate(input: $input) {
        collection {
          id
          title
          handle
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  const res = await shopifyGraphQL<{
    collectionCreate: {
      collection?: { id: string; title: string; handle: string };
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(shopDomain, accessToken, mutation, {
    input: {
      title: collection.title,
      handle: collection.slug,
      descriptionHtml: `<p>${escapeHtml(collection.description)}</p>`,
      image: imageInput,
      // App-owned marker, so SeedShop can later find (and safely delete) only its own collections.
      metafields: [
        { ...SEEDSHOP_COLLECTION_MARKER, type: 'boolean', value: 'true' },
        // Which import run created it, so that run can be removed on its own.
        ...(batchId ? [{ ...SEEDSHOP_COLLECTION_BATCH, type: 'single_line_text_field', value: batchId }] : []),
      ],
    },
  });

  if (res.data.collectionCreate.userErrors.length > 0 || !res.data.collectionCreate.collection) {
    throw new Error(
      res.data.collectionCreate.userErrors.map((e) => e.message).join('; ') ||
        'Unknown collectionCreate error'
    );
  }

  const col = res.data.collectionCreate.collection;
  return {
    status: 'imported',
    shopifyGid: col.id,
    shopifyNumericId: col.id.split('/').pop() || col.id,
    throttleRemaining: res.throttleRemaining,
  };
}

export async function addProductsToShopifyCollection(
  shopDomain: string,
  accessToken: string,
  collectionGid: string,
  productGids: string[]
): Promise<void> {
  if (productGids.length === 0) return;

  const mutation = `
    mutation AddProductsToCollection($id: ID!, $productIds: [ID!]!) {
      collectionAddProducts(id: $id, productIds: $productIds) {
        collection {
          id
        }
        userErrors {
          field
          message
        }
      }
    }
  `;

  // Batch up to 50 product IDs per call
  for (let i = 0; i < productGids.length; i += 50) {
    const chunk = productGids.slice(i, i + 50);
    await shopifyGraphQL(shopDomain, accessToken, mutation, {
      id: collectionGid,
      productIds: chunk,
    });
  }
}

export async function deleteShopifyProduct(
  shopDomain: string,
  accessToken: string,
  shopifyIdOrGid: string
): Promise<'deleted' | 'not_found'> {
  const gid = shopifyIdOrGid.startsWith('gid://')
    ? shopifyIdOrGid
    : `gid://shopify/Product/${shopifyIdOrGid}`;

  const mutation = `
    mutation DeleteDemoProduct($input: ProductDeleteInput!) {
      productDelete(input: $input) {
        deletedProductId
        userErrors {
          field
          message
        }
      }
    }
  `;

  const res = await shopifyGraphQL<{
    productDelete: {
      deletedProductId?: string;
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(shopDomain, accessToken, mutation, {
    input: { id: gid },
  });

  const errs = res.data.productDelete.userErrors;
  if (errs.length > 0) {
    const msg = errs.map((e) => e.message).join('; ');
    if (msg.toLowerCase().includes('does not exist') || msg.toLowerCase().includes('not found')) {
      return 'not_found';
    }
    throw new Error(msg);
  }
  return 'deleted';
}

export async function deleteShopifyCollection(
  shopDomain: string,
  accessToken: string,
  shopifyIdOrGid: string
): Promise<'deleted' | 'not_found'> {
  const gid = shopifyIdOrGid.startsWith('gid://')
    ? shopifyIdOrGid
    : `gid://shopify/Collection/${shopifyIdOrGid}`;

  const mutation = `
    mutation DeleteDemoCollection($input: CollectionDeleteInput!) {
      collectionDelete(input: $input) {
        deletedCollectionId
        userErrors {
          field
          message
        }
      }
    }
  `;

  const res = await shopifyGraphQL<{
    collectionDelete: {
      deletedCollectionId?: string;
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(shopDomain, accessToken, mutation, {
    input: { id: gid },
  });

  const errs = res.data.collectionDelete.userErrors;
  if (errs.length > 0) {
    const msg = errs.map((e) => e.message).join('; ');
    if (msg.toLowerCase().includes('does not exist') || msg.toLowerCase().includes('not found')) {
      return 'not_found';
    }
    throw new Error(msg);
  }
  return 'deleted';
}

// ---------------------------------------------------------
// Lifetime import stats and "buy a coffee" support
// ---------------------------------------------------------

/** Lifetime counters, kept in an app-owned metafield on the app installation. */
const SEEDSHOP_STATS = { namespace: '$app', key: 'stats' };
/** Name of the one-time charge a merchant approves to buy SeedShop a coffee. */
export const COFFEE_PURCHASE_NAME = 'Coffee for SeedShop';

export interface LifetimeStats {
  productsImported: number;
  collectionsImported: number;
}

interface InstallationState {
  installationId: string;
  stats: LifetimeStats;
  coffeesBought: number;
  partnerDevelopment: boolean;
}

function parseStats(value: string | undefined | null): LifetimeStats {
  try {
    const raw = value ? (JSON.parse(value) as Partial<LifetimeStats>) : {};
    const num = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
    return { productsImported: num(raw.productsImported), collectionsImported: num(raw.collectionsImported) };
  } catch {
    return { productsImported: 0, collectionsImported: 0 };
  }
}

async function getInstallationState(shopDomain: string, accessToken: string): Promise<InstallationState> {
  const query = `
    query SeedShopInstallation {
      shop { plan { partnerDevelopment } }
      currentAppInstallation {
        id
        stats: metafield(namespace: "${SEEDSHOP_STATS.namespace}", key: "${SEEDSHOP_STATS.key}") { value }
        oneTimePurchases(first: 100) { nodes { name status } }
      }
    }
  `;
  const { data } = await shopifyGraphQL<{
    shop: { plan?: { partnerDevelopment?: boolean } };
    currentAppInstallation: {
      id: string;
      stats: { value: string } | null;
      oneTimePurchases: { nodes: Array<{ name: string; status: string }> };
    };
  }>(shopDomain, accessToken, query);
  const install = data.currentAppInstallation;
  return {
    installationId: install.id,
    stats: parseStats(install.stats?.value),
    coffeesBought: install.oneTimePurchases.nodes.filter(
      (p) => p.name === COFFEE_PURCHASE_NAME && p.status === 'ACTIVE'
    ).length,
    partnerDevelopment: Boolean(data.shop.plan?.partnerDevelopment),
  };
}

async function saveStats(shopDomain: string, accessToken: string, installationId: string, stats: LifetimeStats) {
  const mutation = `
    mutation SaveSeedShopStats($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) { userErrors { field message } }
    }
  `;
  const { data } = await shopifyGraphQL<{
    metafieldsSet: { userErrors: Array<{ field?: string[]; message: string }> };
  }>(shopDomain, accessToken, mutation, {
    metafields: [
      {
        ownerId: installationId,
        namespace: SEEDSHOP_STATS.namespace,
        key: SEEDSHOP_STATS.key,
        type: 'json',
        value: JSON.stringify(stats),
      },
    ],
  });
  const errors = data.metafieldsSet.userErrors;
  if (errors.length) throw new Error(errors.map((e) => e.message).join('; '));
}

/** Adds newly created products/collections to the lifetime counters. */
export async function recordImportedCounts(
  shopDomain: string,
  accessToken: string,
  added: Partial<LifetimeStats>
): Promise<void> {
  const products = added.productsImported || 0;
  const collections = added.collectionsImported || 0;
  if (products <= 0 && collections <= 0) return;
  const state = await getInstallationState(shopDomain, accessToken);
  await saveStats(shopDomain, accessToken, state.installationId, {
    productsImported: state.stats.productsImported + products,
    collectionsImported: state.stats.collectionsImported + collections,
  });
}

async function countSeedShopProducts(shopDomain: string, accessToken: string): Promise<number> {
  const { data } = await shopifyGraphQL<{ productsCount: { count: number } | null }>(
    shopDomain,
    accessToken,
    `query CountSeedShopProducts($q: String!) { productsCount(query: $q) { count } }`,
    { q: `tag:'${SEEDSHOP_PRODUCT_TAG}'` }
  );
  return data.productsCount?.count ?? 0;
}

export interface SeedShopStats {
  products: { imported: number; removed: number; live: number };
  collections: { imported: number; removed: number; live: number };
  coffee: { bought: number; testMode: boolean };
}

/**
 * Lifetime imported (from the stats metafield), live now (read from the store) and
 * removed (the difference: cleanup in SeedShop and deletes in the Shopify admin alike).
 */
export async function getSeedShopStats(
  shopDomain: string,
  accessToken: string,
  catalogCollections: Array<{ id: string; slug: string; templateId?: string }>
): Promise<SeedShopStats> {
  const [state, liveProducts, liveCollections] = await Promise.all([
    getInstallationState(shopDomain, accessToken),
    countSeedShopProducts(shopDomain, accessToken),
    listSeedShopCollections(shopDomain, accessToken, catalogCollections).then((items) => items.length),
  ]);

  // Items imported before the counters existed are still in the store: never report
  // fewer imported than are live, and save the corrected baseline.
  const stats: LifetimeStats = {
    productsImported: Math.max(state.stats.productsImported, liveProducts),
    collectionsImported: Math.max(state.stats.collectionsImported, liveCollections),
  };
  if (
    stats.productsImported !== state.stats.productsImported ||
    stats.collectionsImported !== state.stats.collectionsImported
  ) {
    await saveStats(shopDomain, accessToken, state.installationId, stats).catch((err) =>
      console.error('Failed to save SeedShop stats baseline:', err)
    );
  }

  return {
    products: {
      imported: stats.productsImported,
      live: liveProducts,
      removed: stats.productsImported - liveProducts,
    },
    collections: {
      imported: stats.collectionsImported,
      live: liveCollections,
      removed: stats.collectionsImported - liveCollections,
    },
    coffee: {
      bought: state.coffeesBought,
      testMode: state.partnerDevelopment || process.env.SHOPIFY_BILLING_TEST === 'true',
    },
  };
}

/**
 * Creates the one-time "coffee" charge and returns the Shopify page where the merchant
 * approves it. Development stores can only take test charges, which cost nothing.
 */
export async function createCoffeePurchase(
  shopDomain: string,
  accessToken: string,
  amount: number,
  returnUrl: string
): Promise<string> {
  const state = await getInstallationState(shopDomain, accessToken);
  const test = state.partnerDevelopment || process.env.SHOPIFY_BILLING_TEST === 'true';
  const mutation = `
    mutation BuyCoffee($name: String!, $price: MoneyInput!, $returnUrl: URL!, $test: Boolean) {
      appPurchaseOneTimeCreate(name: $name, price: $price, returnUrl: $returnUrl, test: $test) {
        confirmationUrl
        userErrors { field message }
      }
    }
  `;
  const { data } = await shopifyGraphQL<{
    appPurchaseOneTimeCreate: {
      confirmationUrl: string | null;
      userErrors: Array<{ field?: string[]; message: string }>;
    };
  }>(shopDomain, accessToken, mutation, {
    name: COFFEE_PURCHASE_NAME,
    price: { amount: amount.toFixed(2), currencyCode: 'USD' },
    returnUrl,
    test,
  });
  const result = data.appPurchaseOneTimeCreate;
  if (result.userErrors.length || !result.confirmationUrl) {
    throw new Error(result.userErrors.map((e) => e.message).join('; ') || 'Shopify did not return a payment page.');
  }
  return result.confirmationUrl;
}
