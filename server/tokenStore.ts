// Stateless Shopify sessions.
//
// SeedShop runs as a serverless function (Vercel), so nothing written to local
// disk or memory survives between requests. Instead, the SeedShop session token
// itself carries the store details and the Admin API access token, encrypted
// with AES-256-GCM and signed with HMAC-SHA256. The browser only ever holds the
// sealed token; the server decrypts it on each request.
//
// Both keys come from SESSION_SECRET (or SHOPIFY_API_SECRET if that is unset),
// so every function instance can read tokens issued by any other.
import crypto from 'node:crypto';
import type { ShopifyStoreConnection } from '../src/shared/types.ts';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

function getSecret(): string {
  const secret = process.env.SESSION_SECRET || process.env.SHOPIFY_API_SECRET;
  if (!secret || !secret.trim()) {
    throw new Error('SESSION_SECRET (or SHOPIFY_API_SECRET) must be set to issue Shopify sessions.');
  }
  return secret;
}

function deriveKey(purpose: string): Buffer {
  return crypto.createHash('sha256').update(`${getSecret()}:${purpose}`).digest();
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', deriveKey('sign')).update(payload).digest('base64url');
}

function signedEncode(data: object): string {
  const payload = Buffer.from(JSON.stringify(data)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function signedDecode<T>(token: string): T | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  let expected: string;
  try {
    expected = sign(payload);
  } catch {
    return null;
  }
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expected);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey('encrypt'), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString('base64url')).join('.');
}

function decrypt(sealed: string): string | null {
  try {
    const [iv, tag, data] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey('encrypt'), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export interface ShopSession {
  shopDomain: string;
  meta: ShopifyStoreConnection;
  accessToken: string;
  /** Epoch ms when the access token expires (expiring offline tokens only). */
  accessTokenExpiresAt?: number;
  refreshToken?: string;
}

/** Optional expiry details carried with an expiring offline access token. */
export interface AccessTokenRefresh {
  expiresAt?: number;
  refreshToken?: string;
}

interface SessionPayload {
  v: 2;
  meta: ShopifyStoreConnection;
  token: string; // encrypted access token
  exp: number;
  atExp?: number; // access token expiry (epoch ms)
  rt?: string; // encrypted refresh token
}

/** Seals the store details and access token into a session token for the browser. */
export function signSessionToken(
  meta: ShopifyStoreConnection,
  accessToken: string,
  refresh: AccessTokenRefresh = {}
): string {
  const payload: SessionPayload = {
    v: 2,
    meta,
    token: encrypt(accessToken),
    exp: Date.now() + SESSION_TTL_MS,
    ...(refresh.expiresAt ? { atExp: refresh.expiresAt } : {}),
    ...(refresh.refreshToken ? { rt: encrypt(refresh.refreshToken) } : {}),
  };
  return signedEncode(payload);
}

/** Opens a session token. Returns null if it is forged, expired, or from an older format. */
export function verifySessionToken(token: string): ShopSession | null {
  const parsed = signedDecode<Partial<SessionPayload>>(token);
  if (!parsed || parsed.v !== 2 || !parsed.meta?.shopDomain || !parsed.token) return null;
  if (!parsed.exp || Date.now() > parsed.exp) return null;
  // Sessions sealed before the switch to expiring offline tokens carry a non-expiring
  // OAuth token, which Shopify now blocks. Drop them so the store reconnects.
  if (parsed.meta.connectionMethod === 'oauth' && (!parsed.rt || !parsed.atExp)) return null;
  const accessToken = decrypt(parsed.token);
  if (!accessToken) return null;
  const refreshToken = parsed.rt ? decrypt(parsed.rt) || undefined : undefined;
  if (parsed.meta.connectionMethod === 'oauth' && !refreshToken) return null;
  return {
    shopDomain: parsed.meta.shopDomain,
    meta: parsed.meta,
    accessToken,
    accessTokenExpiresAt: parsed.atExp,
    refreshToken,
  };
}

export function signOAuthState(shopDomain: string): string {
  return signedEncode({
    shopDomain,
    nonce: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + OAUTH_STATE_TTL_MS,
  });
}

export function verifyOAuthState(state: string): { shopDomain: string } | null {
  const parsed = signedDecode<{ shopDomain?: string; exp?: number }>(state);
  if (!parsed?.shopDomain || !parsed.exp || Date.now() > parsed.exp) return null;
  return { shopDomain: parsed.shopDomain };
}
