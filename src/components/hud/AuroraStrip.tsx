import { useEffect, useState } from 'react';
import type { ToolStep } from '@/lib/bridge';

const SPEED: Record<string, number> = { idle: 0.4, connecting: 1, listening: 2.4, thinking: 3.2, speaking: 2.6, error: 1.2, disabled: 0.2 };
const INTENSITY: Record<string, number> = { idle: 0.35, connecting: 0.6, listening: 0.9, thinking: 1, speaking: 0.95, error: 0.8, disabled: 0.2 };

export function AuroraStrip({ state }: { state: string }) {
  const [speed, setSpeed] = useState(1);
  const [intensity, setIntensity] = useState(0.5);
  useEffect(() => { setSpeed(SPEED[state] ?? 1); setIntensity(INTENSITY[state] ?? 0.5); }, [state]);
  return (
    <div
      className="aurora-strip shrink-0"
      style={{ ['--aurora-speed' as string]: speed, ['--aurora-opacity' as string]: intensity }}
      aria-hidden
    />
  );
}
