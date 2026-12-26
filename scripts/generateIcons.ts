import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const logo = readFileSync('frontend/public/favicon.svg', 'utf8');
const icons = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  { file: 'icon-maskable.png', size: 512, scale: 0.74 },
];

const browser = await chromium.launch();
for (const { file, size, scale } of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const width = size * scale;
  await page.setContent(
    `<style>body{margin:0;height:100vh;display:grid;place-items:center;background:${scale < 1 ? '#0B1728' : 'transparent'}}svg{width:${width}px;height:${width}px}</style>${logo}`,
  );
  await page.screenshot({ path: `frontend/public/${file}`, omitBackground: true });
}
await browser.close();
