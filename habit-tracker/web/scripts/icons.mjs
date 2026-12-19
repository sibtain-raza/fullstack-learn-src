// Renders public/icon.svg to the PNG icons phones want. Run once after changing the SVG:
//   node scripts/icons.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const pub = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const svg = readFileSync(join(pub, 'icon.svg'), 'utf8');

const browser = await chromium.launch();
for (const [name, size, full] of [['apple-touch-icon.png', 180, true], ['icon-192.png', 192, true], ['icon-512.png', 512, true]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // Full-bleed square (no rounded corners): phones apply their own mask.
  const body = full ? svg.replace(/rx="\d+"/, 'rx="0"') : svg;
  await page.setContent(`<style>html,body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${body}`);
  await page.screenshot({ path: join(pub, name), omitBackground: false });
  await page.close();
}
await browser.close();
console.log('icons written');
