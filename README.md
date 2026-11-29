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

## Deploying

SeedShop needs a **long-running Node server** — `server.js` serves the UI, the Shopify
OAuth/import API (`/api/*`, with background import jobs), and renders the 620 unique
product images on the fly (`/media/images/product/<id>-v2.jpg`) from the 20 studio photos
in `src/assets/images/`. Static/serverless hosts such as plain Vercel only serve the Vite
build, so the catalog API and the Shopify import flow break there (the committed images
in `public/` still load).

Use any Docker host (Render, Railway, Fly.io, Google Cloud Run) with the included `Dockerfile`:

- **Build-time variables:** all `VITE_FIREBASE_*` values, plus `SHOPIFY_API_KEY` (the public
  client ID; it's written into `index.html` so Shopify App Bridge loads when SeedShop is opened
  inside the Shopify admin, and the store connects automatically). Vite bakes them into the browser
  bundle, so they must be available as Docker build args (Render and Railway pass service env
  vars to the build automatically; on Fly use `--build-arg`).
- **Runtime variables:** `APP_URL` (your public `https://` URL — used for OAuth callbacks and
  the image URLs Shopify downloads), `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_SCOPES`,
  and `SESSION_SECRET` (a long random string — required so sessions survive restarts).
- **Persistent volume:** mount one at `/app/.data` to keep connected-store sessions across
  redeploys. Without it, merchants just reconnect after each deploy.
- Run a single instance: import job progress is held in memory.
- In your Shopify Partner app, set the redirect URL to `<APP_URL>/api/shopify/auth/callback`.
