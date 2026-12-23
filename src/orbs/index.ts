// The 6 approved orbs, wired to the Jarvis palette by default.
import type { ComponentType } from 'react';
import type { OrbProps } from './lib/orb-state';
import { NebulaOrb } from './components/nebula-orb';
import { ParticlesOrb } from './components/particles-orb';
import { HaloOrb } from './components/halo-orb';
import { MercuryOrb } from './components/mercury-orb';
import { GrainOrb } from './components/grain-orb';
import { AuraField } from './components/aura-field';

export type OrbId = 'nebula' | 'particles' | 'halo' | 'mercury' | 'grain' | 'aura';

export const ORBS: Array<{ id: OrbId; name: string; kind: string; component: ComponentType<OrbProps> }> = [
  { id: 'nebula', name: 'Nebula', kind: 'WebGL 3D sphere', component: NebulaOrb },
  { id: 'particles', name: 'Particles', kind: 'Canvas particle sphere', component: ParticlesOrb },
  { id: 'halo', name: 'Halo', kind: 'CSS conic halo', component: HaloOrb },
  { id: 'mercury', name: 'Mercury', kind: 'Shader liquid metal', component: MercuryOrb },
  { id: 'grain', name: 'Grain', kind: 'Shader grainy blob', component: GrainOrb },
  { id: 'aura', name: 'Aura Field', kind: 'Shader energy ring', component: AuraField },
];

export const getOrb = (id: string): ComponentType<OrbProps> =>
  ORBS.find((o) => o.id === id)?.component ?? NebulaOrb;

export type { OrbProps } from './lib/orb-state';
export { useAudioLevel } from './lib/use-audio-level';
export { useAudioBands } from './lib/use-audio-bands';
