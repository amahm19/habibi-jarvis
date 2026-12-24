// Diagnose pill mode: which window is visible, isSkipTaskbar, and whether dblclick expands.
import { _electron as electron } from 'playwright';
import path from 'node:path';

const exe = path.resolve('release/win-unpacked/Jarvis.exe');
const app = await electron.launch({ executablePath: exe, args: [] });
try {
  const win = await app.firstWindow();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(3000);

  const snap = (label) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({
    id: w.id, title: w.getTitle(), visible: w.isVisible(), skip: typeof w.isSkipTaskbar === 'function' ? w.isSkipTaskbar() : 'no-fn', bounds: w.getBounds(),
  }))).then((r) => { console.log(label, JSON.stringify(r)); });

  await snap('before:');
  await win.evaluate(() => window.jarvis.toggleMode().then((m) => console.log('toggle ->', m)));
  await win.waitForTimeout(2000);
  await snap('after toggleMode:');

  // click the expand button on the pill
  const pages = app.windows();
  console.log('pages:', pages.length, pages.map((p) => p.url()));
  const pillPage = pages.find((p) => p !== win) ?? win;
  await pillPage.waitForTimeout(800);
  const btn = pillPage.locator('button:has(svg.lucide-maximize-2)');
  console.log('expand buttons:', await btn.count());
  if (await btn.count()) { await btn.first().click(); await win.waitForTimeout(2000); await snap('after expand click:'); }
} finally {
  await app.close();
}
