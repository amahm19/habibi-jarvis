import type { ComponentType } from 'react';
import type { OrbProps } from '@/orbs/lib/orb-state';

// Compact orb pill: small orb + status text, for the minimized HUD.
export function OrbPill({ orb: Orb, text, state = 'idle', size = 28, colorFrom = '#536684', colorTo = '#DCE3EF', levelRef, className }: {
  orb: ComponentType<OrbProps>;
  text?: string;
  state?: OrbProps['state'];
  size?: number;
  colorFrom?: string;
  colorTo?: string;
  levelRef?: React.RefObject<number>;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2 rounded-full border border-[#303D59] bg-[#1E263B] px-2 py-1 ${className ?? ''}`}>
      <Orb state={state} size={size} colorFrom={colorFrom} colorTo={colorTo} levelRef={levelRef} />
      {text && <span className="text-[11px] text-[#98A9C4]">{text}</span>}
    </div>
  );
}
