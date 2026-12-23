import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const BRAND = {
  base: '#111522',
  elev: '#1E263B',
  line: '#303D59',
  muted: '#536684',
  subtle: '#98A9C4',
  primary: '#DCE3EF',
} as const;
