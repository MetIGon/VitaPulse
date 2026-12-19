import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import LogoMark from './Logo';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'vp-install-dismissed';

/** A small, dismissible PWA install banner (appears only when the browser offers installation). */
export default function InstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      /* ignore */
    }
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (dismissed || standalone) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setPromptEvent(null);
      try {
        localStorage.setItem(DISMISS_KEY, '1');
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!promptEvent) return null;

  const dismiss = () => {
    setPromptEvent(null);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        setPromptEvent(null);
        try {
          localStorage.setItem(DISMISS_KEY, '1');
        } catch {
          /* ignore */
        }
      } else {
        dismiss();
      }
    } catch {
      dismiss();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div className="fixed inset-x-3 bottom-[82px] z-40 mx-auto max-w-md rounded-3xl border border-line/70 bg-surface p-3.5 shadow-float animate-fade-up lg:bottom-6 lg:left-auto lg:right-6 lg:mx-0 lg:w-[360px]">
      <div className="flex items-center gap-3">
        <LogoMark className="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold leading-tight text-ink">Установить VitaPulse</p>
          <p className="mt-0.5 text-xs leading-snug text-muted">Открывайте трекер с домашнего экрана — как приложение.</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Скрыть предложение установки"
          className="icon-btn -mr-1.5 -mt-1.5 h-9 w-9 text-muted hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <button type="button" onClick={() => void install()} disabled={installing} className="btn btn-primary btn-sm mt-3 w-full">
        <Download className="h-4 w-4" />
        {installing ? 'Открываем диалог…' : 'Установить приложение'}
      </button>
    </div>
  );
}
