import { Stethoscope } from 'lucide-react';
import { TYPE_LABELS } from '../lib/constants';
import { cn } from '../lib/utils';
import type { IntakeType } from '../types';

const STYLES: Record<IntakeType, string> = {
  vitamin: 'border-citrus-400/40 bg-citrus-50 text-[#8A5A00] dark:bg-citrus-400/15 dark:text-citrus-200',
  mineral: 'border-forest-300/50 bg-forest-50 text-forest-700 dark:bg-forest-400/15 dark:text-forest-200',
  supplement: 'border-mint-400/40 bg-mint-50 text-mint-600 dark:bg-mint-400/15 dark:text-mint-200',
  // Medicines get a calm neutral tag — never an alarming red one.
  medicine: 'border-[#5B7C99]/35 bg-[#5B7C99]/10 text-[#40607C] dark:bg-[#5B7C99]/25 dark:text-[#B7CDDF]',
};

interface TypeBadgeProps {
  type: IntakeType;
  className?: string;
  withIcon?: boolean;
}

export default function TypeBadge({ type, className, withIcon = false }: TypeBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight',
        STYLES[type] || STYLES.supplement,
        className,
      )}
    >
      {withIcon && type === 'medicine' && <Stethoscope className="h-3 w-3" aria-hidden="true" />}
      {TYPE_LABELS[type] || type}
    </span>
  );
}

/** Neutral, caring note shown for medicines and "by doctor's prescription" intakes. */
export function DoctorBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border border-[#5B7C99]/30 bg-[#5B7C99]/10 px-2 py-0.5 text-[11px] font-semibold leading-tight text-[#40607C] dark:text-[#B7CDDF]',
        className,
      )}
    >
      <Stethoscope className="h-3 w-3" aria-hidden="true" />
      По назначению врача
    </span>
  );
}
