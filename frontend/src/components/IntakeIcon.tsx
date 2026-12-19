import {
  Activity,
  Droplet,
  FlaskConical,
  Heart,
  Leaf,
  Moon,
  Pill,
  ShieldCheck,
  Sparkles,
  Sun,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  pill: Pill,
  sun: Sun,
  moon: Moon,
  leaf: Leaf,
  heart: Heart,
  droplet: Droplet,
  flask: FlaskConical,
  sparkles: Sparkles,
  shield: ShieldCheck,
  activity: Activity,
};

interface IntakeIconProps {
  name?: string | null;
  className?: string;
  strokeWidth?: number;
}

export default function IntakeIcon({ name, className = 'h-5 w-5', strokeWidth = 2 }: IntakeIconProps) {
  const Icon = ICON_MAP[name || ''] || Pill;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}

/** A soft colored circle with the intake icon inside. */
export function IntakeIconBubble({
  icon,
  color,
  size = 'md',
  className,
}: {
  icon?: string | null;
  color?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const bg = color || '#1F6F5C';
  const dimensions =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-7 w-7' : 'h-5 w-5';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl ${dimensions} ${className || ''}`}
      style={{ backgroundColor: `${bg}22`, color: bg }}
    >
      <IntakeIcon name={icon} className={iconSize} />
    </span>
  );
}
