import * as React from 'react';
import { cn } from '@/lib/utils';

const Badge = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { tone?: 'muted' | 'glow' | 'warn' | 'bad' | 'good' }>(
  ({ className, tone = 'muted', ...props }, ref) => {
    const tones: Record<string, string> = {
      muted: 'border-[#303D59] bg-[#1E263B] text-[#98A9C4]',
      glow: 'border-[#536684] bg-[#1E263B] text-[#DCE3EF]',
      warn: 'border-[#8a6d1f] bg-[#2a2410] text-[#e8c96a]',
      bad: 'border-[#8b3a3a] bg-[#2a1515] text-[#e8a0a0]',
      good: 'border-[#2d6a4f] bg-[#12241c] text-[#8fd6b4]',
    };
    return (
      <div
        ref={ref}
        className={cn('inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium', tones[tone], className)}
        {...props}
      />
    );
  },
);
Badge.displayName = 'Badge';

export { Badge };
