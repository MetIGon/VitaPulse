import { cn } from '../lib/utils';

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** Accessible switch with a 44px hit area, used in settings, forms and the profile. */
export default function Toggle({ checked, onChange, label, description, disabled, id, className }: ToggleProps) {
  return (
    <div className={cn('flex items-start justify-between gap-4', className)}>
      <div className="min-w-0 flex-1">
        <label
          htmlFor={id}
          className={cn('block cursor-pointer text-sm font-semibold text-ink', disabled && 'cursor-not-allowed opacity-60')}
          onClick={(e) => {
            if (disabled) return;
            // Clicking the label toggles too; this keeps the whole text block clickable.
            e.preventDefault();
            onChange(!checked);
          }}
        >
          {label}
        </label>
        {description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-forest' : 'bg-line',
        )}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm ring-0 transition-transform duration-200',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
    </div>
  );
}
