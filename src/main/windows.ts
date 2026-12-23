// Windows native bridge: telemetry, focused window, UI Automation tree, screenshots,
// mouse/keyboard synthesis via PowerShell + .NET (System.Windows.Forms / UIAutomation).
import { spawn, execFile } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const isWin = process.platform === 'win32';

export const ps = (script: string, timeoutMs = 15000): Promise<{ stdout: string; stderr: string; code: number }> =>
  new Promise((resolve) => {
    if (!isWin) return resolve({ stdout: '', stderr: 'not windows', code: 1 });
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ stdout, stderr, code: code ?? 1 }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ stdout, stderr: String(e), code: 1 }); });
  });

let cachedCpuModel = '';
export const telemetry = () => {
  if (!isWin) {
    const total = os.totalmem(), free = os.freemem();
    return Promise.resolve({ cpu: 0, ram: ((total - free) / total) * 100, ramTotal: total, ramUsed: total - free, uptime: os.uptime(), cpuModel: cachedCpuModel || os.cpus()[0]?.model || 'unknown', hostname: os.hostname() });
  }
  return ps(`
$c = Get-CimInstance Win32_Processor | Select-Object -First 1
$cpu = [math]::Round(($c.LoadPercentage), 1)
$os = Get-CimInstance Win32_OperatingSystem
$total = $os.TotalVisibleMemorySize * 1024
$free = $os.FreePhysicalMemory * 1024
$used = $total - $free
$ram = [math]::Round(($used / $total) * 100, 1)
$model = $c.Name
$up = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalSeconds, 0)
"$cpu|$ram|$total|$used|$up|$model|$env:COMPUTERNAME"
`).then(({ stdout }) => {
    const [cpu, ram, total, used, up, model, host] = stdout.trim().split('|');
    return { cpu: +cpu || 0, ram: +ram || 0, ramTotal: +total || 0, ramUsed: +used || 0, uptime: +up || 0, cpuModel: model || '', hostname: host || '' };
  });
};

export const focusedWindow = () =>
  ps(`
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FW {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder t, int c);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
"@
$h = [FW]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 512
[void][FW]::GetWindowText($h, $sb, 512)
$pid2 = 0
[void][FW]::GetWindowThreadProcessId($h, [ref]$pid2)
$p = Get-Process -Id $pid2 -ErrorAction SilentlyContinue
$app = if ($p) { $p.ProcessName } else { '' }
Write-Output ("$($sb.ToString())|$($app)")
`).then(({ stdout }) => {
    const [title, app] = stdout.trim().split('|');
    return { title: title || '', app: app || '' };
  });

// UI Automation element tree for the foreground window
export const listUiElements = () =>
  ps(`
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$root = [System.Windows.Automation.AutomationElement]::RootElement
$fg = $root.FindFirst([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$i = 0
foreach ($e in $all) {
  if ($i -ge 400) { break }
  try {
    $n = $e.Current.Name; $t = $e.Current.ControlType.ProgrammaticName -replace 'ControlType.',''
    $r = $e.Current.BoundingRectangle; $en = $e.Current.IsEnabled
    if ($n) { "$($e.Current.NativeWindowHandle)|$t|$($r.X),$($r.Y),$($r.Width),$($r.Height)|$en|$n" }
    $i++
  } catch {}
}
`, 20000).then(({ stdout }) =>
    stdout.trim().split('\n').filter(Boolean).filter((line) => line.split('|').length >= 5).map((line) => {
      const parts = line.split('|');
      const [handle, type, rect, enabled] = parts;
      const name = parts.slice(4).join('|');
      const [x, y, w, h] = (rect || '0,0,0,0').split(',').map(Number);
      return { handle: +handle || 0, type: type || 'unknown', rect: { x: x || 0, y: y || 0, w: w || 0, h: h || 0 }, enabled: enabled === 'True', name: name || '' };
    }),
  );

// Mouse / keyboard via user32 SendInput through PowerShell
const INPUT_SCRIPT = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class Input {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, uint dx, uint dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
}
"@
`;
export const mouseMove = (x: number, y: number) => ps(`${INPUT_SCRIPT}[Input]::SetCursorPos(${Math.round(x)},${Math.round(y)})`);
export const mouseClick = (button: 'left' | 'right', double = false, x?: number, y?: number) => {
  const move = x != null && y != null ? `[Input]::SetCursorPos(${Math.round(x)},${Math.round(y)});` : '';
  const down = button === 'left' ? 0x02 : 0x08;
  const up = button === 'left' ? 0x04 : 0x10;
  const clicks = double ? 2 : 1;
  let script = `${INPUT_SCRIPT}${move}`;
  for (let i = 0; i < clicks; i++) script += `[Input]::mouse_event(${down},0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 40; [Input]::mouse_event(${up},0,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 60;`;
  return ps(script);
};
export const mouseDrag = (fromX: number, fromY: number, toX: number, toY: number) => ps(`${INPUT_SCRIPT}
[Input]::SetCursorPos(${Math.round(fromX)},${Math.round(fromY)})
[Input]::mouse_event(0x02,0,0,0,[UIntPtr]::Zero)
Start-Sleep -Milliseconds 120
$steps = 25
for ($i = 1; $i -le $steps; $i++) {
  $x = ${Math.round(fromX)} + ((${Math.round(toX)} - ${Math.round(fromX)}) * $i / $steps)
  $y = ${Math.round(fromY)} + ((${Math.round(toY)} - ${Math.round(fromY)}) * $i / $steps)
  [Input]::SetCursorPos([int]$x, [int]$y)
  Start-Sleep -Milliseconds 12
}
[Input]::mouse_event(0x04,0,0,0,[UIntPtr]::Zero)`);
export const scroll = (amount: number) => ps(`${INPUT_SCRIPT}[Input]::mouse_event(0x0800,0,0,${Math.round(amount * -120)},[UIntPtr]::Zero)`);
export const typeText = (text: string) => {
  const escaped = text.replace(/'/g, "''");
  return ps(`${INPUT_SCRIPT}
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('${escaped}')`);
};
export const pressKey = (key: string, mods: string[] = []) => {
  const vkMap: Record<string, string> = {
    enter: '{ENTER}', tab: '{TAB}', esc: '{ESC}', escape: '{ESC}', space: ' ',
    backspace: '{BS}', delete: '{DEL}', up: '{UP}', down: '{DOWN}', left: '{LEFT}', right: '{RIGHT}',
    home: '{HOME}', end: '{END}', pgup: '{PGUP}', pgdn: '{PGDN}', f5: '{F5}',
  };
  const modKeys: Record<string, string> = { ctrl: '^', alt: '%', shift: '+' };
  const seq = mods.map((m) => modKeys[m.toLowerCase()] ?? '').join('') + (vkMap[key.toLowerCase()] ?? key);
  return ps(`${INPUT_SCRIPT}
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.SendKeys]::SendWait('${seq}')`);
};

// Screenshots via System.Drawing CopyFromScreen
export const captureScreenScript = (region?: { x: number; y: number; w: number; h: number }) => `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$b = ${region ? `[System.Drawing.Rectangle]::new(${region.x},${region.y},${region.w},${region.h})` : '[System.Windows.Forms.SystemInformation]::VirtualScreen'}
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.X, $b.Y, 0, 0, $bmp.Size)
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
[Convert]::ToBase64String($ms.ToArray())
`;
export const screenshotToDataUrl = (stdout: string) => `data:image/png;base64,${stdout.trim()}`;

export const launchApp = (target: string) => {
  const escaped = target.replace(/'/g, "''");
  return ps(`Start-Process -FilePath '${escaped}'`);
};

export const openPath = (target: string) => {
  const escaped = target.replace(/'/g, "''");
  return ps(`Start-Process -FilePath '${escaped}'`);
};

// TTS via edge-tts python module (installed separately) producing mp3 + word captions
export const runEdgeTts = (text: string, outPath: string, voice = 'en-US-GuyNeural', rate = 1) => {
  const safe = (s: string) => s.replace(/"/g, '\\"');
  return new Promise<{ stdout: string; stderr: string; code: number }>((resolve) => {
    const ratePct = `${rate >= 1 ? '+' : ''}${Math.round((rate - 1) * 100)}%`;
    const child = spawn('python', ['-m', 'edge_tts', '--voice', voice, '--rate', ratePct, '--write-subtitles', `${outPath}.json`, '--text', safe(text), '--write-media', outPath], { windowsHide: true });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill(), 60000);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => { clearTimeout(timer); resolve({ stdout, stderr, code: code ?? 1 }); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ stdout, stderr: String(e), code: 1 }); });
  });
};

// Kokoro ONNX offline TTS (python package kokoro-onnx) fallback
export const runKokoroTts = (text: string, outPath: string, voice = 'af_heart') => {
  const script = `
import json, wave
from kokoro_onnx import Kokoro
import soundfile as sf
kokoro = Kokoro("kokoro-v1.0.onnx", "voices.bin")
samples, sr = kokoro.create(${JSON.stringify(text)}, voice=${JSON.stringify(voice)}, speed=1.0, language="en-us")
sf.write(${JSON.stringify(outPath)}, samples, sr)
`;
  return runPythonScript(script, 120000);
};

// Local Whisper STT (faster-whisper large-v3-turbo) via a small python helper script
export const runWhisperStt = (wavPath: string, model = 'large-v3-turbo') => {
  const script = `
import json, sys
from faster_whisper import WhisperModel
m = WhisperModel(${JSON.stringify(model)}, device="auto", compute_type="auto")
segments, info = m.transcribe(${JSON.stringify(wavPath)}, beam_size=5, vad_filter=True)
print(json.dumps({"text": " ".join(s.text.strip() for s in segments), "language": info.language}))
`;
  return runPythonScript(script, 180000);
};

// Python scripts must run as files: PowerShell mangles multi-line python via -EncodedCommand.
export const runPythonScript = (script: string, timeoutMs = 120000): Promise<{ stdout: string; stderr: string; code: number }> =>
  new Promise((resolve) => {
    const file = path.join(os.tmpdir(), `jarvis_py_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.py`);
    fs.writeFileSync(file, script);
    const child = spawn('python', [file], { windowsHide: true });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (code) => {
      clearTimeout(timer);
      try { fs.rmSync(file, { force: true }); } catch { /* ignore */ }
      resolve({ stdout, stderr, code: code ?? 1 });
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: String(e), code: 1 });
    });
  });
