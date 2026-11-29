# SeedShop — runs the full Express server (UI, /api/*, /media/images/*).
# Works on Render, Railway, Fly.io, Cloud Run, or any Docker host.

FROM node:22-slim AS build
WORKDIR /app

# Firebase web config is inlined into the browser bundle at build time.
ARG VITE_FIREBASE_API_KEY
ARG VITE_FIREBASE_AUTH_DOMAIN
ARG VITE_FIREBASE_PROJECT_ID
ARG VITE_FIREBASE_STORAGE_BUCKET
ARG VITE_FIREBASE_MESSAGING_SENDER_ID
ARG VITE_FIREBASE_APP_ID
ARG VITE_FIREBASE_MEASUREMENT_ID
ARG VITE_FIREBASE_FIRESTORE_DATABASE_ID
# Public Shopify client ID, written into index.html for App Bridge (embedded admin mode).
ARG SHOPIFY_API_KEY

COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server.js ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/assets/images ./src/assets/images

# Encrypted Shopify sessions are written here — mount a persistent volume at /app/.data
RUN mkdir -p .data && chown node:node .data
USER node

EXPOSE 3000
CMD ["node", "server.js"]
