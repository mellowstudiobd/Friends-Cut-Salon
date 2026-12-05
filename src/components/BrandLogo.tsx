import { useState } from 'react';

interface BrandLogoProps {
  logoUrl?: string;
  salonName?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'dark' | 'light' | 'royal';
}

export function BrandLogo({
  logoUrl,
  salonName = 'Friends Cut Salon & Gents Parlour',
  size = 'md',
  variant = 'royal',
}: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
        ? 'w-14 h-14'
        : size === 'xl'
          ? 'w-20 h-20'
          : 'w-11 h-11';

  const resolvedUrl = logoUrl || '/assets/aistudio/images__9__ba0201ee.jfif';

  const ringClass =
    variant === 'dark'
      ? 'ring-2 ring-blue-400/50 border-2 border-[#0B1B3A] shadow-sm shadow-blue-950/30'
      : variant === 'light'
        ? 'ring-1 ring-blue-200 border-2 border-white shadow-sm'
        : 'ring-2 ring-blue-600/25 dark:ring-sky-400/35 border-2 border-white dark:border-slate-900 shadow-md shadow-blue-900/15';

  if (resolvedUrl && !imgFailed) {
    return (
      <div className={`${dim} rounded-full p-0.5 bg-gradient-to-br from-[#0B1B3A] via-[#1D4ED8] to-[#C59B5F] shrink-0 shadow-sm`}>
        <img
          src={resolvedUrl}
          alt={salonName}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className={`w-full h-full rounded-full object-cover ${ringClass}`}
        />
      </div>
    );
  }

  return (
    <div
      className={`${dim} rounded-full flex items-center justify-center border-2 shrink-0 font-display font-bold tracking-wider text-sm bg-gradient-to-br from-[#0B1B3A] to-[#1D4ED8] text-amber-200 border-amber-300/60 shadow-sm`}
      aria-label={salonName}
    >
      FCS
    </div>
  );
}
