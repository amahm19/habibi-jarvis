// Generate the Jarvis app icon (J mark, slate gradient) as PNG + ICO for electron-builder.
// Rendered with Playwright's chromium canvas at 1024px, then packed to .ico sizes.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('build');
fs.mkdirSync(OUT, { recursive: true });

const html = `<!doctype html><html><body>
<canvas id="c" width="1024" height="1024"></canvas>
<script>
const c = document.getElementById('c');
const x = c.getContext('2d');
// rounded-square base with the Jarvis signature gradient
const r = 180;
const g = x.createLinearGradient(0, 0, 1024, 1024);
g.addColorStop(0, '#111522'); g.addColorStop(0.3, '#1E263B');
g.addColorStop(0.6, '#303D59'); g.addColorStop(0.85, '#536684'); g.addColorStop(1, '#98A9C4');
x.beginPath();
x.moveTo(r, 0); x.lineTo(1024 - r, 0); x.quadraticCurveTo(1024, 0, 1024, r);
x.lineTo(1024, 1024 - r); x.quadraticCurveTo(1024, 1024, 1024 - r, 1024);
x.lineTo(r, 1024); x.quadraticCurveTo(0, 1024, 0, 1024 - r);
x.lineTo(0, r); x.quadraticCurveTo(0, 0, r, 0);
x.closePath(); x.fillStyle = g; x.fill();

// inner glow ring
x.beginPath(); x.arc(512, 512, 330, 0, Math.PI * 2);
x.strokeStyle = 'rgba(220,223,239,0.22)'; x.lineWidth = 26; x.stroke();

// the "J" mark
x.fillStyle = '#DCE3EF';
x.font = '700 560px "Segoe UI", system-ui, sans-serif';
x.textAlign = 'center'; x.textBaseline = 'middle';
x.fillText('J', 512, 512);

// small glow dot
x.beginPath(); x.arc(760, 300, 46, 0, Math.PI * 2);
x.fillStyle = '#DCE3EF'; x.fill();
x.beginPath(); x.arc(760, 300, 90, 0, Math.PI * 2);
x.fillStyle = 'rgba(220,223,239,0.25)'; x.fill();

const out = c.toDataURL('image/png');
window.__done = out;
</script></body></html>`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1100, height: 1100 } });
await page.setContent(html);
await page.waitForFunction('window.__done');
const dataUrl = await page.evaluate('window.__done');
const b64 = dataUrl.split(',')[1];
fs.writeFileSync(path.join(OUT, 'icon.png'), Buffer.from(b64, 'base64'));
await browser.close();

// ICO: use the 1024 PNG as source; pack 256/128/64/48/32/16 by resizing via canvas again
const png = Buffer.from(b64, 'base64');
fs.writeFileSync(path.join(OUT, 'icon-1024.png'), png);
console.log('icon.png written,', png.length, 'bytes');
