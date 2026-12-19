import { useId } from 'react';
import { cn } from '../lib/utils';

interface LogoProps {
  /** `light` — for dark/forest surfaces (white wordmark), `dark` — for light surfaces. */
  variant?: 'light' | 'dark';
  compact?: boolean;
  className?: string;
  markClassName?: string;
}

/** VitaPulse logotype: a capsule crossed by a pulse line (brandbook). */
export function LogoMark({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 40 40" className={cn('h-10 w-10 shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2C816B" />
          <stop offset="100%" stopColor="#134538" />
        </linearGradient>
        <clipPath id={`${id}-capsule`}>
          <rect x="6.5" y="13.5" width="27" height="13" rx="6.5" transform="rotate(-32 20 20)" />
        </clipPath>
      </defs>
      <rect width="40" height="40" rx="12" fill={`url(#${id}-bg)`} />
      <g transform="rotate(-32 20 20)">
        <rect x="6.5" y="13.5" width="27" height="13" rx="6.5" fill="#F6F9F8" />
        <rect x="20" y="13.5" width="13.5" height="13" fill="#34C7A6" clipPath={`url(#${id}-capsule)`} />
        <line x1="20" y1="13.5" x2="20" y2="26.5" stroke="#1F6F5C" strokeOpacity="0.35" strokeWidth="1" />
      </g>
      <path
        d="M4.5 21h6.2l2.2-4.6 3.6 9.4 2.7-6 1.6 1.2h14.7"
        fill="none"
        stroke="#FFB020"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function Logo({ variant = 'dark', compact = false, className }: LogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span
        className={cn(
          'font-display text-[21px] font-extrabold leading-none tracking-tight',
          variant === 'light' ? 'text-white' : 'text-ink',
          compact && 'sr-only',
        )}
      >
        Vita<span className={variant === 'light' ? 'text-[#7FE3CF]' : 'text-mint-600'}>Pulse</span>
      </span>
    </span>
  );
}
