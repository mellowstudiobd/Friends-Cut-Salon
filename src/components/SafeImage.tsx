import { useEffect, useState } from 'react';
import { Scissors } from 'lucide-react';
import { resolveSalonImageUrl } from '../utils/salonImages';

interface SafeImageProps {
  src?: string | null;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({
  src,
  fallbackSrc,
  alt,
  className = 'w-full h-full object-cover',
  fallbackLabel,
}: SafeImageProps) {
  const resolved = resolveSalonImageUrl(src, fallbackSrc);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolved]);

  if (!resolved || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#0B1B3A]/10 via-blue-50 to-slate-100 dark:from-slate-800 dark:to-slate-900 text-[#1D4ED8] dark:text-sky-400 p-3 text-center"
      >
        <Scissors className="w-5 h-5 opacity-75" />
        {fallbackLabel && (
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 line-clamp-1">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
