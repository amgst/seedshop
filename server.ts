// Local development and Docker entry point.
//
// The API itself lives in server/app.ts (on Vercel it runs as the function in
// api/index.mjs). This file adds what only a long-running server needs: the
// Vite dev middleware or the static build, on-the-fly product image rendering
// as a fallback for images missing from public/, and listen().
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import app from './server/app.ts';
import { PRODUCT_MEDIA_SPECS } from './server/catalog.ts';
import { parseProductImageFilename, renderUniqueProductImage } from './server/imageRenderer.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  // Product renders are committed to public/media/images/product/ (npm run export:static).
  // This route only answers when a file is missing there.
  app.get('/media/images/product/:filename', async (req, res, next) => {
    const safeName = path.basename(req.params.filename);
    const parsed = parseProductImageFilename(safeName);
    if (!parsed) return next();
    if (fs.existsSync(path.resolve(process.cwd(), 'public/media/images/product', safeName))) return next();

    const spec = PRODUCT_MEDIA_SPECS.get(parsed.productId);
    if (!spec) return next();

    try {
      const buf = await renderUniqueProductImage(parsed.productId, spec, parsed.slot);
      if (!buf) return next();
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch (err) {
      console.error(`Failed rendering product image ${safeName}:`, err);
      return res.status(500).send('Failed rendering product image');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      throw new Error('dist/index.html not found. Run `npm run build` first.');
    }
    app.use(
      express.static(distDir, {
        extensions: ['html'],
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}media${path.sep}`)) {
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SeedShop server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SeedShop server:', err);
  process.exit(1);
});
