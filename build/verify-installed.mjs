// Verify the INSTALLED v0.1.1 app UI (Settings tabs, health pill, updater) via Playwright.
import { _electron as electron } from 'playwright';

const app = await electron.launch({ executablePath: String.raw`C:\Program Files\Jarvis\Jarvis.exe`, args: [] });
try {
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(3500);
  console.log('version (exe):', (await app.evaluate(() => process.execPath)));
  const text = await win.evaluate(() => document.body.innerText);
  console.log('health pill:', (text.match(/Ready|not running|Ollama|K3|Checking/i) || ['none'])[0]);
  console.log('orb colors trigger:', await win.locator('button[title="Orb colors"]').count());
  console.log('Voice/Chat tabs:', await win.getByRole('tab', { name: 'Voice' }).count(), await win.getByRole('tab', { name: 'Chat' }).count());
  await win.locator('button[title="Orb colors"]').click();
  await win.waitForTimeout(700);
  const modal = await win.evaluate(() => document.body.innerText);
  for (const t of ['Providers', 'Microphone', 'Orb', 'Updates']) console.log('  settings tab:', t, modal.includes(t));
  const mic = await win.evaluate(() => document.body.innerText.match(/Default|Microphone|No input devices/i)?.[0] ?? 'none');
  console.log('mic section:', mic);
  await win.locator('button', { hasText: 'Updates' }).first().click().catch(() => {});
  await win.waitForTimeout(1500);
  const upd = await win.evaluate(() => document.body.innerText);
  console.log('updates shows 0.1.1:', /0\.1\.1/.test(upd));
  console.log('up-to-date copy:', (upd.match(/up to date|up-to-date|latest version|you're on[^\n]*/i) || ['n/a'])[0].slice(0, 60));
} finally {
  await app.close();
}
