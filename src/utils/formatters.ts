import type {
  BookingLock,
  DayOfWeekKey,
  Language,
  SalonSettings,
  StaffProfile,
} from '../types/salon';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

/**
 * Formats integer Poisha (1 BDT = 100 Poisha) cleanly in BDT (৳).
 */
export function formatBDT(poisha: number, lang: Language = 'en'): string {
  const safePoisha = Number.isFinite(poisha) ? Math.round(poisha) : 0;
  const negative = safePoisha < 0;
  const absPoisha = Math.abs(safePoisha);
  const taka = absPoisha / 100;
  const hasFraction = absPoisha % 100 !== 0;

  const formatted = taka.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  });

  const displayNum = lang === 'bn' ? toBengaliDigits(formatted) : formatted;
  return `${negative ? '-' : ''}৳${displayNum}`;
}

export function takaToPoisha(takaInput: number | string): number {
  const num = typeof takaInput === 'string' ? parseFloat(takaInput) : takaInput;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function poishaToTaka(poisha: number): number {
  return Math.round(poisha) / 100;
}

/**
 * Asia/Dhaka Timezone Helpers (UTC+6, no DST).
 */
export function getDhakaNowParts(): {
  dateStr: string;
  minutesFromMidnight: number;
  dayKey: DayOfWeekKey;
} {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    weekday: 'short',
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour')) % 24;
  const minute = Number(get('minute'));
  const weekdayMap: Record<string, DayOfWeekKey> = {
    Sun: 'sun',
    Mon: 'mon',
    Tue: 'tue',
    Wed: 'wed',
    Thu: 'thu',
    Fri: 'fri',
    Sat: 'sat',
  };
  return {
    dateStr,
    minutesFromMidnight: hour * 60 + minute,
    dayKey: weekdayMap[get('weekday')] || 'sun',
  };
}

export function getDhakaTodayStr(): string {
  return getDhakaNowParts().dateStr;
}

export function getDayOfWeekKey(dateStr: string): DayOfWeekKey {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));
  const keys: DayOfWeekKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return keys[utcDate.getUTCDay()];
}

export function getNextDaysDhaka(count: number): string[] {
  const todayStr = getDhakaTodayStr();
  const [y, m, d] = todayStr.split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    out.push(`${yy}-${mm}-${dd}`);
  }
  return out;
}

export function formatDateDhaka(dateStr: string, lang: Language = 'en'): string {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 6, 0, 0));
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Dhaka',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

export function minutesToTimeLabel(mins: number, lang: Language = 'en'): string {
  const h24 = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const period = h24 >= 12 ? (lang === 'bn' ? 'PM' : 'PM') : (lang === 'bn' ? 'AM' : 'AM');
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const raw = `${h12}:${String(m).padStart(2, '0')} ${period}`;
  return lang === 'bn' ? toBengaliDigits(raw) : raw;
}

export interface ComputedTimeSlot {
  startMin: number;
  endMin: number;
  label: string;
  availableStaffIds: string[];
}

/**
 * Pure dynamic availability calculator used across Customer Booking, Admin Calendar, and Server Validation.
 */
export function computeAvailableSlots(params: {
  dateStr: string;
  totalDurationMins: number;
  bufferMins: number;
  settings: SalonSettings;
  candidateStaff: StaffProfile[];
  activeLocks: BookingLock[];
  nowMs?: number;
  lang?: Language;
}): ComputedTimeSlot[] {
  const {
    dateStr,
    totalDurationMins,
    bufferMins,
    settings,
    candidateStaff,
    activeLocks,
    nowMs = Date.now(),
    lang = 'en',
  } = params;

  if (!dateStr || totalDurationMins <= 0 || candidateStaff.length === 0) return [];
  const dayKey = getDayOfWeekKey(dateStr);

  // Check salon holidays & weekly off days
  if (settings.weeklyOffDays?.includes(dayKey)) return [];
  if (settings.holidays?.includes(dateStr)) return [];

  const salonDay = settings.openingHours?.[dayKey];
  if (!salonDay || !salonDay.isOpen) return [];

  const dhakaNow = getDhakaNowParts();
  const isToday = dateStr === dhakaNow.dateStr;
  const minAllowedStartMin = isToday
    ? dhakaNow.minutesFromMidnight + (settings.bookingLeadTimeMins ?? 30)
    : 0;

  const interval = Math.max(5, settings.slotIntervalMins || 30);
  const blockSpan = totalDurationMins + Math.max(0, bufferMins);
  const slots: ComputedTimeSlot[] = [];

  for (
    let startMin = salonDay.openMin;
    startMin + totalDurationMins <= salonDay.closeMin;
    startMin += interval
  ) {
    if (startMin < minAllowedStartMin) continue;
    const endMinWithBuffer = Math.min(1440, startMin + blockSpan);
    const serviceEndMin = startMin + totalDurationMins;

    const freeStaffIds: string[] = [];

    for (const barber of candidateStaff) {
      if (!barber.isActive || !barber.isBookable) continue;
      if (barber.offDays?.includes(dayKey)) continue;
      if (barber.leaveDates?.includes(dateStr)) continue;

      const barberDay = barber.workingSchedule?.[dayKey] || salonDay;
      if (!barberDay.isOpen) continue;
      if (startMin < barberDay.openMin || serviceEndMin > barberDay.closeMin) continue;

      // Check break times
      const hitsBreak = (barber.breakTimes || []).some(
        (brk) => startMin < brk.endMin && endMinWithBuffer > brk.startMin
      );
      if (hitsBreak) continue;

      // Check existing confirmed or non-expired held locks
      const hasConflict = activeLocks.some((lock) => {
        if (lock.staffId !== barber.id || lock.dateStr !== dateStr) return false;
        if (lock.status === 'released') return false;
        if (lock.status === 'held' && lock.expiresAtMs <= nowMs) return false;
        return startMin < lock.endMin && endMinWithBuffer > lock.startMin;
      });
      if (hasConflict) continue;

      freeStaffIds.push(barber.id);
    }

    if (freeStaffIds.length > 0) {
      slots.push({
        startMin,
        endMin: serviceEndMin,
        label: minutesToTimeLabel(startMin, lang),
        availableStaffIds: freeStaffIds,
      });
    }
  }

  return slots;
}
