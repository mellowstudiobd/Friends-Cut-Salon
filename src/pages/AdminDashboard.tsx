import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  Bell,
  BellRing,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Package,
  Percent,
  Printer,
  Receipt,
  RefreshCw,
  Scissors,
  Settings,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Truck,
  UserCog,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { AdminHrReportsSettings } from '../components/admin/AdminHrReportsSettings';
import { AdminOperations } from '../components/admin/AdminOperations';
import { AdminOverview } from '../components/admin/AdminOverview';
import { AdminPosAndCash } from '../components/admin/AdminPosAndCash';
import { useAppContext } from '../context/AppContext';
import { seedIsolatedDemoDataset } from '../services/demoSeed';
import {
  listAppointmentsRange,
  listAttendance,
  listAuditLogs,
  listCashSessions,
  listCommissions,
  listCustomers,
  listExpenses,
  listPayments,
  listPosSales,
  listProducts,
  listSalaryRecords,
  listStaffPrivate,
  listStockMovements,
  listSuppliers,
  listUsers,
  subscribeAppointmentsRange,
} from '../services/firestoreService';
import type {
  Appointment,
  Attendance,
  AuditLog,
  CashSession,
  Commission,
  Customer,
  Expense,
  Payment,
  PosSale,
  Product,
  SalaryRecord,
  StaffPrivate,
  StockMovement,
  Supplier,
  UserAccount,
  UserRole,
} from '../types/salon';
import { formatDateDhaka, getDhakaNowParts, minutesToTimeLabel } from '../utils/formatters';

export type AdminSectionId =
  | 'dashboard'
  | 'calendar'
  | 'queue'
  | 'customers'
  | 'services'
  | 'barbers'
  | 'gallery'
  | 'pos'
  | 'sales'
  | 'inventory'
  | 'suppliers'
  | 'expenses'
  | 'commissions'
  | 'attendance'
  | 'reports'
  | 'loyalty'
  | 'notifications'
  | 'print'
  | 'settings';

type NavGroupId = 'front_desk' | 'pos_finance' | 'studio_brand' | 'team_system';

interface NavItemDef {
  id: AdminSectionId;
  group: NavGroupId;
  label: string;
  labelBn: string;
  icon: typeof LayoutDashboard;
  roles: UserRole[];
}

const NAV_GROUPS: Array<{ id: NavGroupId; label: string; labelBn: string }> = [
  { id: 'front_desk', label: 'Front Desk', labelBn: 'ফ্রন্ট ডেস্ক' },
  { id: 'pos_finance', label: 'POS & Cash', labelBn: 'পিওএস ও হিসাব' },
  { id: 'studio_brand', label: 'Studio & Brand', labelBn: 'স্টুডিও ও সেবা' },
  { id: 'team_system', label: 'Team & System', labelBn: 'টিম ও সেটিংস' },
];

const ADMIN_NAV_ITEMS: NavItemDef[] = [
  { id: 'dashboard', group: 'front_desk', label: 'Command Center', labelBn: 'কমান্ড ড্যাশবোর্ড', icon: LayoutDashboard, roles: ['owner', 'manager', 'cashier', 'barber'] },
  { id: 'calendar', group: 'front_desk', label: 'Appointment Calendar', labelBn: 'অ্যাপয়েন্টমেন্ট ক্যালেন্ডার', icon: Calendar, roles: ['owner', 'manager', 'cashier', 'barber'] },
  { id: 'queue', group: 'front_desk', label: 'Walk-in & Live Queue', labelBn: 'ওয়াক-ইন ও কিউ', icon: Clock, roles: ['owner', 'manager', 'cashier', 'barber'] },
  { id: 'customers', group: 'front_desk', label: 'Customers & Members', labelBn: 'গ্রাহক ও মেম্বার', icon: Users, roles: ['owner', 'manager', 'cashier'] },

  { id: 'pos', group: 'pos_finance', label: 'POS / Billing Desk', labelBn: 'পিওএস / ক্যাশিয়ার', icon: ShoppingBag, roles: ['owner', 'manager', 'cashier'] },
  { id: 'sales', group: 'pos_finance', label: 'Sales & Cash Closing', labelBn: 'বিক্রয় ও ক্যাশ ক্লোজিং', icon: Receipt, roles: ['owner', 'manager', 'cashier'] },
  { id: 'inventory', group: 'pos_finance', label: 'Inventory & Stock', labelBn: 'ইনভেন্টরি ও স্টক', icon: Package, roles: ['owner', 'manager'] },
  { id: 'suppliers', group: 'pos_finance', label: 'Suppliers', labelBn: 'সাপ্লায়ার', icon: Truck, roles: ['owner', 'manager'] },
  { id: 'expenses', group: 'pos_finance', label: 'Expenses', labelBn: 'খরচ হিসাব', icon: Wallet, roles: ['owner', 'manager', 'cashier'] },

  { id: 'services', group: 'studio_brand', label: 'Services & Pricing', labelBn: 'সার্ভিস ও মূল্য', icon: Scissors, roles: ['owner', 'manager'] },
  { id: 'barbers', group: 'studio_brand', label: 'Barbers & Schedules', labelBn: 'বার্বার ও সময়সূচি', icon: UserCog, roles: ['owner', 'manager'] },
  { id: 'gallery', group: 'studio_brand', label: 'Gallery Lookbook', labelBn: 'গ্যালারি লুকবুক', icon: ImageIcon, roles: ['owner', 'manager'] },
  { id: 'loyalty', group: 'studio_brand', label: 'Membership & Loyalty', labelBn: 'মেম্বারশিপ ও লয়ালটি', icon: Award, roles: ['owner', 'manager'] },

  { id: 'commissions', group: 'team_system', label: 'Barber Commission', labelBn: 'বার্বার কমিশন', icon: Percent, roles: ['owner', 'manager', 'barber'] },
  { id: 'attendance', group: 'team_system', label: 'Attendance & Payroll', labelBn: 'উপস্থিতি ও বেতন', icon: ClipboardCheck, roles: ['owner', 'manager', 'barber'] },
  { id: 'reports', group: 'team_system', label: 'Reports & Exports', labelBn: 'রিপোর্ট ও এক্সপোর্ট', icon: BarChart3, roles: ['owner', 'manager'] },
  { id: 'print', group: 'team_system', label: 'Print & Receipts', labelBn: 'প্রিন্ট ও রসিদ', icon: Printer, roles: ['owner', 'manager', 'cashier'] },
  { id: 'notifications', group: 'team_system', label: 'Notifications', labelBn: 'নোটিফিকেশন', icon: Bell, roles: ['owner', 'manager', 'cashier', 'barber'] },
  { id: 'settings', group: 'team_system', label: 'Studio Settings', labelBn: 'স্টুডিও সেটিংস', icon: Settings, roles: ['owner', 'manager'] },
];

interface AdminDashboardProps {
  onBackToPublic: () => void;
  requestedSection?: AdminSectionId | null;
  onClearRequestedSection?: () => void;
}

export function AdminDashboard({
  onBackToPublic,
  requestedSection,
  onClearRequestedSection,
}: AdminDashboardProps) {
  const {
    lang,
    setLang,
    authReady,
    firebaseUser,
    userAccount,
    signInWithGoogle,
    signOutUser,
    getIdToken,
    settings,
    categories,
    services,
    staff,
    galleryItems,
    loyaltyPrograms,
    isFromFirestore,
    catalogLoading,
    reloadCatalog,
    staffNotifications,
    unreadNotificationCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    browserNotifPermission,
    requestBrowserNotifPermission,
  } = useAppContext();

  const [section, setSection] = useState<AdminSectionId>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [loadingData, setLoadingData] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [dataError, setDataError] = useState('');
  const [seedBusy, setSeedBusy] = useState(false);
  const [seedError, setSeedError] = useState('');
  const [preloadedAppointment, setPreloadedAppointment] = useState<Appointment | null>(null);
  const autoSeededRef = useRef(false);

  // Admin collections state
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [staffPrivate, setStaffPrivate] = useState<StaffPrivate[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [sales, setSales] = useState<PosSale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [salaryRecords, setSalaryRecords] = useState<SalaryRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);

  const isStaffMember = Boolean(
    userAccount &&
      userAccount.isActive &&
      ['owner', 'manager', 'cashier', 'barber'].includes(userAccount.role)
  );

  const loadAdminData = useCallback(async () => {
    if (!userAccount || !userAccount.isActive || userAccount.role === 'customer') return;
    setLoadingData(true);
    setDataError('');
    const role = userAccount.role;
    const isMgr = role === 'owner' || role === 'manager';
    const isCash = isMgr || role === 'cashier';
    const staffFilter = role === 'barber' ? userAccount.staffId || '__unlinked__' : undefined;

    try {
      const settled = await Promise.allSettled([
        listAppointmentsRange(180),
        listCustomers(180),
        isMgr ? listStaffPrivate() : Promise.resolve([]),
        listProducts(),
        listStockMovements(120),
        isMgr ? listSuppliers() : Promise.resolve([]),
        isCash ? listExpenses(120) : Promise.resolve([]),
        listPosSales(120),
        isCash ? listPayments(150) : Promise.resolve([]),
        isCash ? listCashSessions(40) : Promise.resolve([]),
        isMgr || (role === 'barber' && userAccount.staffId)
          ? listCommissions(150, staffFilter)
          : Promise.resolve([]),
        isMgr || (role === 'barber' && userAccount.staffId)
          ? listAttendance(150, staffFilter)
          : Promise.resolve([]),
        isMgr || (role === 'barber' && userAccount.staffId)
          ? listSalaryRecords(100, staffFilter)
          : Promise.resolve([]),
        isMgr ? listAuditLogs(80) : Promise.resolve([]),
        isMgr ? listUsers() : Promise.resolve([]),
      ]);

      const val = <T,>(idx: number, fallback: T): T =>
        settled[idx].status === 'fulfilled'
          ? (settled[idx] as PromiseFulfilledResult<T>).value
          : fallback;

      const failedCount = settled.filter((r) => r.status === 'rejected').length;
      if (failedCount > 0 && failedCount === settled.length) {
        setDataError('Unable to sync Firestore studio records. Please check connection or permissions.');
      }

      setAppointments(val(0, []));
      setCustomers(val(1, []));
      setStaffPrivate(val(2, []));
      setProducts(val(3, []));
      setStockMovements(val(4, []));
      setSuppliers(val(5, []));
      setExpenses(val(6, []));
      setSales(val(7, []));
      setPayments(val(8, []));
      setCashSessions(val(9, []));
      setCommissions(val(10, []));
      setAttendance(val(11, []));
      setSalaryRecords(val(12, []));
      setAuditLogs(val(13, []));
      setUsers(val(14, []));
      setInitialLoaded(true);
    } finally {
      setLoadingData(false);
    }
  }, [userAccount]);

  const handleFullRefresh = useCallback(async () => {
    await Promise.all([reloadCatalog(), loadAdminData()]);
  }, [reloadCatalog, loadAdminData]);

  useEffect(() => {
    if (isStaffMember) {
      void loadAdminData();
    }
  }, [isStaffMember, loadAdminData]);

  // Real-time live appointment feed for Admin & Staff Dashboards
  useEffect(() => {
    if (!isStaffMember) return;
    const unsubscribe = subscribeAppointmentsRange(180, (items) => {
      setAppointments(items);
    });
    return () => unsubscribe();
  }, [isStaffMember]);

  useEffect(() => {
    if (requestedSection) {
      setSection(requestedSection);
      onClearRequestedSection?.();
    }
  }, [requestedSection, onClearRequestedSection]);

  useEffect(() => {
    if (
      !catalogLoading &&
      !isFromFirestore &&
      userAccount?.role === 'owner' &&
      !autoSeededRef.current
    ) {
      autoSeededRef.current = true;
      setSeedBusy(true);
      setSeedError('');
      seedIsolatedDemoDataset(userAccount.uid)
        .then(() => handleFullRefresh())
        .catch((err) => {
          autoSeededRef.current = false;
          setSeedError(err instanceof Error ? err.message : 'Unable to seed initial catalog.');
        })
        .finally(() => setSeedBusy(false));
    }
  }, [catalogLoading, isFromFirestore, userAccount, handleFullRefresh]);

  const allowedNavItems = useMemo(() => {
    if (!userAccount) return [];
    return ADMIN_NAV_ITEMS.filter((item) => item.roles.includes(userAccount.role));
  }, [userAccount]);

  useEffect(() => {
    if (allowedNavItems.length > 0 && !allowedNavItems.some((i) => i.id === section)) {
      setSection(allowedNavItems[0].id);
    }
  }, [allowedNavItems, section]);

  const unreadCount = unreadNotificationCount;

  const pendingQrCount = useMemo(
    () =>
      appointments.filter(
        (a) => a.paymentTrxId && a.paymentVerificationStatus === 'pending_manual'
      ).length,
    [appointments]
  );

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const dhakaParts = getDhakaNowParts();

  // Loading auth state
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
        <div className="bg-white border border-blue-100 rounded-2xl px-6 py-5 shadow-sm flex items-center gap-3 text-sm text-slate-700 font-medium">
          <RefreshCw className="w-4 h-4 text-[#1D4ED8] animate-spin" />
          Verifying studio session...
        </div>
      </div>
    );
  }

  // Unauthenticated gate
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#EAF1FF] via-[#F4F7FC] to-white flex items-center justify-center p-6">
        <div className="bg-white border border-blue-100 rounded-3xl max-w-md w-full overflow-hidden shadow-xl shadow-blue-950/10">
          <div className="bg-gradient-to-r from-[#0B1B3A] via-[#132C5C] to-[#1D4ED8] px-7 py-6 text-white flex items-center gap-3.5">
            <BrandLogo logoUrl={settings.logoUrl} salonName={settings.salonName} size="md" variant="dark" />
            <div className="min-w-0">
              <h1 className="font-display text-xl font-semibold text-white truncate">
                {settings.salonName}
              </h1>
              <p className="text-xs text-sky-200/90 mt-0.5">
                Staff & Business Management Console
              </p>
            </div>
          </div>

          <div className="p-7 space-y-5">
            <div className="p-4 bg-blue-50/70 border border-blue-100 rounded-2xl text-xs text-slate-700 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#0B1B3A]">
                <Lock className="w-3.5 h-3.5 text-[#1D4ED8]" />
                Protected Admin & POS Portal
              </div>
              <p className="leading-relaxed text-slate-600">
                Sign in with your authorized Google account. Staff roles (`owner`, `manager`,
                `cashier`, `barber`) are enforced server-side via Firestore security rules.
              </p>
            </div>

            {authError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
                {authError}
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignIn}
                className="w-full py-3 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold rounded-xl shadow-md shadow-blue-700/20 transition-colors disabled:opacity-50"
              >
                {authBusy ? 'Signing in...' : 'Sign in with Google'}
              </button>
              <button
                type="button"
                onClick={onBackToPublic}
                className="w-full py-2.5 px-4 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl transition-colors"
              >
                Return to Customer Booking Website
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Signed in, but customer / inactive / unauthorized role
  if (!isStaffMember || !userAccount) {
    return (
      <div className="min-h-screen bg-[#F4F7FC] flex items-center justify-center p-6">
        <div className="bg-white border border-blue-100 rounded-3xl max-w-md w-full p-8 space-y-5 shadow-lg shadow-blue-950/5">
          <div className="flex items-center gap-3 text-amber-700">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#0B1B3A]">Staff Role Required</h1>
              <p className="text-xs text-slate-500">Access Control Verification</p>
            </div>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Signed in as <strong className="text-slate-900">{firebaseUser.email}</strong> (current
            role: <span className="font-mono-tabular uppercase font-semibold">{userAccount?.role || 'customer'}</span>
            ). Only active salon staff accounts can access the management dashboard.
          </p>
          <p className="text-xs text-slate-500">
            Ask the salon owner to assign your account to a staff role in Studio Settings &rarr; User
            Permissions.
          </p>
          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={signOutUser}
              className="flex-1 py-2.5 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={onBackToPublic}
              className="flex-1 py-2.5 bg-[#0B1B3A] text-white rounded-xl text-xs font-semibold hover:bg-[#1D4ED8] transition-colors"
            >
              Public Website
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeNav = ADMIN_NAV_ITEMS.find((i) => i.id === section) || ADMIN_NAV_ITEMS[0];
  const activeGroup = NAV_GROUPS.find((g) => g.id === activeNav.group);
  const canOpenPos = ['owner', 'manager', 'cashier'].includes(userAccount.role);

  return (
    <div className="min-h-screen bg-[#F4F7FC] text-slate-900 flex font-sans">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B1B3A]/45 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-68 bg-white border-r border-slate-200/90 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Royal Navy Brand Header */}
        <div className="bg-gradient-to-br from-[#0B1B3A] via-[#132C5C] to-[#1A3F8A] px-4 py-4 flex items-center justify-between gap-2 shrink-0 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo logoUrl={settings.logoUrl} salonName={settings.salonName} size="sm" variant="dark" />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white truncate">
                {lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName}
              </div>
              <div className="text-[11px] text-sky-200/90 capitalize font-medium truncate">
                {userAccount.role === 'barber'
                  ? `Staff Portal · ${staff.find((s) => s.id === userAccount.staffId)?.name || 'Unlinked Chair'}`
                  : `${userAccount.role} · Aftabnagar`}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-blue-200 hover:text-white rounded-lg"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => {
            const items = allowedNavItems.filter((item) => item.group === group.id);
            if (items.length === 0) return null;
            return (
              <div key={group.id} className="space-y-1">
                <div className="px-3 text-[11px] font-semibold text-slate-400 tracking-wide">
                  {lang === 'bn' ? group.labelBn : group.label}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    const badgeCount =
                      item.id === 'notifications'
                        ? unreadCount
                        : item.id === 'calendar'
                          ? pendingQrCount
                          : 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSection(item.id);
                          setSidebarOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs transition-all ${
                          active
                            ? 'bg-blue-50/90 text-[#1D4ED8] font-semibold ring-1 ring-blue-200/70 shadow-[0_1px_2px_rgba(29,78,216,0.06)]'
                            : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-[#1D4ED8]' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{lang === 'bn' ? item.labelBn : item.label}</span>
                        </span>
                        {badgeCount > 0 && (
                          <span
                            className={`font-mono-tabular px-1.5 py-0.5 text-[10px] font-bold rounded-md shrink-0 ${
                              item.id === 'calendar'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#1D4ED8] text-white'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Staff Profile & Quick Links */}
        <div className="p-3 border-t border-slate-200/90 bg-slate-50/70 space-y-2.5 text-xs">
          <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-white border border-slate-200/80">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0B1B3A] to-[#1D4ED8] text-white flex items-center justify-center font-bold text-xs shrink-0">
              {(userAccount.displayName || userAccount.email || 'S').slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900 truncate">{userAccount.displayName}</div>
              <div className="text-[11px] text-slate-500 truncate">{userAccount.email}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onBackToPublic}
              className="flex items-center justify-center gap-1.5 py-2 px-2.5 border border-slate-200 bg-white rounded-xl text-slate-700 hover:bg-blue-50 hover:text-[#1D4ED8] hover:border-blue-200 font-medium transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'bn' ? 'ওয়েবসাইট' : 'Public Site'}</span>
            </button>
            <button
              type="button"
              onClick={signOutUser}
              className="flex items-center justify-center gap-1.5 py-2 px-2.5 border border-slate-200 bg-white text-slate-600 hover:text-rose-700 hover:bg-rose-50 hover:border-rose-200 rounded-xl font-medium transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'bn' ? 'লগআউট' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Contextual Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/90 px-4 lg:px-6 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 border border-slate-200 rounded-xl text-slate-700 hover:bg-slate-50"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="hidden sm:flex items-center gap-1 text-[11px] text-slate-500">
                <span className="font-medium text-slate-600">
                  {lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName}
                </span>
                <ChevronRight className="w-3 h-3 text-slate-400" />
                <span>{lang === 'bn' ? activeGroup?.labelBn : activeGroup?.label}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-sm lg:text-base font-bold text-[#0B1B3A] truncate">
                  {lang === 'bn' ? activeNav.labelBn : activeNav.label}
                </h1>
                <span className="hidden md:inline-block text-[11px] font-mono-tabular text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                  {formatDateDhaka(dhakaParts.dateStr, lang)} ·{' '}
                  {minutesToTimeLabel(dhakaParts.minutesFromMidnight, lang)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canOpenPos && section !== 'pos' && (
              <button
                type="button"
                onClick={() => setSection('pos')}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl text-xs font-semibold shadow-sm shadow-blue-700/20 transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{lang === 'bn' ? 'দ্রুত পিওএস' : 'Open POS'}</span>
              </button>
            )}
            {browserNotifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void requestBrowserNotifPermission()}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 border border-blue-200 bg-blue-50/80 text-[#1D4ED8] hover:bg-blue-100 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                title={
                  lang === 'bn'
                    ? 'ফোন/ব্রাউজার পপ-আপ নোটিফিকেশন চালু করুন'
                    : 'Enable device pop-up alerts'
                }
              >
                <BellRing className="w-3.5 h-3.5" />
                <span className="hidden md:inline">
                  {lang === 'bn' ? 'অ্যালার্ট চালু করুন' : 'Enable Alerts'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSection('notifications')}
              aria-label="Open notifications"
              className="relative p-2 border border-slate-200 rounded-xl text-slate-600 hover:bg-slate-50 hover:text-[#1D4ED8] transition-colors shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1D4ED8] text-white font-mono-tabular text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'en' ? 'bn' : 'en')}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#1D4ED8]" />
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </button>
            <button
              type="button"
              disabled={loadingData}
              onClick={() => void handleFullRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{lang === 'bn' ? 'রিফ্রেশ' : 'Sync'}</span>
            </button>
          </div>
        </header>

        {/* Body */}
        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto space-y-5">
          {dataError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-rose-800">
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {dataError}
              </span>
              <button
                type="button"
                onClick={() => void handleFullRefresh()}
                className="px-3 py-1.5 bg-white border border-rose-200 rounded-lg font-semibold hover:bg-rose-100 shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {seedError && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5 text-xs text-rose-800">
              {seedError}
            </div>
          )}

          {userAccount.role === 'barber' && !userAccount.staffId && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-center gap-2.5 text-xs text-amber-900">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                {lang === 'bn'
                  ? 'আপনার স্টাফ প্রোফাইলটি এখনো কোনো বার্বারের সাথে লিংক করা হয়নি। মালিককে বলুন Studio Settings -> User Permissions থেকে আপনার বার্বার প্রোফাইল লিংক করতে, যাতে আপনার বুকিং ও নোটিফিকেশন দেখা যায়।'
                  : 'Your Staff Portal account is not linked to a barber chair profile yet. Ask the salon owner to link your barber profile in Studio Settings -> User Permissions to receive assigned booking alerts.'}
              </span>
            </div>
          )}

          {!isFromFirestore && userAccount.role === 'owner' && (
            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs shadow-xs">
              <div className="flex items-start gap-2.5 text-[#0B1B3A]">
                <Sparkles className="w-4 h-4 text-[#1D4ED8] mt-0.5 shrink-0" />
                <div>
                  <strong>First-Time Setup Detected:</strong> Firestore does not yet have saved
                  salon settings, services, or barber records. Initialize the default Friends Cut
                  Salon catalog now so online bookings and POS checkout share live database records.
                </div>
              </div>
              <button
                type="button"
                disabled={seedBusy}
                onClick={async () => {
                  setSeedBusy(true);
                  setSeedError('');
                  try {
                    await seedIsolatedDemoDataset(userAccount.uid);
                    await handleFullRefresh();
                  } catch (err) {
                    setSeedError(
                      err instanceof Error ? err.message : 'Unable to initialize salon catalog.'
                    );
                  } finally {
                    setSeedBusy(false);
                  }
                }}
                className="px-4 py-2 bg-[#1D4ED8] text-white font-semibold rounded-xl hover:bg-[#1E40AF] shrink-0 disabled:opacity-50"
              >
                {seedBusy ? 'Initializing...' : 'Initialize Salon Database'}
              </button>
            </div>
          )}

          {loadingData && !initialLoaded ? (
            <div className="space-y-5">
              <div className="h-36 rounded-2xl bg-slate-200/70 animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
                    <div className="h-3 w-24 bg-slate-200 rounded animate-pulse" />
                    <div className="h-7 w-16 bg-slate-200 rounded animate-pulse" />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
                <div className="lg:col-span-4 h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {(section === 'dashboard' || section === 'calendar' || section === 'queue') && (
                <AdminOverview
                  section={section}
                  lang={lang}
                  settings={settings}
                  userAccount={userAccount}
                  appointments={appointments}
                  sales={sales}
                  payments={payments}
                  expenses={expenses}
                  services={services}
                  staff={staff}
                  cashSessions={cashSessions}
                  auditLogs={auditLogs}
                  onRefresh={handleFullRefresh}
                  onNavigateSection={setSection}
                  onJumpToPos={(appt) => {
                    setPreloadedAppointment(appt);
                    setSection('pos');
                  }}
                />
              )}

              {(section === 'pos' || section === 'sales') && (
                <AdminPosAndCash
                  section={section}
                  lang={lang}
                  settings={settings}
                  userAccount={userAccount}
                  getIdToken={getIdToken}
                  categories={categories}
                  services={services}
                  products={products}
                  staff={staff}
                  staffPrivate={staffPrivate}
                  customers={customers}
                  loyaltyPrograms={loyaltyPrograms}
                  sales={sales}
                  payments={payments}
                  cashSessions={cashSessions}
                  preloadedAppointment={preloadedAppointment}
                  onClearPreloadedAppointment={() => setPreloadedAppointment(null)}
                  onNavigateSection={setSection}
                  onRefresh={handleFullRefresh}
                />
              )}

              {(section === 'customers' ||
                section === 'services' ||
                section === 'barbers' ||
                section === 'gallery' ||
                section === 'inventory' ||
                section === 'suppliers' ||
                section === 'expenses') && (
                <AdminOperations
                  section={section}
                  lang={lang}
                  userAccount={userAccount}
                  customers={customers}
                  categories={categories}
                  services={services}
                  staff={staff}
                  staffPrivate={staffPrivate}
                  galleryItems={galleryItems}
                  products={products}
                  stockMovements={stockMovements}
                  suppliers={suppliers}
                  expenses={expenses}
                  cashSessions={cashSessions}
                  onRefresh={handleFullRefresh}
                />
              )}

              {(section === 'commissions' ||
                section === 'attendance' ||
                section === 'reports' ||
                section === 'loyalty' ||
                section === 'notifications' ||
                section === 'print' ||
                section === 'settings') && (
                <AdminHrReportsSettings
                  section={section}
                  lang={lang}
                  settings={settings}
                  userAccount={userAccount}
                  getIdToken={getIdToken}
                  users={users}
                  staff={staff}
                  staffPrivate={staffPrivate}
                  commissions={commissions}
                  attendance={attendance}
                  salaryRecords={salaryRecords}
                  appointments={appointments}
                  sales={sales}
                  payments={payments}
                  expenses={expenses}
                  products={products}
                  customers={customers}
                  cashSessions={cashSessions}
                  loyaltyPrograms={loyaltyPrograms}
                  notifications={staffNotifications}
                  onMarkNotificationRead={markNotificationAsRead}
                  onMarkAllNotificationsRead={markAllNotificationsAsRead}
                  browserNotifPermission={browserNotifPermission}
                  onRequestBrowserNotif={requestBrowserNotifPermission}
                  auditLogs={auditLogs}
                  onRefresh={handleFullRefresh}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
