// Remotion video runner: scaffolds a project, renders 1920x1080 or 1080x1920 via FFmpeg.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync } from 'node:child_process';
import type { ToolStepUpdate } from './agent';

const PROJECTS_DIR = () => path.join(os.homedir(), 'JarvisVideos');

const SCENE_TEMPLATE = (prompt: string, w: number, h: number, durSec: number) => `import { AbsoluteFill, useCurrentFrame, useVideoConfig, interpolate, spring } from 'remotion';

export const Scene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const title = ${JSON.stringify(prompt.slice(0, 120))};
  const enter = spring({ frame, fps, config: { damping: 14 } });
  const opacity = interpolate(frame, [0, 20], [0, 1], { extrapolateRight: 'clamp' });
  const drift = interpolate(frame, [0, fps * ${durSec}], [0, -40]);
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(135deg, #111522 0%, #1E263B 30%, #303D59 60%, #536684 85%, #98A9C4 100%)', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ position: 'absolute', width: width * 0.7, height: width * 0.7, borderRadius: '50%', background: 'radial-gradient(circle, rgba(83,102,132,0.5) 0%, rgba(220,223,239,0.12) 45%, transparent 70%)', transform: \`translateY(\${drift}px) scale(\${1 + enter * 0.1})\` }} />
      <h1 style={{ fontFamily: 'Segoe UI, sans-serif', fontSize: width * 0.05, color: '#DCE3EF', textAlign: 'center', maxWidth: '80%', opacity, transform: \`scale(\${enter})\` }}>{title}</h1>
      <p style={{ position: 'absolute', bottom: height * 0.08, color: '#98A9C4', fontFamily: 'Segoe UI, sans-serif', fontSize: width * 0.02 }}>made with Jarvis</p>
    </AbsoluteFill>
  );
};
`;

const ROOT_TEMPLATE = (w: number, h: number, durSec: number, fps = 30) => `import { Composition } from 'remotion';
import { Scene } from './Scene';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="JarvisScene" component={Scene} durationInFrames={${Math.round(durSec * fps)}} fps={${fps}} width={${w}} height={${h}} />
  </>
);
`;

export const runRemotion = async (
  opts: { prompt: string; format: 'youtube' | 'shorts'; outName: string },
  emit?: (u: ToolStepUpdate) => void,
): Promise<{ mp4Path: string }> => {
  const { format, prompt, outName } = opts;
  const w = format === 'youtube' ? 1920 : 1080;
  const h = format === 'youtube' ? 1080 : 1920;
  const durSec = 8;

  const step = (id: string, label: string, status: ToolStepUpdate['status'], detail?: string, logs?: string[]) => emit?.({ id, label, status, detail, logs });

  const projectDir = path.join(PROJECTS_DIR(), outName);
  const srcDir = path.join(projectDir, 'src');
  fs.mkdirSync(srcDir, { recursive: true });

  step('scaffold', 'Scaffold Remotion project', 'running');
  const pkg = {
    name: outName,
    private: true,
    scripts: { build: `remotion render JarvisScene out.mp4` },
    dependencies: { remotion: '^4.0.0', '@remotion/cli': '^4.0.0', react: '19.2.4', 'react-dom': '19.2.4' },
    devDependencies: { typescript: '^5.9.3', '@types/react': '^19.2.4' },
  };
  fs.writeFileSync(path.join(projectDir, 'package.json'), JSON.stringify(pkg, null, 2));
  fs.writeFileSync(path.join(srcDir, 'Scene.tsx'), SCENE_TEMPLATE(prompt, w, h, durSec));
  fs.writeFileSync(path.join(srcDir, 'Root.tsx'), ROOT_TEMPLATE(w, h, durSec));
  fs.writeFileSync(path.join(srcDir, 'index.ts'), `import { registerRoot } from 'remotion';\nimport { RemotionRoot } from './Root';\nregisterRoot(RemotionRoot);\n`);
  fs.writeFileSync(path.join(projectDir, 'remotion.config.ts'), `import { Config } from '@remotion/cli/config';\nConfig.setVideoImageFormat('jpeg');\nConfig.setOverwriteOutput(true);\n`);
  fs.writeFileSync(path.join(projectDir, 'tsconfig.json'), JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', jsx: 'react-jsx', strict: true, skipLibCheck: true, noEmit: true, lib: ['ES2022', 'DOM', 'DOM.Iterable'] }, include: ['src'] }, null, 2));
  step('scaffold', 'Scaffold Remotion project', 'ok', projectDir);

  step('install', 'npm install', 'running');
  try {
    execSync('npm install --no-audit --no-fund', { cwd: projectDir, stdio: 'pipe', timeout: 300000 });
    step('install', 'npm install', 'ok');
  } catch (e) {
    step('install', 'npm install', 'error', String(e).slice(0, 200));
    throw e;
  }

  step('render', `Render ${w}x${h} MP4`, 'running');
  const outMp4 = path.join(projectDir, 'out.mp4');
  try {
    execSync(`npx remotion render src/index.ts JarvisScene "${outMp4}"`, { cwd: projectDir, stdio: 'pipe', timeout: 600000 });
    step('render', `Render ${w}x${h} MP4`, 'ok', outMp4);
  } catch (e) {
    step('render', `Render ${w}x${h} MP4`, 'error', String(e).slice(0, 200));
    throw e;
  }

  return { mp4Path: outMp4 };
};
