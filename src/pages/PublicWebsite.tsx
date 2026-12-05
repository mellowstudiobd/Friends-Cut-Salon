import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Clock,
  Crown,
  Globe,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Phone,
  Scissors,
  Sparkles,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { BookingWizard } from '../components/BookingWizard';
import { BrandLogo } from '../components/BrandLogo';
import { MemberProfilePanel } from '../components/MemberProfilePanel';
import { MyBookingPanel } from '../components/MyBookingPanel';
import { useAppContext } from '../context/AppContext';
import { t } from '../i18n/translations';
import type { StaffProfile } from '../types/salon';
import { formatBDT, minutesToTimeLabel } from '../utils/formatters';
import { SafeImage } from '../components/SafeImage';
import { SALON_IMAGES } from '../utils/salonImages';

export type PublicPage =
  | 'home'
  | 'services'
  | 'barbers'
  | 'barber_profile'
  | 'gallery'
  | 'book'
  | 'my_booking'
  | 'member'
  | 'contact'
  | 'about';

interface PublicWebsiteProps {
  onOpenAdmin: () => void;
}

export function PublicWebsite({ onOpenAdmin }: PublicWebsiteProps) {
  const {
    lang,
    setLang,
    theme,
    toggleTheme,
    settings,
    categories,
    services,
    staff,
    loyaltyPrograms,
    galleryItems,
    firebaseUser,
    customerProfile,
  } = useAppContext();

  const [page, setPage] = useState<PublicPage>('home');
  const [selectedBarberId, setSelectedBarberId] = useState<string>('');
  const [preselectServices, setPreselectServices] = useState<string[]>([]);
  const [preselectBarber, setPreselectBarber] = useState<string>('any');
  const [serviceCatFilter, setServiceCatFilter] = useState<string>('all');
  const [lookupInit, setLookupInit] = useState<{ code: string; last4: string }>({
    code: '',
    last4: '',
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Quick-Book Bar state
  const activeServices = useMemo(() => services.filter((s) => s.isActive), [services]);
  const [quickSvcId, setQuickSvcId] = useState<string>(activeServices[0]?.id || '');
  const [quickBarberId, setQuickBarberId] = useState<string>('any');

  useEffect(() => {
    if (!quickSvcId && activeServices.length > 0) {
      setQuickSvcId(activeServices[0].id);
    }
  }, [activeServices, quickSvcId]);

  const featuredServices = useMemo(() => {
    const feat = activeServices.filter((s) => s.isFeatured);
    return (feat.length >= 4 ? feat : activeServices).slice(0, 4);
  }, [activeServices]);

  const activeBarbers = useMemo(
    () => staff.filter((b) => b.isActive && b.isBookable),
    [staff]
  );

  const activeGallery = useMemo(
    () => galleryItems.filter((g) => g.isActive),
    [galleryItems]
  );

  const selectedBarber: StaffProfile | undefined = useMemo(
    () => staff.find((b) => b.id === selectedBarberId),
    [staff, selectedBarberId]
  );

  const displayBrandName =
    lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName;

  const goBook = (svcIds: string[] = [], barberId = 'any') => {
    setPreselectServices(svcIds);
    setPreselectBarber(barberId);
    setPage('book');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openBarberProfile = (barberId: string) => {
    setSelectedBarberId(barberId);
    setPage('barber_profile');
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navTo = (target: PublicPage) => {
    setPage(target);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-[#060D1E] text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
      {/* 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#09132B]/95 backdrop-blur-md border-b border-blue-100 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Framed Royal Crest + Full Salon Name */}
          <button
            type="button"
            onClick={() => navTo('home')}
            className="flex items-center gap-2 sm:gap-3 text-left min-w-0 flex-1 sm:flex-initial"
          >
            <BrandLogo logoUrl={settings.logoUrl} salonName={displayBrandName} size="sm" variant="royal" />
            <span className="font-display text-base sm:text-lg md:text-xl font-bold tracking-tight text-[#0B1B3A] dark:text-white truncate min-w-0 max-w-[125px] xs:max-w-[170px] sm:max-w-[280px] xl:max-w-none">
              {displayBrandName}
            </span>
          </button>

          {/* Zone 2: Balanced Single-Line Navigation */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            {[
              { id: 'services' as const, label: t(lang, 'navServices') },
              { id: 'barbers' as const, label: t(lang, 'navBarbers') },
              { id: 'gallery' as const, label: t(lang, 'navGallery') },
              { id: 'my_booking' as const, label: t(lang, 'navMyBooking') },
              { id: 'member' as const, label: t(lang, 'navMembership') },
              { id: 'contact' as const, label: t(lang, 'navContact') },
            ].map((item) => {
              const active =
                page === item.id || (item.id === 'barbers' && page === 'barber_profile');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navTo(item.id)}
                  className={`hover:text-[#1D4ED8] dark:hover:text-sky-400 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#1D4ED8] dark:text-sky-400 font-semibold underline decoration-2 underline-offset-4'
                      : ''
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Highlighted Book Now CTA + Mobile Menu */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => goBook()}
              className="px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] active:scale-[0.98] shadow-md shadow-blue-700/25 transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>{t(lang, 'bookNow')}</span>
            </button>
            <button
              type="button"
              aria-label="Toggle Menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl border border-blue-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 shrink-0 transition-colors"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Utility Bar: Location, Language, Day/Night Toggle & Customer Member Login */}
        <div className="bg-[#0B1B3A] text-blue-100 border-t border-blue-950/60">
          <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 h-9 flex items-center justify-between text-xs gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 truncate min-w-0 flex-1">
              <span className="inline-flex items-center gap-1.5 truncate min-w-0">
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate text-[11px] sm:text-xs">
                  {lang === 'bn' && settings.addressBn ? settings.addressBn : settings.address}
                </span>
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-blue-500 shrink-0">
                ·
              </span>
              <a
                href={`tel:${settings.phone}`}
                className="hidden sm:inline-flex items-center gap-1 font-mono-tabular text-sky-200 hover:text-white shrink-0"
              >
                <Phone className="w-3 h-3" />
                {settings.phone}
              </a>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 text-xs">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle Day or Night theme"
                className="inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-sky-100 transition-colors shrink-0"
              >
                {theme === 'light' ? (
                  <>
                    <Moon className="w-3 h-3 text-sky-300" />
                    <span className="hidden sm:inline">{t(lang, 'nightMode')}</span>
                  </>
                ) : (
                  <>
                    <Sun className="w-3 h-3 text-amber-300" />
                    <span className="hidden sm:inline">{t(lang, 'dayMode')}</span>
                  </>
                )}
              </button>

              <span aria-hidden="true" className="text-blue-700 shrink-0">
                |
              </span>

              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
                className="inline-flex items-center gap-1 text-blue-100 hover:text-white font-medium shrink-0"
              >
                <Globe className="w-3 h-3 text-sky-400" />
                <span>{lang === 'en' ? 'বাংলা' : 'English'}</span>
              </button>

              <span aria-hidden="true" className="text-blue-700 shrink-0">
                |
              </span>

              <button
                type="button"
                onClick={() => navTo('member')}
                className="inline-flex items-center gap-1 sm:gap-1.5 text-sky-200 hover:text-white font-medium whitespace-nowrap shrink-0"
              >
                <UserCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate max-w-[65px] xs:max-w-[90px] sm:max-w-[120px]">
                  {firebaseUser
                    ? customerProfile?.name?.split(' ')[0] ||
                      firebaseUser.displayName?.split(' ')[0] ||
                      t(lang, 'memberProfile')
                    : t(lang, 'memberLogin')}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-white dark:bg-[#09132B] border-t border-blue-100 dark:border-slate-800 px-4 py-4 space-y-3 text-sm shadow-xl">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                goBook();
              }}
              className="w-full py-2.5 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow-md shadow-blue-700/20"
            >
              <Calendar className="w-4 h-4" />
              <span>{t(lang, 'bookNow')}</span>
              <ArrowRight className="w-3.5 h-3.5 ml-auto" />
            </button>
            <div className="space-y-1 pt-1 border-t border-slate-100 dark:border-slate-800">
              {[
                { id: 'home' as const, label: lang === 'bn' ? 'হোম' : 'Home' },
                { id: 'services' as const, label: t(lang, 'navServices') },
                { id: 'barbers' as const, label: t(lang, 'navBarbers') },
                { id: 'gallery' as const, label: t(lang, 'navGallery') },
                { id: 'my_booking' as const, label: t(lang, 'navMyBooking') },
                { id: 'member' as const, label: t(lang, 'navMembership') },
                { id: 'contact' as const, label: t(lang, 'navContact') },
                { id: 'about' as const, label: t(lang, 'navAbout') },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navTo(item.id)}
                  className={`block w-full text-left py-2 px-2.5 rounded-lg font-medium transition-colors ${
                    page === item.id
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-[#1D4ED8] dark:text-sky-400 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Main Views */}
      <main className="flex-1 pb-16 lg:pb-0">
        {page === 'home' && (
          <div>
            {/* Editorial Royal Blue Hero */}
            <section className="relative overflow-hidden bg-gradient-to-b from-[#EAF1FF] via-[#F4F7FC] to-[#F4F7FC] dark:from-[#08142E] dark:via-[#060D1E] dark:to-[#060D1E] border-b border-blue-100 dark:border-slate-800/80">
              <div className="max-w-7xl mx-auto px-5 md:px-8 pt-10 pb-16 md:pt-14 md:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
                <div className="lg:col-span-6 space-y-6">
                  {/* Prominent Brand Crest Medallion */}
                  <div className="flex items-center gap-4">
                    <BrandLogo
                      logoUrl={settings.logoUrl}
                      salonName={displayBrandName}
                      size="xl"
                      variant="royal"
                    />
                    <div>
                      <div className="text-xs font-bold uppercase tracking-[0.2em] text-[#1D4ED8] dark:text-sky-400">
                        {t(lang, 'heroKicker')}
                      </div>
                      <div className="font-display text-xl md:text-2xl font-bold text-[#0B1B3A] dark:text-white leading-tight mt-0.5">
                        {displayBrandName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 italic mt-0.5">
                        {settings.tagline || 'Make Time For You · Aftabnagar, Dhaka'}
                      </div>
                    </div>
                  </div>

                  <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.5rem] font-semibold leading-[1.06] text-[#0B1B3A] dark:text-white tracking-tight">
                    {t(lang, 'heroTitle')}
                  </h1>

                  <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    {t(lang, 'heroSubtitle')}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => goBook()}
                      className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] shadow-lg shadow-blue-700/25 transition-all"
                    >
                      <Calendar className="w-4 h-4" />
                      {t(lang, 'bookNow')}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navTo('member')}
                      className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1B3A] dark:text-white rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Crown className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400" />
                      {t(lang, 'navMembership')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navTo('services')}
                      className="px-4 py-3 text-sm font-medium text-[#1D4ED8] dark:text-sky-400 hover:underline"
                    >
                      {t(lang, 'heroSecondaryCta')}
                    </button>
                  </div>
                </div>

                {/* Full-Bleed Lounge Photography with Royal Navy Contrast Scrim */}
                <div className="lg:col-span-6">
                  <div className="relative rounded-3xl overflow-hidden border border-blue-200/80 dark:border-slate-800 aspect-[16/11] lg:aspect-[5/4] shadow-2xl shadow-blue-950/15">
                    <SafeImage
                      src={SALON_IMAGES.heroLounge}
                      alt={displayBrandName}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B1B3A]/90 via-[#0B1B3A]/20 to-transparent" />
                    <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-end justify-between gap-3 text-white">
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-300">
                          Block-F · Toiwoba Tower
                        </div>
                        <div className="font-display text-2xl font-semibold mt-0.5">
                          {lang === 'bn' ? 'আধুনিক জেন্টস গ্রুমিং স্টুডিও' : 'Private Grooming Chairs'}
                        </div>
                      </div>
                      <div className="text-xs font-mono-tabular text-sky-100/90">
                        10 AM – 10 PM · {activeBarbers.length} Barbers · 0% Wait Guesswork
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Highlighted Instant Chair Reservation Dock */}
            <section className="max-w-6xl mx-auto px-5 md:px-8 -mt-8 relative z-20">
              <div className="rounded-2xl bg-gradient-to-r from-[#0B1B3A] via-[#13316B] to-[#1D4ED8] text-white p-5 md:p-6 shadow-2xl shadow-blue-950/25 border border-blue-400/25">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-sky-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      {t(lang, 'quickBookTitle')}
                    </div>
                    <h2 className="font-display text-2xl font-semibold text-white">
                      {lang === 'bn'
                        ? 'সার্ভিস ও বারবার বেছে সরাসরি লাইভ স্লট দেখুন'
                        : 'Select Service & Barber to Lock Your Time'}
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 lg:max-w-2xl">
                    <div>
                      <label className="block text-xs font-semibold text-sky-200 mb-1.5 flex items-center gap-1.5">
                        <Scissors className="w-3.5 h-3.5 text-sky-300" />
                        <span>{t(lang, 'navServices')}</span>
                      </label>
                      <select
                        value={quickSvcId}
                        onChange={(e) => setQuickSvcId(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-white text-[#0B1B3A] border-2 border-white/80 shadow-md focus:outline-none focus:ring-2 focus:ring-sky-400 focus:border-white transition-all cursor-pointer"
                        style={{ colorScheme: 'light' }}
                      >
                        {activeServices.map((s) => (
                          <option
                            key={s.id}
                            value={s.id}
                            className="bg-white text-[#0B1B3A] font-medium py-1.5"
                          >
                            {lang === 'bn' && s.nameBn ? s.nameBn : s.name} (
                            {formatBDT(
                              s.promoPricePoisha && s.promoPricePoisha < s.pricePoisha
                                ? s.promoPricePoisha
                                : s.pricePoisha,
                              lang
                            )}
                            )
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-sky-200 mb-1.5 flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-sky-300" />
                        <span>{t(lang, 'navBarbers')}</span>
                      </label>
                      <select
                        value={quickBarberId}
                        onChange={(e) => setQuickBarberId(e.target.value)}
                        className="w-full px-3.5 py-2.5 text-xs font-semibold rounded-xl bg-white text-[#0B1B3A] border-2 border-white/80 shadow-md focus:outline-none focus:ring-2 focus:ring-sky-400 focus:border-white transition-all cursor-pointer"
                        style={{ colorScheme: 'light' }}
                      >
                        <option value="any" className="bg-white text-[#0B1B3A] font-medium py-1.5">
                          {t(lang, 'anyBarber')}
                        </option>
                        {activeBarbers.map((b) => (
                          <option
                            key={b.id}
                            value={b.id}
                            className="bg-white text-[#0B1B3A] font-medium py-1.5"
                          >
                            {lang === 'bn' && b.nameBn ? b.nameBn : b.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() => goBook(quickSvcId ? [quickSvcId] : [], quickBarberId)}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#FACC15] hover:bg-[#EAB308] text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-2 shadow-lg shadow-amber-950/20 transition-all active:scale-[0.98]"
                      >
                        <span>{t(lang, 'quickBookBtn')}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Signature Services */}
            <section className="max-w-7xl mx-auto px-5 md:px-8 py-16 space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4ED8] dark:text-sky-400">
                    {lang === 'bn' ? 'স্বচ্ছ মূল্য তালিকা' : 'Curated Menu'}
                  </span>
                  <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0B1B3A] dark:text-white mt-1">
                    {t(lang, 'featuredServices')}
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    {t(lang, 'featuredServicesSub')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navTo('services')}
                  className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                >
                  {lang === 'bn' ? 'সব সেবা দেখুন' : 'View Full Menu'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                {featuredServices.map((svc) => {
                  const hasPromo =
                    typeof svc.promoPricePoisha === 'number' &&
                    svc.promoPricePoisha > 0 &&
                    svc.promoPricePoisha < svc.pricePoisha;
                  return (
                    <div
                      key={svc.id}
                      className="group bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-xl hover:shadow-blue-900/10 hover:border-blue-300 dark:hover:border-slate-700 transition-all"
                    >
                      <div>
                        <div className="aspect-[4/3] bg-blue-50 dark:bg-slate-800 overflow-hidden">
                          <SafeImage
                            src={svc.photoUrl}
                            fallbackSrc={SALON_IMAGES.serviceHaircut}
                            alt={svc.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>
                        <div className="p-5 space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                              {svc.durationMins} {t(lang, 'mins')}
                            </span>
                            <span className="font-mono-tabular font-bold text-[#1D4ED8] dark:text-sky-400 text-sm">
                              {formatBDT(hasPromo ? svc.promoPricePoisha! : svc.pricePoisha, lang)}
                              {hasPromo && (
                                <span className="ml-1.5 line-through text-xs font-normal text-slate-400">
                                  {formatBDT(svc.pricePoisha, lang)}
                                </span>
                              )}
                            </span>
                          </div>
                          <h3 className="font-display text-xl font-semibold text-[#0B1B3A] dark:text-white">
                            {lang === 'bn' && svc.nameBn ? svc.nameBn : svc.name}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                            {lang === 'bn' && svc.descriptionBn ? svc.descriptionBn : svc.description}
                          </p>
                        </div>
                      </div>
                      <div className="px-5 pb-5">
                        <button
                          type="button"
                          onClick={() => goBook([svc.id])}
                          className="w-full py-2.5 text-xs font-semibold border border-blue-200 dark:border-slate-700 text-[#0B1B3A] dark:text-white rounded-xl hover:bg-[#1D4ED8] hover:text-white hover:border-[#1D4ED8] transition-colors"
                        >
                          {t(lang, 'bookNow')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Master Barbers */}
            <section className="bg-white dark:bg-[#09132B] border-y border-blue-100 dark:border-slate-800 py-16">
              <div className="max-w-7xl mx-auto px-5 md:px-8 space-y-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4ED8] dark:text-sky-400">
                      {lang === 'bn' ? 'দক্ষ কারিগর' : 'Studio Specialists'}
                    </span>
                    <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0B1B3A] dark:text-white mt-1">
                      {t(lang, 'ourBarbers')}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      {t(lang, 'ourBarbersSub')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goBook([], 'any')}
                    className="px-4 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] shadow-sm shadow-blue-700/20"
                  >
                    {t(lang, 'anyBarber')}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {activeBarbers.slice(0, 3).map((barber) => (
                    <div
                      key={barber.id}
                      className="bg-[#F4F7FC] dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-lg transition-all"
                    >
                      <div>
                        <div className="aspect-[4/5] bg-blue-50 dark:bg-slate-800 overflow-hidden">
                          <SafeImage
                            src={barber.photoUrl}
                            fallbackSrc={SALON_IMAGES.barber1}
                            alt={barber.name}
                            className="w-full h-full object-cover object-top"
                          />
                        </div>
                        <div className="p-5 space-y-2">
                          <div className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400">
                            {lang === 'bn' && barber.titleBn ? barber.titleBn : barber.title}
                          </div>
                          <h3 className="font-display text-2xl font-semibold text-[#0B1B3A] dark:text-white">
                            {lang === 'bn' && barber.nameBn ? barber.nameBn : barber.name}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                            {lang === 'bn' && barber.bioBn ? barber.bioBn : barber.bio}
                          </p>
                          <div className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                            {(barber.specialities || []).join(' · ')}
                          </div>
                        </div>
                      </div>
                      <div className="px-5 pb-5 flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => openBarberProfile(barber.id)}
                          className="flex-1 py-2.5 text-xs font-semibold border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800"
                        >
                          {lang === 'bn' ? 'প্রোফাইল' : 'Profile'}
                        </button>
                        <button
                          type="button"
                          onClick={() => goBook([], barber.id)}
                          className="flex-1 py-2.5 text-xs font-semibold bg-[#0B1B3A] dark:bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1D4ED8]"
                        >
                          {t(lang, 'bookNow')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Cut & Grooming Lookbook Preview */}
            {activeGallery.length > 0 && (
              <section className="max-w-7xl mx-auto px-5 md:px-8 py-16 space-y-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4ED8] dark:text-sky-400">
                      {lang === 'bn' ? 'স্টাইল সংগ্রহ' : 'Studio Lookbook'}
                    </span>
                    <h2 className="font-display text-3xl md:text-4xl font-semibold text-[#0B1B3A] dark:text-white mt-1">
                      {t(lang, 'galleryTitle')}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                      {t(lang, 'gallerySub')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navTo('gallery')}
                    className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                  >
                    {lang === 'bn' ? 'সম্পূর্ণ গ্যালারি দেখুন' : 'Explore Lookbook'}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {activeGallery.slice(0, 4).map((item) => (
                    <div
                      key={item.id}
                      className="group relative rounded-2xl overflow-hidden border border-blue-100 dark:border-slate-800 aspect-[4/5] bg-slate-900 shadow-sm"
                    >
                      <SafeImage
                        src={item.photoUrl}
                        fallbackSrc={SALON_IMAGES.galleryFade}
                        alt={item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0B1B3A]/90 via-[#0B1B3A]/20 to-transparent" />
                      <div className="absolute bottom-4 left-4 right-4 text-white">
                        {item.category && (
                          <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300">
                            {item.category}
                          </div>
                        )}
                        <h3 className="font-display text-xl font-semibold mt-0.5">
                          {lang === 'bn' && item.titleBn ? item.titleBn : item.title}
                        </h3>
                        {item.subtitle && (
                          <p className="text-xs text-blue-100/85 mt-1 line-clamp-2">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Royal Club Membership Banner */}
            <section className="max-w-7xl mx-auto px-5 md:px-8 pb-16">
              <div className="rounded-3xl bg-gradient-to-br from-[#0B1B3A] via-[#173673] to-[#1D4ED8] text-white p-8 md:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 shadow-xl shadow-blue-950/20">
                <div className="space-y-3 max-w-2xl">
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-sky-300">
                    <Crown className="w-4 h-4 text-amber-300" />
                    {lang === 'bn' ? 'মেম্বারশিপ ও প্রোফাইল' : 'Client Account & Membership'}
                  </div>
                  <h2 className="font-display text-3xl md:text-4xl font-semibold">
                    {lang === 'bn'
                      ? 'আপনার নিজস্ব প্রোফাইল ও ভিআইপি মেম্বারশিপ পাস নিন'
                      : 'Unlock Your Client Profile & Royal Club Pass'}
                  </h2>
                  <p className="text-sm text-blue-100/90 leading-relaxed">
                    {lang === 'bn'
                      ? 'অতিথি হিসেবে বুকিং সবসময় ফ্রি ও খোলা। তবে মেম্বার অ্যাকাউন্ট খুললে পাবেন হেয়ারকাট নোট সংরক্ষণ, বুকিং হিস্ট্রি, ফ্রি সিলভার ক্লাব বা বাংলা QR এর মাধ্যমে ভিআইপি ডিসকাউন্ট।'
                      : 'Anyone can book freely as a guest—or sign in with Google to save your favourite barber, build loyalty points, join Silver Club free, or upgrade to VIP via Bangla QR.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => navTo('member')}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white text-[#0B1B3A] hover:bg-sky-50 text-sm font-bold shadow-lg transition-colors"
                  >
                    <UserCheck className="w-4 h-4 text-[#1D4ED8]" />
                    {firebaseUser ? t(lang, 'memberProfile') : t(lang, 'memberLogin')}
                  </button>
                </div>
              </div>
            </section>

            {/* Studio Hours, Location & Loyalty Overview */}
            <section className="max-w-7xl mx-auto px-5 md:px-8 pb-16">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl p-6 md:p-8 space-y-5 shadow-sm">
                  <h3 className="font-display text-2xl font-semibold text-[#0B1B3A] dark:text-white">
                    {t(lang, 'hoursAndLocation')}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                    {(['sat', 'sun', 'mon', 'tue', 'wed', 'thu', 'fri'] as const).map((dayKey) => {
                      const sch = settings.openingHours[dayKey];
                      const isOff = settings.weeklyOffDays?.includes(dayKey) || !sch?.isOpen;
                      return (
                        <div
                          key={dayKey}
                          className="flex items-center justify-between py-2 border-b border-blue-50 dark:border-slate-800"
                        >
                          <span className="uppercase text-xs font-semibold text-slate-500 dark:text-slate-400">
                            {dayKey}
                          </span>
                          <span className="font-mono-tabular text-xs text-slate-900 dark:text-white">
                            {isOff
                              ? lang === 'bn'
                                ? 'সাপ্তাহিক ছুটি'
                                : 'Closed'
                              : `${minutesToTimeLabel(sch.openMin, lang)} – ${minutesToTimeLabel(sch.closeMin, lang)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                    <Clock className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400" />
                    <span>
                      {lang === 'bn' && settings.cancellationPolicyBn
                        ? settings.cancellationPolicyBn
                        : settings.cancellationPolicy}
                    </span>
                  </div>
                </div>

                <div className="lg:col-span-5 space-y-4">
                  {settings.loyaltyEnabled && loyaltyPrograms.length > 0 && (
                    <div className="bg-[#0B1B3A] text-white rounded-2xl p-6 space-y-3 shadow-sm">
                      <div className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">
                        {lang === 'bn' ? 'মেম্বারশিপ সুবিধাসমূহ' : 'Loyalty & VIP Plans'}
                      </div>
                      <h4 className="font-display text-2xl font-semibold">
                        {lang === 'bn' ? 'সদস্যদের বিশেষ ছাড়' : 'Royal Grooming Privileges'}
                      </h4>
                      <div className="space-y-2.5 pt-2">
                        {loyaltyPrograms
                          .filter((l) => l.isActive)
                          .map((l) => (
                            <div
                              key={l.id}
                              className="flex items-center justify-between text-xs border-b border-white/10 pb-2"
                            >
                              <div>
                                <div className="font-semibold text-white">
                                  {lang === 'bn' && l.nameBn ? l.nameBn : l.name}
                                </div>
                                <div className="text-sky-200/80">
                                  {l.discountPercent}% Discount · {l.pointsPer100Bdt} pts / ৳100
                                </div>
                              </div>
                              <span className="font-mono-tabular font-bold text-sky-300">
                                {l.pricePoisha ? formatBDT(l.pricePoisha, lang) : 'Free'}
                              </span>
                            </div>
                          ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => navTo('member')}
                        className="mt-2 w-full py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-600 text-white text-xs font-semibold transition-colors"
                      >
                        {lang === 'bn' ? 'মেম্বারশিপ নিন' : 'Open Membership Portal'}
                      </button>
                    </div>
                  )}

                  <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                    <div className="text-xs font-bold text-[#0B1B3A] dark:text-white">
                      {lang === 'bn' ? 'আসল ক্লায়েন্ট ফিডব্যাক নীতিমালা' : 'Authentic Feedback Promise'}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                      {lang === 'bn'
                        ? 'আমরা কখনো ভুয়া রেটিং বা বানানো রিভিউ দেখাই না—প্রতিটি সেবা এবং মেম্বারশিপ সরাসরি আসল ডেটাবেসে পরিচালিত হয়।'
                        : 'We never display fabricated ratings or stock testimonials. Every booking, membership pass, and billing record runs on real studio records.'}
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* SERVICES PAGE */}
        {page === 'services' && (
          <section className="max-w-7xl mx-auto px-5 md:px-8 py-12 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-4xl font-semibold text-[#0B1B3A] dark:text-white">
                  {t(lang, 'navServices')}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  {t(lang, 'featuredServicesSub')}
                </p>
              </div>
              <div className="flex flex-wrap gap-1 p-1 bg-blue-100/70 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setServiceCatFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                    serviceCatFilter === 'all'
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {lang === 'bn' ? 'সব' : 'All'}
                </button>
                {categories
                  .filter((c) => c.isActive)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setServiceCatFilter(c.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                        serviceCatFilter === c.id
                          ? 'bg-[#1D4ED8] text-white'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {lang === 'bn' && c.nameBn ? c.nameBn : c.name}
                    </button>
                  ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {activeServices
                .filter((s) => serviceCatFilter === 'all' || s.categoryId === serviceCatFilter)
                .map((svc) => {
                  const hasPromo =
                    typeof svc.promoPricePoisha === 'number' &&
                    svc.promoPricePoisha > 0 &&
                    svc.promoPricePoisha < svc.pricePoisha;
                  return (
                    <div
                      key={svc.id}
                      className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col shadow-sm hover:shadow-lg transition-all"
                    >
                      <div className="aspect-[4/3] bg-blue-50 dark:bg-slate-800 overflow-hidden">
                        <SafeImage
                          src={svc.photoUrl}
                          fallbackSrc={SALON_IMAGES.serviceHaircut}
                          alt={svc.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div>
                          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                            <span>
                              {svc.durationMins} {t(lang, 'mins')}
                            </span>
                            <span className="text-sm font-bold text-[#1D4ED8] dark:text-sky-400">
                              {formatBDT(hasPromo ? svc.promoPricePoisha! : svc.pricePoisha, lang)}
                              {hasPromo && (
                                <span className="ml-1.5 line-through text-xs font-normal text-slate-400">
                                  {formatBDT(svc.pricePoisha, lang)}
                                </span>
                              )}
                            </span>
                          </div>
                          <h3 className="font-display text-2xl font-semibold text-[#0B1B3A] dark:text-white mt-1">
                            {lang === 'bn' && svc.nameBn ? svc.nameBn : svc.name}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                            {lang === 'bn' && svc.descriptionBn ? svc.descriptionBn : svc.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => goBook([svc.id])}
                          className="w-full py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] transition-colors"
                        >
                          {t(lang, 'bookNow')}
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        )}

        {/* BARBERS LIST PAGE */}
        {page === 'barbers' && (
          <section className="max-w-7xl mx-auto px-5 md:px-8 py-12 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-4xl font-semibold text-[#0B1B3A] dark:text-white">
                  {t(lang, 'ourBarbers')}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  {t(lang, 'ourBarbersSub')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => goBook([], 'any')}
                className="px-4 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
              >
                {t(lang, 'anyBarber')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {activeBarbers.map((barber) => (
                <div
                  key={barber.id}
                  className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col shadow-sm"
                >
                  <div className="aspect-[3/4] max-h-96 bg-blue-50 dark:bg-slate-800 overflow-hidden">
                    <SafeImage
                      src={barber.photoUrl}
                      fallbackSrc={SALON_IMAGES.barber1}
                      alt={barber.name}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400">
                        {lang === 'bn' && barber.titleBn ? barber.titleBn : barber.title}
                      </div>
                      <h3 className="font-display text-2xl font-semibold text-[#0B1B3A] dark:text-white mt-1">
                        {lang === 'bn' && barber.nameBn ? barber.nameBn : barber.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2">
                        {lang === 'bn' && barber.bioBn ? barber.bioBn : barber.bio}
                      </p>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-3">
                        {(barber.specialities || []).join(' · ')}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openBarberProfile(barber.id)}
                        className="flex-1 py-2 text-xs font-semibold border border-blue-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800"
                      >
                        Full Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => goBook([], barber.id)}
                        className="flex-1 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
                      >
                        Book Chair
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* INDIVIDUAL BARBER PROFILE */}
        {page === 'barber_profile' && selectedBarber && (
          <section className="max-w-5xl mx-auto px-5 md:px-8 py-12 space-y-8">
            <button
              type="button"
              onClick={() => navTo('barbers')}
              className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400 hover:underline"
            >
              ← Back to All Barbers
            </button>
            <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-3xl overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-lg">
              <div className="md:col-span-5 bg-blue-50 dark:bg-slate-800 overflow-hidden">
                <SafeImage
                  src={selectedBarber.photoUrl}
                  fallbackSrc={SALON_IMAGES.barber1}
                  alt={selectedBarber.name}
                  className="w-full h-full object-cover min-h-[320px]"
                />
              </div>
              <div className="md:col-span-7 p-6 md:p-8 space-y-5">
                <div>
                  <div className="text-xs font-semibold text-[#1D4ED8] dark:text-sky-400">
                    {lang === 'bn' && selectedBarber.titleBn
                      ? selectedBarber.titleBn
                      : selectedBarber.title}{' '}
                    · {selectedBarber.experienceYears || 5} years experience
                  </div>
                  <h1 className="font-display text-3xl font-semibold text-[#0B1B3A] dark:text-white mt-1">
                    {lang === 'bn' && selectedBarber.nameBn
                      ? selectedBarber.nameBn
                      : selectedBarber.name}
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed">
                    {lang === 'bn' && selectedBarber.bioBn
                      ? selectedBarber.bioBn
                      : selectedBarber.bio}
                  </p>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Specialities
                  </div>
                  <div className="text-sm text-slate-900 dark:text-white">
                    {(selectedBarber.specialities || []).join(' · ')}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    Weekly Schedule
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const).map((day) => {
                      const isOff = selectedBarber.offDays?.includes(day);
                      const sch =
                        selectedBarber.workingSchedule?.[day] || settings.openingHours[day];
                      return (
                        <div
                          key={day}
                          className="flex justify-between py-1 border-b border-blue-50 dark:border-slate-800"
                        >
                          <span className="uppercase font-medium text-slate-500 dark:text-slate-400">
                            {day}
                          </span>
                          <span className="font-mono-tabular text-slate-900 dark:text-white">
                            {isOff || !sch?.isOpen
                              ? 'Off'
                              : `${minutesToTimeLabel(sch.openMin, lang)} – ${minutesToTimeLabel(sch.closeMin, lang)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => goBook([], selectedBarber.id)}
                  className="px-6 py-3 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
                >
                  Reserve with {selectedBarber.name}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* GALLERY PAGE */}
        {page === 'gallery' && (
          <section className="max-w-7xl mx-auto px-5 md:px-8 py-12 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-4xl font-semibold text-[#0B1B3A] dark:text-white">
                  {t(lang, 'galleryTitle')}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                  {t(lang, 'gallerySub')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => goBook()}
                className="px-4 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
              >
                {t(lang, 'bookNow')}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {activeGallery.map((item) => (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm"
                >
                  <div className="aspect-[4/3] bg-blue-50 dark:bg-slate-800 overflow-hidden">
                    <SafeImage
                      src={item.photoUrl}
                      fallbackSrc={SALON_IMAGES.galleryFade}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-5 flex items-center justify-between gap-4">
                    <div>
                      {item.category && (
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-400">
                          {item.category}
                        </div>
                      )}
                      <h3 className="font-display text-xl font-semibold text-[#0B1B3A] dark:text-white">
                        {lang === 'bn' && item.titleBn ? item.titleBn : item.title}
                      </h3>
                      {item.subtitle && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.subtitle}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => goBook([], item.staffId || 'any')}
                      className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] shrink-0"
                    >
                      {t(lang, 'bookNow')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* BOOKING WIZARD PAGE */}
        {page === 'book' && (
          <section className="max-w-5xl mx-auto px-5 md:px-8 py-10">
            <BookingWizard
              initialServiceIds={preselectServices}
              initialStaffId={preselectBarber}
              onManageBooking={(c, l4) => {
                setLookupInit({ code: c, last4: l4 });
                setPage('my_booking');
              }}
            />
          </section>
        )}

        {/* MY BOOKING PAGE */}
        {page === 'my_booking' && (
          <section className="max-w-5xl mx-auto px-5 md:px-8 py-12">
            <MyBookingPanel initialCode={lookupInit.code} initialPhoneLast4={lookupInit.last4} />
          </section>
        )}

        {/* MEMBER PROFILE & LOYALTY PAGE */}
        {page === 'member' && (
          <section className="max-w-6xl mx-auto px-5 md:px-8 py-12">
            <MemberProfilePanel
              onBookNow={(staffId) => goBook([], staffId || 'any')}
              onManageReceipt={(c, l4) => {
                setLookupInit({ code: c, last4: l4 });
                setPage('my_booking');
              }}
            />
          </section>
        )}

        {/* CONTACT & LOCATION PAGE */}
        {page === 'contact' && (
          <section className="max-w-5xl mx-auto px-5 md:px-8 py-12 grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-5 shadow-sm">
              <h1 className="font-display text-3xl font-semibold text-[#0B1B3A] dark:text-white">
                {t(lang, 'hoursAndLocation')}
              </h1>
              <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t(lang, 'addressLabel')}
                  </div>
                  <div className="font-medium mt-0.5 text-slate-900 dark:text-white">
                    {lang === 'bn' && settings.addressBn ? settings.addressBn : settings.address}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {t(lang, 'phoneLabel')}
                  </div>
                  <div className="font-mono-tabular font-semibold mt-0.5 text-slate-900 dark:text-white">
                    {settings.phone}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">Timezone</div>
                  <div className="font-mono-tabular mt-0.5">Asia/Dhaka (GMT+6)</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => goBook()}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
                >
                  {t(lang, 'bookNow')}
                </button>
                <a
                  href={`https://wa.me/${settings.whatsappNumber || '8801626514525'}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold border border-blue-200 dark:border-slate-700 rounded-xl text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600" />
                  Chat on WhatsApp
                </a>
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm">
              <div className="w-full h-64 overflow-hidden">
                <SafeImage
                  src={SALON_IMAGES.heroLounge}
                  alt={displayBrandName}
                  className="w-full h-64 object-cover"
                />
              </div>
              <div className="p-6 space-y-2">
                <h3 className="font-display text-2xl font-semibold text-[#0B1B3A] dark:text-white">
                  {displayBrandName}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Located in the heart of Aftabnagar Sector-01, {displayBrandName} blends classic
                  straight-razor craft with modern Dhaka styling—backed by live chair scheduling and
                  zero waiting guesswork.
                </p>
              </div>
            </div>
          </section>
        )}

        {/* ABOUT PAGE */}
        {page === 'about' && (
          <section className="max-w-4xl mx-auto px-5 md:px-8 py-12 space-y-6">
            <h1 className="font-display text-4xl font-semibold text-[#0B1B3A] dark:text-white">
              {t(lang, 'navAbout')}
            </h1>
            <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-3xl p-8 space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed shadow-sm">
              <p>
                <strong className="text-[#0B1B3A] dark:text-white">{displayBrandName}</strong>{' '}
                serves gentlemen across Aftabnagar, Badda, Rampura, and Gulshan from our studio at{' '}
                {settings.address}.
              </p>
              <p>
                Every appointment runs on real-time chair scheduling, sanitized tools, fresh
                single-use blades, and dedicated consultation time tailored to your style.
              </p>
            </div>
          </section>
        )}
      </main>

      {/* Quiet Royal Navy Footer */}
      <footer className="bg-[#0B1B3A] text-blue-100/80 border-t border-blue-950">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs">
          <div className="flex items-center gap-3.5">
            <BrandLogo logoUrl={settings.logoUrl} salonName={displayBrandName} size="md" variant="dark" />
            <div className="space-y-1">
              <div className="font-display text-lg text-white font-semibold">
                {displayBrandName}
              </div>
              <div className="text-blue-200/80">
                {lang === 'bn' && settings.addressBn ? settings.addressBn : settings.address}
              </div>
              <div className="font-mono-tabular text-sky-300">{settings.phone}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navTo('services')} className="hover:text-white">
              {t(lang, 'navServices')}
            </button>
            <button type="button" onClick={() => navTo('barbers')} className="hover:text-white">
              {t(lang, 'navBarbers')}
            </button>
            <button type="button" onClick={() => navTo('gallery')} className="hover:text-white">
              {t(lang, 'navGallery')}
            </button>
            <button type="button" onClick={() => navTo('my_booking')} className="hover:text-white">
              {t(lang, 'navMyBooking')}
            </button>
            <button type="button" onClick={() => navTo('member')} className="hover:text-white">
              {t(lang, 'navMembership')}
            </button>
            <button type="button" onClick={() => navTo('about')} className="hover:text-white">
              {t(lang, 'navAbout')}
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="text-blue-300/60 hover:text-sky-300 transition-colors"
            >
              {t(lang, 'adminPortal')}
            </button>
          </div>

          <div className="text-blue-300/70 space-y-1">
            <div>{settings.developerCredit || t(lang, 'developerCredit')}</div>
            <div className="flex items-center gap-2">
              <Scissors className="w-3 h-3 text-sky-400" />
              <span>
                © {new Date().getFullYear()} {displayBrandName}
              </span>
            </div>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Floating Action Dock */}
      {page !== 'book' && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#09132B]/95 backdrop-blur-md border-t border-blue-100 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 shadow-2xl shadow-blue-950/20">
          <button
            type="button"
            onClick={() => navTo('services')}
            className="flex-1 py-1.5 px-1 text-center text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-sky-400 truncate"
          >
            {t(lang, 'navServices')}
          </button>
          <button
            type="button"
            onClick={() => goBook()}
            className="flex-[2] py-2 px-3 bg-[#1D4ED8] hover:bg-[#1E40AF] active:scale-[0.98] text-white text-xs font-bold rounded-xl shadow-md shadow-blue-700/25 flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span>{t(lang, 'bookNow')}</span>
          </button>
          <button
            type="button"
            onClick={() => navTo('my_booking')}
            className="flex-1 py-1.5 px-1 text-center text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#1D4ED8] dark:hover:text-sky-400 truncate"
          >
            {t(lang, 'navMyBooking')}
          </button>
        </div>
      )}
    </div>
  );
}
