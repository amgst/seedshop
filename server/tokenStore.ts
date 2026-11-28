import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ShopifyStoreConnection } from '../src/shared/types.ts';

interface StoredShopRecord {
  shopDomain: string;
  shopName: string;
  planName?: string;
  currencyCode?: string;
  scopes: string;
  connectionMethod: 'oauth' | 'custom_app_token';
  encryptedToken: string;
  iv: string;
  authTag: string;
  connectedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VAULT_FILE = path.join(DATA_DIR, 'shopify_sessions.enc.json');

// Derive a 32-byte key from SESSION_SECRET / SHOPIFY_API_SECRET or ephemeral runtime secret
const RUNTIME_FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET || process.env.SHOPIFY_API_SECRET;
  if (!secret || secret.trim().length === 0) {
    return RUNTIME_FALLBACK_KEY;
  }
  return crypto.createHash('sha256').update(secret).digest();
}

function getSigningSecret(): string {
  return process.env.SESSION_SECRET || process.env.SHOPIFY_API_SECRET || RUNTIME_FALLBACK_KEY.toString('hex');
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

function readVault(): Record<string, StoredShopRecord> {
  try {
    if (!fs.existsSync(VAULT_FILE)) {
      return {};
    }
    const raw = fs.readFileSync(VAULT_FILE, 'utf8');
    return JSON.parse(raw) as Record<string, StoredShopRecord>;
  } catch {
    return {};
  }
}

function writeVault(vault: Record<string, StoredShopRecord>): void {
  ensureDataDir();
  fs.writeFileSync(VAULT_FILE, JSON.stringify(vault, null, 2), { mode: 0o600 });
}

function encryptToken(plainToken: string): { encryptedToken: string; iv: string; authTag: string } {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainToken, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    encryptedToken: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

function decryptToken(record: StoredShopRecord): string | null {
  try {
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(record.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(record.authTag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(record.encryptedToken, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

// In-memory store also mirrors vault so runtime keys work cleanly even across restart when secret is unset
const memoryStore = new Map<string, { meta: ShopifyStoreConnection; token: string }>();

export function saveShopSession(
  meta: ShopifyStoreConnection,
  accessToken: string
): void {
  memoryStore.set(meta.shopDomain, { meta, token: accessToken });

  const vault = readVault();
  const encrypted = encryptToken(accessToken);
  vault[meta.shopDomain] = {
    shopDomain: meta.shopDomain,
    shopName: meta.shopName,
    planName: meta.planName,
    currencyCode: meta.currencyCode,
    scopes: meta.scopes,
    connectionMethod: meta.connectionMethod,
    encryptedToken: encrypted.encryptedToken,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    connectedAt: meta.connectedAt,
  };
  writeVault(vault);
}

export function getShopCredentials(
  shopDomain: string
): { meta: ShopifyStoreConnection; accessToken: string } | null {
  const cached = memoryStore.get(shopDomain);
  if (cached) {
    return { meta: cached.meta, accessToken: cached.token };
  }

  const vault = readVault();
  const record = vault[shopDomain];
  if (!record) return null;

  const token = decryptToken(record);
  if (!token) return null;

  const meta: ShopifyStoreConnection = {
    shopDomain: record.shopDomain,
    shopName: record.shopName,
    planName: record.planName,
    currencyCode: record.currencyCode,
    scopes: record.scopes,
    connectionMethod: record.connectionMethod,
    connectedAt: record.connectedAt,
  };
  memoryStore.set(shopDomain, { meta, token });
  return { meta, accessToken: token };
}

export function deleteShopSession(shopDomain: string): void {
  memoryStore.delete(shopDomain);
  const vault = readVault();
  if (vault[shopDomain]) {
    delete vault[shopDomain];
    writeVault(vault);
  }
}

export function signSessionToken(shopDomain: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      shopDomain,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): { shopDomain: string } | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      shopDomain?: string;
      exp?: number;
    };
    if (!parsed.shopDomain || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { shopDomain: parsed.shopDomain };
  } catch {
    return null;
  }
}

export function signOAuthState(shopDomain: string): string {
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload = Buffer.from(
    JSON.stringify({ shopDomain, nonce, exp: Date.now() + 10 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string): { shopDomain: string } | null {
  if (!state || !state.includes('.')) return null;
  const [payload, sig] = state.split('.');
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      shopDomain?: string;
      exp?: number;
    };
    if (!parsed.shopDomain || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { shopDomain: parsed.shopDomain };
  } catch {
    return null;
  }
}
