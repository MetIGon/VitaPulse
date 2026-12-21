import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface PageIntroProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  backTo?: string;
  backLabel?: string;
  actions?: ReactNode;
}

export default function PageIntro({ title, subtitle, eyebrow, backTo, backLabel = 'Назад', actions }: PageIntroProps) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {backTo && (
          <Link
            to={backTo}
            className="mb-2 inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-forest transition hover:text-forest-700 dark:text-mint-200"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {backLabel}
          </Link>
        )}
        {eyebrow && (
          <p className="type-caption mb-1 uppercase tracking-[0.14em] text-mint-600 dark:text-mint-300">{eyebrow}</p>
        )}
        <h1 className="type-h1">{title}</h1>
        {subtitle && <p className="type-body-l mt-2 max-w-2xl text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
