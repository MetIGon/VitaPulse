import type { ReactNode } from 'react';

interface ProgressRingProps {
  percent: number;
  size?: number;
  stroke?: number;
  trackClassName?: string;
  className?: string;
  children?: ReactNode;
  ariaLabel?: string;
}

/** Circular progress indicator with the brand Mint ring. */
export default function ProgressRing({
  percent,
  size = 112,
  stroke = 10,
  className,
  children,
  ariaLabel,
}: ProgressRingProps) {
  const safe = Math.max(0, Math.min(100, Math.round(Number.isFinite(percent) ? percent : 0)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - safe / 100);
  const gradientId = `ring-${size}-${stroke}`;

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center ${className || ''}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={ariaLabel || `Выполнено ${safe}%`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34C7A6" />
            <stop offset="100%" stopColor="#1F6F5C" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgb(var(--c-line))"
          strokeOpacity="0.55"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.6s cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
