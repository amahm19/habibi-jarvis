// Voice: edge-tts / kokoro-onnx TTS with word captions, faster-whisper STT.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { BrowserWindow } from 'electron';
import { getConfig } from './config';
import { runEdgeTts, runKokoroTts, runWhisperStt } from './windows';

export const dataUrlToTmpFile = (dataUrl: string, ext = '.wav') => {
  const b64 = dataUrl.split(',')[1] ?? '';
  const file = path.join(os.tmpdir(), `jarvis_${Date.now()}${ext}`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return file;
};

let currentPlayer: ChildProcess | null = null;
let currentTimer: NodeJS.Timeout | null = null;

const targetWindow = () =>
  BrowserWindow.getAllWindows().find((w) => w.isVisible() && !w.isDestroyed()) ?? BrowserWindow.getAllWindows()[0];

const broadcastLevel = (level: number) => {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('voice:ttsLevel', level);
  }
};

export const stopSpeaking = () => {
  if (currentTimer) { clearInterval(currentTimer); currentTimer = null; }
  if (currentPlayer && currentPlayer.exitCode === null) {
    try { currentPlayer.kill(); } catch { /* ignore */ }
  }
  currentPlayer = null;
  broadcastLevel(0);
  const win = targetWindow();
  if (win) win.webContents.send('agent:event', { type: 'tts-end', data: null });
};

export const speak = async (text: string): Promise<{ audioPath: string; captions: Array<{ word: string; start: number; end: number }> }> => {
  const cfg = getConfig().voice;
  stopSpeaking();
  const out = path.join(os.tmpdir(), `jarvis_tts_${Date.now()}.mp3`);
  try {
    if (cfg.ttsProvider === 'edge') {
      await runEdgeTts(text, out, cfg.ttsVoice, cfg.rate);
    } else {
      await runKokoroTts(text, out, cfg.ttsVoice);
    }
  } catch (e) {
    console.warn('[tts] synthesis failed', e);
  }
  let captions: Array<{ word: string; start: number; end: number }> = [];
  let captionFile: string | null = null;
  try {
    // edge-tts --write-subtitles emits SRT (despite the .json name); kokoro may emit JSON
    const raw = fs.readFileSync(`${out}.json`, 'utf8');
    captionFile = `${out}.json`;
    if (raw.trim().startsWith('[')) {
      const j = JSON.parse(raw) as Array<{ tStartMs: number; tEndMs: number; text: string }>;
      captions = j.map((s) => ({ word: s.text, start: s.tStartMs / 1000, end: s.tEndMs / 1000 }));
    } else if (raw.includes('-->')) {
      // SRT parse (normalize CRLF)
      const clean = raw.replace(/\r\n/g, '\n');
      const blocks = clean.trim().split(/\n\s*\n/);
      const ts = (t: string) => { const [h, m, rest] = t.split(':'); const [sec, ms] = rest.split(','); return (+h * 3600 + +m * 60 + +sec + +ms / 1000); };
      captions = blocks.map((b) => {
        const lines = b.split('\n').filter(Boolean);
        const m = lines[1]?.match(/([\d:,]+) --> ([\d:,]+)/);
        const text = lines.slice(2).join(' ');
        return m ? { word: text, start: ts(m[1]), end: ts(m[2]) } : { word: text, start: 0, end: 0 };
      }).filter((c) => c.word);
    }
  } catch { /* captions optional */ }

  const hasAudio = fs.existsSync(out) && fs.statSync(out).size > 500;
  const win = targetWindow();
  const levelStream = (player: ChildProcess | null, durationSec: number) => new Promise<void>((resolve) => {
    const start = Date.now();
    currentTimer = setInterval(() => {
      const t = (Date.now() - start) / 1000;
      if (t > durationSec || (player && player.exitCode !== null)) {
        if (currentTimer) clearInterval(currentTimer);
        currentTimer = null;
        broadcastLevel(0);
        resolve();
        return;
      }
      const env = 0.3 + 0.7 * Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7));
      broadcastLevel(env);
    }, 50);
  });

  // Estimated duration: the audio file is mp3; fall back to text length when playback is silent.
  const durationSec = Math.min(90, Math.max(1.2, text.length / 14));

  if (win) win.webContents.send('agent:event', { type: 'tts-start', data: { captions } });

  if (!hasAudio) {
    // No synthesized audio (e.g. offline without kokoro): still animate speaking for caption timing.
    await levelStream(null, durationSec);
  } else {
    // Play the mp3 via Windows Media Player COM / SoundPlayer equivalent through PowerShell WPF MediaPlayer
    // (SoundPlayer only supports WAV).
    const script = `Add-Type -AssemblyName PresentationCore
$p = New-Object System.Windows.Media.MediaPlayer
$p.Open([Uri]'${out.replace(/'/g, "''")}')
$p.Play()
Start-Sleep -Milliseconds 250
while ($p.Position.TotalSeconds -lt $p.NaturalDuration.TimeSpan.TotalSeconds -and $p.NaturalDuration.HasTimeSpan) { Start-Sleep -Milliseconds 100 }
$p.Stop()`;
    const player = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true });
    currentPlayer = player;
    await levelStream(player, durationSec);
    try { if (player.exitCode === null) player.kill(); } catch { /* ignore */ }
    currentPlayer = null;
  }
  if (win) win.webContents.send('agent:event', { type: 'tts-end', data: null });
  try { if (captionFile) fs.rmSync(captionFile, { force: true }); } catch { /* ignore */ }
  return { audioPath: out, captions };
};

export const sttTranscribe = async (wavDataUrl: string): Promise<{ text: string }> => {
  const cfg = getConfig().voice;
  const wav = dataUrlToTmpFile(wavDataUrl, '.wav');
  const { stdout } = await runWhisperStt(wav, cfg.sttModel);
  try {
    const j = JSON.parse(stdout.trim()) as { text: string };
    return { text: j.text };
  } catch {
    return { text: stdout.trim() };
  }
};
