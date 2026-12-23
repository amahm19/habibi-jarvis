// Voice: edge-tts / kokoro-onnx TTS with word captions, faster-whisper STT.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow } from 'electron';
import { getConfig } from './config';
import { runEdgeTts, runKokoroTts, runWhisperStt } from './windows';

export const dataUrlToTmpFile = (dataUrl: string, ext = '.wav') => {
  const b64 = dataUrl.split(',')[1] ?? '';
  const file = path.join(os.tmpdir(), `jarvis_${Date.now()}${ext}`);
  fs.writeFileSync(file, Buffer.from(b64, 'base64'));
  return file;
};

export const speak = async (text: string): Promise<{ audioPath: string; captions: Array<{ word: string; start: number; end: number }> }> => {
  const cfg = getConfig().voice;
  const out = path.join(os.tmpdir(), `jarvis_tts_${Date.now()}.mp3`);
  if (cfg.ttsProvider === 'edge') {
    await runEdgeTts(text, out, cfg.ttsVoice, cfg.rate);
  } else {
    await runKokoroTts(text, out, cfg.ttsVoice);
  }
  let captions: Array<{ word: string; start: number; end: number }> = [];
  try {
    // edge-tts --write-subtitles emits SRT (despite the .json name); kokoro may emit JSON
    const raw = fs.readFileSync(`${out}.json`, 'utf8');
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

  // play audio and stream levels to the renderer
  const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('index')) ?? BrowserWindow.getAllWindows()[0];
  const { spawn } = await import('node:child_process');
  const player = spawn('powershell.exe', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${out.replace(/'/g, "''")}').PlaySync()`], { windowsHide: true });
  if (win) {
    // simulate level stream while playing (edge-tts captions give timing)
    const duration = Math.min(30, Math.max(1, text.length / 14));
    const start = Date.now();
    const iv = setInterval(() => {
      const t = (Date.now() - start) / 1000;
      if (t > duration || player.exitCode !== null) {
        clearInterval(iv);
        win.webContents.send('voice:ttsLevel', 0);
        return;
      }
      const env = 0.3 + 0.7 * Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7));
      win.webContents.send('voice:ttsLevel', env);
    }, 50);
    player.on('exit', () => clearInterval(iv));
  }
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
