// Kuro Code app.asar inspection: confirm electron/cli.js lives inside the archive.
// Node fs cannot stat inside .asar; Electron resolves it transparently at runtime.
import fs from 'node:fs';
const p = String.raw`C:\Program Files\K3 Labs\resources\app.asar`;
const fd = fs.openSync(p, 'r');
const lenBuf = Buffer.alloc(16);
fs.readSync(fd, lenBuf, 0, 16, 0);
const jsonLen = lenBuf.readUInt32LE(4);
const json = Buffer.alloc(jsonLen);
fs.readSync(fd, json, 0, jsonLen, 12);
fs.closeSync(fd);
const text = json.toString('utf8');
// pickle padding can precede AND follow the JSON; find the outermost object
const start = text.indexOf('{');
let depth = 0, inStr = false, esc = false, end = -1;
for (let i = start; i < text.length; i++) {
  const c = text[i];
  if (esc) { esc = false; continue; }
  if (c === '\\') { esc = true; continue; }
  if (c === '"') { inStr = !inStr; continue; }
  if (inStr) continue;
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
const header = JSON.parse(text.slice(start, end));
const electronFiles = header.files?.electron?.files ?? {};
console.log('electron/cli.js in asar:', Boolean(electronFiles['cli.js']), electronFiles['cli.js'] ? `size=${electronFiles['cli.js'].size}` : '');
console.log('package.json in asar:', Boolean(header.files['package.json']));
