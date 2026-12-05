import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Banknote,
  Calendar as CalIcon,
  CheckCircle,
  Clock,
  CreditCard,
  Package,
  Play,
  Plus,
  QrCode,
  Scissors,
  ShoppingBag,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { STATUS_LABELS } from '../../i18n/translations';
import {
  createAtomicBooking,
  fetchLocksForDate,
  updateAppointmentStatus,
  verifyAppointmentPayment,
} from '../../services/firestoreService';
import type {
  Appointment,
  AuditLog,
  BookingStatus,
  CashSession,
  Expense,
  Language,
  Payment,
  PosSale,
  SalonSettings,
  Service,
  StaffProfile,
  UserAccount,
} from '../../types/salon';
import type { AdminSectionId } from '../../pages/AdminDashboard';
import {
  computeAvailableSlots,
  formatBDT,
  formatDateDhaka,
  getDhakaNowParts,
  getDhakaTodayStr,
  minutesToTimeLabel,
  poishaToTaka,
} from '../../utils/formatters';

interface AdminOverviewProps {
  section: 'dashboard' | 'calendar' | 'queue';
  lang: Language;
  settings: SalonSettings;
  userAccount: UserAccount;
  appointments: Appointment[];
  sales: PosSale[];
  payments: Payment[];
  expenses: Expense[];
  services: Service[];
  staff: StaffProfile[];
  cashSessions: CashSession[];
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
  onNavigateSection: (sec: AdminSectionId) => void;
  onJumpToPos: (appt: Appointment) => void;
}

const CHART_COLORS = ['#1D4ED8', '#0F766E', '#D97706', '#4F46E5', '#0284C7', '#64748B'];

export function AdminOverview({
  section,
  lang,
  settings,
  userAccount,
  appointments,
  sales,
  payments,
  expenses,
  services,
  staff,
  cashSessions,
  auditLogs,
  onRefresh,
  onNavigateSection,
  onJumpToPos,
}: AdminOverviewProps) {
  const todayStr = getDhakaTodayStr();
  const isBarberOnly = userAccount.role === 'barber';
  const visibleAppointments = useMemo(() => {
    if (isBarberOnly && userAccount.staffId) {
      return appointments.filter((a) => a.staffId === userAccount.staffId);
    }
    return appointments;
  }, [appointments, isBarberOnly, userAccount.staffId]);

  const openSession = useMemo(
    () => cashSessions.find((cs) => cs.status === 'open') || null,
    [cashSessions]
  );

  // Dashboard chart timeframe
  const [trendRange, setTrendRange] = useState<7 | 14 | 30>(7);

  // Calendar state
  const [calView, setCalView] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [calDate, setCalDate] = useState(todayStr);
  const [barberFilter, setBarberFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedApptId, setSelectedApptId] = useState<string | null>(null);
  const [showManualModal, setShowManualModal] = useState<'admin' | 'walk_in' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const selectedAppt = useMemo(
    () => (selectedApptId ? visibleAppointments.find((a) => a.id === selectedApptId) || null : null),
    [visibleAppointments, selectedApptId]
  );

  // Manual / Walk-in Booking Modal Form
  const [mCustomerName, setMCustomerName] = useState('');
  const [mCustomerPhone, setMCustomerPhone] = useState('');
  const [mServiceId, setMServiceId] = useState(services[0]?.id || '');
  const [mStaffId, setMStaffId] = useState(staff[0]?.id || '');
  const [mDateStr, setMDateStr] = useState(todayStr);
  const [mStartMin, setMStartMin] = useState<number>(
    Math.max(600, Math.round((getDhakaNowParts().minutesFromMidnight + 15) / 15) * 15)
  );
  const [mNotes, setMNotes] = useState('');

  useEffect(() => {
    if (!mServiceId && services.length > 0) setMServiceId(services[0].id);
  }, [mServiceId, services]);

  useEffect(() => {
    if (!mStaffId && staff.length > 0) setMStaffId(staff[0].id);
  }, [mStaffId, staff]);

  // -------------------------------------------------------------------------
  // Dashboard KPI Calculations (100% Real Database Records)
  // -------------------------------------------------------------------------
  const kpis = useMemo(() => {
    const todayAppts = visibleAppointments.filter((a) => a.dateStr === todayStr);
    const completedToday = todayAppts.filter((a) => a.status === 'completed').length;
    const waitingNow = todayAppts.filter((a) =>
      ['checked_in', 'waiting'].includes(a.status)
    ).length;
    const inServiceNow = todayAppts.filter((a) => a.status === 'in_service').length;
    const cancelledToday = todayAppts.filter((a) => a.status === 'cancelled').length;

    const todaySales = sales.filter((s) => s.dateStr === todayStr && s.paymentStatus !== 'void');
    let serviceSalesPoisha = 0;
    let productSalesPoisha = 0;
    for (const sale of todaySales) {
      for (const item of sale.items || []) {
        if (item.itemType === 'product') productSalesPoisha += item.lineTotalPoisha;
        else serviceSalesPoisha += item.lineTotalPoisha;
      }
    }
    const totalExpensesToday = expenses
      .filter((e) => e.dateStr === todayStr)
      .reduce((sum, e) => sum + e.amountPoisha, 0);
    const activeBarbers = staff.filter((s) => s.isActive && s.isBookable).length;

    return {
      todayBookings: todayAppts.length,
      completedToday,
      waitingNow,
      inServiceNow,
      cancelledToday,
      serviceSalesPoisha,
      productSalesPoisha,
      totalSalesTodayPoisha: serviceSalesPoisha + productSalesPoisha,
      totalExpensesToday,
      activeBarbers,
    };
  }, [visibleAppointments, sales, expenses, staff, todayStr]);

  const pendingQrVerifications = useMemo(
    () =>
      visibleAppointments.filter(
        (a) => a.paymentTrxId && a.paymentVerificationStatus === 'pending_manual'
      ),
    [visibleAppointments]
  );

  const revenueTrendData = useMemo(() => {
    const map = new Map<string, { date: string; shortDate: string; revenue: number; appointments: number }>();
    for (const s of sales) {
      if (s.paymentStatus === 'void') continue;
      const cur = map.get(s.dateStr) || {
        date: s.dateStr,
        shortDate: s.dateStr.slice(5),
        revenue: 0,
        appointments: 0,
      };
      cur.revenue += poishaToTaka(s.totalPoisha - (s.refundedPoisha || 0));
      map.set(s.dateStr, cur);
    }
    for (const a of visibleAppointments) {
      const cur = map.get(a.dateStr) || {
        date: a.dateStr,
        shortDate: a.dateStr.slice(5),
        revenue: 0,
        appointments: 0,
      };
      cur.appointments += 1;
      map.set(a.dateStr, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-trendRange);
  }, [sales, visibleAppointments, trendRange]);

  const paymentBreakdownData = useMemo(() => {
    const totals: Record<string, number> = {};
    let sumTaka = 0;
    for (const p of payments) {
      if (p.direction !== 'inflow') continue;
      const taka = poishaToTaka(p.amountPoisha);
      totals[p.method] = (totals[p.method] || 0) + taka;
      sumTaka += taka;
    }
    return {
      totalTaka: sumTaka,
      items: Object.entries(totals)
        .map(([name, value]) => ({
          name: name.replace('_', ' ').toUpperCase(),
          value,
          share: sumTaka > 0 ? Math.round((value / sumTaka) * 100) : 0,
        }))
        .sort((a, b) => b.value - a.value),
    };
  }, [payments]);

  const barberPerformanceData = useMemo(() => {
    const perf: Record<string, { id: string; name: string; count: number; revenue: number }> = {};
    for (const b of staff) {
      perf[b.id] = { id: b.id, name: b.name, count: 0, revenue: 0 };
    }
    for (const a of visibleAppointments) {
      if (a.status === 'cancelled' || a.status === 'no_show') continue;
      if (!perf[a.staffId]) {
        perf[a.staffId] = { id: a.staffId, name: a.staffName || a.staffId, count: 0, revenue: 0 };
      }
      perf[a.staffId].count += 1;
      perf[a.staffId].revenue += poishaToTaka(a.totalPricePoisha);
    }
    const list = Object.values(perf).sort((a, b) => b.revenue - a.revenue);
    const maxRev = Math.max(1, ...list.map((x) => x.revenue));
    return list.map((x) => ({ ...x, pct: Math.round((x.revenue / maxRev) * 100) }));
  }, [staff, visibleAppointments]);

  const popularServices = useMemo(() => {
    const counts: Record<string, { name: string; count: number; revenuePoisha: number }> = {};
    for (const a of visibleAppointments) {
      if (a.status === 'cancelled') continue;
      for (const s of a.serviceSummary || []) {
        const key = s.serviceId || s.name;
        if (!counts[key]) counts[key] = { name: s.name, count: 0, revenuePoisha: 0 };
        counts[key].count += 1;
        counts[key].revenuePoisha += s.pricePoisha;
      }
    }
    const list = Object.values(counts).sort((a, b) => b.count - a.count).slice(0, 5);
    const maxCount = Math.max(1, ...list.map((x) => x.count));
    return list.map((x) => ({ ...x, pct: Math.round((x.count / maxCount) * 100) }));
  }, [visibleAppointments]);

  const handleStatusChange = async (appt: Appointment, next: BookingStatus) => {
    setActionBusy(true);
    setActionError('');
    try {
      await updateAppointmentStatus(appt, next, userAccount.uid);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleVerifyPayment = async (apptId: string, status: 'verified' | 'rejected') => {
    setActionBusy(true);
    setActionError('');
    try {
      await verifyAppointmentPayment(apptId, status, userAccount.uid);
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Payment verification update failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateManualBooking = async () => {
    setActionError('');
    const svc = services.find((s) => s.id === mServiceId);
    const barber = staff.find((b) => b.id === mStaffId);
    if (!svc || !barber) {
      setActionError('Select both a valid service and barber.');
      return;
    }
    if (mCustomerName.trim().length < 2 || mCustomerPhone.replace(/[^\d]/g, '').length < 6) {
      setActionError('Enter customer name and valid phone number.');
      return;
    }

    setActionBusy(true);
    try {
      const targetDate = showManualModal === 'walk_in' ? todayStr : mDateStr;
      const locks = await fetchLocksForDate(targetDate);
      const bufferMins = svc.bufferMins ?? settings.defaultBufferMins ?? 5;
      let slotMin = Math.round(mStartMin / 15) * 15;

      if (showManualModal === 'walk_in') {
        const openSlots = computeAvailableSlots({
          dateStr: targetDate,
          totalDurationMins: svc.durationMins,
          bufferMins,
          settings: { ...settings, bookingLeadTimeMins: 0 },
          candidateStaff: [barber],
          activeLocks: locks,
          lang,
        });
        if (openSlots.length === 0) {
          throw new Error(`${barber.name} has no remaining open slots today.`);
        }
        slotMin = openSlots[0].startMin;
      } else {
        const validSlots = computeAvailableSlots({
          dateStr: targetDate,
          totalDurationMins: svc.durationMins,
          bufferMins,
          settings: { ...settings, bookingLeadTimeMins: 0, slotIntervalMins: 15 },
          candidateStaff: [barber],
          activeLocks: locks,
          lang,
        });
        if (!validSlots.some((s) => s.startMin === slotMin)) {
          throw new Error(
            `${barber.name} is unavailable at ${minutesToTimeLabel(slotMin)} on ${targetDate} (check off-days, holidays, break times, hours, or conflicts).`
          );
        }
      }

      await createAtomicBooking({
        source: showManualModal === 'walk_in' ? 'walk_in' : 'admin',
        customerName: mCustomerName.trim(),
        customerPhone: mCustomerPhone.trim(),
        staff: barber,
        services: [svc],
        dateStr: targetDate,
        startMin: slotMin,
        settings,
        notes: mNotes,
        initialStatus: showManualModal === 'walk_in' ? 'waiting' : 'confirmed',
        isDemo: Boolean(barber.isDemo),
      });

      setShowManualModal(null);
      setMCustomerName('');
      setMCustomerPhone('');
      setMNotes('');
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create booking.');
    } finally {
      setActionBusy(false);
    }
  };

  const calendarAppointments = useMemo(() => {
    return visibleAppointments
      .filter((a) => {
        if (barberFilter !== 'all' && a.staffId !== barberFilter) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        if (calView === 'daily') return a.dateStr === calDate;
        if (calView === 'weekly') {
          const d = new Date(calDate + 'T06:00:00Z');
          const t = new Date(a.dateStr + 'T06:00:00Z');
          const diffDays = (t.getTime() - d.getTime()) / (86400 * 1000);
          return diffDays >= 0 && diffDays < 7;
        }
        return a.dateStr.slice(0, 7) === calDate.slice(0, 7);
      })
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr) || a.startMin - b.startMin);
  }, [visibleAppointments, barberFilter, statusFilter, calView, calDate]);

  const liveQueue = useMemo(() => {
    return visibleAppointments
      .filter(
        (a) =>
          a.dateStr === todayStr &&
          ['pending', 'confirmed', 'checked_in', 'waiting', 'in_service'].includes(a.status)
      )
      .sort((a, b) => a.startMin - b.startMin);
  }, [visibleAppointments, todayStr]);

  // -------------------------------------------------------------------------
  // SECTION 1: COMMAND DASHBOARD OVERVIEW
  // -------------------------------------------------------------------------
  if (section === 'dashboard') {
    const kpiCards = [
      {
        label: lang === 'bn' ? 'আজকের বুকিং' : "Today's Bookings",
        val: String(kpis.todayBookings),
        sub: `${kpis.completedToday} completed · ${kpis.inServiceNow} in chair`,
        icon: CalIcon,
        tone: 'bg-blue-50 text-[#1D4ED8] border-blue-100',
      },
      {
        label: lang === 'bn' ? 'অপেক্ষমাণ গ্রাহক' : 'Waiting Queue',
        val: String(kpis.waitingNow),
        sub: `${liveQueue.length} active today`,
        icon: Clock,
        tone: 'bg-amber-50 text-amber-700 border-amber-100',
      },
      {
        label: lang === 'bn' ? 'সম্পন্ন সেবা' : 'Completed Cuts',
        val: String(kpis.completedToday),
        sub: `${kpis.cancelledToday} cancelled today`,
        icon: CheckCircle,
        tone: 'bg-emerald-50 text-emerald-700 border-emerald-100',
      },
      {
        label: lang === 'bn' ? 'সক্রিয় বার্বার' : 'Active Barbers',
        val: String(kpis.activeBarbers),
        sub: `${staff.length} total staff profiles`,
        icon: Users,
        tone: 'bg-indigo-50 text-indigo-700 border-indigo-100',
      },
      {
        label: lang === 'bn' ? 'সার্ভিস বিক্রয় (আজ)' : "Today's Service Sales",
        val: formatBDT(kpis.serviceSalesPoisha, lang),
        sub: 'Settled salon services',
        icon: Scissors,
        tone: 'bg-sky-50 text-sky-700 border-sky-100',
      },
      {
        label: lang === 'bn' ? 'প্রোডাক্ট বিক্রয়' : 'Retail Product Sales',
        val: formatBDT(kpis.productSalesPoisha, lang),
        sub: 'Grooming shelf sales',
        icon: Package,
        tone: 'bg-teal-50 text-teal-700 border-teal-100',
      },
      {
        label: lang === 'bn' ? 'মোট বিক্রয় (আজ)' : 'Total Revenue (Today)',
        val: formatBDT(kpis.totalSalesTodayPoisha, lang),
        sub: `Net after exp: ${formatBDT(kpis.totalSalesTodayPoisha - kpis.totalExpensesToday, lang)}`,
        icon: TrendingUp,
        tone: 'bg-blue-50 text-[#0B1B3A] border-blue-200',
      },
      {
        label: lang === 'bn' ? 'আজকের খরচ' : "Today's Expenses",
        val: formatBDT(kpis.totalExpensesToday, lang),
        sub: openSession
          ? `Drawer expected: ${formatBDT(openSession.expectedClosingPoisha, lang)}`
          : 'Cash shift not opened',
        icon: Wallet,
        tone: 'bg-rose-50 text-rose-700 border-rose-100',
      },
    ];

    return (
      <div className="space-y-6">
        {/* Royal Navy Command Hero */}
        <section className="rounded-2xl bg-gradient-to-br from-[#0B1B3A] via-[#132C5C] to-[#1D4ED8] text-white p-6 md:p-7 shadow-lg shadow-blue-950/15 border border-blue-400/20">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-sky-300">
                {formatDateDhaka(todayStr, lang)} · Asia/Dhaka
                {isBarberOnly
                  ? lang === 'bn'
                    ? ' · স্টাফ চেয়ার পোর্টাল'
                    : ' · Staff Chair Portal'
                  : ''}
              </div>
              <h2 className="font-display text-2xl md:text-3xl font-semibold text-white tracking-tight">
                {lang === 'bn'
                  ? `স্বাগতম, ${userAccount.displayName}`
                  : `Welcome back, ${userAccount.displayName}`}
              </h2>
              <p className="text-xs md:text-sm text-blue-100/90 max-w-2xl">
                {isBarberOnly
                  ? lang === 'bn'
                    ? `আপনার চেয়ারে আজ ${kpis.todayBookings}টি বুকিং এবং ${liveQueue.length}জন গ্রাহক লাইভ কিউতে আছেন।`
                    : `Your chair schedule has ${kpis.todayBookings} booking(s) today (${kpis.inServiceNow} in chair, ${kpis.waitingNow} waiting).`
                  : lang === 'bn'
                    ? `আজ ${kpis.todayBookings}টি বুকিং এবং ${liveQueue.length}জন গ্রাহক লাইভ কিউতে আছেন।`
                    : `${kpis.todayBookings} scheduled bookings today, ${kpis.inServiceNow} in chair, and ${kpis.waitingNow} waiting at reception.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {!isBarberOnly && (
                <div className="px-4 py-2.5 rounded-xl bg-white/10 border border-white/15 backdrop-blur-xs">
                  <div className="text-[11px] text-sky-200">
                    {openSession ? 'Active Cash Drawer' : 'Cash Register'}
                  </div>
                  <div className="font-mono-tabular text-sm font-bold text-white">
                    {openSession
                      ? formatBDT(openSession.expectedClosingPoisha, lang)
                      : 'Shift Closed'}
                  </div>
                </div>
              )}
              {!isBarberOnly && (
                <button
                  type="button"
                  onClick={() => onNavigateSection('pos')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0B1B3A] hover:bg-sky-50 text-xs font-bold shadow-sm transition-colors whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 text-[#1D4ED8]" />
                  {lang === 'bn' ? 'নতুন বিল (POS)' : 'New POS Bill'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigateSection('queue')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Clock className="w-4 h-4 text-sky-300" />
                {lang === 'bn' ? 'লাইভ কিউ' : 'Live Queue'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {actionError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
            {actionError}
          </div>
        )}

        {/* Pending Bangla QR Verification Alert Strip (Real DB Queue) */}
        {!isBarberOnly && pendingQrVerifications.length > 0 && (
          <section className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 md:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
                <QrCode className="w-4 h-4 text-amber-700" />
                <span>
                  {pendingQrVerifications.length} Online Bangla QR / MFS Payment
                  {pendingQrVerifications.length > 1 ? 's' : ''} Pending Desk Verification
                </span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('calendar')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Open Calendar →
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingQrVerifications.slice(0, 4).map((appt) => (
                <div
                  key={appt.id}
                  className="bg-white border border-amber-200/80 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900">
                      {appt.customerName} ·{' '}
                      <span className="font-mono-tabular text-[#1D4ED8]">{appt.bookingCode}</span>
                    </div>
                    <div className="text-slate-600 font-mono-tabular mt-0.5">
                      {(appt.paymentMethod || 'bkash').toUpperCase()} · TrxID:{' '}
                      <strong>{appt.paymentTrxId}</strong> · {formatBDT(appt.totalPricePoisha, lang)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleVerifyPayment(appt.id, 'verified')}
                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleVerifyPayment(appt.id, 'rejected')}
                      className="px-2.5 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg font-semibold disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 8-Card KPI Bento Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {kpiCards.map((k) => {
            const Icon = k.icon;
            return (
              <div
                key={k.label}
                className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-5 flex flex-col justify-between shadow-[0_1px_2px_rgba(11,27,58,0.04)] hover:border-blue-200 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 leading-snug">{k.label}</span>
                  <span
                    className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${k.tone}`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-3">
                  <div className="font-mono-tabular text-2xl font-bold text-[#0B1B3A] tracking-tight">
                    {k.val}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1 truncate">{k.sub}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Charts Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-[#0B1B3A]">
                  Revenue & Appointment Trend (BDT)
                </h3>
                <p className="text-xs text-slate-500">
                  Settled POS revenue vs booked chair volume
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs">
                {([7, 14, 30] as const).map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setTrendRange(days)}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      trendRange === days
                        ? 'bg-white text-[#1D4ED8] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {days}D
                  </button>
                ))}
              </div>
            </div>
            <div className="h-64">
              {revenueTrendData.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-xs text-slate-400">
                  <TrendingUp className="w-6 h-6 text-slate-300" />
                  <span>
                    No settled transactions yet. Complete a booking or POS sale to populate trends.
                  </span>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revenueAreaBlue" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `৳${v}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0B1B3A',
                        border: 'none',
                        borderRadius: '12px',
                        color: '#fff',
                        fontSize: '12px',
                      }}
                      formatter={(val: unknown, name: unknown) => [
                        name === 'Revenue (৳)'
                          ? `৳${Number(val || 0).toLocaleString()}`
                          : `${Number(val || 0)} bookings`,
                        String(name),
                      ]}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      name="Revenue (৳)"
                      stroke="#1D4ED8"
                      strokeWidth={2.5}
                      fill="url(#revenueAreaBlue)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-[0_1px_2px_rgba(11,27,58,0.04)] flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0B1B3A]">Payment Method Mix</h3>
              <p className="text-xs text-slate-500">Cash vs bKash, Nagad, Bank & Card</p>
            </div>
            {paymentBreakdownData.items.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-xs text-slate-400 gap-2">
                <CreditCard className="w-6 h-6 text-slate-300" />
                <span>No payments recorded yet.</span>
              </div>
            ) : (
              <>
                <div className="h-44 relative my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={paymentBreakdownData.items}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={74}
                        paddingAngle={2}
                      >
                        {paymentBreakdownData.items.map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v: unknown) => `৳${Number(v || 0).toLocaleString()}`}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px] text-slate-500 font-medium">Total Inflow</span>
                    <span className="font-mono-tabular text-sm font-bold text-[#0B1B3A]">
                      ৳{paymentBreakdownData.totalTaka.toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="space-y-1.5 text-xs pt-2 border-t border-slate-100">
                  {paymentBreakdownData.items.slice(0, 4).map((item, idx) => (
                    <div key={item.name} className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-slate-700">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        {item.name}
                      </span>
                      <span className="font-mono-tabular font-semibold text-slate-900">
                        ৳{item.value.toLocaleString()} ({item.share}%)
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Performance & Lists Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Barber Utilization & Revenue */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1B3A]">Barber Chair Performance</h3>
              <button
                type="button"
                onClick={() => onNavigateSection('barbers')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Manage
              </button>
            </div>
            <div className="space-y-3 text-xs">
              {barberPerformanceData.map((b) => (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-slate-900">{b.name}</div>
                    <div className="font-mono-tabular text-slate-700">
                      <strong>৳{b.revenue.toLocaleString()}</strong> · {b.count} appts
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0B1B3A] to-[#1D4ED8]"
                      style={{ width: `${Math.max(4, b.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
              {barberPerformanceData.length === 0 && (
                <p className="text-slate-400">No barber data recorded yet.</p>
              )}
            </div>
          </div>

          {/* Popular Services */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1B3A]">Top Grooming Services</h3>
              <button
                type="button"
                onClick={() => onNavigateSection('services')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                Catalog
              </button>
            </div>
            {popularServices.length === 0 ? (
              <p className="text-xs text-slate-400">No service booking volume recorded yet.</p>
            ) : (
              <div className="space-y-3 text-xs">
                {popularServices.map((s) => (
                  <div key={s.name} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{s.name}</span>
                      <span className="font-mono-tabular text-slate-700 shrink-0">
                        {s.count}x · {formatBDT(s.revenuePoisha, lang)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-600"
                        style={{ width: `${Math.max(6, s.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Desk Queue & Activity */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1B3A]">Live Queue & Studio Log</h3>
              <button
                type="button"
                onClick={() => onNavigateSection('calendar')}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline"
              >
                All Bookings
              </button>
            </div>
            <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
              {liveQueue.slice(0, 4).map((a) => (
                <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{a.customerName}</div>
                    <div className="text-slate-500 font-mono-tabular">
                      {minutesToTimeLabel(a.startMin, lang)} · {a.staffName}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 border rounded-md text-[10px] font-semibold ${
                        STATUS_LABELS[a.status]?.colorClass || ''
                      }`}
                    >
                      {STATUS_LABELS[a.status]?.en}
                    </span>
                    {!isBarberOnly && (
                      <button
                        type="button"
                        onClick={() => onJumpToPos(a)}
                        className="px-2 py-1 bg-slate-900 hover:bg-[#1D4ED8] text-white rounded-md text-[10px] font-semibold transition-colors"
                      >
                        POS
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {auditLogs.slice(0, 4).map((log) => (
                <div key={log.id} className="py-2 text-slate-600">
                  <span className="font-semibold text-slate-800">{log.action}</span> ·{' '}
                  <span>{log.details || log.entityId}</span>
                </div>
              ))}
              {liveQueue.length === 0 && auditLogs.length === 0 && (
                <p className="py-6 text-center text-slate-400">
                  No upcoming appointments today.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // SECTION 2: APPOINTMENT CALENDAR
  // -------------------------------------------------------------------------
  if (section === 'calendar') {
    const confirmedCount = calendarAppointments.filter((a) => a.status === 'confirmed').length;
    const inChairCount = calendarAppointments.filter((a) => a.status === 'in_service').length;
    const completedCount = calendarAppointments.filter((a) => a.status === 'completed').length;
    const pendingQrInView = calendarAppointments.filter(
      (a) => a.paymentTrxId && a.paymentVerificationStatus === 'pending_manual'
    ).length;

    return (
      <div className="space-y-5">
        {/* Calendar KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5">
            <div className="text-slate-500">In Current View</div>
            <div className="font-mono-tabular text-xl font-bold text-[#0B1B3A] mt-1">
              {calendarAppointments.length}
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5">
            <div className="text-slate-500">Confirmed / Waiting</div>
            <div className="font-mono-tabular text-xl font-bold text-[#1D4ED8] mt-1">
              {confirmedCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5">
            <div className="text-slate-500">In Chair / Completed</div>
            <div className="font-mono-tabular text-xl font-bold text-emerald-700 mt-1">
              {inChairCount} / {completedCount}
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-3.5">
            <div className="text-slate-500">Pending Bangla QR</div>
            <div className="font-mono-tabular text-xl font-bold text-amber-700 mt-1">
              {pendingQrInView}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(['daily', 'weekly', 'monthly'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setCalView(v)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                    calView === v ? 'bg-white text-[#1D4ED8] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={calDate}
              onChange={(e) => setCalDate(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl font-mono-tabular bg-white"
            />
            {!isBarberOnly && (
              <select
                value={barberFilter}
                onChange={(e) => setBarberFilter(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ colorScheme: 'light' }}
              >
                <option value="all">All Barbers</option>
                {staff.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ colorScheme: 'light' }}
            >
              <option value="all">All Statuses</option>
              {Object.keys(STATUS_LABELS).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st].en}
                </option>
              ))}
            </select>
          </div>

          {!isBarberOnly && (
            <button
              type="button"
              onClick={() => {
                setActionError('');
                setShowManualModal('admin');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] shadow-xs whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              New Manual Booking
            </button>
          )}
        </div>

        {actionError && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
            {actionError}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/60">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1B3A]">
                <CalIcon className="w-4 h-4 text-[#1D4ED8]" />
                Schedule ({calendarAppointments.length})
              </div>
              <span className="text-xs text-slate-500 font-mono-tabular">
                {formatDateDhaka(calDate, lang)}
              </span>
            </div>

            {calendarAppointments.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <CalIcon className="w-7 h-7 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-600">
                  No appointments match the selected filter and date range.
                </div>
                {!isBarberOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionError('');
                      setShowManualModal('admin');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Booking for {calDate}
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-3 px-4 font-semibold">Code & Time</th>
                      <th className="py-3 px-4 font-semibold">Customer</th>
                      <th className="py-3 px-4 font-semibold">Barber & Services</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {calendarAppointments.map((a) => (
                      <tr
                        key={a.id}
                        onClick={() => setSelectedApptId(a.id)}
                        className={`cursor-pointer hover:bg-blue-50/40 transition-colors ${
                          selectedAppt?.id === a.id ? 'bg-blue-50/80' : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-mono-tabular">
                          <div className="font-bold text-[#0B1B3A]">{a.bookingCode}</div>
                          <div className="text-slate-500">
                            {a.dateStr} · {minutesToTimeLabel(a.startMin, lang)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{a.customerName}</div>
                          <div className="text-slate-500 font-mono-tabular">{a.customerPhone}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800">{a.staffName}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                            {(a.serviceSummary || []).map((s) => s.name).join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`inline-block px-2 py-0.5 border rounded-md text-[11px] font-semibold ${
                                STATUS_LABELS[a.status]?.colorClass || ''
                              }`}
                            >
                              {STATUS_LABELS[a.status]?.en || a.status}
                            </span>
                            {a.paymentVerificationStatus === 'pending_manual' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                QR Pending
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#0B1B3A]">
                          {formatBDT(a.totalPricePoisha, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Appointment Inspector Panel */}
          <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)] h-fit">
            <h3 className="text-sm font-bold text-[#0B1B3A] border-b border-slate-200 pb-2.5 flex items-center justify-between">
              <span>Appointment Inspector</span>
              {selectedAppt && (
                <button
                  type="button"
                  onClick={() => setSelectedApptId(null)}
                  className="text-slate-400 hover:text-slate-700"
                  aria-label="Clear selection"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </h3>
            {!selectedAppt ? (
              <div className="py-8 text-center space-y-2 text-xs text-slate-500">
                <UserCheck className="w-6 h-6 text-slate-300 mx-auto" />
                <p>
                  Select any appointment row to inspect service details, verify Bangla QR, or
                  advance chair progress.
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-mono-tabular text-sm font-bold text-[#1D4ED8]">
                    {selectedAppt.bookingCode}
                  </span>
                  <span
                    className={`px-2 py-0.5 border rounded-md font-semibold ${
                      STATUS_LABELS[selectedAppt.status]?.colorClass || ''
                    }`}
                  >
                    {STATUS_LABELS[selectedAppt.status]?.en}
                  </span>
                </div>

                <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-1.5 text-slate-600">
                  <div className="flex justify-between">
                    <span>Customer</span>
                    <strong className="text-slate-900">{selectedAppt.customerName}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Phone</span>
                    <span className="font-mono-tabular text-slate-900">
                      {selectedAppt.customerPhone}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Barber</span>
                    <strong className="text-slate-900">{selectedAppt.staffName}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Slot</span>
                    <span className="font-mono-tabular text-slate-900">
                      {selectedAppt.dateStr} · {minutesToTimeLabel(selectedAppt.startMin)} –{' '}
                      {minutesToTimeLabel(selectedAppt.endMin)}
                    </span>
                  </div>
                  <div className="pt-1 border-t border-slate-200/70">
                    <span className="text-slate-500">Services: </span>
                    <span className="text-slate-900 font-medium">
                      {(selectedAppt.serviceSummary || []).map((s) => s.name).join(', ')}
                    </span>
                  </div>
                  {selectedAppt.haircutPreference && (
                    <div>
                      <span className="text-slate-500">Style Note: </span>
                      <span className="text-slate-900">{selectedAppt.haircutPreference}</span>
                    </div>
                  )}
                </div>

                {(selectedAppt.paymentMethod ||
                  selectedAppt.paymentTrxId ||
                  selectedAppt.paymentVerificationStatus) && (
                  <div className="p-3.5 bg-blue-50/50 border border-blue-200/80 rounded-xl space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#0B1B3A] uppercase text-[11px]">
                        Payment: {selectedAppt.paymentMethod || 'cash'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                          selectedAppt.paymentVerificationStatus === 'verified'
                            ? 'bg-emerald-100 text-emerald-800'
                            : selectedAppt.paymentVerificationStatus === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : selectedAppt.paymentVerificationStatus === 'pending_manual'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {selectedAppt.paymentVerificationStatus || 'unpaid'}
                      </span>
                    </div>
                    {selectedAppt.paymentTrxId && (
                      <div className="font-mono-tabular text-[11px] text-slate-700">
                        TrxID: <strong>{selectedAppt.paymentTrxId}</strong>
                        {selectedAppt.paymentSenderLast4 && (
                          <span> · Last 4: {selectedAppt.paymentSenderLast4}</span>
                        )}
                      </div>
                    )}
                    {!isBarberOnly &&
                      selectedAppt.paymentTrxId &&
                      selectedAppt.paymentVerificationStatus !== 'verified' && (
                        <div className="flex gap-2 pt-1">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => void handleVerifyPayment(selectedAppt.id, 'verified')}
                            className="flex-1 py-1.5 px-2 bg-emerald-600 text-white rounded-lg text-[11px] font-semibold hover:bg-emerald-700 disabled:opacity-50"
                          >
                            Verify TrxID
                          </button>
                          {selectedAppt.paymentVerificationStatus !== 'rejected' && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleVerifyPayment(selectedAppt.id, 'rejected')}
                              className="py-1.5 px-2.5 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-semibold hover:bg-rose-50 disabled:opacity-50"
                            >
                              Reject
                            </button>
                          )}
                        </div>
                      )}
                  </div>
                )}

                {selectedAppt.status !== 'completed' &&
                  selectedAppt.status !== 'cancelled' &&
                  selectedAppt.status !== 'no_show' && (
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selectedAppt, 'checked_in')}
                        className="py-2 px-2 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-xl font-semibold hover:bg-indigo-100"
                      >
                        Check In
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selectedAppt, 'in_service')}
                        className="py-2 px-2 bg-blue-50 text-[#1D4ED8] border border-blue-200 rounded-xl font-semibold hover:bg-blue-100"
                      >
                        Start Service
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selectedAppt, 'completed')}
                        className="py-2 px-2 bg-emerald-600 text-white rounded-xl font-semibold hover:bg-emerald-700"
                      >
                        Complete
                      </button>
                      {!isBarberOnly && (
                        <button
                          type="button"
                          onClick={() => onJumpToPos(selectedAppt)}
                          className="py-2 px-2 bg-[#0B1B3A] text-white rounded-xl font-semibold hover:bg-[#1D4ED8] transition-colors"
                        >
                          POS Checkout
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selectedAppt, 'cancelled')}
                        className="py-2 px-2 border border-rose-200 text-rose-700 rounded-xl font-semibold hover:bg-rose-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(selectedAppt, 'no_show')}
                        className="py-2 px-2 border border-slate-300 text-slate-700 rounded-xl font-semibold hover:bg-slate-100"
                      >
                        No Show
                      </button>
                    </div>
                  )}

                {selectedAppt.statusHistory && selectedAppt.statusHistory.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <div className="font-bold text-slate-700">Status History</div>
                    <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-slate-500">
                      {selectedAppt.statusHistory.map((h, i) => (
                        <div key={i}>
                          <span className="font-semibold text-slate-800">{h.status}</span> ·{' '}
                          {h.note || ''}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Manual Booking Modal */}
        {showManualModal && (
          <div className="fixed inset-0 z-50 bg-[#0B1B3A]/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#0B1B3A]">
                  {showManualModal === 'walk_in' ? 'Add Walk-In Customer' : 'Create Manual Appointment'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowManualModal(null)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {actionError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                  {actionError}
                </div>
              )}
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Customer Name *"
                  value={mCustomerName}
                  onChange={(e) => setMCustomerName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
                <input
                  type="tel"
                  placeholder="Mobile Number *"
                  value={mCustomerPhone}
                  onChange={(e) => setMCustomerPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
                />
                <select
                  value={mServiceId}
                  onChange={(e) => setMServiceId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatBDT(s.pricePoisha, lang)} · {s.durationMins}m)
                    </option>
                  ))}
                </select>
                <select
                  value={mStaffId}
                  onChange={(e) => setMStaffId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  {staff.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                {showManualModal === 'admin' && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="date"
                      value={mDateStr}
                      onChange={(e) => setMDateStr(e.target.value)}
                      className="px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
                    />
                    <input
                      type="time"
                      value={`${String(Math.floor(mStartMin / 60)).padStart(2, '0')}:${String(mStartMin % 60).padStart(2, '0')}`}
                      onChange={(e) => {
                        const [hh, mm] = e.target.value.split(':').map(Number);
                        if (Number.isFinite(hh) && Number.isFinite(mm)) setMStartMin(hh * 60 + mm);
                      }}
                      className="px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
                    />
                  </div>
                )}
                <input
                  type="text"
                  placeholder="Notes (optional)"
                  value={mNotes}
                  onChange={(e) => setMNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowManualModal(null)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-xl hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={handleCreateManualBooking}
                  className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl"
                >
                  {actionBusy ? 'Saving...' : 'Save Booking'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // SECTION 3: WALK-IN & LIVE QUEUE
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-[#0B1B3A]">
              Live Chair & Walk-In Queue ({formatDateDhaka(todayStr, lang)})
            </h3>
            <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#1D4ED8] font-mono-tabular text-xs font-bold">
              {liveQueue.length} Active
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Synchronized with online appointments and atomic barber locks—zero conflicting schedules.
          </p>
        </div>
        {!isBarberOnly && (
          <button
            type="button"
            onClick={() => {
              setActionError('');
              setShowManualModal('walk_in');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] shadow-xs whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" />
            Add Walk-In Customer
          </button>
        )}
      </div>

      {actionError && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
          {actionError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {liveQueue.length === 0 ? (
          <div className="md:col-span-3 bg-white border border-slate-200/90 rounded-2xl p-12 text-center space-y-3">
            <Banknote className="w-7 h-7 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-600">
              No customers currently waiting or in service today.
            </div>
            {!isBarberOnly && (
              <button
                type="button"
                onClick={() => {
                  setActionError('');
                  setShowManualModal('walk_in');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF]"
              >
                <UserPlus className="w-3.5 h-3.5" /> Assign First Walk-In
              </button>
            )}
          </div>
        ) : (
          liveQueue.map((item, idx) => {
            const nowMin = getDhakaNowParts().minutesFromMidnight;
            const waitEst = Math.max(0, item.startMin - nowMin);
            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-col justify-between space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)] hover:border-blue-200 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-bold text-[#1D4ED8] bg-blue-50 px-2.5 py-1 rounded-lg">
                      #{idx + 1} · {item.bookingCode}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-semibold border rounded-md ${
                        STATUS_LABELS[item.status]?.colorClass || ''
                      }`}
                    >
                      {STATUS_LABELS[item.status]?.en}
                    </span>
                  </div>
                  <div>
                    <h4 className="text-base font-bold text-[#0B1B3A]">{item.customerName}</h4>
                    <div className="text-xs text-slate-500 font-mono-tabular">
                      {item.customerPhone}
                    </div>
                  </div>
                  <div className="text-xs text-slate-600 space-y-1 bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div>
                      Barber: <strong className="text-slate-900">{item.staffName}</strong>
                    </div>
                    <div>
                      Services: {(item.serviceSummary || []).map((s) => s.name).join(', ')}
                    </div>
                    <div className="flex items-center gap-1.5 font-mono-tabular text-slate-700 pt-0.5">
                      <Clock className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>
                        Slot {minutesToTimeLabel(item.startMin, lang)} ·{' '}
                        {item.status === 'in_service' ? 'In Chair Now' : `Est. Wait ${waitEst}m`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100 text-xs">
                  {item.status !== 'in_service' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => handleStatusChange(item, 'in_service')}
                      className="inline-flex items-center gap-1 px-3 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl font-semibold"
                    >
                      <Play className="w-3 h-3" /> Start Service
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleStatusChange(item, 'completed')}
                    className="inline-flex items-center gap-1 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold"
                  >
                    <CheckCircle className="w-3 h-3" /> Complete
                  </button>
                  {!isBarberOnly && (
                    <button
                      type="button"
                      onClick={() => onJumpToPos(item)}
                      className="px-3 py-2 bg-[#0B1B3A] hover:bg-slate-800 text-white rounded-xl font-semibold"
                    >
                      Bill POS
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => handleStatusChange(item, 'cancelled')}
                    aria-label="Cancel appointment"
                    className="inline-flex items-center gap-1 px-2.5 py-2 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-xl"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {showManualModal === 'walk_in' && (
        <div className="fixed inset-0 z-50 bg-[#0B1B3A]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#0B1B3A]">Add Walk-In to Live Queue</h3>
              <button
                type="button"
                onClick={() => setShowManualModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {actionError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                {actionError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <input
                type="text"
                placeholder="Customer Name *"
                value={mCustomerName}
                onChange={(e) => setMCustomerName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
              <input
                type="tel"
                placeholder="Mobile Number *"
                value={mCustomerPhone}
                onChange={(e) => setMCustomerPhone(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
              />
              <select
                value={mServiceId}
                onChange={(e) => setMServiceId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ colorScheme: 'light' }}
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatBDT(s.pricePoisha, lang)})
                  </option>
                ))}
              </select>
              <select
                value={mStaffId}
                onChange={(e) => setMStaffId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ colorScheme: 'light' }}
              >
                {staff.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowManualModal(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleCreateManualBooking}
                className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl"
              >
                {actionBusy ? 'Assigning...' : 'Add to Queue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
