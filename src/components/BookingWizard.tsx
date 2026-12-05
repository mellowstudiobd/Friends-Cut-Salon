import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  CreditCard,
  MessageCircle,
  Printer,
  QrCode,
  Scissors,
  User,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { t } from '../i18n/translations';
import { createAtomicBooking, fetchLocksForDate } from '../services/firestoreService';
import type { Appointment, BookingLock, PaymentMethod, StaffProfile } from '../types/salon';
import {
  computeAvailableSlots,
  formatBDT,
  formatDateDhaka,
  getDayOfWeekKey,
  getNextDaysDhaka,
  minutesToTimeLabel,
} from '../utils/formatters';
import { PrintReceiptModal } from './PrintDocuments';
import { SafeImage } from './SafeImage';
import { SALON_IMAGES } from '../utils/salonImages';

interface BookingWizardProps {
  initialServiceIds?: string[];
  initialStaffId?: string;
  onManageBooking?: (code: string, phoneLast4: string) => void;
}

export function BookingWizard({
  initialServiceIds = [],
  initialStaffId = 'any',
  onManageBooking,
}: BookingWizardProps) {
  const { lang, settings, categories, services, staff, firebaseUser, customerProfile } =
    useAppContext();

  const activeServices = useMemo(() => services.filter((s) => s.isActive), [services]);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7>(1);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(initialServiceIds);
  const [selectedStaffId, setSelectedStaffId] = useState<string>(initialStaffId);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedStartMin, setSelectedStartMin] = useState<number | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');

  const [locks, setLocks] = useState<BookingLock[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);

  // Customer info (auto-filled when member signed in)
  const [customerName, setCustomerName] = useState(
    customerProfile?.name || firebaseUser?.displayName || ''
  );
  const [customerPhone, setCustomerPhone] = useState(customerProfile?.phone || '');
  const [customerEmail, setCustomerEmail] = useState(
    customerProfile?.email || firebaseUser?.email || ''
  );
  const [haircutPreference, setHaircutPreference] = useState(
    customerProfile?.preferredHaircut || ''
  );
  const [notes, setNotes] = useState('');

  // Optional Bangla QR / MFS advance or full payment
  const [payChoice, setPayChoice] = useState<'desk' | 'bangla_qr'>('desk');
  const [qrMethod, setQrMethod] = useState<PaymentMethod>('bkash');
  const [paymentTrxId, setPaymentTrxId] = useState('');
  const [paymentSenderLast4, setPaymentSenderLast4] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedAppt, setConfirmedAppt] = useState<Appointment | null>(null);
  const [showPrint, setShowPrint] = useState(false);

  useEffect(() => {
    if (customerProfile) {
      if (!customerName && customerProfile.name) setCustomerName(customerProfile.name);
      if (!customerPhone && customerProfile.phone) setCustomerPhone(customerProfile.phone);
      if (!customerEmail && customerProfile.email) setCustomerEmail(customerProfile.email);
      if (!haircutPreference && customerProfile.preferredHaircut) {
        setHaircutPreference(customerProfile.preferredHaircut);
      }
    } else if (firebaseUser) {
      if (!customerName && firebaseUser.displayName) setCustomerName(firebaseUser.displayName);
      if (!customerEmail && firebaseUser.email) setCustomerEmail(firebaseUser.email);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerProfile, firebaseUser]);

  useEffect(() => {
    if (initialServiceIds.length > 0) setSelectedServiceIds(initialServiceIds);
  }, [initialServiceIds]);

  useEffect(() => {
    if (initialStaffId) setSelectedStaffId(initialStaffId);
  }, [initialStaffId]);

  const selectedServices = useMemo(
    () => activeServices.filter((s) => selectedServiceIds.includes(s.id)),
    [activeServices, selectedServiceIds]
  );

  const totals = useMemo(() => {
    let duration = 0;
    let buffer = 0;
    let pricePoisha = 0;
    for (const s of selectedServices) {
      duration += s.durationMins;
      buffer = Math.max(buffer, s.bufferMins ?? settings.defaultBufferMins ?? 5);
      const eff =
        typeof s.promoPricePoisha === 'number' &&
        s.promoPricePoisha > 0 &&
        s.promoPricePoisha < s.pricePoisha
          ? s.promoPricePoisha
          : s.pricePoisha;
      pricePoisha += eff;
    }
    return { duration, buffer, pricePoisha };
  }, [selectedServices, settings.defaultBufferMins]);

  const eligibleBarbers = useMemo(() => {
    return staff.filter((b) => {
      if (!b.isActive || !b.isBookable) return false;
      if (selectedServiceIds.length === 0) return true;
      return selectedServiceIds.every((svcId) => {
        const svc = activeServices.find((x) => x.id === svcId);
        const byBarber = !b.eligibleServiceIds?.length || b.eligibleServiceIds.includes(svcId);
        const byService = !svc?.eligibleStaffIds?.length || svc.eligibleStaffIds.includes(b.id);
        return byBarber && byService;
      });
    });
  }, [staff, selectedServiceIds, activeServices]);

  const candidateStaffForSlots = useMemo(() => {
    if (selectedStaffId === 'any') return eligibleBarbers;
    return eligibleBarbers.filter((b) => b.id === selectedStaffId);
  }, [eligibleBarbers, selectedStaffId]);

  const calendarDays = useMemo(() => {
    const daysCount = Math.min(30, Math.max(7, settings.advanceBookingDays || 14));
    return getNextDaysDhaka(daysCount).map((dateStr) => {
      const dayKey = getDayOfWeekKey(dateStr);
      const isHoliday = settings.holidays?.includes(dateStr);
      const isSalonOff =
        settings.weeklyOffDays?.includes(dayKey) || !settings.openingHours?.[dayKey]?.isOpen;
      const hasAnyBarberWorking = candidateStaffForSlots.some(
        (b) => !b.offDays?.includes(dayKey) && !b.leaveDates?.includes(dateStr)
      );
      return {
        dateStr,
        isAvailable: !isHoliday && !isSalonOff && hasAnyBarberWorking,
      };
    });
  }, [settings, candidateStaffForSlots]);

  useEffect(() => {
    if (calendarDays.length === 0) return;
    const isSelectedValid =
      selectedDate && calendarDays.some((d) => d.dateStr === selectedDate && d.isAvailable);
    if (!isSelectedValid) {
      const firstOpen = calendarDays.find((d) => d.isAvailable);
      setSelectedDate(firstOpen ? firstOpen.dateStr : '');
      setSelectedStartMin(null);
    }
  }, [calendarDays, selectedDate]);

  useEffect(() => {
    if (!selectedDate) return;
    let active = true;
    setLoadingSlots(true);
    fetchLocksForDate(selectedDate)
      .then((list) => {
        if (active) setLocks(list);
      })
      .catch(() => {
        if (active) setLocks([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDate]);

  const availableSlots = useMemo(() => {
    if (!selectedDate || totals.duration <= 0) return [];
    return computeAvailableSlots({
      dateStr: selectedDate,
      totalDurationMins: totals.duration,
      bufferMins: totals.buffer,
      settings,
      candidateStaff: candidateStaffForSlots,
      activeLocks: locks,
      lang,
    });
  }, [selectedDate, totals, settings, candidateStaffForSlots, locks, lang]);

  const chosenSlot = useMemo(
    () => availableSlots.find((s) => s.startMin === selectedStartMin) || null,
    [availableSlots, selectedStartMin]
  );

  const assignedBarber: StaffProfile | null = useMemo(() => {
    if (selectedStaffId !== 'any') {
      return eligibleBarbers.find((b) => b.id === selectedStaffId) || null;
    }
    if (chosenSlot && chosenSlot.availableStaffIds.length > 0) {
      return eligibleBarbers.find((b) => b.id === chosenSlot.availableStaffIds[0]) || null;
    }
    return eligibleBarbers[0] || null;
  }, [selectedStaffId, eligibleBarbers, chosenSlot]);

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    setSelectedStartMin(null);
  };

  const handleConfirmBooking = async () => {
    setErrorMsg('');
    if (!assignedBarber || !chosenSlot || !selectedDate || selectedServices.length === 0) {
      setErrorMsg('Please verify your service, barber, date, and time selection.');
      return;
    }
    if (customerName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    const cleanDigits = customerPhone.replace(/[^\d]/g, '');
    if (cleanDigits.length < 10) {
      setErrorMsg('Please enter a valid Bangladesh mobile number (e.g. 017XXXXXXXX).');
      return;
    }
    if (payChoice === 'bangla_qr' && paymentTrxId.trim().length < 4) {
      setErrorMsg(
        lang === 'bn'
          ? 'বাংলা QR / বিকাশ পেমেন্ট নির্বাচন করলে অনুগ্রহ করে Transaction ID (TrxID) লিখুন।'
          : 'Please enter the Bangla QR / bKash / Nagad Transaction ID (TrxID).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const freshLocks = await fetchLocksForDate(selectedDate);
      const rechecked = computeAvailableSlots({
        dateStr: selectedDate,
        totalDurationMins: totals.duration,
        bufferMins: totals.buffer,
        settings,
        candidateStaff: [assignedBarber],
        activeLocks: freshLocks,
        lang,
      });
      if (!rechecked.some((s) => s.startMin === chosenSlot.startMin)) {
        setLocks(freshLocks);
        setSelectedStartMin(null);
        setStep(4);
        throw new Error('That slot was just reserved. Please pick another available time.');
      }

      const isQrPay = payChoice === 'bangla_qr';
      const { appointment } = await createAtomicBooking({
        source: 'online',
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim(),
        customerUid: firebaseUser?.uid,
        customerId: customerProfile?.id,
        staff: assignedBarber,
        services: selectedServices,
        dateStr: selectedDate,
        startMin: chosenSlot.startMin,
        settings,
        notes,
        haircutPreference,
        paymentMethod: isQrPay ? qrMethod : 'cash',
        paymentTrxId: isQrPay ? paymentTrxId.trim() : undefined,
        paymentSenderLast4: isQrPay ? paymentSenderLast4.trim() : undefined,
        paymentVerificationStatus: isQrPay ? 'pending_manual' : 'unpaid',
        initialStatus: 'confirmed',
        isDemo: Boolean(assignedBarber.isDemo),
      });

      setConfirmedAppt(appointment);
      setStep(7);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to complete booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappConfirmUrl = useMemo(() => {
    if (!confirmedAppt) return '';
    const msg =
      lang === 'bn'
        ? `আসসালামু আলাইকুম, আমি ${settings.salonName}-এ বুকিং নিশ্চিত করেছি। কোড: ${confirmedAppt.bookingCode}, তারিখ: ${confirmedAppt.dateStr}, সময়: ${minutesToTimeLabel(confirmedAppt.startMin, 'bn')}, বারবার: ${confirmedAppt.staffName}`
        : `Hello ${settings.salonName}, I just reserved an appointment. Code: ${confirmedAppt.bookingCode}, Date: ${confirmedAppt.dateStr}, Time: ${minutesToTimeLabel(confirmedAppt.startMin, 'en')}, Barber: ${confirmedAppt.staffName}.`;
    const rawPhone = String(settings.whatsappNumber || settings.phone || '8801626514525').replace(/[^\d]/g, '');
    const normalizedPhone = rawPhone.startsWith('880')
      ? rawPhone
      : rawPhone.startsWith('0')
        ? `88${rawPhone}`
        : `880${rawPhone}`;
    return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(msg)}`;
  }, [confirmedAppt, lang, settings.phone, settings.salonName, settings.whatsappNumber]);

  const filteredServices = useMemo(() => {
    if (selectedCategoryFilter === 'all') return activeServices;
    return activeServices.filter((s) => s.categoryId === selectedCategoryFilter);
  }, [activeServices, selectedCategoryFilter]);

  const stepLabels = [
    t(lang, 'stepService'),
    t(lang, 'stepBarber'),
    t(lang, 'stepDate'),
    t(lang, 'stepTime'),
    t(lang, 'stepDetails'),
    t(lang, 'stepReview'),
  ];

  return (
    <div className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xl shadow-blue-950/5">
      {/* Progress Bar */}
      {step < 7 && (
        <div className="border-b border-blue-100 dark:border-slate-800 bg-gradient-to-r from-[#0B1B3A] via-[#132C5C] to-[#1D4ED8] text-white px-5 md:px-8 py-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white">
                {t(lang, 'bookingTitle')}
              </h2>
              <p className="text-xs text-sky-200/90 mt-0.5">
                {lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName} · Asia/Dhaka (GMT+6)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {stepLabels.map((lbl, idx) => {
                const sNum = (idx + 1) as 1 | 2 | 3 | 4 | 5 | 6;
                const active = step === sNum;
                const done = step > sNum;
                return (
                  <button
                    key={lbl}
                    type="button"
                    disabled={sNum > step}
                    onClick={() => sNum < step && setStep(sNum)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#0B1B3A] shadow-sm'
                        : done
                          ? 'bg-blue-400/25 text-white hover:bg-blue-400/40 border border-white/20'
                          : 'text-blue-200/60 cursor-default'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="p-6 md:p-8">
        {errorMsg && (
          <div className="mb-5 p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-sm text-rose-800 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* STEP 1: SERVICE SELECTION */}
        {step === 1 && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {t(lang, 'selectServicesHint')}
              </p>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-blue-50 dark:bg-slate-800 rounded-xl border border-blue-100 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategoryFilter === 'all'
                      ? 'bg-[#1D4ED8] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lang === 'bn' ? 'সব সেবা' : 'All'}
                </button>
                {categories
                  .filter((c) => c.isActive)
                  .map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        selectedCategoryFilter === cat.id
                          ? 'bg-[#1D4ED8] text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {lang === 'bn' && cat.nameBn ? cat.nameBn : cat.name}
                    </button>
                  ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredServices.map((svc) => {
                const selected = selectedServiceIds.includes(svc.id);
                const hasPromo =
                  typeof svc.promoPricePoisha === 'number' &&
                  svc.promoPricePoisha > 0 &&
                  svc.promoPricePoisha < svc.pricePoisha;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => toggleService(svc.id)}
                    className={`text-left flex gap-4 p-4 rounded-2xl border transition-all ${
                      selected
                        ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/30 shadow-sm shadow-blue-700/10'
                        : 'border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-950/50 hover:border-blue-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="w-20 h-20 rounded-xl overflow-hidden bg-blue-50 dark:bg-slate-800 shrink-0">
                      <SafeImage
                        src={svc.photoUrl}
                        fallbackSrc={SALON_IMAGES.serviceHaircut}
                        alt={svc.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold text-sm text-slate-900 dark:text-white">
                          {lang === 'bn' && svc.nameBn ? svc.nameBn : svc.name}
                        </h3>
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 ${
                            selected
                              ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                              : 'border-blue-200 dark:border-slate-700'
                          }`}
                        >
                          {selected && <Check className="w-3 h-3" />}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                        {lang === 'bn' && svc.descriptionBn ? svc.descriptionBn : svc.description}
                      </p>
                      <div className="flex items-center gap-2 mt-2.5 text-xs">
                        <span className="font-mono-tabular font-bold text-[#0B1B3A] dark:text-sky-300">
                          {formatBDT(hasPromo ? svc.promoPricePoisha! : svc.pricePoisha, lang)}
                        </span>
                        {hasPromo && (
                          <span className="font-mono-tabular line-through text-slate-400">
                            {formatBDT(svc.pricePoisha, lang)}
                          </span>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                          ·
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                          {svc.durationMins} {t(lang, 'mins')}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: BARBER SELECTION */}
        {step === 2 && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">{t(lang, 'ourBarbersSub')}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => {
                  setSelectedStaffId('any');
                  setSelectedStartMin(null);
                }}
                className={`text-left p-4 rounded-2xl border transition-all flex items-center gap-4 ${
                  selectedStaffId === 'any'
                    ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-950/50 hover:border-blue-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#0B1B3A] to-[#1D4ED8] text-white flex items-center justify-center shrink-0">
                  <User className="w-6 h-6" />
                </div>
                <div className="flex-1">
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {t(lang, 'anyBarber')}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t(lang, 'anyBarberDesc')}
                  </p>
                </div>
              </button>

              {eligibleBarbers.map((barber) => {
                const selected = selectedStaffId === barber.id;
                return (
                  <button
                    key={barber.id}
                    type="button"
                    onClick={() => {
                      setSelectedStaffId(barber.id);
                      setSelectedStartMin(null);
                    }}
                    className={`text-left p-4 rounded-2xl border transition-all flex items-center gap-4 ${
                      selected
                        ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-950/50 hover:border-blue-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="w-16 h-16 rounded-full overflow-hidden shrink-0 border-2 border-blue-200 dark:border-slate-700">
                      <SafeImage
                        src={barber.photoUrl}
                        fallbackSrc={SALON_IMAGES.barber1}
                        alt={barber.name}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-sm text-slate-900 dark:text-white">
                        {lang === 'bn' && barber.nameBn ? barber.nameBn : barber.name}
                      </div>
                      <div className="text-xs font-medium text-[#1D4ED8] dark:text-sky-400 mt-0.5">
                        {lang === 'bn' && barber.titleBn ? barber.titleBn : barber.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {(barber.specialities || []).slice(0, 2).join(' · ')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            {eligibleBarbers.length === 0 && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-sm text-amber-800 dark:text-amber-200">
                No single barber covers this exact service combination. Please adjust your service selection.
              </div>
            )}
          </div>
        )}

        {/* STEP 3: DATE SELECTION */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <Calendar className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400" />
              <span>
                {lang === 'bn'
                  ? 'আপনার সুবিধামতো তারিখ নির্বাচন করুন (বাংলাদেশ সময়)'
                  : 'Select an available date (Asia/Dhaka timezone)'}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
              {calendarDays.map((day) => {
                const active = selectedDate === day.dateStr;
                return (
                  <button
                    key={day.dateStr}
                    type="button"
                    disabled={!day.isAvailable}
                    onClick={() => {
                      setSelectedDate(day.dateStr);
                      setSelectedStartMin(null);
                    }}
                    className={`p-3 rounded-xl border text-center transition-all ${
                      !day.isAvailable
                        ? 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                        : active
                          ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white shadow-md shadow-blue-700/20'
                          : 'border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-[#1D4ED8] text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <div className="text-xs font-semibold">{formatDateDhaka(day.dateStr, lang)}</div>
                    <div className="text-[11px] font-mono-tabular mt-1 opacity-75">
                      {day.isAvailable ? (lang === 'bn' ? 'খোলা' : 'Open') : lang === 'bn' ? 'বন্ধ' : 'Off'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 4: TIME SELECTION */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <Clock className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400" />
                <span>
                  {formatDateDhaka(selectedDate, lang)} · {totals.duration} {t(lang, 'mins')}
                </span>
              </div>
              {loadingSlots && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Checking live chair availability...
                </span>
              )}
            </div>

            {availableSlots.length === 0 ? (
              <div className="p-6 rounded-2xl border border-blue-100 dark:border-slate-800 bg-blue-50/50 dark:bg-slate-950 text-center text-sm text-slate-600 dark:text-slate-300">
                {t(lang, 'noSlotsAvailable')}
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                {availableSlots.map((slot) => {
                  const active = selectedStartMin === slot.startMin;
                  return (
                    <button
                      key={slot.startMin}
                      type="button"
                      onClick={() => setSelectedStartMin(slot.startMin)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-mono-tabular font-semibold transition-colors ${
                        active
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8] shadow-sm shadow-blue-700/20'
                          : 'bg-white dark:bg-slate-950 border-blue-100 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:border-[#1D4ED8]'
                      }`}
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* STEP 5: CUSTOMER INFORMATION */}
        {step === 5 && (
          <div className="space-y-4">
            {customerProfile?.membershipTier && customerProfile.membershipTier !== 'none' && (
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs text-[#0B1B3A] dark:text-sky-200">
                <strong>{customerProfile.membershipTier.toUpperCase()} Member Profile Loaded</strong> · Applicable member discount is verified at billing desk.
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t(lang, 'fullName')} *
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Tanvir Rahman"
                  className="w-full px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t(lang, 'mobileNumber')} *
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+880 17XX-XXXXXX"
                  className="w-full px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:border-[#1D4ED8] font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t(lang, 'emailOptional')}
                </label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t(lang, 'haircutPref')}
                </label>
                <input
                  type="text"
                  value={haircutPreference}
                  onChange={(e) => setHaircutPreference(e.target.value)}
                  placeholder="e.g. Low fade #1 on sides, keep scissor length on top"
                  className="w-full px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t(lang, 'bookingNotes')}
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: REVIEW & BANGLA QR PAYMENT OPTION */}
        {step === 6 && assignedBarber && chosenSlot && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-blue-50/50 dark:bg-slate-950 border border-blue-100 dark:border-slate-800 rounded-2xl p-5">
              <div className="space-y-2.5 text-sm">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-400">
                  Appointment Summary
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Barber</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {lang === 'bn' && assignedBarber.nameBn
                      ? assignedBarber.nameBn
                      : assignedBarber.name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Date</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {formatDateDhaka(selectedDate, lang)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Time</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-white">
                    {minutesToTimeLabel(chosenSlot.startMin, lang)} –{' '}
                    {minutesToTimeLabel(chosenSlot.endMin, lang)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Customer</span>
                  <span className="font-medium text-slate-900 dark:text-white">
                    {customerName} ({customerPhone})
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-sm border-t md:border-t-0 md:border-l border-blue-100 dark:border-slate-800 pt-4 md:pt-0 md:pl-6">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-400">
                  Selected Services
                </div>
                {selectedServices.map((s) => {
                  const eff =
                    typeof s.promoPricePoisha === 'number' &&
                    s.promoPricePoisha > 0 &&
                    s.promoPricePoisha < s.pricePoisha
                      ? s.promoPricePoisha
                      : s.pricePoisha;
                  return (
                    <div key={s.id} className="flex justify-between text-slate-700 dark:text-slate-200">
                      <span>{lang === 'bn' && s.nameBn ? s.nameBn : s.name}</span>
                      <span className="font-mono-tabular">{formatBDT(eff, lang)}</span>
                    </div>
                  );
                })}
                <div className="border-t border-blue-100 dark:border-slate-800 pt-2 mt-2 flex justify-between font-bold text-base text-slate-900 dark:text-white">
                  <span>{t(lang, 'totalAmount')}</span>
                  <span className="font-mono-tabular">{formatBDT(totals.pricePoisha, lang)}</span>
                </div>
              </div>
            </div>

            {/* Payment Option: Desk vs Bangla QR */}
            <div className="border border-blue-200 dark:border-slate-800 rounded-2xl p-5 bg-white dark:bg-slate-950/60 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-400 flex items-center gap-2">
                <CreditCard className="w-4 h-4" />
                {lang === 'bn' ? 'পেমেন্ট পদ্ধতি নির্বাচন করুন' : 'Choose Payment Method'}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPayChoice('desk')}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    payChoice === 'desk'
                      ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-blue-100 dark:border-slate-800 hover:border-blue-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {lang === 'bn' ? 'স্যালন ডেস্কে পরিশোধ (Pay at Desk)' : 'Pay at Salon Desk'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'bn'
                      ? 'সার্ভিস শেষে নগদ, বিকাশ, নগদ বা কার্ডে দিন'
                      : 'Pay after your cut (Cash / bKash / Nagad / Card)'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setPayChoice('bangla_qr')}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    payChoice === 'bangla_qr'
                      ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-blue-100 dark:border-slate-800 hover:border-blue-300'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400" />
                    {t(lang, 'banglaQrTitle')}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {lang === 'bn'
                      ? 'এখনই QR স্ক্যান করে TrxID যুক্ত করুন'
                      : 'Scan Bangla QR / bKash / Nagad & attach TrxID'}
                  </div>
                </button>
              </div>

              {payChoice === 'bangla_qr' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-2 border-t border-blue-100 dark:border-slate-800 items-center">
                  <div className="md:col-span-4 flex flex-col items-center justify-center p-4 rounded-xl bg-blue-50/50 dark:bg-slate-900 border border-blue-100 dark:border-slate-800">
                    {settings.banglaQrUrl ? (
                      <div className="w-40 h-40 rounded-lg overflow-hidden bg-white">
                        <SafeImage
                          src={settings.banglaQrUrl}
                          alt="Bangla QR"
                          className="w-40 h-40 object-contain rounded-lg"
                          fallbackLabel="Bangla QR"
                        />
                      </div>
                    ) : (
                      <div className="w-40 h-40 rounded-lg border border-dashed border-blue-300 dark:border-slate-700 flex flex-col items-center justify-center p-3 text-center">
                        <QrCode className="w-9 h-9 text-[#1D4ED8] dark:text-sky-400 mb-1.5" />
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          {lang === 'bn'
                            ? 'বিকাশ বা নগদ নম্বরে সেন্ড করুন'
                            : 'Send to Merchant / Personal number'}
                        </span>
                      </div>
                    )}
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">
                      Bangla QR · bKash · Nagad · Bank
                    </span>
                  </div>

                  <div className="md:col-span-8 space-y-3 text-xs">
                    <p className="text-slate-600 dark:text-slate-300">{t(lang, 'banglaQrSubtitle')}</p>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-blue-100 dark:border-slate-800">
                        <div className="text-slate-500 dark:text-slate-400">bKash</div>
                        <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {settings.bkashNumber || settings.phone}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-blue-100 dark:border-slate-800">
                        <div className="text-slate-500 dark:text-slate-400">Nagad</div>
                        <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                          {settings.nagadNumber || settings.phone}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Method
                        </label>
                        <select
                          value={qrMethod}
                          onChange={(e) => setQrMethod(e.target.value as PaymentMethod)}
                          className="w-full px-3 py-2 rounded-lg border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                          style={{ colorScheme: 'light dark' }}
                        >
                          <option value="bkash" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                            bKash / Bangla QR
                          </option>
                          <option value="nagad" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                            Nagad
                          </option>
                          <option value="bank_transfer" className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                            Bank Transfer
                          </option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Transaction ID (TrxID) *
                        </label>
                        <input
                          type="text"
                          value={paymentTrxId}
                          onChange={(e) => setPaymentTrxId(e.target.value.toUpperCase())}
                          placeholder="e.g. BH84K92X"
                          className="w-full px-3 py-2 rounded-lg border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono-tabular text-xs"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Sender Last 4 (Optional)
                        </label>
                        <input
                          type="text"
                          maxLength={4}
                          value={paymentSenderLast4}
                          onChange={(e) =>
                            setPaymentSenderLast4(e.target.value.replace(/[^\d]/g, ''))
                          }
                          placeholder="e.g. 4525"
                          className="w-full px-3 py-2 rounded-lg border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-mono-tabular text-xs"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border border-blue-100 dark:border-slate-800 rounded-xl p-3.5">
              <strong>Cancellation Policy:</strong>{' '}
              {lang === 'bn' && settings.cancellationPolicyBn
                ? settings.cancellationPolicyBn
                : settings.cancellationPolicy}
            </div>
          </div>
        )}

        {/* STEP 7: CONFIRMED */}
        {step === 7 && confirmedAppt && (
          <div className="max-w-xl mx-auto text-center space-y-5 py-4">
            <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
              <Check className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-display text-3xl font-semibold text-slate-900 dark:text-white">
                {t(lang, 'bookingSuccessTitle')}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {t(lang, 'bookingCodeLabel')}:{' '}
                <strong className="font-mono-tabular text-[#1D4ED8] dark:text-sky-400">
                  {confirmedAppt.bookingCode}
                </strong>
              </p>
            </div>

            <div className="text-left bg-blue-50/50 dark:bg-slate-950 border border-blue-100 dark:border-slate-800 rounded-2xl p-5 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Customer</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {confirmedAppt.customerName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Barber</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {confirmedAppt.staffName}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Date & Time</span>
                <span className="font-mono-tabular text-slate-900 dark:text-white">
                  {formatDateDhaka(confirmedAppt.dateStr, lang)} ·{' '}
                  {minutesToTimeLabel(confirmedAppt.startMin, lang)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Services</span>
                <span className="text-right text-slate-900 dark:text-white">
                  {(confirmedAppt.serviceSummary || []).map((s) => s.name).join(', ')}
                </span>
              </div>
              {confirmedAppt.paymentTrxId && (
                <div className="flex justify-between text-xs text-blue-700 dark:text-sky-400">
                  <span>Payment Ref ({confirmedAppt.paymentMethod?.toUpperCase()})</span>
                  <span className="font-mono-tabular font-semibold">
                    TrxID {confirmedAppt.paymentTrxId} (Pending Desk Verify)
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-blue-100 dark:border-slate-800 pt-2 font-bold text-slate-900 dark:text-white">
                <span>{t(lang, 'totalAmount')}</span>
                <span className="font-mono-tabular">
                  {formatBDT(confirmedAppt.totalPricePoisha, lang)}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-blue-100 dark:border-slate-800">
                {settings.address} · {settings.phone}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setShowPrint(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] transition-colors"
              >
                <Printer className="w-4 h-4" />
                {t(lang, 'printConfirmation')}
              </button>
              <a
                href={whatsappConfirmUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                WhatsApp Studio
              </a>
              {onManageBooking && (
                <button
                  type="button"
                  onClick={() =>
                    onManageBooking(
                      confirmedAppt.bookingCode,
                      confirmedAppt.customerPhone.replace(/[^\d]/g, '').slice(-4)
                    )
                  }
                  className="px-4 py-2.5 text-xs font-semibold border border-blue-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {t(lang, 'manageBooking')}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Footer Action Bar for Steps 1..6 */}
        {step < 7 && (
          <div className="mt-8 pt-5 border-t border-blue-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-5 text-sm">
              <div>
                <span className="text-slate-500 dark:text-slate-400 mr-1.5">
                  {t(lang, 'totalDuration')}:
                </span>
                <strong className="font-mono-tabular text-slate-900 dark:text-white">
                  {totals.duration} {t(lang, 'mins')}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 mr-1.5">
                  {t(lang, 'totalAmount')}:
                </span>
                <strong className="font-mono-tabular text-[#1D4ED8] dark:text-sky-400">
                  {formatBDT(totals.pricePoisha, lang)}
                </strong>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3 | 4 | 5 | 6)}
                  className="px-4 py-2 text-xs font-semibold border border-blue-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
                >
                  {t(lang, 'backBtn')}
                </button>
              )}
              {step < 6 ? (
                <button
                  type="button"
                  disabled={
                    (step === 1 && selectedServiceIds.length === 0) ||
                    (step === 2 && eligibleBarbers.length === 0) ||
                    (step === 3 && !selectedDate) ||
                    (step === 4 && selectedStartMin === null) ||
                    (step === 5 &&
                      (customerName.trim().length < 2 ||
                        customerPhone.replace(/[^\d]/g, '').length < 10))
                  }
                  onClick={() => setStep((s) => (s + 1) as 1 | 2 | 3 | 4 | 5 | 6)}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#0B1B3A] dark:bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1D4ED8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {t(lang, 'continueBtn')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmBooking}
                  className="px-6 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] shadow-md shadow-blue-700/25 disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Reserving Chair...' : t(lang, 'confirmBookingBtn')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {showPrint && confirmedAppt && (
        <PrintReceiptModal
          mode="confirmation"
          onClose={() => setShowPrint(false)}
          settings={settings}
          lang={lang}
          appointment={confirmedAppt}
        />
      )}
    </div>
  );
}
