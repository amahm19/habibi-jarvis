// Persistent config store for agent/voice/orb/mode settings.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

const cfgPath = () => path.join(app.getPath('userData'), 'jarvis-config.json');

export type ProviderKind = 'ollama' | 'k3' | 'custom';

export interface AgentConfig {
  provider: ProviderKind;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
}

export interface VoiceConfig {
  sttModel: string;
  ttsProvider: 'edge' | 'kokoro';
  ttsVoice: string;
  rate: number;
  autoSpeak: boolean;
  micDeviceId: string;
}

export interface OrbTheme {
  colorFrom: string;
  colorTo: string;
}

export interface JarvisConfig {
  agent: AgentConfig;
  voice: VoiceConfig;
  orb: string;
  orbTheme: OrbTheme;
  interactionMode: 'voice' | 'chat';
}

const defaults: JarvisConfig = {
  agent: { provider: 'ollama', baseUrl: 'http://127.0.0.1:11434/v1', apiKey: '', model: '', temperature: 0.4 },
  voice: { sttModel: 'large-v3-turbo', ttsProvider: 'edge', ttsVoice: 'en-US-GuyNeural', rate: 1, autoSpeak: true, micDeviceId: '' },
  orb: 'nebula',
  orbTheme: { colorFrom: '#536684', colorTo: '#DCE3EF' },
  interactionMode: 'chat',
};

let cache: JarvisConfig | undefined = undefined;

const deepMerge = <T extends object>(base: T, patch: unknown): T => {
  if (patch == null) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
    const bv = (base as Record<string, unknown>)[k];
    out[k] = v != null && typeof v === 'object' && !Array.isArray(v) && bv != null && typeof bv === 'object' && !Array.isArray(bv)
      ? deepMerge(bv, v)
      : v;
  }
  return out as T;
};

export const getConfig = (): JarvisConfig => {
  if (cache) return cache;
  try {
    const raw = fs.readFileSync(cfgPath(), 'utf8');
    cache = deepMerge(defaults, JSON.parse(raw));
  } catch {
    cache = defaults;
  }
  return cache as JarvisConfig;
};

export const setConfig = (patch: Partial<JarvisConfig>): JarvisConfig => {
  const next = deepMerge(getConfig(), patch);
  cache = next;
  fs.mkdirSync(path.dirname(cfgPath()), { recursive: true });
  fs.writeFileSync(cfgPath(), JSON.stringify(next, null, 2));
  return next;
};
