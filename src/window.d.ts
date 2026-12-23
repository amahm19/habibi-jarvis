import type { Electron } from 'electron';
declare global {
  interface Window {
    jarvis: import('./lib/bridge').JarvisBridge;
  }
}
export {};
