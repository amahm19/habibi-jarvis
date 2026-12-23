import esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/main/main.ts', 'src/main/bridge.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  outdir: 'dist-electron',
  external: ['electron'],
  sourcemap: false,
  logLevel: 'info',
});
