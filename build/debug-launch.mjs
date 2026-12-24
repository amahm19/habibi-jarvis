// Debug launch: capture renderer console + page content to see what failed.
import { _electron as electron } from 'playwright';
import path from 'node:path';

const exe = path.resolve('release/win-unpacked/Jarvis.exe');
const app = await electron.launch({ executablePath: exe, args: [], cwd: path.resolve("release/win-unpacked") });
try {
  const win = await app.firstWindow();
  win.on('console', (m) => console.log('[renderer]', m.type(), m.text().slice(0, 200)));
  await win.waitForLoadState('domcontentloaded');
  await win.waitForTimeout(5000);
  console.log('URL:', win.url());
  console.log('TITLE:', await win.title());
  console.log('BODY[:600]:', (await win.evaluate(() => document.body.innerText)).slice(0, 600));
  console.log('has jarvis bridge:', await win.evaluate(() => Boolean(window.jarvis)));
  // The single-instance lock may forward to an existing process; check which exe ran.
  const proc = await app.evaluate(() => process.execPath);
  console.log('process.execPath:', proc);
  console.log('app path:', await app.evaluate(() => (globalThis.process ? process.argv.join(' ') : '')));
} finally {
  await app.close();
}
