// Writes the static copy of the catalog into public/ so the app works on a
// static host (Vercel) without the Express server:
//   - public/catalog.json           read by src/lib/catalogApi.ts as a fallback
//   - public/media/images/*.jpg     the 20 base studio photos
//   - public/media/images/product/  every rendered product image
// Re-run after changing the catalog or the image renderer, then commit:
//   npm run export:static
import fs from 'node:fs';
import path from 'node:path';
import { CATALOG, PRODUCT_MEDIA_SPECS } from '../server/catalog.ts';
import { renderUniqueProductImage } from '../server/imageRenderer.ts';

const root = process.cwd();
const srcDir = path.join(root, 'src/assets/images');
const outDir = path.join(root, 'public/media/images');
const productDir = path.join(outDir, 'product');
fs.mkdirSync(productDir, { recursive: true });

fs.writeFileSync(path.join(root, 'public/catalog.json'), JSON.stringify(CATALOG));

// Base studio images (category tiles, collection/template covers).
let baseCount = 0;
for (const file of fs.readdirSync(srcDir)) {
  if (!/\.(jpe?g|png|webp)$/i.test(file)) continue;
  fs.copyFileSync(path.join(srcDir, file), path.join(outDir, file));
  baseCount++;
}

// Per-product renders: <id>-v2.jpg and <id>-alt-v2.jpg (matches catalog imagePaths).
let rendered = 0;
let missing = 0;
for (const [id, spec] of PRODUCT_MEDIA_SPECS) {
  for (const isAlt of [false, true]) {
    const buf = await renderUniqueProductImage(id, spec, isAlt);
    if (!buf) {
      missing++;
      console.warn(`No base image for ${id}${isAlt ? ' (alt)' : ''}`);
      continue;
    }
    fs.writeFileSync(path.join(productDir, `${id}${isAlt ? '-alt' : ''}-v2.jpg`), buf);
    rendered++;
  }
}

console.log(`Wrote public/catalog.json (${CATALOG.products.length} products). Copied ${baseCount} base images, rendered ${rendered} product images, ${missing} missing.`);
if (missing > 0) process.exit(1);
