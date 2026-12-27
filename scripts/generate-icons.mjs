// Draws the app icon: a K made of a route, from an open stop to a square one.
// Run with `node scripts/generate-icons.mjs`; needs Playwright's Chromium.
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const INK = "#16181d";
const YELLOW = "#ffc727";

/** `radius` rounds the tile. Phones that crop icons themselves get a full square. */
const svg = (radius) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="${radius}" fill="${YELLOW}"/>
  <g fill="none" stroke="${INK}" stroke-width="46" stroke-linecap="round" stroke-linejoin="round">
    <path d="M172 134v244"/>
    <path d="M330 150 195 256l135 106"/>
  </g>
  <circle cx="334" cy="147" r="31" fill="${YELLOW}" stroke="${INK}" stroke-width="24"/>
  <rect x="291" y="322" width="86" height="86" rx="18" fill="${INK}"/>
</svg>
`;

const FILES = [
  ["public/icon-192.png", 192, 112],
  ["public/icon-512.png", 512, 112],
  ["public/icon-maskable-512.png", 512, 0],
  ["src/app/apple-icon.png", 180, 0],
];

writeFileSync("src/app/icon.svg", svg(112));
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [path, size, radius] of FILES) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${svg(radius)}`);
  await page.screenshot({ path, omitBackground: true });
  console.log(`wrote ${path}`);
}

// An .ico file is a small header in front of a PNG.
await page.setViewportSize({ width: 48, height: 48 });
await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw}</style>${svg(112)}`);
const png = await page.screenshot({ omitBackground: true });
const header = Buffer.alloc(22);
header.writeUInt16LE(1, 2); // icon
header.writeUInt16LE(1, 4); // one image
header.writeUInt8(48, 6);
header.writeUInt8(48, 7);
header.writeUInt16LE(1, 10); // color planes
header.writeUInt16LE(32, 12); // bits per pixel
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(header.length, 18);
writeFileSync("src/app/favicon.ico", Buffer.concat([header, png]));
await browser.close();
