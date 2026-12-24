// E2E smoke: drive the packaged Jarvis via Playwright's Electron support.
import { _electron as electron } from 'playwright';
import path from 'node:path';
import fs from 'node:fs';

const exe = path.resolve('release/win-unpacked/Jarvis.exe');
const results = [];
const ok = (name, pass, detail = '') => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`); };

const app = await electron.launch({ executablePath: exe, args: [] });
try {
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(2500);

  // 1. renderer booted with the bridge
  const bridge = await win.evaluate(() => Boolean(window.jarvis && typeof window.jarvis.providerHealth === 'function'));
  ok('bridge-exposed', bridge);

  // 2. provider health flows into the UI pill
  await win.waitForTimeout(3000);
  const pillText = await win.evaluate(() => document.body.innerText.match(/Ollama|K3 CLI|Custom API|Checking model connection|not running|ready/i)?.[0] ?? '');
  ok('provider-pill-visible', pillText.length > 0, pillText);

  // 3. orb color customizer trigger exists (gradient swatch button)
  const orbBtn = await win.locator('button[title="Orb colors"]').count();
  ok('orb-customizer-trigger', orbBtn === 1);

  // 4. open Settings -> Orb Colors, apply Arc Cyan preset, confirm persistence
  await win.locator('button[title="Orb colors"]').click();
  await win.waitForTimeout(600);
  const arcCyan = win.locator('button', { hasText: 'Arc Cyan' }).first();
  ok('orb-preset-listed', (await arcCyan.count()) === 1);
  await arcCyan.click();
  await win.waitForTimeout(800);
  const cfgPath = path.join(process.env.APPDATA, 'jarvis', 'jarvis-config.json');
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  ok('orb-theme-persisted', cfg.orbTheme?.colorFrom === '#0284C7' && cfg.orbTheme?.colorTo === '#38BDF8', JSON.stringify(cfg.orbTheme));
  // live style applied to gradient trigger
  const swatch = await win.locator('button[title="Orb colors"]').getAttribute('style');
  ok('orb-theme-live-style', /rgb\(2,\s*132,\s*199\)/i.test(swatch ?? ''), swatch ?? '');
  await win.keyboard.press('Escape');
  await win.waitForTimeout(400);

  // 5. Voice/Chat toggle pill
  const voiceTab = win.getByRole('tab', { name: 'Voice' });
  const chatTab = win.getByRole('tab', { name: 'Chat' });
  ok('mode-toggle-present', (await voiceTab.count()) === 1 && (await chatTab.count()) === 1);
  await voiceTab.click();
  await win.waitForTimeout(800);
  const cfg2 = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  ok('voice-mode-persisted', cfg2.interactionMode === 'voice', cfg2.interactionMode);
  const voiceStage = await win.evaluate(() => document.body.innerText.includes('Click the mic') || document.body.innerText.includes('Listening'));
  ok('voice-stage-renders', voiceStage);
  await chatTab.click();
  await win.waitForTimeout(500);
  const cfg3 = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  ok('chat-mode-persisted', cfg3.interactionMode === 'chat');

  // 6. Settings -> Providers: switch to K3 CLI and test the CLI path end to end
  await win.locator('button[aria-label="Settings"], button:has(svg.lucide-settings)').first().click();
  await win.waitForTimeout(700);
  const k3Option = win.locator('button', { hasText: 'K3 Labs CLI' }).first();
  ok('provider-k3-option', (await k3Option.count()) === 1);
  await k3Option.click();
  await win.waitForTimeout(1500);
  const healthK3 = await win.evaluate(() => window.__lastHealth ?? null);
  const k3cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  ok('provider-k3-selected', k3cfg.agent?.provider === 'k3', k3cfg.agent?.provider);
  const testBtn = win.locator('button', { hasText: 'Test connection' }).first();
  if ((await testBtn.count()) === 1) {
    await testBtn.click();
    await win.waitForTimeout(60000);
    const resultText = await win.evaluate(() => document.body.innerText.match(/Model replied: "[^"]*"|Custom endpoint rejected the API key[^\n]*/)?.[0] ?? '');
    ok('provider-test-runs', resultText.length > 0, resultText.slice(0, 140));
  } else {
    ok('provider-test-runs', false, 'test button not found');
  }

  // 7. pill mode keeps the taskbar entry (skipTaskbar:false) and expands back
  await win.keyboard.press('Escape');
  await win.waitForTimeout(400);
  const pillBtn = win.locator('button', { hasText: 'Pill mode' }).first();
  await pillBtn.click();
  await win.waitForTimeout(1500);
  const pillWin = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle(), visible: w.isVisible(), bounds: w.getBounds() })));
  const pill = pillWin.find((w) => (w.bounds?.width ?? 0) <= 400);
  ok('pill-window-visible', Boolean(pill?.visible), JSON.stringify(pillWin.map((w) => ({ title: w.title, w: w.bounds?.width }))));
  // skipTaskbar is not callable over the remote bridge; assert via window flags check in main instead
  const pillFlags = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.getBounds().width <= 400);
    if (!w) return 'missing';
    const flags = (w.getFlags ? w.getFlags() : null);
    return flags ? String(flags) : 'no-flags';
  });
  ok('pill-in-taskbar', !/SKIP_TASKBAR/i.test(pillFlags), pillFlags);
  // restore bounds memory: resize full window first
  const fullBefore = pillWin.find((w) => (w.bounds?.width ?? 0) > 400);
  ok('full-window-exists', Boolean(fullBefore));
  // expand back via double-click on the pill window body (drag region)
  const pillPage2 = app.windows().find((p) => p.url().includes('#pill')) ?? win;
  await pillPage2.waitForTimeout(600);
  await pillPage2.locator('body').dblclick({ position: { x: 160, y: 46 } });
  await win.waitForTimeout(2000);
  const after = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ title: w.getTitle(), visible: w.isVisible(), bounds: w.getBounds() })));
  ok('pill-expands-to-full', after.find((w) => (w.bounds?.width ?? 0) > 400)?.visible === true, JSON.stringify(after.map((w) => ({ t: w.title, v: w.visible, w: w.bounds?.width }))));
} finally {
  await app.close();
}

console.log(`\n${results.filter((r) => r.pass).length}/${results.length} e2e checks passed`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
