// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only
// @ts-check

// Fork-only: renders the icon sets the app lock lets the user pick from (see
// app/AppLock.main.ts) into images/applock-icons/<id>/. Like the tray icons,
// the output is committed; re-run this after changing a design:
//
//   node scripts/generate-applock-icons.mjs
//
// The ids here must match ts/windows/applock/icons.std.ts.

import { createCanvas, loadImage } from '@napi-rs/canvas';
import { join } from 'node:path';
import { mkdir, rm, writeFile } from 'node:fs/promises';

const outDir = join(import.meta.dirname, '..', 'images', 'applock-icons');

const WHITE = '#ffffff';

/**
 * Designs are drawn on a 64x64 grid, in white on a tile of the given colors.
 * `glyph` receives the tile's bottom color for details cut into white shapes.
 *
 * @typedef {Readonly<{
 *   id: string;
 *   top: string;
 *   bottom: string;
 *   glyph: (color: string) => string;
 * }>} Design
 */

/** @type {ReadonlyArray<Design>} */
const DESIGNS = [
  {
    id: 'bars',
    top: '#2fa36b',
    bottom: '#1b7f50',
    glyph: () => `
      <rect x="15" y="34" width="9" height="16" rx="2" fill="${WHITE}"/>
      <rect x="27.5" y="25" width="9" height="25" rx="2" fill="${WHITE}"/>
      <rect x="40" y="15" width="9" height="35" rx="2" fill="${WHITE}"/>`,
  },
  {
    id: 'trend',
    top: '#3b82f6',
    bottom: '#1d4ed8',
    glyph: () => `
      <g fill="none" stroke="${WHITE}" stroke-width="5.5"
         stroke-linecap="round" stroke-linejoin="round">
        <polyline points="13,46 25,33 34,40 50,20"/>
        <polyline points="39,19 51,19 51,31"/>
      </g>`,
  },
  {
    id: 'donut',
    top: '#8b5cf6',
    bottom: '#6d28d9',
    glyph: () => `
      <g fill="none" stroke="${WHITE}" stroke-width="10">
        <circle cx="32" cy="32" r="14" opacity="0.45"/>
        <circle cx="32" cy="32" r="14" stroke-dasharray="34 88"
                transform="rotate(-90 32 32)"/>
      </g>`,
  },
  {
    id: 'coin',
    top: '#f0a429',
    bottom: '#c97a06',
    glyph: () => `
      <g fill="none" stroke="${WHITE}" stroke-linecap="round">
        <circle cx="32" cy="32" r="19" stroke-width="4.5"/>
        <path d="M39,24.5 A9.5,9.5 0 1 0 39,39.5" stroke-width="4.5"/>
        <path d="M23,29.5 H34 M23,34.5 H33" stroke-width="3.5"/>
      </g>`,
  },
  {
    id: 'wallet',
    top: '#14a394',
    bottom: '#0b7268',
    glyph: color => `
      <path d="M17,21 L39,13.5 a3,3 0 0 1 4,2.8 V21 Z"
            fill="${WHITE}" opacity="0.6"/>
      <rect x="11" y="20" width="42" height="30" rx="6" fill="${WHITE}"/>
      <rect x="37" y="29" width="19" height="12" rx="6" fill="${color}"/>
      <circle cx="44" cy="35" r="2.6" fill="${WHITE}"/>`,
  },
  {
    id: 'calculator',
    top: '#64748b',
    bottom: '#3f4c5f',
    glyph: color => `
      <rect x="17" y="11" width="30" height="42" rx="5" fill="${WHITE}"/>
      <rect x="21.5" y="15.5" width="21" height="9" rx="2" fill="${color}"/>
      <g fill="${color}">
        <rect x="21.5" y="29" width="5.5" height="5.5" rx="1.4"/>
        <rect x="29.25" y="29" width="5.5" height="5.5" rx="1.4"/>
        <rect x="37" y="29" width="5.5" height="5.5" rx="1.4"/>
        <rect x="21.5" y="36.5" width="5.5" height="5.5" rx="1.4"/>
        <rect x="29.25" y="36.5" width="5.5" height="5.5" rx="1.4"/>
        <rect x="37" y="36.5" width="5.5" height="13" rx="1.4"/>
        <rect x="21.5" y="44" width="13.25" height="5.5" rx="1.4"/>
      </g>`,
  },
  {
    id: 'bank',
    top: '#31509f',
    bottom: '#1d3272',
    glyph: () => `
      <g fill="${WHITE}">
        <path d="M32,11 L53,23 V26 H11 V23 Z"/>
        <rect x="15" y="29" width="6" height="15" rx="1"/>
        <rect x="29" y="29" width="6" height="15" rx="1"/>
        <rect x="43" y="29" width="6" height="15" rx="1"/>
        <rect x="11" y="47" width="42" height="6" rx="1.5"/>
      </g>`,
  },
  {
    id: 'card',
    top: '#6366f1',
    bottom: '#4338ca',
    glyph: color => `
      <rect x="9" y="17" width="46" height="30" rx="5.5" fill="${WHITE}"/>
      <rect x="9" y="24" width="46" height="6.5" fill="${color}"/>
      <rect x="15" y="36.5" width="12" height="5" rx="1.5" fill="${color}"
            opacity="0.75"/>`,
  },
  {
    id: 'sheet',
    top: '#0ea5c4',
    bottom: '#0b7791',
    glyph: color => `
      <rect x="13" y="11" width="38" height="42" rx="4.5" fill="${WHITE}"/>
      <path d="M13,22 H51 V15.5 a4.5,4.5 0 0 0 -4.5,-4.5 H17.5
               a4.5,4.5 0 0 0 -4.5,4.5 Z" fill="${color}" opacity="0.35"/>
      <g fill="none" stroke="${color}" stroke-width="2.6">
        <path d="M13,22 H51 M13,32 H51 M13,42 H51 M26,22 V53"/>
      </g>`,
  },
  {
    id: 'safe',
    top: '#3a4354',
    bottom: '#1c222d',
    glyph: () => `
      <g fill="none" stroke="${WHITE}" stroke-width="4.5"
         stroke-linecap="round">
        <rect x="12" y="11" width="40" height="38" rx="6"/>
        <circle cx="32" cy="30" r="8.5"/>
        <path d="M32,30 L37,25" stroke-width="3.5"/>
      </g>
      <g fill="${WHITE}">
        <rect x="16" y="49" width="7" height="5" rx="1.5"/>
        <rect x="41" y="49" width="7" height="5" rx="1.5"/>
      </g>`,
  },
  {
    id: 'receipt',
    top: '#e2466d',
    bottom: '#b3204a',
    glyph: color => `
      <path d="M17,14 a3,3 0 0 1 3,-3 H44 a3,3 0 0 1 3,3 V54 L42,50.5 L37,54
               L32,50.5 L27,54 L22,50.5 L17,54 Z" fill="${WHITE}"/>
      <g fill="none" stroke="${color}" stroke-width="3.2"
         stroke-linecap="round">
        <path d="M23.5,21 H40.5 M23.5,28.5 H40.5 M23.5,36 H33"/>
      </g>`,
  },
  {
    id: 'briefcase',
    top: '#b0672a',
    bottom: '#824414',
    glyph: color => `
      <path d="M24,22 V17.5 a3.5,3.5 0 0 1 3.5,-3.5 H36.5
               a3.5,3.5 0 0 1 3.5,3.5 V22"
            fill="none" stroke="${WHITE}" stroke-width="4.5"/>
      <rect x="9" y="21" width="46" height="30" rx="5.5" fill="${WHITE}"/>
      <rect x="9" y="33" width="46" height="3.2" fill="${color}"/>
      <rect x="28.5" y="30.5" width="7" height="8.5" rx="1.8"
            fill="${color}"/>`,
  },
];

const APP_ICO_SIZES = [16, 24, 32, 48, 64, 256];
const APP_PREVIEW_SIZE = 256;
const TRAY_SIZES = [16, 32, 48];

/**
 * @param {Design} design
 * @param {Readonly<{
 *   size: number;
 *   inset: number;
 *   alert?: boolean;
 * }>} options
 * @returns {string}
 */
function toSvg(design, { size, inset, alert = false }) {
  const tile = 64 - 2 * inset;
  const badge = alert
    ? `<circle cx="50" cy="14" r="11" fill="#e5383b" stroke="${WHITE}"
               stroke-width="3.5"/>`
    : '';
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"
         viewBox="0 0 64 64">
      <defs>
        <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${design.top}"/>
          <stop offset="1" stop-color="${design.bottom}"/>
        </linearGradient>
      </defs>
      <rect x="${inset}" y="${inset}" width="${tile}" height="${tile}"
            rx="${tile * 0.23}" fill="url(#tile)"/>
      ${design.glyph(design.bottom)}
      ${badge}
    </svg>`;
}

/**
 * @param {string} svg
 * @param {number} size
 */
async function render(svg, size) {
  const image = await loadImage(Buffer.from(svg));
  const canvas = createCanvas(size, size);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, size, size);
  return {
    png: canvas.toBuffer('image/png'),
    rgba: context.getImageData(0, 0, size, size).data,
  };
}

/**
 * A 32-bit BMP icon image: BITMAPINFOHEADER, bottom-up BGRA rows, then an
 * (all zero) 1-bit AND mask with rows padded to 32 bits.
 *
 * @param {Uint8ClampedArray} rgba
 * @param {number} size
 * @returns {Buffer}
 */
function toIcoBitmap(rgba, size) {
  const maskRowBytes = Math.ceil(size / 32) * 4;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const source = (size - 1 - y) * size * 4;
    for (let x = 0; x < size; x += 1) {
      const from = source + x * 4;
      const to = (y * size + x) * 4;
      pixels[to] = rgba[from + 2] ?? 0;
      pixels[to + 1] = rgba[from + 1] ?? 0;
      pixels[to + 2] = rgba[from] ?? 0;
      pixels[to + 3] = rgba[from + 3] ?? 0;
    }
  }

  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  // Height counts the color rows and the mask rows
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(pixels.length + maskRowBytes * size, 20);

  return Buffer.concat([header, pixels, Buffer.alloc(maskRowBytes * size)]);
}

/**
 * @param {ReadonlyArray<Readonly<{ size: number; data: Buffer }>>} images
 * @returns {Buffer}
 */
function toIco(images) {
  const directory = Buffer.alloc(6 + 16 * images.length);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);

  let offset = directory.length;
  images.forEach(({ size, data }, index) => {
    const entry = 6 + 16 * index;
    // 0 stands for 256
    directory.writeUInt8(size === 256 ? 0 : size, entry);
    directory.writeUInt8(size === 256 ? 0 : size, entry + 1);
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(data.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });

  return Buffer.concat([directory, ...images.map(({ data }) => data)]);
}

await rm(outDir, { recursive: true, force: true });

for (const design of DESIGNS) {
  const dir = join(outDir, design.id);
  // oxlint-disable-next-line no-await-in-loop
  await mkdir(dir, { recursive: true });

  // The app icon keeps a small margin, like other Windows app icons.
  const icoImages = [];
  for (const size of APP_ICO_SIZES) {
    // oxlint-disable-next-line no-await-in-loop
    const { png, rgba } = await render(toSvg(design, { size, inset: 2 }), size);
    icoImages.push({
      size,
      // Windows expects PNG only for the 256px image
      data: size === 256 ? png : toIcoBitmap(rgba, size),
    });
    if (size === APP_PREVIEW_SIZE) {
      // oxlint-disable-next-line no-await-in-loop
      await writeFile(join(dir, `app-${size}.png`), png);
    }
  }
  // oxlint-disable-next-line no-await-in-loop
  await writeFile(join(dir, 'app.ico'), toIco(icoImages));

  // Tray icons are tiny, so the tile fills the whole image there.
  for (const size of TRAY_SIZES) {
    for (const alert of [false, true]) {
      // oxlint-disable-next-line no-await-in-loop
      const { png } = await render(
        toSvg(design, { size, inset: 0, alert }),
        size
      );
      // oxlint-disable-next-line no-await-in-loop
      await writeFile(
        join(dir, `tray-${size}${alert ? '-alert' : ''}.png`),
        png
      );
    }
  }

  console.log(`generate-applock-icons: ${design.id}`);
}
