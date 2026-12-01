import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { getFaviconUrl } from '../types/hub';

interface SiteFaviconProps {
  url: string;
  name: string;
  size?: 'sm' | 'lg';
}

export function SiteFavicon({ url, name, size = 'sm' }: SiteFaviconProps) {
  const [failed, setFailed] = useState(false);
  const src = getFaviconUrl(url);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const boxClass =
    size === 'lg'
      ? 'w-14 h-14 sm:w-16 sm:h-16 rounded-2xl'
      : 'w-10 h-10 rounded-xl';
  const imgClass = size === 'lg' ? 'w-8 h-8' : 'w-6 h-6';
  const iconClass = size === 'lg' ? 'w-6 h-6' : 'w-5 h-5';

  return (
    <div
      className={`${boxClass} bg-[#FAFAF8] dark:bg-[#121212] border border-[#1F1F1F]/10 dark:border-[#E5E5E5]/10 flex items-center justify-center shrink-0 overflow-hidden`}
    >
      {!failed ? (
        <img
          src={src}
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          alt={`Favicon de ${name}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`${imgClass} object-contain rounded`}
        />
      ) : (
        <Globe className={`${iconClass} text-[#FF6B35]`} aria-hidden="true" />
      )}
    </div>
  );
}
