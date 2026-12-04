// Embedded-app support: when SeedShop is opened inside the Shopify admin, App
// Bridge gives the frontend a short-lived session token (a JWT signed with the
// app's API secret). The server verifies it and exchanges it for an offline
// Admin API access token ("token exchange"), so the store is connected without
// the popup OAuth or a pasted token.
// Docs: https://shopify.dev/docs/apps/build/authentication-authorization/session-tokens
//       https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/token-exchange
import crypto from 'node:crypto';
import { isValidShopDomain, normalizeShopDomain } from './shopify.ts';

const CLOCK_SKEW_SECONDS = 10;

function base64UrlDecode(input: string): Buffer {
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

/** Returns the shop domain if `token` is a valid App Bridge session token for this app. */
export function verifyShopifyIdToken(token: string): { shopDomain: string } | null {
  const apiKey = process.env.SHOPIFY_API_KEY || '';
  const apiSecret = process.env.SHOPIFY_API_SECRET || '';
  if (!apiKey || !apiSecret) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  try {
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as { alg?: string };
    if (header.alg !== 'HS256') return null;

    const expected = crypto.createHmac('sha256', apiSecret).update(`${headerB64}.${payloadB64}`).digest();
    const actual = base64UrlDecode(signatureB64);
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
      aud?: string | string[];
      dest?: string;
      exp?: number;
      nbf?: number;
    };
    const now = Math.floor(Date.now() / 1000);
    const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!audiences.includes(apiKey)) return null;
    if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) return null;
    if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SECONDS > now) return null;

    const shopDomain = normalizeShopDomain(String(payload.dest || ''));
    if (!isValidShopDomain(shopDomain)) return null;
    return { shopDomain };
  } catch {
    return null;
  }
}

/**
 * An expiring offline Admin API token. Shopify no longer accepts non-expiring
 * offline tokens, so every grant asks for `expiring=1`: the access token lives
 * about an hour and the refresh token (which rotates on each use) about 90 days.
 * Docs: https://shopify.dev/docs/apps/build/authentication-authorization/access-tokens/offline-access-tokens
 */
export interface OfflineToken {
  accessToken: string;
  scope: string;
  /** Epoch ms when the access token expires. */
  expiresAt?: number;
  refreshToken?: string;
}

async function requestAccessToken(
  shopDomain: string,
  params: Record<string, string>,
  label: string
): Promise<OfflineToken> {
  const res = await fetch(`https://${shopDomain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: process.env.SHOPIFY_API_KEY || '',
      client_secret: process.env.SHOPIFY_API_SECRET || '',
      ...params,
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Shopify ${label} failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as {
    access_token?: string;
    scope?: string;
    expires_in?: number;
    refresh_token?: string;
  };
  if (!json.access_token) throw new Error(`Shopify ${label} returned no access token.`);
  // Every grant asks for an expiring token. A token without an expiry and refresh token
  // is a deprecated non-expiring one that Shopify blocks, so never put it in a session.
  if (typeof json.expires_in !== 'number' || !json.refresh_token) {
    throw new Error(`Shopify ${label} returned a non-expiring offline token, which Shopify no longer accepts.`);
  }
  return {
    accessToken: json.access_token,
    scope: json.scope || '',
    expiresAt: typeof json.expires_in === 'number' ? Date.now() + json.expires_in * 1000 : undefined,
    refreshToken: json.refresh_token || undefined,
  };
}

/** Exchanges a verified App Bridge session token for an expiring offline access token. */
export function exchangeIdTokenForOfflineToken(shopDomain: string, idToken: string): Promise<OfflineToken> {
  return requestAccessToken(
    shopDomain,
    {
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      subject_token: idToken,
      subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
      requested_token_type: 'urn:shopify:params:oauth:token-type:offline-access-token',
      expiring: '1',
    },
    'token exchange'
  );
}

/** Exchanges an OAuth authorization code for an expiring offline access token. */
export function exchangeAuthCodeForOfflineToken(shopDomain: string, code: string): Promise<OfflineToken> {
  return requestAccessToken(shopDomain, { code, expiring: '1' }, 'OAuth code exchange');
}

/** Trades a refresh token for a new access token and a new (rotated) refresh token. */
export function refreshOfflineToken(shopDomain: string, refreshToken: string): Promise<OfflineToken> {
  return requestAccessToken(
    shopDomain,
    { grant_type: 'refresh_token', refresh_token: refreshToken },
    'token refresh'
  );
}
