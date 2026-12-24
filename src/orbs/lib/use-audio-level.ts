import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export type AudioLevelError = 'permission-denied' | 'no-device' | 'unavailable';

export interface SharedAudio {
  ctx: AudioContext;
  stream: MediaStream;
  analyser: AnalyserNode;
}

let engine: Promise<SharedAudio> | null = null;
let engineDeviceId = '';
let consumers = 0;

const hasDevices = () => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

const createShared = async (deviceId: string): Promise<SharedAudio> => {
  if (!hasDevices()) {
    throw new DOMException('getUserMedia is unavailable in this context.', 'NotSupportedError');
  }
  const constraints: MediaStreamConstraints = {
    audio: deviceId
      ? { deviceId: { ideal: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (e) {
    const name = (e as DOMException)?.name;
    // Saved device vanished (unplugged): fall back to the system default once.
    if (deviceId && (name === 'OverconstrainedError' || name === 'NotFoundError')) {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } else {
      throw e;
    }
  }
  const ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  analyser.smoothingTimeConstant = 0.7;
  source.connect(analyser);
  return { ctx, stream, analyser };
};

const teardown = (shared: SharedAudio) => {
  try { shared.stream.getTracks().forEach((track) => track.stop()); } catch { /* ignore */ }
  try { void shared.ctx.close(); } catch { /* ignore */ }
};

/** Acquire the shared mic stream + analyser. `deviceId` '' means the system default. */
export const acquireSharedAudio = (deviceId = ''): Promise<SharedAudio> => {
  consumers += 1;
  if (engine && engineDeviceId !== deviceId) {
    const old = engine;
    engine = null;
    void old.then(teardown, () => {});
  }
  if (!engine) {
    engineDeviceId = deviceId;
    engine = createShared(deviceId);
  }
  const current = engine;
  return current.then(
    (shared) => shared,
    (error: unknown) => {
      if (engine === current) engine = null;
      throw error;
    },
  );
};

export const acquireSharedAnalyser = (deviceId = ''): Promise<AnalyserNode> =>
  acquireSharedAudio(deviceId).then((s) => s.analyser);

export const releaseSharedAudio = () => {
  consumers = Math.max(0, consumers - 1);
  if (consumers === 0 && engine) {
    const current = engine;
    engine = null;
    void current.then(teardown, () => {});
  }
};
export const releaseSharedAnalyser = releaseSharedAudio;

export const classifyAudioError = (error: unknown): AudioLevelError => {
  const name = (error as DOMException | undefined)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'permission-denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-device';
  return 'unavailable';
};

export const audioErrorMessage = (e: string | null | undefined): string => {
  if (!e) return '';
  if (e === 'permission-denied') return 'Microphone permission denied';
  if (e === 'no-device') return 'No microphone found';
  return 'Microphone unavailable';
};

export const hasAudioInputSupport = (): boolean => hasDevices();

/** Kick the OS permission prompt once, then list real (labelled) input devices. */
export const listMicrophones = async (): Promise<Array<{ id: string; label: string }>> => {
  if (!hasDevices()) return [];
  if (!navigator.mediaDevices.enumerateDevices) return [];
  const grab = async () => {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput');
  };
  try {
    let inputs = await grab();
    const needsPermission = inputs.length === 0 || inputs.every((d) => !d.label);
    if (needsPermission) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        s.getTracks().forEach((t) => t.stop());
      } catch { /* report what we have */ }
      inputs = await grab();
    }
    return inputs
      .filter((d) => d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
  } catch {
    return [];
  }
};

const VOICE_MIN_HZ = 85;
const VOICE_MAX_HZ = 3800;
const LEVEL_FLOOR = 0.14;
const LEVEL_RANGE = 0.62;
const PEAK_WEIGHT = 0.35;

export interface AudioLevel {
  levelRef: RefObject<number>;
  error: AudioLevelError | null;
  deviceId: string;
}

export const useAudioLevel = (active: boolean, smoothing = 0.15, deviceId = ''): AudioLevel => {
  const levelRef = useRef<number>(-1);
  const [error, setError] = useState<AudioLevelError | null>(null);

  useEffect(() => {
    if (!active) {
      levelRef.current = -1;
      return;
    }

    let cancelled = false;
    let raf = 0;

    void acquireSharedAnalyser(deviceId).then(
      (analyser) => {
        if (cancelled) return;
        setError(null);
        const bins = analyser.frequencyBinCount;
        const nyquist = analyser.context.sampleRate / 2;
        const binFor = (hz: number) =>
          Math.min(bins, Math.max(1, Math.round((hz / nyquist) * bins)));
        const voiceLo = binFor(VOICE_MIN_HZ);
        const voiceHi = Math.max(voiceLo + 1, binFor(VOICE_MAX_HZ));
        const data = new Uint8Array(bins);
        let smoothed = 0;

        const tick = () => {
          analyser.getByteFrequencyData(data);
          let sum = 0;
          let peak = 0;
          for (let i = voiceLo; i < voiceHi; i += 1) {
            const value = data[i];
            sum += value;
            if (value > peak) peak = value;
          }
          const bandAvg = sum / (voiceHi - voiceLo) / 255;
          const bandPeak = peak / 255;
          const energy = (1 - PEAK_WEIGHT) * bandAvg + PEAK_WEIGHT * bandPeak;
          const norm = Math.min(1, Math.max(0, (energy - LEVEL_FLOOR) / LEVEL_RANGE));
          smoothed += (norm - smoothed) * smoothing;
          levelRef.current = smoothed;
          raf = requestAnimationFrame(tick);
        };

        raf = requestAnimationFrame(tick);
      },
      (err: unknown) => {
        if (cancelled) return;
        setError(classifyAudioError(err));
        levelRef.current = -1;
      },
    );

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      releaseSharedAudio();
      levelRef.current = -1;
    };
  }, [active, smoothing, deviceId]);

  return { levelRef, error, deviceId };
};
