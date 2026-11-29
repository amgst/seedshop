// Drop-in replacement for fetch() on /api/catalog/* routes.
//
// It asks the Express server first. If the server isn't there (for example on a
// static Vercel deploy, where /api/* returns 404 or the SPA HTML), it answers
// the same request from the static /catalog.json bundled into the build
// (written by `npm run export:static`). After the first failure it stays on
// the static copy for the rest of the session.
import {
  getCatalogSummaryFrom,
  getTemplateDetailFrom,
  queryCatalogProducts,
  type CatalogData,
} from '../shared/catalogQuery.ts';

let serverUnavailable = false;
let staticCatalog: Promise<CatalogData> | null = null;

function loadStaticCatalog(): Promise<CatalogData> {
  if (!staticCatalog) {
    staticCatalog = fetch('/catalog.json').then((res) => {
      if (!res.ok) throw new Error(`Static catalog unavailable (${res.status})`);
      return res.json() as Promise<CatalogData>;
    });
    staticCatalog.catch(() => {
      staticCatalog = null; // allow a retry on the next call
    });
  }
  return staticCatalog;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function answerLocally(url: string): Promise<Response> {
  const catalog = await loadStaticCatalog();
  const parsed = new URL(url, window.location.origin);
  const route = parsed.pathname.replace(/^\/api\/catalog/, '');
  const q = parsed.searchParams;

  if (route === '/summary') return jsonResponse(getCatalogSummaryFrom(catalog));
  if (route === '/collections') return jsonResponse({ items: catalog.collections });
  if (route === '/templates') return jsonResponse({ items: catalog.templates });
  if (route === '/products') {
    return jsonResponse(
      queryCatalogProducts(catalog, {
        search: q.get('search') || '',
        category: q.get('category') || 'All',
        productType: q.get('productType') || 'All',
        status: q.get('status') || 'All',
        idsOnly: q.get('idsOnly') === 'true',
        page: Number(q.get('page') || 1),
        limit: Number(q.get('limit') || 24),
      })
    );
  }

  const productMatch = /^\/products\/([^/]+)$/.exec(route);
  if (productMatch) {
    const id = decodeURIComponent(productMatch[1]);
    const product = catalog.products.find((p) => p.id === id);
    return product ? jsonResponse(product) : jsonResponse({ error: 'Demo product not found' }, 404);
  }

  const templateMatch = /^\/templates\/([^/]+)$/.exec(route);
  if (templateMatch) {
    const detail = getTemplateDetailFrom(catalog, decodeURIComponent(templateMatch[1]));
    return detail ? jsonResponse(detail) : jsonResponse({ error: 'Store template not found' }, 404);
  }

  return jsonResponse({ error: 'Unknown catalog route' }, 404);
}

export async function catalogFetch(url: string): Promise<Response> {
  if (!serverUnavailable) {
    try {
      const res = await fetch(url);
      const isJson = (res.headers.get('content-type') || '').includes('application/json');
      // A real API answer (including a JSON 404 for an unknown id) is authoritative.
      if (isJson) return res;
    } catch {
      // network error: fall through to the static copy
    }
    serverUnavailable = true;
  }
  return answerLocally(url);
}
