import { useEffect, useMemo, useState } from 'react';
import { Calendar, Printer, Search } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { STATUS_LABELS, t } from '../i18n/translations';
import {
  cancelBookingViaReceipt,
  fetchLocksForDate,
  lookupBookingReceipt,
  rescheduleBookingViaReceipt,
} from '../services/firestoreService';
import type { Appointment, BookingReceipt } from '../types/salon';
import {
  computeAvailableSlots,
  formatBDT,
  formatDateDhaka,
  getDayOfWeekKey,
  getNextDaysDhaka,
  minutesToTimeLabel,
} from '../utils/formatters';
import { PrintReceiptModal } from './PrintDocuments';

interface MyBookingPanelProps {
  initialCode?: string;
  initialPhoneLast4?: string;
}

export function MyBookingPanel({ initialCode = '', initialPhoneLast4 = '' }: MyBookingPanelProps) {
  const { lang, settings, staff } = useAppContext();
  const [code, setCode] = useState(initialCode);
  const [phoneLast4, setPhoneLast4] = useState(initialPhoneLast4);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<BookingReceipt | null>(null);
  const [showReschedule, setShowReschedule] = useState(false);
  const [newDate, setNewDate] = useState(getNextDaysDhaka(1)[0]);
  const [newStartMin, setNewStartMin] = useState<number | null>(null);
  const [slotOptions, setSlotOptions] = useState<Array<{ startMin: number; label: string }>>([]);
  const [showPrint, setShowPrint] = useState(false);

  const rescheduleDays = useMemo(() => {
    const barber = receipt ? staff.find((s) => s.id === receipt.staffId) : undefined;
    const daysCount = Math.min(14, Math.max(7, settings.advanceBookingDays || 10));
    return getNextDaysDhaka(daysCount).map((d) => {
      const dayKey = getDayOfWeekKey(d);
      const isHoliday = Boolean(settings.holidays?.includes(d));
      const isSalonOff = Boolean(
        settings.weeklyOffDays?.includes(dayKey) || !settings.openingHours?.[dayKey]?.isOpen
      );
      const isBarberOff = Boolean(
        barber && (barber.offDays?.includes(dayKey) || barber.leaveDates?.includes(d))
      );
      return {
        dateStr: d,
        isAvailable: !isHoliday && !isSalonOff && !isBarberOff,
      };
    });
  }, [receipt, staff, settings]);

  useEffect(() => {
    if (!showReschedule || rescheduleDays.length === 0) return;
    const curValid = rescheduleDays.some((d) => d.dateStr === newDate && d.isAvailable);
    if (!curValid) {
      const firstOpen = rescheduleDays.find((d) => d.isAvailable);
      if (firstOpen) {
        setNewDate(firstOpen.dateStr);
        setNewStartMin(null);
      }
    }
  }, [showReschedule, rescheduleDays, newDate]);

  const handleLookup = async (c = code, p4 = phoneLast4) => {
    setError('');
    setLoading(true);
    try {
      const found = await lookupBookingReceipt(c, p4);
      if (!found) {
        setReceipt(null);
        setError('No booking matched that code and last 4 mobile digits.');
      } else {
        setReceipt(found);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to find booking.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode && initialPhoneLast4) {
      void handleLookup(initialCode, initialPhoneLast4);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode, initialPhoneLast4]);

  useEffect(() => {
    if (!showReschedule || !receipt) return;
    const barber = staff.find((s) => s.id === receipt.staffId);
    if (!barber) return;
    const dur = Math.max(5, receipt.endMin - receipt.startMin);
    fetchLocksForDate(newDate)
      .then((locks) => {
        const computed = computeAvailableSlots({
          dateStr: newDate,
          totalDurationMins: dur,
          bufferMins: settings.defaultBufferMins ?? 5,
          settings,
          candidateStaff: [barber],
          activeLocks: locks,
          lang,
        });
        setSlotOptions(computed.map((s) => ({ startMin: s.startMin, label: s.label })));
      })
      .catch(() => setSlotOptions([]));
  }, [showReschedule, receipt, newDate, staff, settings, lang]);

  const handleCancel = async () => {
    if (!receipt) return;
    setLoading(true);
    setError('');
    try {
      await cancelBookingViaReceipt(receipt);
      setReceipt({ ...receipt, status: 'cancelled' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReschedule = async () => {
    if (!receipt || newStartMin === null) return;
    setLoading(true);
    setError('');
    try {
      const dur = Math.max(5, receipt.endMin - receipt.startMin);
      await rescheduleBookingViaReceipt(
        receipt,
        newDate,
        newStartMin,
        dur,
        settings.defaultBufferMins ?? 5
      );
      setReceipt({
        ...receipt,
        dateStr: newDate,
        startMin: newStartMin,
        endMin: newStartMin + dur,
        status: 'confirmed',
      });
      setShowReschedule(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reschedule failed.');
    } finally {
      setLoading(false);
    }
  };

  const receiptAsAppointment: Appointment | null = receipt
    ? {
        id: receipt.appointmentId,
        bookingCode: receipt.bookingCode,
        source: 'online',
        customerName: receipt.customerFirstName || 'Guest',
        customerPhone: `****${receipt.phoneLast4 || ''}`,
        staffId: receipt.staffId,
        staffName: receipt.staffName,
        serviceIds: [],
        serviceSummary: (receipt.serviceNames || []).map((n) => ({
          serviceId: '',
          name: n,
          durationMins: receipt.endMin - receipt.startMin,
          bufferMins: 0,
          pricePoisha: 0,
        })),
        dateStr: receipt.dateStr,
        startMin: receipt.startMin,
        endMin: receipt.endMin,
        totalDurationMins: receipt.endMin - receipt.startMin,
        totalPricePoisha: receipt.totalPricePoisha,
        status: receipt.status,
        isDemo: receipt.isDemo,
      }
    : null;

  return (
    <div className="max-w-2xl mx-auto bg-white dark:bg-slate-900 border border-blue-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 space-y-6 shadow-lg shadow-blue-950/5">
      <div>
        <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
          {t(lang, 'lookupBookingTitle')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Enter your booking reference and the last 4 digits of your mobile number.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder={t(lang, 'lookupCodePlaceholder')}
          className="px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl font-mono-tabular focus:outline-none focus:border-[#1D4ED8]"
        />
        <input
          type="text"
          maxLength={4}
          value={phoneLast4}
          onChange={(e) => setPhoneLast4(e.target.value.replace(/[^\d]/g, ''))}
          placeholder={t(lang, 'lookupPhoneLast4Placeholder')}
          className="px-3.5 py-2.5 text-sm border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white rounded-xl font-mono-tabular focus:outline-none focus:border-[#1D4ED8]"
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => handleLookup()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] transition-colors"
        >
          <Search className="w-4 h-4" />
          {loading ? 'Searching...' : t(lang, 'findBookingBtn')}
        </button>
      </div>

      {error && (
        <div className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-sm text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {receipt && (
        <div className="bg-blue-50/50 dark:bg-slate-950 border border-blue-100 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 dark:border-slate-800 pb-3">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Booking Reference</div>
              <div className="font-mono-tabular text-lg font-bold text-[#0B1B3A] dark:text-sky-300">
                {receipt.bookingCode}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 text-xs font-medium border rounded-lg ${
                STATUS_LABELS[receipt.status]?.colorClass || ''
              }`}
            >
              {lang === 'bn'
                ? STATUS_LABELS[receipt.status]?.bn
                : STATUS_LABELS[receipt.status]?.en || receipt.status}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Barber:</span>{' '}
              <strong className="text-slate-900 dark:text-white">{receipt.staffName}</strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Total:</span>{' '}
              <strong className="font-mono-tabular text-slate-900 dark:text-white">
                {formatBDT(receipt.totalPricePoisha, lang)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Date:</span>{' '}
              <span className="font-mono-tabular text-slate-900 dark:text-white">
                {formatDateDhaka(receipt.dateStr, lang)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Time:</span>{' '}
              <span className="font-mono-tabular text-slate-900 dark:text-white">
                {minutesToTimeLabel(receipt.startMin, lang)} –{' '}
                {minutesToTimeLabel(receipt.endMin, lang)}
              </span>
            </div>
          </div>

          {(receipt.status === 'pending' || receipt.status === 'confirmed') && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-blue-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowReschedule((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] transition-colors"
              >
                <Calendar className="w-3.5 h-3.5" />
                {t(lang, 'rescheduleBtn')}
              </button>
              <button
                type="button"
                onClick={handleCancel}
                disabled={loading}
                className="px-3.5 py-2 text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-white dark:bg-slate-900 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
              >
                {t(lang, 'cancelBookingBtn')}
              </button>
              <button
                type="button"
                onClick={() => setShowPrint(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-xl hover:bg-blue-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                {t(lang, 'printConfirmation')}
              </button>
            </div>
          )}

          {showReschedule && (
            <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Choose New Date & Time
              </div>
              <div className="flex flex-wrap gap-2">
                {rescheduleDays.map((day) => (
                  <button
                    key={day.dateStr}
                    type="button"
                    disabled={!day.isAvailable}
                    onClick={() => {
                      setNewDate(day.dateStr);
                      setNewStartMin(null);
                    }}
                    className={`px-2.5 py-1.5 text-xs rounded-lg border ${
                      !day.isAvailable
                        ? 'border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                        : newDate === day.dateStr
                          ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                          : 'border-blue-100 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {formatDateDhaka(day.dateStr, lang)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                {slotOptions.map((s) => (
                  <button
                    key={s.startMin}
                    type="button"
                    onClick={() => setNewStartMin(s.startMin)}
                    className={`px-3 py-1.5 text-xs font-mono-tabular rounded-lg border ${
                      newStartMin === s.startMin
                        ? 'bg-[#0B1B3A] dark:bg-[#1D4ED8] text-white border-[#0B1B3A]'
                        : 'border-blue-100 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
                {slotOptions.length === 0 && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    No open slots on this date.
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={newStartMin === null || loading}
                onClick={handleConfirmReschedule}
                className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl disabled:opacity-40"
              >
                Confirm New Time
              </button>
            </div>
          )}
        </div>
      )}

      {showPrint && receiptAsAppointment && (
        <PrintReceiptModal
          mode="confirmation"
          onClose={() => setShowPrint(false)}
          settings={settings}
          lang={lang}
          appointment={receiptAsAppointment}
        />
      )}
    </div>
  );
}
