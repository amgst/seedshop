# SeedShop

Free Shopify demo product, collection, and store template importer powered by Express, React, Vite, Firebase/Firestore, and the Shopify Admin GraphQL API (`2025-01`).

## Features

- **620 Demo Products** across 6 categories (`Fashion`, `Electronics`, `Furniture`, `Beauty`, `Home Decor`, `Digital Print`) with unique per-product studio JPEG imagery.
- **6 Store Templates & 26 Collections** ready for bulk import with Shopify rate-limit handling and duplicate protection.
- **Real Shopify OAuth & Custom App Token** connection with encrypted server-side session storage.
- **Import History & Safe Cleanup** tracking imported Shopify resource IDs so only SeedShop-created products and collections are removed.

## Quick Start

1. Copy `.env.example` to `.env` and set your environment variables (`SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `APP_URL`, `SESSION_SECRET`, and the `VITE_FIREBASE_*` values).
2. Install dependencies: `npm install`
3. Start development server: `npm run dev`
4. Build & run production server: `npm run build && NODE_ENV=production npm start`

## Static catalog & images

The catalog and all of its images are also committed as plain files under `public/`:
`public/catalog.json`, the 20 base studio photos in `public/media/images/`, and the 1,240
product renders in `public/media/images/product/`. Vite copies them into `dist/`. When the
Express API isn't reachable (for example on a static Vercel deploy), the Dashboard, Product
Library and Store Templates pages answer from `catalog.json` instead
(`src/lib/catalogApi.ts`). Connecting a store and importing still need the server.

If you change the catalog or `server/imageRenderer.ts`, regenerate with
`npm run export:static` and commit the result.

## Deploying (Vercel)

SeedShop deploys to Vercel like the other Wbify apps: the Vite build is served as static
files, and the whole Express API (`server/app.ts`) runs as one serverless function
(`api/index.mjs`). `vercel.json` sets the build command, rewrites `/api/*` to the function,
and sends the `frame-ancestors` header the Shopify admin needs.

The function keeps nothing between requests:

- **Sessions** are sealed into the SeedShop session token itself (the access token is
  AES-256-GCM encrypted, the whole token HMAC-signed; see `server/tokenStore.ts`). No
  database or disk is needed.
- **Imports** run as short batches driven by the browser (`/api/shopify/import/plan`, then
  `collections-batch`, `products-batch` of up to 5, and `link`), so each request fits the
  60-second limit. Keep the tab open until an import finishes.
- **Images** are the committed files in `public/media/` (see above).

Vercel environment variables:

| Variable | Notes |
| --- | --- |
| `SHOPIFY_API_KEY` | App client ID. Also used at build time for App Bridge. |
| `SHOPIFY_API_SECRET` | App client secret. |
| `SESSION_SECRET` | Long random string. Changing it signs everyone out (embedded users reconnect automatically). |
| `APP_URL` | Optional, e.g. `https://seedshop.wbify.com`. Defaults to the request host. |
| `SHOPIFY_SCOPES` | Optional; defaults to the scopes in `shopify.app.toml`. |
| `VITE_FIREBASE_*` | Build-time Firebase web config. |

App URLs, scopes, the OAuth redirect and webhooks are defined in `shopify.app.toml`; push
them with `shopify app deploy`.

`npm run dev` runs the same API locally through `server.ts` (with Vite middleware). The
`Dockerfile` still works if you ever want a long-running host instead.
