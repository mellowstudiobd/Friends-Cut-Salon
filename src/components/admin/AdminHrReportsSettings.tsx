import { useEffect, useMemo, useRef, useState } from 'react';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  AlertCircle,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle,
  Download,
  Mail,
  Printer,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BrowserNotifStatus } from '../../context/AppContext';
import { storage } from '../../lib/firebase';
import { SafeImage } from '../SafeImage';
import {
  clearDemoCatalogRecords,
  seedIsolatedDemoDataset,
} from '../../services/demoSeed';
import {
  markCommissionPaid,
  saveAttendance,
  saveLoyaltyProgram,
  saveSalaryRecord,
  saveSalonSettings,
  updateUserRole,
} from '../../services/firestoreService';
import type {
  Appointment,
  Attendance,
  AuditLog,
  CashSession,
  Commission,
  Customer,
  Expense,
  Language,
  LoyaltyProgram,
  NotificationItem,
  Payment,
  PosSale,
  Product,
  SalaryRecord,
  SalonSettings,
  StaffPrivate,
  StaffProfile,
  UserAccount,
} from '../../types/salon';
import { formatBDT, getDhakaTodayStr, poishaToTaka, takaToPoisha } from '../../utils/formatters';
import { PrintReceiptModal, type PrintLayoutMode } from '../PrintDocuments';

interface AdminHrReportsSettingsProps {
  section:
    | 'commissions'
    | 'attendance'
    | 'reports'
    | 'loyalty'
    | 'notifications'
    | 'print'
    | 'settings';
  lang: Language;
  settings: SalonSettings;
  userAccount: UserAccount;
  getIdToken: () => Promise<string | null>;
  users: UserAccount[];
  staff: StaffProfile[];
  staffPrivate: StaffPrivate[];
  commissions: Commission[];
  attendance: Attendance[];
  salaryRecords: SalaryRecord[];
  appointments: Appointment[];
  sales: PosSale[];
  payments: Payment[];
  expenses: Expense[];
  products: Product[];
  customers: Customer[];
  cashSessions: CashSession[];
  loyaltyPrograms: LoyaltyProgram[];
  notifications: NotificationItem[];
  onMarkNotificationRead?: (id: string) => Promise<void>;
  onMarkAllNotificationsRead?: () => Promise<void>;
  browserNotifPermission?: BrowserNotifStatus;
  onRequestBrowserNotif?: () => Promise<BrowserNotifStatus>;
  auditLogs: AuditLog[];
  onRefresh: () => Promise<void>;
}

const REPORT_TYPES = [
  'Daily Sales',
  'Weekly Sales',
  'Monthly Sales',
  'Service Performance',
  'Barber Performance',
  'Appointment Report',
  'Cancelled Booking Report',
  'No-show Report',
  'Customer Retention',
  'Cash Collection',
  'Digital Payment Collection',
  'Expense Report',
  'Inventory Report',
  'Staff Commission Report',
  'Salary Report',
  'Cash Closing Report',
] as const;

export function AdminHrReportsSettings({
  section,
  lang,
  settings,
  userAccount,
  getIdToken,
  users,
  staff,
  staffPrivate,
  commissions,
  attendance,
  salaryRecords,
  appointments,
  sales,
  payments,
  expenses,
  products,
  customers,
  cashSessions,
  loyaltyPrograms,
  notifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  browserNotifPermission = 'unsupported',
  onRequestBrowserNotif,
  auditLogs,
  onRefresh,
}: AdminHrReportsSettingsProps) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Attendance & Salary
  const [attStaffId, setAttStaffId] = useState(staff[0]?.id || '');
  const [attDate, setAttDate] = useState(getDhakaTodayStr());
  const [attStatus, setAttStatus] = useState<Attendance['status']>('present');
  const [attIn, setAttIn] = useState('10:00');
  const [attOut, setAttOut] = useState('22:00');
  const [salMonth, setSalMonth] = useState(getDhakaTodayStr().slice(0, 7));
  const [salAdvance, setSalAdvance] = useState('0');
  const [salDeduct, setSalDeduct] = useState('0');

  // Reports
  const [reportType, setReportType] = useState<(typeof REPORT_TYPES)[number]>('Daily Sales');
  const [repFrom, setRepFrom] = useState(getDhakaTodayStr().slice(0, 7) + '-01');
  const [repTo, setRepTo] = useState(getDhakaTodayStr());
  const [repStaffId, setRepStaffId] = useState('all');
  const reportAreaRef = useRef<HTMLDivElement | null>(null);

  // Loyalty
  const [loyName, setLoyName] = useState('');
  const [loyTier, setLoyTier] = useState<LoyaltyProgram['tier']>('vip');
  const [loyDisc, setLoyDisc] = useState('10');
  const [loyPts, setLoyPts] = useState('10');
  const [loyPrice, setLoyPrice] = useState('1000');

  // Print Center
  const [previewSale, setPreviewSale] = useState<PosSale | null>(null);
  const [previewMode, setPreviewMode] = useState<PrintLayoutMode>('80mm');

  // Settings form & SMTP Status
  const [editSettings, setEditSettings] = useState<SalonSettings>(settings);
  const [newHoliday, setNewHoliday] = useState('');
  const [smtpStatus, setSmtpStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    host: string;
    officialSender: string;
  }>({
    loaded: false,
    configured: false,
    host: 'smtp.gmail.com',
    officialSender: '',
  });
  const [testEmailTo, setTestEmailTo] = useState(
    settings.email || userAccount.email || ''
  );

  useEffect(() => {
    setEditSettings(settings);
    setTestEmailTo((prev) => prev || settings.email || userAccount.email || '');
  }, [settings, userAccount.email]);

  useEffect(() => {
    if (section !== 'settings') return;
    let active = true;
    (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const resp = await fetch('/api/mail/status', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok || !active) return;
        const data = (await resp.json()) as {
          configured?: boolean;
          host?: string;
          officialSender?: string;
        };
        if (active) {
          setSmtpStatus({
            loaded: true,
            configured: Boolean(data.configured),
            host: data.host || 'smtp.gmail.com',
            officialSender: data.officialSender || '',
          });
        }
      } catch {
        // Ignore transient status fetch failure
      }
    })();
    return () => {
      active = false;
    };
  }, [section, getIdToken]);

  useEffect(() => {
    if (!attStaffId && staff.length > 0) {
      setAttStaffId(staff[0].id);
    }
  }, [attStaffId, staff]);

  const visibleComms = useMemo(
    () =>
      userAccount.role === 'barber' && userAccount.staffId
        ? commissions.filter((c) => c.staffId === userAccount.staffId)
        : commissions,
    [commissions, userAccount.role, userAccount.staffId]
  );

  const barberTotals = useMemo(() => {
    const map: Record<string, { name: string; earned: number; reversed: number; paid: number }> = {};
    for (const c of visibleComms) {
      if (!map[c.staffId]) {
        map[c.staffId] = { name: c.staffName || c.staffId, earned: 0, reversed: 0, paid: 0 };
      }
      if (c.status === 'paid') map[c.staffId].paid += c.commissionPoisha;
      else if (c.commissionPoisha < 0) map[c.staffId].reversed += c.commissionPoisha;
      else map[c.staffId].earned += c.commissionPoisha;
    }
    return Object.entries(map);
  }, [visibleComms]);

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrMsg('Logo file must be under 2 MB.');
      return;
    }
    setBusy(true);
    setMsg('');
    setErrMsg('');
    try {
      const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'png';
      const sRef = storageRef(storage, `brand/logo_${Date.now()}.${ext}`);
      await uploadBytes(sRef, file);
      const url = await getDownloadURL(sRef);
      setEditSettings((prev) => ({ ...prev, logoUrl: url }));
      setMsg('Official logo uploaded. Click Save Settings to apply everywhere.');
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? `Logo upload requires active Firebase Storage bucket rules: ${err.message}`
          : 'Logo upload failed. You can also paste an image URL.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBanglaQrUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrMsg('Bangla QR file must be under 2 MB.');
      return;
    }
    setBusy(true);
    setMsg('');
    setErrMsg('');
    try {
      const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'png';
      const sRef = storageRef(storage, `brand/banglaqr_${Date.now()}.${ext}`);
      await uploadBytes(sRef, file);
      const url = await getDownloadURL(sRef);
      setEditSettings((prev) => ({ ...prev, banglaQrUrl: url }));
      setMsg('Bangla QR uploaded. Click Save Settings to publish to Checkout & POS.');
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? `Bangla QR upload failed: ${err.message}`
          : 'Bangla QR upload failed. You can paste an image URL instead.'
      );
    } finally {
      setBusy(false);
    }
  };

  const renderAlerts = () => (
    <>
      {errMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errMsg}
          </span>
          <button type="button" onClick={() => setErrMsg('')} aria-label="Dismiss error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {msg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0" />
            {msg}
          </span>
          <button type="button" onClick={() => setMsg('')} aria-label="Dismiss message">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );

  // -------------------------------------------------------------------------
  // 12. BARBER COMMISSION
  // -------------------------------------------------------------------------
  if (section === 'commissions') {
    return (
      <div className="space-y-5">
        {renderAlerts()}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {barberTotals.map(([id, t]) => (
            <div key={id} className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-1 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
              <div className="text-xs font-semibold text-slate-900">{t.name}</div>
              <div className="font-mono-tabular text-lg font-bold text-[#1D4ED8]">
                Net Unpaid: {formatBDT(t.earned + t.reversed, lang)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                Paid: {formatBDT(t.paid, lang)} · Reversed: {formatBDT(t.reversed, lang)}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Barber</th>
                  <th className="py-2.5 px-4">Invoice / Item</th>
                  <th className="py-2.5 px-4 text-right">Base</th>
                  <th className="py-2.5 px-4 text-right">Commission</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleComms.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 px-4 font-mono-tabular">{c.dateStr}</td>
                    <td className="py-2.5 px-4 font-medium">{c.staffName}</td>
                    <td className="py-2.5 px-4">
                      {c.invoiceNumber} · {c.itemName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {formatBDT(c.baseAmountPoisha, lang)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono-tabular font-semibold ${
                        c.commissionPoisha < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatBDT(c.commissionPoisha, lang)}
                    </td>
                    <td className="py-2.5 px-4 capitalize">{c.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      {c.status === 'earned' &&
                        (userAccount.role === 'owner' || userAccount.role === 'manager') && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setErrMsg('');
                              setMsg('');
                              try {
                                await markCommissionPaid(c.id, userAccount.uid);
                                setMsg(`Commission for ${c.staffName || c.staffId} marked paid.`);
                                await onRefresh();
                              } catch (err) {
                                setErrMsg(
                                  err instanceof Error ? err.message : 'Unable to mark commission paid.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="text-[#1D4ED8] font-semibold hover:underline"
                          >
                            Mark Paid
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
                {visibleComms.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No commission entries recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 13. ATTENDANCE & SALARY
  // -------------------------------------------------------------------------
  if (section === 'attendance') {
    const isManager = userAccount.role === 'owner' || userAccount.role === 'manager';
    return (
      <div className="space-y-5">
        {renderAlerts()}
        {isManager && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
              <h3 className="text-sm font-bold text-[#0B1B3A]">Record Staff Attendance</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={attStaffId || staff[0]?.id || ''}
                  onChange={(e) => setAttStaffId(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  {staff.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as Attendance['status'])}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="half_day">Half Day</option>
                  <option value="leave">Leave</option>
                  <option value="absent">Absent</option>
                </select>
                <div className="flex gap-1">
                  <input
                    type="time"
                    value={attIn}
                    onChange={(e) => setAttIn(e.target.value)}
                    className="w-1/2 px-2 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="time"
                    value={attOut}
                    onChange={(e) => setAttOut(e.target.value)}
                    className="w-1/2 px-2 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const target = staff.find((b) => b.id === (attStaffId || staff[0]?.id));
                  if (!target) {
                    setErrMsg('Select a staff member first.');
                    return;
                  }
                  setBusy(true);
                  setErrMsg('');
                  setMsg('');
                  try {
                    await saveAttendance({
                      staffId: target.id,
                      staffName: target.name,
                      dateStr: attDate,
                      status: attStatus,
                      checkInTime: attIn,
                      checkOutTime: attOut,
                      recordedBy: userAccount.uid,
                      isDemo: Boolean(target.isDemo),
                    });
                    setMsg(`Attendance saved for ${target.name} (${attDate}).`);
                    await onRefresh();
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : 'Unable to save attendance.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl transition-colors"
              >
                Save Attendance
              </button>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
              <h3 className="text-sm font-bold text-[#0B1B3A]">Generate Monthly Salary Sheet</h3>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={attStaffId || staff[0]?.id || ''}
                  onChange={(e) => setAttStaffId(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  {staff.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  type="month"
                  value={salMonth}
                  onChange={(e) => setSalMonth(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
                <input
                  type="number"
                  placeholder="Advance Deducted (৳)"
                  value={salAdvance}
                  onChange={(e) => setSalAdvance(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
                <input
                  type="number"
                  placeholder="Attendance Deduction (৳)"
                  value={salDeduct}
                  onChange={(e) => setSalDeduct(e.target.value)}
                  className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const sid = attStaffId || staff[0]?.id;
                  const target = staff.find((b) => b.id === sid);
                  const priv = staffPrivate.find((p) => p.staffId === sid);
                  if (!target) {
                    setErrMsg('Select a staff member first.');
                    return;
                  }
                  const base = priv?.monthlySalaryPoisha || 0;
                  const monthComms = commissions
                    .filter((c) => c.staffId === sid && c.dateStr.startsWith(salMonth))
                    .reduce((s, c) => s + c.commissionPoisha, 0);
                  const adv = Math.max(0, takaToPoisha(salAdvance || 0));
                  const attD = Math.max(0, takaToPoisha(salDeduct || 0));
                  const net = base + monthComms - adv - attD;
                  setBusy(true);
                  setErrMsg('');
                  setMsg('');
                  try {
                    await saveSalaryRecord({
                      staffId: target.id,
                      staffName: target.name,
                      periodMonth: salMonth,
                      baseSalaryPoisha: base,
                      commissionPoisha: monthComms,
                      advanceDeductedPoisha: adv,
                      attendanceDeductionPoisha: attD,
                      netPayablePoisha: net,
                      status: 'approved',
                      recordedBy: userAccount.uid,
                      isDemo: Boolean(target.isDemo),
                    });
                    setMsg(`Payroll sheet generated for ${target.name} (${salMonth}).`);
                    await onRefresh();
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : 'Unable to save payroll record.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 font-semibold bg-[#0B1B3A] hover:bg-[#1D4ED8] text-white rounded-xl transition-colors"
              >
                Compute & Save Payroll
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">
              Attendance Log
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-4">Date</th>
                    <th className="py-2 px-4">Staff</th>
                    <th className="py-2 px-4">Status</th>
                    <th className="py-2 px-4">In / Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendance.map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 px-4 font-mono-tabular">{a.dateStr}</td>
                      <td className="py-2 px-4 font-medium">{a.staffName}</td>
                      <td className="py-2 px-4 capitalize">{a.status}</td>
                      <td className="py-2 px-4 font-mono-tabular">
                        {a.checkInTime || '—'} / {a.checkOutTime || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">
              Salary & Payroll Records
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-4">Month</th>
                    <th className="py-2 px-4">Staff</th>
                    <th className="py-2 px-4 text-right">Base + Comm</th>
                    <th className="py-2 px-4 text-right">Net Payable</th>
                    <th className="py-2 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salaryRecords.map((sr) => (
                    <tr key={sr.id}>
                      <td className="py-2 px-4 font-mono-tabular">{sr.periodMonth}</td>
                      <td className="py-2 px-4 font-medium">{sr.staffName}</td>
                      <td className="py-2 px-4 text-right font-mono-tabular">
                        {formatBDT(sr.baseSalaryPoisha + sr.commissionPoisha, lang)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono-tabular font-semibold">
                        {formatBDT(sr.netPayablePoisha, lang)}
                      </td>
                      <td className="py-2 px-4 capitalize">{sr.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 14. REPORTS & EXPORTS (PDF + CSV + PRINT, BANGLA-COMPATIBLE)
  // -------------------------------------------------------------------------
  if (section === 'reports') {
    const buildReportTable = (): { headers: string[]; rows: string[][]; summary: string } => {
      const inRange = (d: string) => (!repFrom || d >= repFrom) && (!repTo || d <= repTo);

      if (reportType.includes('Sales')) {
        const fSales = sales.filter((s) => inRange(s.dateStr));
        const rev = fSales.reduce((acc, s) => acc + (s.totalPoisha - (s.refundedPoisha || 0)), 0);
        const exp = expenses.filter((e) => inRange(e.dateStr)).reduce((acc, e) => acc + e.amountPoisha, 0);
        return {
          headers: ['Invoice', 'Date', 'Customer', 'Subtotal (BDT)', 'Discount (BDT)', 'Net (BDT)', 'Status'],
          rows: fSales.map((s) => [
            s.invoiceNumber,
            s.dateStr,
            s.customerName || 'Walk-in',
            String(poishaToTaka(s.subtotalPoisha)),
            String(poishaToTaka(s.discountPoisha)),
            String(poishaToTaka(s.totalPoisha - (s.refundedPoisha || 0))),
            s.paymentStatus,
          ]),
          summary: `Gross Operational Revenue: ${formatBDT(rev, lang)} · Expenses: ${formatBDT(exp, lang)} · Operational Estimate (Net): ${formatBDT(rev - exp, lang)}`,
        };
      }

      if (reportType === 'Expense Report') {
        const fExp = expenses.filter((e) => inRange(e.dateStr));
        const tot = fExp.reduce((s, e) => s + e.amountPoisha, 0);
        return {
          headers: ['Date', 'Category', 'Description', 'Vendor', 'Method', 'Amount (BDT)'],
          rows: fExp.map((e) => [
            e.dateStr,
            e.category,
            e.description,
            e.vendor || '-',
            e.paymentMethod,
            String(poishaToTaka(e.amountPoisha)),
          ]),
          summary: `Total Operational Expenses: ${formatBDT(tot, lang)}`,
        };
      }

      if (reportType === 'Inventory Report') {
        return {
          headers: ['SKU', 'Product', 'Stock', 'Min Stock', 'Cost (BDT)', 'Selling (BDT)'],
          rows: products.map((p) => [
            p.sku,
            p.name,
            String(p.currentStock),
            String(p.minStock),
            String(poishaToTaka(p.purchaseCostPoisha)),
            String(poishaToTaka(p.sellingPricePoisha)),
          ]),
          summary: `Total SKUs: ${products.length} · Low Stock: ${products.filter((p) => p.currentStock <= p.minStock).length}`,
        };
      }

      if (reportType === 'Staff Commission Report') {
        const fCom = commissions.filter(
          (c) => inRange(c.dateStr) && (repStaffId === 'all' || c.staffId === repStaffId)
        );
        return {
          headers: ['Date', 'Barber', 'Invoice', 'Item', 'Commission (BDT)', 'Status'],
          rows: fCom.map((c) => [
            c.dateStr,
            c.staffName || c.staffId,
            c.invoiceNumber || '-',
            c.itemName || '-',
            String(poishaToTaka(c.commissionPoisha)),
            c.status,
          ]),
          summary: `Net Commission Total: ${formatBDT(fCom.reduce((s, c) => s + c.commissionPoisha, 0), lang)}`,
        };
      }

      if (reportType === 'Cash Closing Report') {
        return {
          headers: ['Date', 'Status', 'Opening (BDT)', 'Cash Sales (BDT)', 'Expected (BDT)', 'Counted (BDT)', 'Variance (BDT)'],
          rows: cashSessions.map((c) => [
            c.dateStr,
            c.status,
            String(poishaToTaka(c.openingCashPoisha)),
            String(poishaToTaka(c.cashSalesPoisha)),
            String(poishaToTaka(c.expectedClosingPoisha)),
            c.actualCountedPoisha !== undefined ? String(poishaToTaka(c.actualCountedPoisha)) : '-',
            c.variancePoisha !== undefined ? String(poishaToTaka(c.variancePoisha)) : '-',
          ]),
          summary: `Cash Drawer Sessions: ${cashSessions.length}`,
        };
      }

      if (reportType === 'Cash Collection' || reportType === 'Digital Payment Collection') {
        const fPay = payments.filter((p) =>
          inRange(p.dateStr) &&
          (reportType === 'Cash Collection' ? p.method === 'cash' : p.method !== 'cash')
        );
        return {
          headers: ['Date', 'Invoice', 'Method', 'Direction', 'Status', 'Amount (BDT)'],
          rows: fPay.map((p) => [
            p.dateStr,
            p.invoiceNumber || p.saleId,
            p.method,
            p.direction,
            p.verificationStatus,
            String(poishaToTaka(p.amountPoisha)),
          ]),
          summary: `Total Collection: ${formatBDT(fPay.reduce((s, p) => s + (p.direction === 'refund' ? -p.amountPoisha : p.amountPoisha), 0), lang)}`,
        };
      }

      if (reportType === 'Customer Retention') {
        return {
          headers: ['Customer', 'Phone', 'Visits', 'Total Spent (BDT)', 'Loyalty Pts', 'Last Visit'],
          rows: customers.map((c) => [
            c.name,
            c.phone,
            String(c.totalVisits),
            String(poishaToTaka(c.totalSpentPoisha || 0)),
            String(c.loyaltyPoints),
            c.lastVisitAt || '-',
          ]),
          summary: `Repeat Clients (2+ visits): ${customers.filter((c) => c.totalVisits >= 2).length} / ${customers.length}`,
        };
      }

      if (reportType === 'Salary Report') {
        return {
          headers: ['Month', 'Staff', 'Base (BDT)', 'Commission (BDT)', 'Deductions (BDT)', 'Net Payable (BDT)', 'Status'],
          rows: salaryRecords.map((sr) => [
            sr.periodMonth,
            sr.staffName || sr.staffId,
            String(poishaToTaka(sr.baseSalaryPoisha)),
            String(poishaToTaka(sr.commissionPoisha)),
            String(poishaToTaka((sr.advanceDeductedPoisha || 0) + (sr.attendanceDeductionPoisha || 0))),
            String(poishaToTaka(sr.netPayablePoisha)),
            sr.status,
          ]),
          summary: `Total Payroll Entries: ${salaryRecords.length}`,
        };
      }

      // Appointment / Cancelled / No-show / Service / Barber reports
      const fAppts = appointments.filter((a) => {
        if (!inRange(a.dateStr)) return false;
        if (repStaffId !== 'all' && a.staffId !== repStaffId) return false;
        if (reportType === 'Cancelled Booking Report') return a.status === 'cancelled';
        if (reportType === 'No-show Report') return a.status === 'no_show';
        return true;
      });
      return {
        headers: ['Code', 'Date', 'Customer', 'Barber', 'Status', 'Total (BDT)'],
        rows: fAppts.map((a) => [
          a.bookingCode,
          a.dateStr,
          a.customerName,
          a.staffName || a.staffId,
          a.status,
          String(poishaToTaka(a.totalPricePoisha)),
        ]),
        summary: `Matching Appointments: ${fAppts.length} · Gross Value: ${formatBDT(fAppts.reduce((s, a) => s + a.totalPricePoisha, 0), lang)}`,
      };
    };

    const repData = buildReportTable();

    const handleExportCsv = async () => {
      setBusy(true);
      setErrMsg('');
      setMsg('');
      try {
        let blob: Blob | null = null;
        try {
          const token = await getIdToken();
          if (token) {
            const resp = await fetch('/api/reports/export-csv', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                filename: reportType.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
                headers: repData.headers,
                rows: repData.rows,
              }),
            });
            if (resp.ok) {
              blob = await resp.blob();
            }
          }
        } catch {
          // Seamless fallback to client-side generation
        }

        if (!blob) {
          const sanitizeCsvCell = (val: unknown) => {
            const str = String(val ?? '');
            const trimmed = str.trimStart();
            const safe =
              trimmed.startsWith('=') ||
              trimmed.startsWith('+') ||
              trimmed.startsWith('-') ||
              trimmed.startsWith('@')
                ? `'${str}`
                : str;
            return `"${safe.replace(/"/g, '""')}"`;
          };
          const lines = [
            repData.headers.map(sanitizeCsvCell).join(','),
            ...repData.rows.map((r: unknown[]) => r.map(sanitizeCsvCell).join(',')),
          ];
          blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${reportType.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        setMsg(`Exported ${reportType} CSV.`);
      } catch (err) {
        setErrMsg(err instanceof Error ? err.message : 'CSV export failed.');
      } finally {
        setBusy(false);
      }
    };

    const handleExportBanglaPdf = async () => {
      if (!reportAreaRef.current) return;
      setBusy(true);
      setErrMsg('');
      setMsg('');
      try {
        if (typeof document !== 'undefined' && document.fonts?.ready) {
          await document.fonts.ready;
        }
        const dataUrl = await toPng(reportAreaRef.current, {
          backgroundColor: '#ffffff',
          pixelRatio: 2,
        });
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const margin = 10;
        const imgW = pageW - margin * 2;
        const w = reportAreaRef.current.offsetWidth || 700;
        const h = reportAreaRef.current.offsetHeight || 500;
        const imgH = (h / w) * imgW;
        const usableH = pageH - margin * 2;
        const pageCount = Math.max(1, Math.ceil(imgH / usableH));
        for (let p = 0; p < pageCount; p++) {
          if (p > 0) pdf.addPage();
          pdf.addImage(dataUrl, 'PNG', margin, margin - p * usableH, imgW, imgH);
          if (pageCount > 1) {
            pdf.setFillColor(255, 255, 255);
            pdf.rect(0, 0, pageW, margin, 'F');
            pdf.rect(0, pageH - margin, pageW, margin, 'F');
          }
        }
        pdf.save(`friends_cut_${reportType.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`);
        setMsg(`Saved ${reportType} PDF.`);
      } catch (err) {
        setErrMsg(err instanceof Error ? err.message : 'PDF export failed.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="space-y-4">
        {renderAlerts()}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as (typeof REPORT_TYPES)[number])}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ colorScheme: 'light' }}
            >
              {REPORT_TYPES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={repFrom}
              onChange={(e) => setRepFrom(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
            <span>to</span>
            <input
              type="date"
              value={repTo}
              onChange={(e) => setRepTo(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
            <select
              value={repStaffId}
              onChange={(e) => setRepStaffId(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ colorScheme: 'light' }}
            >
              <option value="all">All Staff</option>
              {staff.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExportBanglaPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-700 text-white rounded-lg hover:bg-blue-800"
            >
              <Download className="w-3.5 h-3.5" /> PDF (EN/বাংলা)
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        </div>

        <div
          id="print-area"
          ref={reportAreaRef}
          className="print-a4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName} —{' '}
                {reportType}
              </h3>
              <p className="text-xs text-slate-500">
                Period: {repFrom} to {repTo} · Operational estimate (not audited statutory accounts)
              </p>
            </div>
            <div className="text-xs font-mono-tabular font-semibold text-slate-800">
              {repData.summary}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  {repData.headers.map((h) => (
                    <th key={h} className="py-2 px-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {repData.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2 px-3 font-mono-tabular">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
                {repData.rows.length === 0 && (
                  <tr>
                    <td colSpan={repData.headers.length} className="py-8 text-center text-slate-400">
                      No records for this report filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 15. MEMBERSHIP & LOYALTY
  // -------------------------------------------------------------------------
  if (section === 'loyalty') {
    return (
      <div className="space-y-4">
        {renderAlerts()}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <h3 className="text-sm font-bold text-[#0B1B3A]">Add Loyalty Tier / Package</h3>
            <input
              type="text"
              placeholder="Program Name *"
              value={loyName}
              onChange={(e) => setLoyName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
            <select
              value={loyTier}
              onChange={(e) => setLoyTier(e.target.value as LoyaltyProgram['tier'])}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              style={{ colorScheme: 'light' }}
            >
              <option value="silver">Silver</option>
              <option value="gold">Gold</option>
              <option value="vip">VIP</option>
              <option value="package">Service Package</option>
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Discount %"
                value={loyDisc}
                onChange={(e) => setLoyDisc(e.target.value)}
                className="px-2 py-2 border border-slate-200 rounded-xl font-mono-tabular"
              />
              <input
                type="number"
                min={0}
                placeholder="Pts / ৳100"
                value={loyPts}
                onChange={(e) => setLoyPts(e.target.value)}
                className="px-2 py-2 border border-slate-200 rounded-xl font-mono-tabular"
              />
              <input
                type="number"
                min={0}
                placeholder="Price ৳"
                value={loyPrice}
                onChange={(e) => setLoyPrice(e.target.value)}
                className="px-2 py-2 border border-slate-200 rounded-xl font-mono-tabular"
              />
            </div>
            <button
              type="button"
              disabled={busy || !loyName.trim()}
              onClick={async () => {
                setBusy(true);
                setErrMsg('');
                setMsg('');
                try {
                  await saveLoyaltyProgram(
                    {
                      name: loyName.trim(),
                      tier: loyTier,
                      discountPercent: Math.max(0, Number(loyDisc) || 0),
                      pointsPer100Bdt: Math.max(0, Number(loyPts) || 5),
                      pricePoisha: Math.max(0, takaToPoisha(loyPrice)),
                      isActive: true,
                    },
                    userAccount.uid
                  );
                  setMsg(`Loyalty tier "${loyName.trim()}" saved.`);
                  setLoyName('');
                  await onRefresh();
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Unable to save loyalty program.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40 transition-colors"
            >
              {busy ? 'Saving...' : 'Save Program'}
            </button>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Program</th>
                    <th className="py-3 px-4">Tier</th>
                    <th className="py-3 px-4 text-right">Discount</th>
                    <th className="py-3 px-4 text-right">Points / ৳100</th>
                    <th className="py-3 px-4 text-right">Fee</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loyaltyPrograms.map((l) => (
                    <tr key={l.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-900">{l.name}</td>
                      <td className="py-3 px-4 uppercase font-mono-tabular">{l.tier}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{l.discountPercent}%</td>
                      <td className="py-3 px-4 text-right font-mono-tabular">{l.pointsPer100Bdt}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                        {formatBDT(l.pricePoisha || 0, lang)}
                      </td>
                    </tr>
                  ))}
                  {loyaltyPrograms.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-slate-400">
                        No loyalty programs configured yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 16. NOTIFICATIONS (REAL-TIME DUAL ALERTS)
  // -------------------------------------------------------------------------
  if (section === 'notifications') {
    const unread = notifications.filter((n) => !n.isRead).length;
    return (
      <div className="space-y-4">
        {renderAlerts()}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="space-y-0.5">
            <div className="font-bold text-[#0B1B3A]">
              {lang === 'bn'
                ? `লাইভ বুকিং ও স্টাফ নোটিফিকেশন (${unread}টি অপঠিত)`
                : `Real-Time Booking & Staff Alerts (${unread} unread)`}
            </div>
            <p className="text-slate-500">
              {userAccount.role === 'barber'
                ? lang === 'bn'
                  ? 'আপনার চেয়ারে নতুন বুকিং, বাতিল বা সময় পরিবর্তন হলে সাথে সাথে ফ্লোটিং নোটিফিকেশন পাবেন।'
                  : 'Instant floating alerts trigger whenever a customer books, reschedules, or cancels with your chair.'
                : lang === 'bn'
                  ? 'নতুন বুকিং হলে অ্যাডমিন ও সংশ্লিষ্ট বার্বার—উভয়ের ড্যাশবোর্ডেই সাথে সাথে ফ্লোটিং নোটিফিকেশন চলে আসে।'
                  : 'New bookings dispatch instant real-time floating alerts to both the Admin Desk and the assigned Barber Portal.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {browserNotifPermission === 'default' && onRequestBrowserNotif && (
              <button
                type="button"
                onClick={() => void onRequestBrowserNotif()}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-50 border border-blue-200 text-[#1D4ED8] rounded-xl font-semibold hover:bg-blue-100 transition-colors"
              >
                <BellRing className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'ফোন/ব্রাউজার অ্যালার্ট চালু করুন' : 'Enable Device Pop-up Alerts'}
              </button>
            )}
            {browserNotifPermission === 'granted' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl font-semibold">
                <BellRing className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'ডিভাইস পপ-আপ চালু' : 'Device Pop-ups Enabled'}
              </span>
            )}
            {unread > 0 && onMarkAllNotificationsRead && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setErrMsg('');
                  try {
                    await onMarkAllNotificationsRead();
                    setMsg(
                      lang === 'bn'
                        ? 'সব নোটিফিকেশন পঠিত হিসেবে চিহ্নিত হয়েছে।'
                        : 'All notifications marked as read.'
                    );
                  } catch (err) {
                    setErrMsg(
                      err instanceof Error ? err.message : 'Unable to mark notifications read.'
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#0B1B3A] hover:bg-[#1D4ED8] text-white rounded-xl font-semibold transition-colors disabled:opacity-40"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'সবগুলো পঠিত করুন' : 'Mark All Read'}
              </button>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`p-4 flex items-center justify-between gap-4 text-xs transition-colors ${
                n.isRead ? 'bg-white' : 'bg-blue-50/35'
              }`}
            >
              <div className="flex items-start gap-3">
                <Bell
                  className={`w-4 h-4 mt-0.5 shrink-0 ${
                    n.isRead ? 'text-slate-400' : 'text-[#1D4ED8]'
                  }`}
                />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900">{n.title}</span>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600">
                      {n.targetRole === 'barber'
                        ? 'Staff Chair'
                        : n.targetRole === 'owner'
                          ? 'Admin Desk'
                          : 'Studio Team'}
                    </span>
                  </div>
                  <div className="text-slate-600">{n.message}</div>
                </div>
              </div>
              {!n.isRead && onMarkNotificationRead && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrMsg('');
                    try {
                      await onMarkNotificationRead(n.id);
                    } catch (err) {
                      setErrMsg(
                        err instanceof Error ? err.message : 'Unable to mark notification read.'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-3 py-1.5 border border-slate-200 bg-white rounded-xl text-slate-700 font-semibold hover:bg-blue-50 hover:text-[#1D4ED8] hover:border-blue-200 shrink-0 disabled:opacity-40"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))}
          {notifications.length === 0 && (
            <div className="p-10 text-center text-xs text-slate-400">No notifications yet.</div>
          )}
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 17. PRINT & DOCUMENTS
  // -------------------------------------------------------------------------
  if (section === 'print') {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="font-bold text-[#0B1B3A]">80mm Thermal POS Roll</div>
            <div className="text-slate-500 mt-1">
              Standard counter thermal printer format with itemized BDT amounts &amp; QR ref.
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="font-bold text-[#0B1B3A]">58mm Compact Receipt</div>
            <div className="text-slate-500 mt-1">
              Portable Bluetooth thermal printer layout for compact paper rolls.
            </div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="font-bold text-[#0B1B3A]">A4 Studio Invoice</div>
            <div className="text-slate-500 mt-1">
              Full bilingual letterhead invoice suitable for corporate or package clients.
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="px-4 py-3 border-b border-slate-200 text-sm font-bold text-[#0B1B3A]">
            Recent Invoices Ready to Print
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {sales.slice(0, 12).map((s) => (
              <div key={s.id} className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-blue-50/20">
                <div>
                  <span className="font-mono-tabular font-semibold text-[#0B1B3A]">{s.invoiceNumber}</span> ·{' '}
                  <span>{s.customerName || 'Walk-in'}</span> ·{' '}
                  <span className="font-mono-tabular font-semibold">{formatBDT(s.totalPoisha, lang)}</span>
                </div>
                <div className="flex gap-2">
                  {(['80mm', '58mm', 'a4'] as PrintLayoutMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setPreviewMode(m);
                        setPreviewSale(s);
                      }}
                      className="px-3 py-1 border border-slate-200 rounded-lg hover:bg-blue-50 hover:text-[#1D4ED8] hover:border-blue-200 font-semibold uppercase"
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {sales.length === 0 && (
              <div className="p-8 text-center text-slate-400">
                Complete a POS sale to preview or reprint 80mm / 58mm / A4 invoices.
              </div>
            )}
          </div>
        </div>

        {previewSale && (
          <PrintReceiptModal
            mode={previewMode}
            onChangeMode={setPreviewMode}
            onClose={() => setPreviewSale(null)}
            settings={settings}
            lang={lang}
            sale={previewSale}
          />
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 18. SETTINGS, DEMO SEEDING, RBAC & AUDIT LOG
  // -------------------------------------------------------------------------
  return (
    <div className="space-y-6 overflow-x-hidden">
      {renderAlerts()}

      {/* Salon Profile & Booking Rules */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
        <h3 className="text-sm font-bold text-[#0B1B3A]">Salon Profile &amp; Booking Rules</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-500 mb-1">Salon Name (EN)</label>
            <input
              type="text"
              value={editSettings.salonName}
              onChange={(e) => setEditSettings({ ...editSettings, salonName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Salon Name (বাংলা)</label>
            <input
              type="text"
              value={editSettings.salonNameBn || ''}
              onChange={(e) => setEditSettings({ ...editSettings, salonNameBn: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Phone</label>
            <input
              type="text"
              value={editSettings.phone}
              onChange={(e) => setEditSettings({ ...editSettings, phone: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">
              Official Salon Email (Digital Receipt Sender Label)
            </label>
            <input
              type="email"
              value={editSettings.email || ''}
              onChange={(e) => setEditSettings({ ...editSettings, email: e.target.value })}
              placeholder="mellowglowbd@gmail.com"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-slate-500 mb-1">Official Logo URL or Upload</label>
            <div className="flex items-center gap-2">
              {editSettings.logoUrl && (
                <div className="w-9 h-9 rounded-lg border border-slate-200 overflow-hidden bg-white shrink-0">
                  <SafeImage
                    src={editSettings.logoUrl}
                    alt="Salon Logo Preview"
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
              <input
                type="text"
                value={editSettings.logoUrl || ''}
                onChange={(e) => setEditSettings({ ...editSettings, logoUrl: e.target.value })}
                className="flex-1 px-3 py-2 border border-slate-200 rounded-xl"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer font-medium text-slate-700 shrink-0">
                <Upload className="w-3.5 h-3.5" />
                Upload
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleLogoUpload(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
          <div className="md:col-span-2">
            <label className="block text-slate-500 mb-1">Address</label>
            <input
              type="text"
              value={editSettings.address}
              onChange={(e) => setEditSettings({ ...editSettings, address: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-slate-500 mb-1">Brand Tagline</label>
            <input
              type="text"
              value={editSettings.tagline || ''}
              onChange={(e) => setEditSettings({ ...editSettings, tagline: e.target.value })}
              placeholder="Make Time For You..."
              className="w-full px-3 py-2 border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Slot Interval (mins)</label>
            <input
              type="number"
              value={editSettings.slotIntervalMins}
              onChange={(e) =>
                setEditSettings({ ...editSettings, slotIntervalMins: Number(e.target.value) || 30 })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Min Lead Time (mins)</label>
            <input
              type="number"
              value={editSettings.bookingLeadTimeMins}
              onChange={(e) =>
                setEditSettings({
                  ...editSettings,
                  bookingLeadTimeMins: Number(e.target.value) || 30,
                })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
          <div>
            <label className="block text-slate-500 mb-1">Advance Booking Window (days)</label>
            <input
              type="number"
              value={editSettings.advanceBookingDays}
              onChange={(e) =>
                setEditSettings({
                  ...editSettings,
                  advanceBookingDays: Number(e.target.value) || 14,
                })
              }
              className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-5">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={editSettings.loyaltyEnabled}
                onChange={(e) =>
                  setEditSettings({ ...editSettings, loyaltyEnabled: e.target.checked })
                }
              />
              <span>Loyalty Active</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={editSettings.depositRequired}
                onChange={(e) =>
                  setEditSettings({ ...editSettings, depositRequired: e.target.checked })
                }
              />
              <span>Require Deposit</span>
            </label>
            {editSettings.depositRequired && (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={editSettings.depositPercent}
                  onChange={(e) =>
                    setEditSettings({
                      ...editSettings,
                      depositPercent: Math.min(100, Math.max(1, Number(e.target.value) || 20)),
                    })
                  }
                  className="w-16 px-2 py-1 border border-slate-200 rounded font-mono-tabular"
                />
                <span>%</span>
              </div>
            )}
          </div>
        </div>

        {/* Bangla QR & Mobile Banking Setup */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="text-sm font-semibold text-slate-900">
            Bangla QR, bKash, Nagad & Bank Payment Setup
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">Bangla QR Code Image URL or Upload</label>
              <div className="flex items-center gap-2">
                {editSettings.banglaQrUrl && (
                  <div className="w-10 h-10 rounded-lg border border-slate-200 overflow-hidden bg-white shrink-0">
                    <SafeImage
                      src={editSettings.banglaQrUrl}
                      alt="Bangla QR Preview"
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                <input
                  type="text"
                  value={editSettings.banglaQrUrl || ''}
                  onChange={(e) =>
                    setEditSettings({ ...editSettings, banglaQrUrl: e.target.value })
                  }
                  placeholder="https://... (Bangla QR image URL)"
                  className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer font-medium text-slate-700 shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  Upload QR
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleBanglaQrUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">bKash Number (Personal / Merchant)</label>
              <input
                type="text"
                value={editSettings.bkashNumber || ''}
                onChange={(e) => setEditSettings({ ...editSettings, bkashNumber: e.target.value })}
                placeholder="+880 1XXX-XXXXXX"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Nagad Number</label>
              <input
                type="text"
                value={editSettings.nagadNumber || ''}
                onChange={(e) => setEditSettings({ ...editSettings, nagadNumber: e.target.value })}
                placeholder="+880 1XXX-XXXXXX"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">Bank Transfer Details (Optional)</label>
              <input
                type="text"
                value={editSettings.bankTransferInfo || ''}
                onChange={(e) =>
                  setEditSettings({ ...editSettings, bankTransferInfo: e.target.value })
                }
                placeholder="Bank Name, Account Name, Account No., Routing"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        </div>

        {/* Holidays */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-700">Holidays:</span>
          {(editSettings.holidays || []).map((h) => (
            <button
              key={h}
              type="button"
              onClick={() =>
                setEditSettings({
                  ...editSettings,
                  holidays: (editSettings.holidays || []).filter((x) => x !== h),
                })
              }
              className="px-2 py-1 bg-slate-100 rounded font-mono-tabular"
            >
              {h} ×
            </button>
          ))}
          <input
            type="date"
            value={newHoliday}
            onChange={(e) => setNewHoliday(e.target.value)}
            className="px-2 py-1 border border-slate-200 rounded font-mono-tabular"
          />
          <button
            type="button"
            onClick={() => {
              if (!newHoliday) return;
              setEditSettings({
                ...editSettings,
                holidays: Array.from(new Set([...(editSettings.holidays || []), newHoliday])),
              });
              setNewHoliday('');
            }}
            className="px-2.5 py-1 border border-slate-200 rounded"
          >
            + Add Holiday
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErrMsg('');
            setMsg('');
            try {
              await saveSalonSettings(editSettings, userAccount.uid);
              setMsg('Salon settings saved.');
              await onRefresh();
            } catch (err) {
              setErrMsg(err instanceof Error ? err.message : 'Unable to save settings.');
            } finally {
              setBusy(false);
            }
          }}
          className="px-5 py-2.5 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl transition-colors disabled:opacity-40"
        >
          {busy ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* Official Email & Digital POS Receipt Dispatch Status */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1D4ED8] flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0B1B3A]">
                Official Digital Bill Email Dispatch (SMTP)
              </h3>
              <p className="text-slate-500">
                Automatically sends a receipt copy to the customer&apos;s email when POS billing completes.
              </p>
            </div>
          </div>
          {smtpStatus.loaded && (
            <span
              className={`px-3 py-1 rounded-xl font-semibold ${
                smtpStatus.configured
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border border-amber-200'
              }`}
            >
              {smtpStatus.configured
                ? `Active (${smtpStatus.officialSender})`
                : 'SMTP Secrets Needed'}
            </span>
          )}
        </div>

        {!smtpStatus.configured && (
          <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-xl text-amber-900 space-y-1">
            <div className="font-semibold">
              Configure server Secrets to enable live outgoing Gmail/SMTP delivery:
            </div>
            <p className="text-amber-800 leading-relaxed">
              Add <code>SMTP_USER</code> (e.g. <code>mellowglowbd@gmail.com</code>) and{' '}
              <code>SMTP_PASS</code> (16-character Gmail App Password) in your runtime Secrets
              panel (optional: <code>OFFICIAL_FROM_EMAIL</code>, <code>SMTP_HOST</code>,{' '}
              <code>SMTP_PORT</code>). Once saved, every completed POS bill with a customer email
              will automatically send from your official salon email.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="email"
            value={testEmailTo}
            onChange={(e) => setTestEmailTo(e.target.value)}
            placeholder="Recipient email to verify SMTP delivery..."
            className="flex-1 min-w-[220px] px-3 py-2 border border-slate-200 rounded-xl"
          />
          <button
            type="button"
            disabled={busy || !testEmailTo.trim()}
            onClick={async () => {
              setBusy(true);
              setErrMsg('');
              setMsg('');
              try {
                const token = await getIdToken();
                if (!token) throw new Error('Authentication token unavailable.');
                const resp = await fetch('/api/mail/test', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    to: testEmailTo.trim(),
                    salonName: editSettings.salonName,
                    officialEmail: editSettings.email,
                  }),
                });
                const body = (await resp.json().catch(() => ({}))) as {
                  sent?: boolean;
                  configured?: boolean;
                  error?: string;
                  reason?: string;
                  sender?: string;
                };
                if (!resp.ok || !body.sent) {
                  throw new Error(
                    body.error ||
                      body.reason ||
                      'SMTP delivery failed. Check SMTP_USER and SMTP_PASS.'
                  );
                }
                setMsg(`Test email delivered to ${testEmailTo.trim()} from ${body.sender}.`);
              } catch (err) {
                setErrMsg(err instanceof Error ? err.message : 'Test email failed.');
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1B3A] hover:bg-[#1D4ED8] text-white font-semibold rounded-xl transition-colors disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5" />
            Send Test Email
          </button>
        </div>
      </div>

      {/* Isolated Demo Data Controls */}
      {userAccount.role === 'owner' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div>
            <div className="font-bold text-[#0B1B3A]">Demo Dataset Manager (Isolated)</div>
            <div className="text-slate-500 mt-0.5">
              Demo records are tagged with <code>isDemo: true</code> and kept separate from live
              transactions.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrMsg('');
                setMsg('');
                try {
                  const res = await seedIsolatedDemoDataset(userAccount.uid);
                  setMsg(`Seeded ${res.createdCount} isolated demo records.`);
                  await onRefresh();
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Demo catalog seed failed.');
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B1B3A] hover:bg-[#1D4ED8] text-white rounded-xl font-semibold transition-colors disabled:opacity-40"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Seed Demo Catalog
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrMsg('');
                setMsg('');
                try {
                  const n = await clearDemoCatalogRecords();
                  setMsg(`Removed ${n} demo catalog records.`);
                  await onRefresh();
                } catch (err) {
                  setErrMsg(err instanceof Error ? err.message : 'Unable to clear demo catalog.');
                } finally {
                  setBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-xl font-semibold transition-colors disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear Demo Catalog
            </button>
          </div>
        </div>
      )}

      {/* User Permissions (RBAC) */}
      {userAccount.role === 'owner' && (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center gap-2 text-sm font-bold text-[#0B1B3A]">
            <Shield className="w-4 h-4 text-[#1D4ED8]" />
            User Permissions &amp; Role Access Control
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">User</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4">Linked Staff Profile</th>
                  <th className="py-2.5 px-4">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.uid} className="hover:bg-blue-50/20">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{u.displayName}</div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={u.role}
                        disabled={busy}
                        onChange={async (e) => {
                          setBusy(true);
                          setErrMsg('');
                          setMsg('');
                          try {
                            await updateUserRole(
                              u.uid,
                              {
                                role: e.target.value as UserAccount['role'],
                                staffId: u.staffId,
                                isActive: u.isActive,
                              },
                              userAccount.uid,
                              userAccount.email
                            );
                            setMsg(`Updated role for ${u.email}.`);
                            await onRefresh();
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : 'Unable to update user role.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                        style={{ colorScheme: 'light' }}
                      >
                        <option value="owner">Owner</option>
                        <option value="manager">Manager</option>
                        <option value="cashier">Cashier</option>
                        <option value="barber">Barber</option>
                        <option value="customer">Customer</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={u.staffId || ''}
                        disabled={busy}
                        onChange={async (e) => {
                          setBusy(true);
                          setErrMsg('');
                          setMsg('');
                          try {
                            await updateUserRole(
                              u.uid,
                              { role: u.role, staffId: e.target.value, isActive: u.isActive },
                              userAccount.uid,
                              userAccount.email
                            );
                            setMsg(`Updated staff link for ${u.email}.`);
                            await onRefresh();
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : 'Unable to link staff profile.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                        style={{ colorScheme: 'light' }}
                      >
                        <option value="">None</option>
                        {staff.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="checkbox"
                        checked={u.isActive}
                        disabled={busy}
                        onChange={async (e) => {
                          setBusy(true);
                          setErrMsg('');
                          setMsg('');
                          try {
                            await updateUserRole(
                              u.uid,
                              { role: u.role, staffId: u.staffId, isActive: e.target.checked },
                              userAccount.uid,
                              userAccount.email
                            );
                            setMsg(`Updated status for ${u.email}.`);
                            await onRefresh();
                          } catch (err) {
                            setErrMsg(err instanceof Error ? err.message : 'Unable to update status.');
                          } finally {
                            setBusy(false);
                          }
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Audit Logs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">
          Security & Financial Audit Trail
        </div>
        <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto text-xs">
          {auditLogs.map((l) => (
            <div key={l.id} className="px-4 py-2 flex justify-between gap-4">
              <div>
                <span className="font-semibold text-slate-900">{l.action}</span> ·{' '}
                <span className="text-slate-600">{l.details || `${l.entityType}/${l.entityId}`}</span>
              </div>
              <span className="font-mono-tabular text-slate-400 shrink-0">{l.actorUid.slice(0, 8)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
