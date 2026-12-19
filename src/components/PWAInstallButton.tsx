import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ios =
      /iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !(window as unknown as { MSStream?: unknown }).MSStream;
    setIsIOS(ios);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
    return outcome === 'accepted';
  };

  return {
    canPrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    promptInstall,
  };
}

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { t } = useI18n();
  const { canPrompt, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (canPrompt) {
      await promptInstall();
    } else {
      setShowGuide(true);
    }
  }

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          title={t('pwaBtnFull')}
          aria-label={t('pwaBtnFull')}
          className="min-h-[40px] px-2.5 rounded-xl bg-sky-500/15 dark:bg-cyan-400/18 hover:bg-sky-500/25 dark:hover:bg-cyan-400/30 border border-sky-500/30 dark:border-cyan-400/35 text-sky-700 dark:text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{t('pwaBtnCompact')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full px-3.5 py-2.5 rounded-xl bg-sky-500/12 dark:bg-cyan-400/15 hover:bg-sky-500/20 dark:hover:bg-cyan-400/25 border border-sky-500/25 dark:border-cyan-400/35 text-xs font-semibold text-sky-700 dark:text-cyan-200 flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{t('pwaBtnFull')}</span>
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 dark:bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="glass-panel-elevated rounded-3xl max-w-sm w-full p-6 space-y-4 animate-vespera-enter">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-sky-600 dark:text-cyan-300" />
                <h3 className="text-lg font-bold text-slate-900 dark:text-white font-display">
                  {t('pwaModalTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t('close')}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/6 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-sky-600 dark:text-cyan-300 font-bold">1.</span>
                  <span className="inline-flex items-center gap-1 flex-wrap">
                    <Share className="inline w-4 h-4 text-sky-600 dark:text-cyan-300 shrink-0" />
                    <span>{t('pwaIos1')}</span>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-sky-600 dark:text-cyan-300 font-bold">2.</span>
                  <span>{t('pwaIos2')}</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-sky-600 dark:text-cyan-300 font-bold">1.</span>
                  <span>{t('pwaAndroid1')}</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-mono-tabular text-sky-600 dark:text-cyan-300 font-bold">2.</span>
                  <span>{t('pwaAndroid2')}</span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-sky-600 dark:bg-cyan-400 hover:bg-sky-500 dark:hover:bg-cyan-300 text-white dark:text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {t('pwaGotIt')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
