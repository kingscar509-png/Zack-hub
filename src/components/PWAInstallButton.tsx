import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

export default function PWAInstallButton() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [isAppleMobile, setIsAppleMobile] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setInstalled(standalone);
    setIsAppleMobile(/iPhone|iPad|iPod/i.test(navigator.userAgent));

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setShowHelp(false);
      setInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) {
      setShowHelp((open) => !open);
      return;
    }

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') setInstalled(true);
      setInstallPrompt(null);
    } catch {
      setShowHelp(true);
    }
  };

  if (installed) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2">
      {showHelp && (
        <section
          role="dialog"
          aria-label="Comment installer Sitocarré"
          className="w-[min(19rem,calc(100vw-2rem))] rounded-2xl border border-[#579FFF]/30 bg-white p-4 text-[#1F2937] shadow-2xl dark:bg-[#191919] dark:text-[#E5E5E5]"
        >
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold">Installer Sitocarré²</h2>
            <button type="button" onClick={() => setShowHelp(false)} aria-label="Fermer les instructions" className="rounded-lg p-1 hover:bg-[#579FFF]/10">
              <X className="h-4 w-4" />
            </button>
          </div>
          {isAppleMobile ? (
            <p className="text-xs leading-relaxed">Dans Safari, appuyez sur <strong>Partager</strong>, puis sur <strong>Sur l’écran d’accueil</strong> et confirmez avec <strong>Ajouter</strong>.</p>
          ) : (
            <p className="text-xs leading-relaxed">Dans Chrome, ouvrez le menu <strong>⋮</strong>, choisissez <strong>Installer l’application</strong> ou <strong>Ajouter à l’écran d’accueil</strong>, puis confirmez.</p>
          )}
          <p className="mt-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">L’installation ajoute Sitocarré à votre écran d’accueil. Aucun fichier APK n’est nécessaire.</p>
        </section>
      )}
      <button
        type="button"
        onClick={handleInstall}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#579FFF] px-4 py-3 text-xs font-bold text-white shadow-lg transition hover:bg-[#438BE8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#579FFF] focus-visible:ring-offset-2"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        Installer Sitocarré
      </button>
    </div>
  );
}
