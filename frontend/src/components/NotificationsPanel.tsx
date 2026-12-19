import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCheck,
  ClipboardCheck,
  Clock,
  FileText,
  Info,
  Loader2,
  X,
} from 'lucide-react';
import type { NotificationItem } from '../types';
import { timeAgo } from '../lib/date';
import { cn } from '../lib/utils';

interface NotificationsPanelProps {
  open: boolean;
  onClose: () => void;
  items: NotificationItem[];
  loading: boolean;
  unread: number;
  onMarkRead: (id: number) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
}

function iconFor(type: string) {
  switch (type) {
    case 'reminder':
      return { Icon: Clock, tone: 'bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300' };
    case 'missed':
      return { Icon: BellRing, tone: 'bg-citrus-50 text-citrus-600 dark:bg-citrus-400/15 dark:text-citrus-300' };
    case 'course_ending':
    case 'course_ended':
      return { Icon: CalendarClock, tone: 'bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200' };
    case 'survey_ready':
      return { Icon: ClipboardCheck, tone: 'bg-mint-50 text-forest dark:bg-mint-400/15 dark:text-mint-200' };
    case 'pdf':
      return { Icon: FileText, tone: 'bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-forest-100' };
    default:
      return { Icon: Info, tone: 'bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-forest-100' };
  }
}

export default function NotificationsPanel({
  open,
  onClose,
  items,
  loading,
  unread,
  onMarkRead,
  onMarkAllRead,
}: NotificationsPanelProps) {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    const timer = window.setTimeout(() => panelRef.current?.focus({ preventScroll: true }), 30);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!open) return null;

  const handleOpenItem = async (item: NotificationItem) => {
    if (!item.isRead) {
      try {
        await onMarkRead(item.id);
      } catch {
        /* navigation still works even if the read flag was not saved */
      }
    }
    onClose();
    if (item.link) navigate(item.link);
  };

  return createPortal(
    <div className="fixed inset-0 z-[75]">
      <button
        type="button"
        aria-label="Закрыть уведомления"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-[#0A1310]/55 backdrop-blur-[2px] animate-fade-in"
      />
      <aside
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Уведомления"
        tabIndex={-1}
        className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-bg text-ink shadow-float outline-none animate-slide-in"
      >
        <header className="safe-top flex items-center gap-3 border-b border-line/60 bg-surface px-4 py-3.5 sm:px-5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-forest-50 text-forest dark:bg-forest-400/20 dark:text-forest-100">
            <Bell className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold leading-tight">Уведомления</h2>
            <p className="text-xs text-muted">
              {unread > 0 ? `${unread} ${unread === 1 ? 'непрочитанное' : unread < 5 ? 'непрочитанных' : 'непрочитанных'}` : 'Все прочитаны'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            disabled={unread === 0}
            className="btn btn-ghost btn-sm hidden sm:inline-flex"
            title="Отметить все как прочитанные"
          >
            <CheckCheck className="h-4 w-4" />
            Прочитать все
          </button>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="icon-btn -mr-1 text-muted hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="scrollbar-thin safe-bottom flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {unread > 0 && (
            <button type="button" onClick={() => void onMarkAllRead()} className="btn btn-outline btn-sm mb-3 w-full sm:hidden">
              <CheckCheck className="h-4 w-4" />
              Прочитать все
            </button>
          )}
          {loading && items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-muted">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-sm">Загружаем уведомления…</span>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-surface2 text-muted">
                <Bell className="h-7 w-7" strokeWidth={1.7} />
              </span>
              <h3 className="mt-4 font-display text-base font-bold">Пока тихо</h3>
              <p className="mt-1 max-w-xs text-sm leading-relaxed text-muted">
                Здесь появятся напоминания о приёмах, сообщения о пропусках, готовый отчёт по опросу и новости об анализах.
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => {
                const { Icon, tone } = iconFor(item.type);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition hover:border-mint-400/60 hover:shadow-card',
                        item.isRead
                          ? 'border-line/50 bg-surface/70'
                          : 'border-mint-400/50 bg-surface shadow-card',
                      )}
                    >
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl', tone)}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start gap-2">
                          <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-ink">{item.title}</span>
                          {!item.isRead && (
                            <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-mint-500" aria-label="Не прочитано" />
                          )}
                        </span>
                        <span className="mt-1 block text-[13px] leading-relaxed text-muted">{item.body}</span>
                        <span className="mt-1.5 block text-[11px] font-medium text-muted/80">{timeAgo(item.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
