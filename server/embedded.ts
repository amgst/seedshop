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

/** Exchanges a verified session token for an offline Admin API access token. */
export async function exchangeIdTokenForOfflineToken(
  shopDomain: string,
  idToken: string
): Promise<{ accessToken: string; scope: string }> {
  const res = await fetch(`https://${shopDomain}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: process.env.SHOPIFY_API_KEY,
      client_secret: process.env.SHOPIFY_API_SECRET,
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      subject_token: idToken,
      subject_token_type: 'urn:ietf:params:oauth:token-type:id_token',
      requested_token_type: 'urn:shopify:params:oauth:token-type:offline-access-token',
    }),
  });
  if (!res.ok) {
    throw new Error(`Shopify token exchange failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as { access_token?: string; scope?: string };
  if (!json.access_token) throw new Error('Shopify token exchange returned no access token.');
  return { accessToken: json.access_token, scope: json.scope || '' };
}
