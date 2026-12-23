// Persistent config store for agent/voice settings.
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

const cfgPath = () => path.join(app.getPath('userData'), 'jarvis-config.json');

interface JarvisConfig {
  agent: { baseUrl: string; apiKey: string; model: string; temperature: number };
  voice: { sttEndpoint: string; sttModel: string; ttsProvider: 'edge' | 'kokoro'; ttsVoice: string; rate: number; autoSpeak: boolean };
  orb: string;
}

const defaults: JarvisConfig = {
  agent: { baseUrl: 'http://localhost:1234/v1', apiKey: '', model: 'local-model', temperature: 0.4 },
  voice: { sttEndpoint: 'http://localhost:9000/v1', sttModel: 'large-v3-turbo', ttsProvider: 'edge', ttsVoice: 'en-US-GuyNeural', rate: 1, autoSpeak: true },
  orb: 'nebula',
};

let cache: JarvisConfig | undefined = undefined;

export const getConfig = (): JarvisConfig => {
  if (cache) return cache;
  try {
    const raw = fs.readFileSync(cfgPath(), 'utf8');
    cache = { ...defaults, ...JSON.parse(raw) };
  } catch {
    cache = defaults;
  }
  return cache as JarvisConfig;
};

export const setConfig = (patch: Partial<JarvisConfig>): JarvisConfig => {
  const next = { ...getConfig(), ...patch };
  cache = next;
  fs.mkdirSync(path.dirname(cfgPath()), { recursive: true });
  fs.writeFileSync(cfgPath(), JSON.stringify(next, null, 2));
  return next;
};
