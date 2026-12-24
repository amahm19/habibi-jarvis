// Native audio capture fallback: records raw PCM from the shared mic stream via Web Audio
// and encodes a 16 kHz mono WAV data URL for local Whisper transcription. No
// webkitSpeechRecognition / browser cloud STT is involved anywhere.
import { acquireSharedAudio, releaseSharedAudio } from '@/orbs/lib/use-audio-level';

const TARGET_RATE = 16000;

const encodeWav = (samples: Float32Array, sampleRate: number): Uint8Array => {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i++, off += 2) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(off, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return new Uint8Array(buffer);
};

const downsample = (input: Float32Array, from: number, to: number): Float32Array => {
  if (to >= from) return input;
  const ratio = from / to;
  const outLen = Math.floor(input.length / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0, n = 0;
    for (let j = start; j < end; j++) { sum += input[j]; n++; }
    out[i] = n ? sum / n : 0;
  }
  return out;
};

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
};

export interface VoiceRecorder {
  stop(): Promise<string | null>;
  cancel(): void;
}

/** Start capturing PCM from the mic. Resolves once capture is live. */
export const startPcmRecorder = async (deviceId = ''): Promise<VoiceRecorder> => {
  const shared = await acquireSharedAudio(deviceId);
  const { ctx, stream } = shared;
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});

  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessor is deprecated but universally available in Chromium and survives
  // without an AudioWorklet module file.
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let total = 0;
  proc.onaudioprocess = (ev) => {
    const data = ev.inputBuffer.getChannelData(0);
    const copy = new Float32Array(data.length);
    copy.set(data);
    chunks.push(copy);
    total += copy.length;
  };
  // Must be connected to the destination for the processor to fire, but route through a
  // zero-gain node so the mic is not echoed to the speakers.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  source.connect(proc);
  proc.connect(mute);
  mute.connect(ctx.destination);

  let released = false;
  const cleanup = () => {
    if (released) return;
    released = true;
    try { proc.onaudioprocess = null; } catch { /* ignore */ }
    try { source.disconnect(); proc.disconnect(); mute.disconnect(); } catch { /* ignore */ }
    releaseSharedAudio();
  };

  return {
    async stop() {
      cleanup();
      if (total < TARGET_RATE * 0.25) return null;
      const merged = new Float32Array(total);
      let off = 0;
      for (const c of chunks) { merged.set(c, off); off += c.length; }
      const wav = encodeWav(downsample(merged, ctx.sampleRate, TARGET_RATE), TARGET_RATE);
      return `data:audio/wav;base64,${toBase64(wav)}`;
    },
    cancel() { cleanup(); },
  };
};
