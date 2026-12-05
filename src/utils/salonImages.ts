import barberPortrait1 from '../assets/images/barber_master_portrait_1_1796477187037.jpg';
import barberPortrait2 from '../assets/images/barber_master_portrait_2_1796477187592.jpg';
import galleryFadeStyle from '../assets/images/gallery_fade_style_1796477186747.jpg';
import heroBarberLounge from '../assets/images/hero_barber_lounge_1796477187226.jpg';
import serviceBeardGrooming from '../assets/images/service_beard_grooming_1796477186687.jpg';
import serviceClassicHaircut from '../assets/images/service_classic_haircut_1796477187050.jpg';

export const SALON_IMAGES = {
  heroLounge: heroBarberLounge,
  serviceHaircut: serviceClassicHaircut,
  serviceBeard: serviceBeardGrooming,
  galleryFade: galleryFadeStyle,
  barber1: barberPortrait1,
  barber2: barberPortrait2,
  crestLogo: '/assets/aistudio/images__9__ba0201ee.jfif',
} as const;

const LEGACY_PATH_MAP: Record<string, string> = {
  '/src/assets/images/hero_barber_lounge_1796477187226.jpg': heroBarberLounge,
  '/src/assets/images/service_classic_haircut_1796477187050.jpg': serviceClassicHaircut,
  '/src/assets/images/service_beard_grooming_1796477186687.jpg': serviceBeardGrooming,
  '/src/assets/images/gallery_fade_style_1796477186747.jpg': galleryFadeStyle,
  '/src/assets/images/barber_master_portrait_1_1796477187037.jpg': barberPortrait1,
  '/src/assets/images/barber_master_portrait_2_1796477187592.jpg': barberPortrait2,
};

/**
 * Resolves bundled asset URLs cleanly across both Vite dev and hashed dist builds,
 * mapping any legacy /src/assets/images/... strings stored in Firestore.
 */
export function resolveSalonImageUrl(url?: string | null, fallback?: string): string {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return fallback || '';
  if (LEGACY_PATH_MAP[trimmed]) return LEGACY_PATH_MAP[trimmed];
  return trimmed;
}
