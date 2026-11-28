# SeedShop

Free Shopify demo product, collection, and store template importer powered by Express, React, Vite, Firebase/Firestore, and the Shopify Admin GraphQL API (`2025-01`).

## Features

- **620 Demo Products** across 6 categories (`Fashion`, `Electronics`, `Furniture`, `Beauty`, `Home Decor`, `Digital Print`) with unique per-product studio JPEG imagery.
- **6 Store Templates & 26 Collections** ready for bulk import with Shopify rate-limit handling and duplicate protection.
- **Real Shopify OAuth & Custom App Token** connection with encrypted server-side session storage.
- **Import History & Safe Cleanup** tracking imported Shopify resource IDs so only SeedShop-created products and collections are removed.

## Quick Start

1. Copy `.env.example` to `.env` and set your environment variables (`SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `APP_URL`, `SESSION_SECRET`).
2. Install dependencies: `npm install`
3. Start development server: `npm run dev`
4. Build & run production server: `npm run build && NODE_ENV=production npm start`
