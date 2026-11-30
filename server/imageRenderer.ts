import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

export interface FocalBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ProductMediaSpec {
  primaryFile: string;
  secondaryFile: string;
  primaryFocus: FocalBox;
  secondaryFocus: FocalBox;
  allowFlip: boolean;
  index: number;
}

const TARGET_WIDTH = 800;
const TARGET_HEIGHT = 600;
const MAX_CACHE_ENTRIES = 450;

const renderedCache = new Map<string, Buffer>();
const sourceMetaCache = new Map<
  string,
  { filePath: string; width: number; height: number }
>();

const STUDIO_BACKDROPS = [
  '#F5F2EC', // Warm Linen
  '#E3E9EC', // Cool Slate Mist
  '#E6ECE7', // Soft Sage
  '#EFE4DE', // Warm Blush Clay
  '#EAE6F0', // Soft Mist
  '#22252A', // Editorial Charcoal
  '#ECE7DF', // Travertine Sand
  '#DDE5EE', // Pale Sky
];

function resolveAssetPath(filename: string): string | null {
  const safeName = path.basename(filename);
  const devPath = path.resolve(process.cwd(), 'src/assets/images', safeName);
  if (fs.existsSync(devPath)) return devPath;
  const distPath = path.resolve(process.cwd(), 'dist/src/assets/images', safeName);
  if (fs.existsSync(distPath)) return distPath;
  return null;
}

async function getSourceInfo(
  filename: string
): Promise<{ filePath: string; width: number; height: number } | null> {
  const existing = sourceMetaCache.get(filename);
  if (existing) return existing;

  const filePath = resolveAssetPath(filename);
  if (!filePath) return null;

  const meta = await sharp(filePath).metadata();
  const width = meta.width || 1200;
  const height = meta.height || 900;
  const info = { filePath, width, height };
  sourceMetaCache.set(filename, info);
  return info;
}

function setCachedBuffer(key: string, buf: Buffer): void {
  if (renderedCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = renderedCache.keys().next().value;
    if (oldestKey !== undefined) {
      renderedCache.delete(oldestKey);
    }
  }
  renderedCache.set(key, buf);
}

async function extractCroppedTile(params: {
  srcInfo: { filePath: string; width: number; height: number };
  focus: FocalBox;
  width: number;
  height: number;
  zoomScale: number;
  panX: number;
  panY: number;
  flip: boolean;
  brightness: number;
  saturation: number;
  hue: number;
}): Promise<Buffer> {
  const {
    srcInfo,
    focus,
    width,
    height,
    zoomScale,
    panX,
    panY,
    flip,
    brightness,
    saturation,
    hue,
  } = params;

  const baseLeft = Math.max(0, Math.floor(focus.x * srcInfo.width));
  const baseTop = Math.max(0, Math.floor(focus.y * srcInfo.height));
  const baseW = Math.max(
    140,
    Math.min(srcInfo.width - baseLeft, Math.floor(focus.w * srcInfo.width))
  );
  const baseH = Math.max(
    110,
    Math.min(srcInfo.height - baseTop, Math.floor(focus.h * srcInfo.height))
  );

  const cropW = Math.max(120, Math.floor(baseW * zoomScale));
  const cropH = Math.max(100, Math.floor(baseH * zoomScale));
  const maxDx = Math.max(0, baseW - cropW);
  const maxDy = Math.max(0, baseH - cropH);
  const cropLeft = Math.min(
    srcInfo.width - cropW,
    Math.max(0, baseLeft + Math.floor(maxDx * panX))
  );
  const cropTop = Math.min(
    srcInfo.height - cropH,
    Math.max(0, baseTop + Math.floor(maxDy * panY))
  );

  let pipeline = sharp(srcInfo.filePath).extract({
    left: cropLeft,
    top: cropTop,
    width: cropW,
    height: cropH,
  });

  if (flip) {
    pipeline = pipeline.flop();
  }

  return pipeline
    .modulate({ brightness, saturation, hue })
    .resize(width, height, { fit: 'cover', position: 'centre' })
    .toBuffer();
}

function makeRoundedMaskSvg(width: number, height: number, rx: number): Buffer {
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${width}" height="${height}" rx="${rx}" ry="${rx}" fill="#ffffff"/></svg>`
  );
}

/** Number of rendered gallery images per catalog product. */
export const PRODUCT_IMAGE_SLOTS = 5;

/**
 * Per-slot render plan. Slots 0 and 1 are the original main/alt renders and stay
 * byte-identical to earlier exports; slots 2-4 add extra gallery views.
 *  - slot 2: tight full-bleed macro detail of the primary photo
 *  - slot 3: secondary photo as hero, in a layout not used by slots 0-1
 *  - slot 4: primary photo, mirrored pan, in another unused layout
 */
const SLOT_KEYS = ['main', 'alt', 'detail', 'secondary', 'gallery'] as const;

function slotHash(productId: string, index: number, slot: number): Buffer {
  return crypto
    .createHash('sha256')
    .update(`${productId}:${index}:${SLOT_KEYS[slot]}:v2`)
    .digest();
}

function baseLayoutIndex(spec: ProductMediaSpec, hash: Buffer, isAlt: boolean): number {
  return (spec.index + (isAlt ? 2 : 0) + (hash[7] % 3)) % 6;
}

/** Filename suffix for a slot: '', '-alt', '-3', '-4', '-5' (then '-v2.jpg'). */
export function productImageFilename(productId: string, slot: number): string {
  const suffix = slot === 0 ? '' : slot === 1 ? '-alt' : `-${slot + 1}`;
  return `${productId}${suffix}-v2.jpg`;
}

/** Inverse of productImageFilename; returns null when the name is not a product render. */
export function parseProductImageFilename(name: string): { productId: string; slot: number } | null {
  const match = /^([a-z0-9-]+?)(?:-(alt|[2-9]))?(?:-v\d+)?\.jpg$/i.exec(name);
  if (!match) return null;
  const tag = match[2];
  const slot = !tag ? 0 : tag.toLowerCase() === 'alt' ? 1 : Number(tag) - 1;
  if (slot < 0 || slot >= PRODUCT_IMAGE_SLOTS) return null;
  return { productId: match[1], slot };
}

export async function renderUniqueProductImage(
  productId: string,
  spec: ProductMediaSpec,
  slot: number
): Promise<Buffer | null> {
  if (!Number.isInteger(slot) || slot < 0 || slot >= PRODUCT_IMAGE_SLOTS) return null;
  const slotKey = SLOT_KEYS[slot];
  const cacheKey = `${productId}:${slotKey}:v2`;
  const cached = renderedCache.get(cacheKey);
  if (cached) {
    renderedCache.delete(cacheKey);
    renderedCache.set(cacheKey, cached);
    return cached;
  }

  // Slots 1 and 3 lead with the secondary photo; the others lead with the primary.
  const swapSources = slot === 1 || slot === 3;
  const isAlt = slot === 1;
  const primaryFile = swapSources ? spec.secondaryFile : spec.primaryFile;
  const primaryFocus = swapSources ? spec.secondaryFocus : spec.primaryFocus;
  const secondaryFile = swapSources ? spec.primaryFile : spec.secondaryFile;
  const secondaryFocus = swapSources ? spec.primaryFocus : spec.secondaryFocus;

  const primaryInfo = await getSourceInfo(primaryFile);
  if (!primaryInfo) return null;
  const secondaryInfo = (await getSourceInfo(secondaryFile)) || primaryInfo;

  const hash = slotHash(productId, spec.index, slot);

  const rZoom = hash[0] / 255;
  let rPanX = hash[1] / 255;
  const rPanY = hash[2] / 255;
  const rBright = hash[3] / 255;
  const rSat = hash[4] / 255;
  const rHue = hash[5] / 255;
  const rFlip = hash[6];

  let layoutIndex: number;
  if (slot <= 1) {
    layoutIndex = baseLayoutIndex(spec, hash, isAlt);
  } else if (slot === 2) {
    // Macro detail: full-bleed and zoomed in further than any other slot.
    layoutIndex = 0;
  } else {
    // Pick a layout the main/alt renders did not use, so every gallery image looks different.
    const used = new Set([
      baseLayoutIndex(spec, slotHash(productId, spec.index, 0), false),
      baseLayoutIndex(spec, slotHash(productId, spec.index, 1), true),
      0, // slot 2 is always full-bleed
    ]);
    const free = [1, 2, 3, 4, 5].filter((l) => !used.has(l));
    const pick = free.length > 0 ? free : [1, 2, 3, 4, 5];
    // Both slots seed from slot 3's hash byte so their offsets (0 and 1) never collide.
    const seed = slotHash(productId, spec.index, 3)[7];
    layoutIndex = pick[(seed + (slot - 3)) % pick.length];
    if (slot === 4) rPanX = 1 - rPanX;
  }
  const backdropColor = STUDIO_BACKDROPS[(spec.index + hash[8] + (slot > 1 ? slot : 0)) % STUDIO_BACKDROPS.length];
  const isDarkBackdrop = backdropColor === '#22252A';

  const doFlip = spec.allowFlip && (rFlip % 2 === 1) !== isAlt;
  const brightness = 0.91 + rBright * 0.17; // 0.91 .. 1.08
  const isEditorialMono = layoutIndex === 5 && hash[9] % 2 === 0;
  const saturation = isEditorialMono ? 0.18 : 0.78 + rSat * 0.44; // distinct colorway vibrancy
  const hue = Math.round((rHue - 0.5) * 34); // -17 .. +17 deg

  let outBuf: Buffer;

  if (layoutIndex === 0) {
    // Full-bleed edge-to-edge tight studio crop
    const heroBuf = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: TARGET_WIDTH,
      height: TARGET_HEIGHT,
      zoomScale: slot === 2 ? 0.34 + rZoom * 0.14 : 0.58 + rZoom * 0.30,
      panX: rPanX,
      panY: rPanY,
      flip: doFlip,
      brightness,
      saturation,
      hue,
    });
    outBuf = await sharp(heroBuf).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  } else if (layoutIndex === 1) {
    // Studio pedestal rounded card floating on colored studio backdrop
    const cardW = 704;
    const cardH = 512;
    const rawCard = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: cardW,
      height: cardH,
      zoomScale: 0.64 + rZoom * 0.30,
      panX: rPanX,
      panY: rPanY,
      flip: doFlip,
      brightness,
      saturation,
      hue,
    });
    const roundedCard = await sharp(rawCard)
      .composite([{ input: makeRoundedMaskSvg(cardW, cardH, 18), blend: 'dest-in' }])
      .png()
      .toBuffer();

    const shadowSvg = Buffer.from(
      `<svg width="${TARGET_WIDTH}" height="${TARGET_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="${TARGET_WIDTH}" height="${TARGET_HEIGHT}" fill="${backdropColor}"/>
        <rect x="48" y="48" width="${cardW}" height="${cardH}" rx="18" fill="#000000" fill-opacity="${isDarkBackdrop ? '0.35' : '0.09'}"/>
      </svg>`
    );

    outBuf = await sharp(shadowSvg)
      .composite([{ input: roundedCard, left: 48, top: 44 }])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } else if (layoutIndex === 2) {
    // Split Editorial Diptych: Left wide hero + Right macro detail crop
    const leftW = 486;
    const rightW = 258;
    const panelH = 552;
    const leftBuf = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: leftW,
      height: panelH,
      zoomScale: 0.72 + rZoom * 0.24,
      panX: rPanX,
      panY: rPanY,
      flip: doFlip,
      brightness,
      saturation,
      hue,
    });
    const rightBuf = await extractCroppedTile({
      srcInfo: secondaryInfo,
      focus: secondaryFocus,
      width: rightW,
      height: panelH,
      zoomScale: 0.52 + rZoom * 0.22,
      panX: 1 - rPanX,
      panY: 1 - rPanY,
      flip: false,
      brightness: brightness * 0.98,
      saturation,
      hue: -hue,
    });

    const leftRounded = await sharp(leftBuf)
      .composite([{ input: makeRoundedMaskSvg(leftW, panelH, 14), blend: 'dest-in' }])
      .png()
      .toBuffer();
    const rightRounded = await sharp(rightBuf)
      .composite([{ input: makeRoundedMaskSvg(rightW, panelH, 14), blend: 'dest-in' }])
      .png()
      .toBuffer();

    outBuf = await sharp({
      create: {
        width: TARGET_WIDTH,
        height: TARGET_HEIGHT,
        channels: 3,
        background: backdropColor,
      },
    })
      .composite([
        { input: leftRounded, left: 22, top: 24 },
        { input: rightRounded, left: 22 + leftW + 12, top: 24 },
      ])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } else if (layoutIndex === 3) {
    // Hero full background with framed picture-in-picture secondary detail inset
    const heroBuf = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: TARGET_WIDTH,
      height: TARGET_HEIGHT,
      zoomScale: 0.68 + rZoom * 0.26,
      panX: rPanX,
      panY: rPanY,
      flip: doFlip,
      brightness,
      saturation,
      hue,
    });
    const insetW = 224;
    const insetH = 168;
    const insetRaw = await extractCroppedTile({
      srcInfo: secondaryInfo,
      focus: secondaryFocus,
      width: insetW,
      height: insetH,
      zoomScale: 0.52 + rZoom * 0.20,
      panX: 1 - rPanX,
      panY: rPanY,
      flip: false,
      brightness,
      saturation: Math.min(1.25, saturation * 1.06),
      hue,
    });
    const insetFramed = await sharp(insetRaw)
      .extend({
        top: 8,
        bottom: 8,
        left: 8,
        right: 8,
        background: '#FFFFFF',
      })
      .toBuffer();

    const insetLeft = hash[10] % 2 === 0 ? TARGET_WIDTH - (insetW + 16) - 24 : 24;
    const insetTop = TARGET_HEIGHT - (insetH + 16) - 24;

    outBuf = await sharp(heroBuf)
      .composite([{ input: insetFramed, left: insetLeft, top: insetTop }])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } else if (layoutIndex === 4) {
    // Minimalist top hero + dual detail strip below (pack/multi-angle view)
    const topW = 752;
    const topH = 382;
    const botW = 370;
    const botH = 162;

    const topBuf = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: topW,
      height: topH,
      zoomScale: 0.70 + rZoom * 0.24,
      panX: rPanX,
      panY: rPanY,
      flip: doFlip,
      brightness,
      saturation,
      hue,
    });
    const botLeftBuf = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: botW,
      height: botH,
      zoomScale: 0.48 + rZoom * 0.16,
      panX: 0.15,
      panY: 0.85,
      flip: false,
      brightness: brightness * 1.02,
      saturation,
      hue,
    });
    const botRightBuf = await extractCroppedTile({
      srcInfo: secondaryInfo,
      focus: secondaryFocus,
      width: botW,
      height: botH,
      zoomScale: 0.56 + rZoom * 0.20,
      panX: 0.85,
      panY: 0.2,
      flip: false,
      brightness,
      saturation,
      hue: -hue,
    });

    const topRounded = await sharp(topBuf)
      .composite([{ input: makeRoundedMaskSvg(topW, topH, 12), blend: 'dest-in' }])
      .png()
      .toBuffer();
    const botLRounded = await sharp(botLeftBuf)
      .composite([{ input: makeRoundedMaskSvg(botW, botH, 10), blend: 'dest-in' }])
      .png()
      .toBuffer();
    const botRRounded = await sharp(botRightBuf)
      .composite([{ input: makeRoundedMaskSvg(botW, botH, 10), blend: 'dest-in' }])
      .png()
      .toBuffer();

    outBuf = await sharp({
      create: {
        width: TARGET_WIDTH,
        height: TARGET_HEIGHT,
        channels: 3,
        background: backdropColor,
      },
    })
      .composite([
        { input: topRounded, left: 24, top: 22 },
        { input: botLRounded, left: 24, top: 22 + topH + 12 },
        { input: botRRounded, left: 24 + botW + 12, top: 22 + topH + 12 },
      ])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } else {
    // Editorial Gallery Frame (clean asymmetric gallery border + tight focal crop)
    const innerW = 680;
    const innerH = 500;
    const innerBuf = await extractCroppedTile({
      srcInfo: primaryInfo,
      focus: primaryFocus,
      width: innerW,
      height: innerH,
      zoomScale: 0.56 + rZoom * 0.30,
      panX: 1 - rPanX,
      panY: rPanY,
      flip: doFlip,
      brightness,
      saturation,
      hue,
    });
    outBuf = await sharp({
      create: {
        width: TARGET_WIDTH,
        height: TARGET_HEIGHT,
        channels: 3,
        background: isDarkBackdrop ? '#1C1F23' : '#FAF8F5',
      },
    })
      .composite([
        {
          input: innerBuf,
          left: Math.round((TARGET_WIDTH - innerW) / 2),
          top: Math.round((TARGET_HEIGHT - innerH) / 2),
        },
      ])
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  }

  setCachedBuffer(cacheKey, outBuf);
  return outBuf;
}
