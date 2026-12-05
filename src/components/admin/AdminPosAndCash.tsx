import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Banknote,
  CheckCircle,
  CreditCard,
  Mail,
  Minus,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { AdminSectionId } from '../../pages/AdminDashboard';
import {
  closeCashSession,
  completePosCheckout,
  openCashSession,
  processPosRefund,
  updateCashDrawerAdjustment,
  updatePosSaleEmailStatus,
} from '../../services/firestoreService';
import type {
  Appointment,
  CashSession,
  Customer,
  Language,
  LoyaltyProgram,
  Payment,
  PaymentMethod,
  PaymentSplitLine,
  PosCartItem,
  PosSale,
  Product,
  SalonSettings,
  Service,
  ServiceCategory,
  StaffPrivate,
  StaffProfile,
  UserAccount,
} from '../../types/salon';
import { formatBDT, getDhakaTodayStr, poishaToTaka, takaToPoisha } from '../../utils/formatters';
import { SALON_IMAGES } from '../../utils/salonImages';
import { PrintReceiptModal, type PrintLayoutMode } from '../PrintDocuments';
import { SafeImage } from '../SafeImage';

interface AdminPosAndCashProps {
  section: 'pos' | 'sales';
  lang: Language;
  settings: SalonSettings;
  userAccount: UserAccount;
  getIdToken: () => Promise<string | null>;
  categories: ServiceCategory[];
  services: Service[];
  products: Product[];
  staff: StaffProfile[];
  staffPrivate: StaffPrivate[];
  customers: Customer[];
  loyaltyPrograms: LoyaltyProgram[];
  sales: PosSale[];
  payments: Payment[];
  cashSessions: CashSession[];
  preloadedAppointment: Appointment | null;
  onClearPreloadedAppointment: () => void;
  onNavigateSection: (sec: AdminSectionId) => void;
  onRefresh: () => Promise<void>;
}

const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'cash', label: 'Cash' },
  { id: 'bkash', label: 'bKash' },
  { id: 'nagad', label: 'Nagad' },
  { id: 'bank_transfer', label: 'Bank Transfer' },
  { id: 'card_terminal', label: 'Card Terminal' },
  { id: 'other', label: 'Other' },
];

export function AdminPosAndCash({
  section,
  lang,
  settings,
  userAccount,
  getIdToken,
  categories,
  services,
  products,
  staff,
  staffPrivate,
  customers,
  loyaltyPrograms,
  sales,
  payments,
  cashSessions,
  preloadedAppointment,
  onClearPreloadedAppointment,
  onNavigateSection,
  onRefresh,
}: AdminPosAndCashProps) {
  const [tab, setTab] = useState<'services' | 'products'>('services');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [discountTaka, setDiscountTaka] = useState('0');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [walkInName, setWalkInName] = useState('Walk-in Guest');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [defaultBarberId, setDefaultBarberId] = useState(staff[0]?.id || '');

  // Split payments
  const [splitPayments, setSplitPayments] = useState<
    Array<{ method: PaymentMethod; amountTaka: string; reference: string }>
  >([{ method: 'cash', amountTaka: '', reference: '' }]);
  const [showBanglaQr, setShowBanglaQr] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [printSale, setPrintSale] = useState<PosSale | null>(null);
  const [printMode, setPrintMode] = useState<PrintLayoutMode>('80mm');

  // Sales & Cash Closing states
  const [salesSubTab, setSalesSubTab] = useState<'transactions' | 'cash_closing'>('transactions');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [refundTarget, setRefundTarget] = useState<PosSale | null>(null);
  const [refundAmtTaka, setRefundAmtTaka] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>('cash');
  const [refundReason, setRefundReason] = useState('');
  const [restockProducts, setRestockProducts] = useState(true);
  const [emailModalTarget, setEmailModalTarget] = useState<PosSale | null>(null);
  const [resendEmailTo, setResendEmailTo] = useState('');

  const [openingCashTaka, setOpeningCashTaka] = useState('2000');
  const [drawerAdjType, setDrawerAdjType] = useState<'add' | 'remove'>('remove');
  const [drawerAdjTaka, setDrawerAdjTaka] = useState('');
  const [drawerAdjReason, setDrawerAdjReason] = useState('');
  const [countedCashTaka, setCountedCashTaka] = useState('');
  const [closeNote, setCloseNote] = useState('');

  const openSession = useMemo(
    () => cashSessions.find((cs) => cs.status === 'open') || null,
    [cashSessions]
  );

  const staffPrivateMap = useMemo(() => {
    const map: Record<string, StaffPrivate> = {};
    for (const sp of staffPrivate) map[sp.staffId] = sp;
    return map;
  }, [staffPrivate]);

  const productStockMap = useMemo(() => {
    const map: Record<string, Product> = {};
    for (const p of products) map[p.id] = p;
    return map;
  }, [products]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const matchedMemberProgram = useMemo(() => {
    if (!selectedCustomer?.membershipTier || selectedCustomer.membershipTier === 'none') return null;
    return (
      loyaltyPrograms.find(
        (lp) => lp.isActive && lp.tier === selectedCustomer.membershipTier
      ) || null
    );
  }, [selectedCustomer, loyaltyPrograms]);

  useEffect(() => {
    if (!defaultBarberId && staff.length > 0) {
      setDefaultBarberId(staff[0].id);
    }
  }, [defaultBarberId, staff]);

  // Load appointment into POS cart when clicked from Calendar/Queue
  useEffect(() => {
    if (!preloadedAppointment) return;
    const loaded: PosCartItem[] = (preloadedAppointment.serviceSummary || []).map((s) => ({
      itemType: 'service',
      refId: s.serviceId,
      name: s.name,
      staffId: preloadedAppointment.staffId,
      staffName: preloadedAppointment.staffName,
      quantity: 1,
      unitPricePoisha: s.pricePoisha,
      lineTotalPoisha: s.pricePoisha,
    }));
    setCart(loaded);
    setWalkInName(preloadedAppointment.customerName);
    setWalkInPhone(preloadedAppointment.customerPhone);
    setDefaultBarberId(preloadedAppointment.staffId);
    const apptPhoneNorm = (preloadedAppointment.customerPhone || '')
      .replace(/[^\d]/g, '')
      .slice(-10);
    const matchedCustomer = customers.find(
      (c) =>
        (preloadedAppointment.customerId && c.id === preloadedAppointment.customerId) ||
        (apptPhoneNorm.length >= 6 && c.phone.replace(/[^\d]/g, '').slice(-10) === apptPhoneNorm)
    );
    setSelectedCustomerId(matchedCustomer ? matchedCustomer.id : '');
    setCustomerEmail(preloadedAppointment.customerEmail || matchedCustomer?.email || '');

    // Pre-fill tender method + reference if customer submitted digital / Bangla QR details online
    const preferredMethod: PaymentMethod =
      preloadedAppointment.paymentMethod && preloadedAppointment.paymentMethod !== 'cash'
        ? preloadedAppointment.paymentMethod
        : 'cash';
    const refParts = [
      preloadedAppointment.paymentTrxId || '',
      preloadedAppointment.paymentSenderLast4
        ? `Last4:${preloadedAppointment.paymentSenderLast4}`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');

    setSplitPayments([
      {
        method: preferredMethod,
        amountTaka: String(poishaToTaka(preloadedAppointment.totalPricePoisha)),
        reference: refParts,
      },
    ]);
    if (preferredMethod !== 'cash') {
      setShowBanglaQr(true);
    }
  }, [preloadedAppointment, customers]);

  const totals = useMemo(() => {
    const subtotalPoisha = cart.reduce((sum, i) => sum + i.lineTotalPoisha, 0);
    const discountPoisha = Math.min(subtotalPoisha, Math.max(0, takaToPoisha(discountTaka || 0)));
    const totalPoisha = Math.max(0, subtotalPoisha - discountPoisha);
    let cashPaidPoisha = 0;
    let nonCashPaidPoisha = 0;
    for (const p of splitPayments) {
      const amt = Math.max(0, takaToPoisha(p.amountTaka || 0));
      if (p.method === 'cash') cashPaidPoisha += amt;
      else nonCashPaidPoisha += amt;
    }
    const paidPoisha = cashPaidPoisha + nonCashPaidPoisha;
    const balanceDuePoisha = Math.max(0, totalPoisha - paidPoisha);
    const changePoisha = Math.max(0, paidPoisha - totalPoisha);
    return {
      subtotalPoisha,
      discountPoisha,
      totalPoisha,
      paidPoisha,
      cashPaidPoisha,
      nonCashPaidPoisha,
      balanceDuePoisha,
      changePoisha,
    };
  }, [cart, discountTaka, splitPayments]);

  const filteredServices = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return services.filter((s) => {
      if (!s.isActive) return false;
      if (selectedCatId !== 'all' && s.categoryId !== selectedCatId) return false;
      if (q && !`${s.name} ${s.nameBn || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, selectedCatId, catalogSearch]);

  const filteredProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (p.status !== 'active') return false;
      if (lowStockOnly && p.currentStock > p.minStock) return false;
      if (q && !`${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [products, lowStockOnly, catalogSearch]);

  const addServiceToCart = (svc: Service) => {
    setErrorMsg('');
    const barber = staff.find((b) => b.id === defaultBarberId) || staff[0];
    const price =
      typeof svc.promoPricePoisha === 'number' &&
      svc.promoPricePoisha > 0 &&
      svc.promoPricePoisha < svc.pricePoisha
        ? svc.promoPricePoisha
        : svc.pricePoisha;
    setCart((prev) => [
      ...prev,
      {
        itemType: 'service',
        refId: svc.id,
        name: svc.name,
        staffId: barber?.id,
        staffName: barber?.name,
        quantity: 1,
        unitPricePoisha: price,
        lineTotalPoisha: price,
      },
    ]);
  };

  const addProductToCart = (prod: Product) => {
    if (prod.currentStock <= 0) {
      setErrorMsg(`${prod.name} is out of stock.`);
      return;
    }
    const existing = cart.find((i) => i.itemType === 'product' && i.refId === prod.id);
    if (existing && existing.quantity + 1 > prod.currentStock) {
      setErrorMsg(`Only ${prod.currentStock} unit(s) of ${prod.name} available in stock.`);
      return;
    }
    setErrorMsg('');
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.itemType === 'product' && i.refId === prod.id);
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1;
        return prev.map((item, i) =>
          i === idx
            ? { ...item, quantity: nextQty, lineTotalPoisha: nextQty * item.unitPricePoisha }
            : item
        );
      }
      return [
        ...prev,
        {
          itemType: 'product',
          refId: prod.id,
          name: prod.name,
          sku: prod.sku,
          quantity: 1,
          unitPricePoisha: prod.sellingPricePoisha,
          lineTotalPoisha: prod.sellingPricePoisha,
        },
      ];
    });
  };

  const updateCartQty = (idx: number, delta: number) => {
    const target = cart[idx];
    if (!target) return;
    const nextQty = target.quantity + delta;
    if (target.itemType === 'product' && delta > 0) {
      const stockProd = productStockMap[target.refId];
      if (stockProd && nextQty > stockProd.currentStock) {
        setErrorMsg(
          `Only ${stockProd.currentStock} unit(s) of ${stockProd.name} available in stock.`
        );
        return;
      }
    }
    setErrorMsg('');
    setCart((prev) =>
      prev
        .map((item, i) => {
          if (i !== idx) return item;
          if (nextQty <= 0) return null;
          return { ...item, quantity: nextQty, lineTotalPoisha: nextQty * item.unitPricePoisha };
        })
        .filter(Boolean) as PosCartItem[]
    );
  };

  const applyMemberDiscount = () => {
    if (!matchedMemberProgram || totals.subtotalPoisha <= 0) return;
    const discPoisha = Math.round(
      (totals.subtotalPoisha * matchedMemberProgram.discountPercent) / 100
    );
    setDiscountTaka(String(poishaToTaka(discPoisha)));
  };

  const dispatchInvoiceEmail = async (
    sale: PosSale,
    targetEmail: string
  ): Promise<{
    status: 'sent' | 'failed' | 'not_configured';
    message: string;
  }> => {
    const cleanEmail = targetEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return { status: 'failed', message: 'Invalid customer email format.' };
    }
    try {
      const token = await getIdToken();
      if (!token) {
        await updatePosSaleEmailStatus(sale.id, 'failed', cleanEmail).catch(() => {});
        return { status: 'failed', message: 'Session token unavailable.' };
      }
      const resp = await fetch('/api/invoices/send-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: cleanEmail,
          sale,
          settings: {
            salonName: settings.salonName,
            salonNameBn: settings.salonNameBn,
            address: settings.address,
            phone: settings.phone,
            email: settings.email,
            receiptFooter: settings.receiptFooter,
            developerCredit: settings.developerCredit,
          },
        }),
      });
      const body = (await resp.json().catch(() => ({}))) as {
        sent?: boolean;
        configured?: boolean;
        reason?: string;
        error?: string;
        sender?: string;
      };
      if (resp.ok && body.sent) {
        await updatePosSaleEmailStatus(sale.id, 'sent', cleanEmail).catch(() => {});
        return {
          status: 'sent',
          message: `Official bill copy emailed to ${cleanEmail} (from ${body.sender || settings.email || 'official email'}).`,
        };
      }
      if (body.configured === false) {
        await updatePosSaleEmailStatus(sale.id, 'not_configured', cleanEmail).catch(() => {});
        return {
          status: 'not_configured',
          message:
            body.reason ||
            'SMTP email credentials are not configured yet (add SMTP_USER & SMTP_PASS in Secrets).',
        };
      }
      await updatePosSaleEmailStatus(sale.id, 'failed', cleanEmail).catch(() => {});
      return {
        status: 'failed',
        message: body.error || body.reason || 'Email delivery failed.',
      };
    } catch (err) {
      await updatePosSaleEmailStatus(sale.id, 'failed', cleanEmail).catch(() => {});
      return {
        status: 'failed',
        message: err instanceof Error ? err.message : 'Email delivery error.',
      };
    }
  };

  const handleCheckout = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (cart.length === 0) {
      setErrorMsg('Add at least one service or product to checkout.');
      return;
    }
    const parsedPayments: PaymentSplitLine[] = splitPayments
      .map((p) => ({
        method: p.method,
        amountPoisha: Math.max(0, takaToPoisha(p.amountTaka || 0)),
        reference: p.reference.trim(),
      }))
      .filter((p) => p.amountPoisha > 0);

    if (parsedPayments.length === 0) {
      setErrorMsg('Enter payment amount for at least one payment method.');
      return;
    }
    if (totals.nonCashPaidPoisha > totals.totalPoisha) {
      setErrorMsg('Digital/card tenders cannot exceed the net invoice total.');
      return;
    }

    const cust = customers.find((c) => c.id === selectedCustomerId);
    const resolvedEmail = (customerEmail || cust?.email || preloadedAppointment?.customerEmail || '').trim();
    if (resolvedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(resolvedEmail)) {
      setErrorMsg('Please enter a valid customer email address (or leave it blank).');
      return;
    }

    setBusy(true);
    try {
      const createdSale = await completePosCheckout({
        saleType: preloadedAppointment
          ? 'appointment'
          : cart.every((i) => i.itemType === 'product')
            ? 'retail'
            : 'walk_in',
        appointmentId: preloadedAppointment?.id,
        customerId: cust?.id,
        customerName: cust ? cust.name : walkInName,
        customerPhone: cust ? cust.phone : walkInPhone,
        customerEmail: resolvedEmail,
        items: cart,
        discountPoisha: totals.discountPoisha,
        payments: parsedPayments,
        notes,
        cashSessionId: openSession?.id,
        cashierUid: userAccount.uid,
        staffPrivateMap,
        isDemo: Boolean(preloadedAppointment?.isDemo),
      });

      let finalSale = createdSale;
      let emailNotice = '';
      if (resolvedEmail) {
        const emailResult = await dispatchInvoiceEmail(createdSale, resolvedEmail);
        finalSale = {
          ...createdSale,
          emailReceiptStatus: emailResult.status,
          customerEmail: resolvedEmail,
        };
        emailNotice = ` ${emailResult.message}`;
      }

      setPrintSale(finalSale);
      setSuccessMsg(`Invoice ${createdSale.invoiceNumber} completed.${emailNotice}`);
      setCart([]);
      setDiscountTaka('0');
      setCustomerEmail('');
      setNotes('');
      setSplitPayments([{ method: 'cash', amountTaka: '', reference: '' }]);
      onClearPreloadedAppointment();
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setBusy(false);
    }
  };

  // -------------------------------------------------------------------------
  // SECTION 7: POS / CASHIER
  // -------------------------------------------------------------------------
  if (section === 'pos') {
    return (
      <div className="space-y-4">
        {/* Top Shift Status & Appointment Context */}
        <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-[#1D4ED8] flex items-center justify-center shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Active Cash Drawer</div>
              {openSession ? (
                <div className="font-semibold text-emerald-700 font-mono-tabular">
                  Open ({openSession.dateStr}) · Expected{' '}
                  {formatBDT(openSession.expectedClosingPoisha, lang)}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-amber-700">No Open Shift</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSalesSubTab('cash_closing');
                      onNavigateSection('sales');
                    }}
                    className="inline-flex items-center gap-1 text-[#1D4ED8] font-semibold hover:underline"
                  >
                    Open Cash Shift <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {preloadedAppointment && (
            <div className="flex flex-wrap items-center gap-2 text-xs bg-blue-50 border border-blue-200 text-[#0B1B3A] px-3 py-1.5 rounded-xl">
              <span className="font-semibold font-mono-tabular">
                Settling: {preloadedAppointment.bookingCode}
              </span>
              {preloadedAppointment.paymentTrxId && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                    preloadedAppointment.paymentVerificationStatus === 'verified'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {preloadedAppointment.paymentVerificationStatus === 'verified'
                    ? 'QR Verified'
                    : 'QR Pending Desk Check'}
                </span>
              )}
              <button
                type="button"
                onClick={onClearPreloadedAppointment}
                className="text-[#1D4ED8] font-semibold hover:underline"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {errorMsg}
            </span>
            <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {successMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 shrink-0" />
              {successMsg}
            </span>
            <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Catalogue Side */}
          <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTab('services')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    tab === 'services'
                      ? 'bg-white text-[#0B1B3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Services ({services.filter((s) => s.isActive).length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
                    tab === 'products'
                      ? 'bg-white text-[#0B1B3A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Retail Products ({products.filter((p) => p.status === 'active').length})
                </button>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium">Default Barber:</span>
                <select
                  value={defaultBarberId}
                  onChange={(e) => setDefaultBarberId(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium"
                >
                  {staff.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Search & Category Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder={
                    tab === 'services'
                      ? 'Search haircuts, facials, packages...'
                      : 'Search product name or SKU...'
                  }
                  className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              {tab === 'products' && (
                <button
                  type="button"
                  onClick={() => setLowStockOnly((v) => !v)}
                  className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                    lowStockOnly
                      ? 'bg-amber-50 border-amber-300 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Low Stock Only
                </button>
              )}
            </div>

            {tab === 'services' && categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCatId('all')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    selectedCatId === 'all'
                      ? 'bg-[#0B1B3A] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  All Categories
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCatId(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      selectedCatId === cat.id
                        ? 'bg-[#1D4ED8] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            )}

            {tab === 'services' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-0.5">
                {filteredServices.map((svc) => {
                  const hasPromo =
                    typeof svc.promoPricePoisha === 'number' &&
                    svc.promoPricePoisha > 0 &&
                    svc.promoPricePoisha < svc.pricePoisha;
                  const price = hasPromo ? svc.promoPricePoisha! : svc.pricePoisha;
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => addServiceToCart(svc)}
                      className="group text-left p-3 border border-slate-200 rounded-xl hover:border-[#1D4ED8] hover:bg-blue-50/40 transition-all flex items-center gap-3"
                    >
                      <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-slate-200/80">
                        <SafeImage
                          src={svc.photoUrl}
                          fallbackSrc={SALON_IMAGES.serviceHaircut}
                          alt={svc.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 group-hover:text-[#1D4ED8] truncate">
                          {svc.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5 flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{formatBDT(price, lang)}</span>
                          {hasPromo && (
                            <span className="line-through text-slate-400">
                              {formatBDT(svc.pricePoisha, lang)}
                            </span>
                          )}
                          <span>· {svc.durationMins}m</span>
                        </div>
                      </div>
                      <Plus className="w-4 h-4 text-slate-400 group-hover:text-[#1D4ED8] shrink-0" />
                    </button>
                  );
                })}
                {filteredServices.length === 0 && (
                  <div className="col-span-full py-10 text-center text-xs text-slate-400">
                    No active services match your search filter.
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[540px] overflow-y-auto pr-0.5">
                {filteredProducts.map((prod) => {
                  const out = prod.currentStock <= 0;
                  const low = !out && prod.currentStock <= prod.minStock;
                  return (
                    <button
                      key={prod.id}
                      type="button"
                      disabled={out}
                      onClick={() => addProductToCart(prod)}
                      className={`text-left p-3.5 border rounded-xl transition-all flex items-center justify-between gap-3 ${
                        out
                          ? 'border-slate-200 bg-slate-50 opacity-55 cursor-not-allowed'
                          : 'border-slate-200 hover:border-[#1D4ED8] hover:bg-blue-50/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {prod.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5 flex items-center gap-1.5">
                          <span>{prod.sku}</span>
                          <span>·</span>
                          <span className={low ? 'text-amber-700 font-semibold' : ''}>
                            Stock: {prod.currentStock}
                          </span>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-xs font-bold text-[#0B1B3A] shrink-0">
                        {formatBDT(prod.sellingPricePoisha, lang)}
                      </span>
                    </button>
                  );
                })}
                {filteredProducts.length === 0 && (
                  <div className="col-span-full py-10 text-center text-xs text-slate-400">
                    No matching retail products found.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cart & Split Payment Side */}
          <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0B1B3A]">
                <ShoppingBag className="w-4 h-4 text-[#1D4ED8]" />
                Billing Counter
                {cart.length > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-mono-tabular bg-blue-50 text-[#1D4ED8] rounded-md">
                    {cart.reduce((s, i) => s + i.quantity, 0)} items
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setDiscountTaka('0');
                }}
                className="text-xs font-medium text-slate-500 hover:text-rose-600"
              >
                Clear Cart
              </button>
            </div>

            {/* Customer Binding + Loyalty Auto-Discount + Email Copy */}
            <div className="space-y-2 text-xs">
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSelectedCustomerId(id);
                  const found = customers.find((c) => c.id === id);
                  if (found) {
                    setCustomerEmail(found.email || '');
                  }
                }}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ colorScheme: 'light' }}
              >
                <option value="">Walk-in / Custom Customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                    {c.membershipTier && c.membershipTier !== 'none'
                      ? ` · ${c.membershipTier.toUpperCase()}`
                      : ''}
                  </option>
                ))}
              </select>

              {selectedCustomer && (
                <div className="p-2.5 bg-blue-50/70 border border-blue-100 rounded-xl flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Award className="w-4 h-4 text-[#1D4ED8] shrink-0" />
                    <div>
                      <span className="font-semibold text-[#0B1B3A] uppercase text-[11px]">
                        {selectedCustomer.membershipTier &&
                        selectedCustomer.membershipTier !== 'none'
                          ? `${selectedCustomer.membershipTier} Member`
                          : 'Registered Client'}
                      </span>
                      <span className="text-slate-500 ml-2 font-mono-tabular">
                        {selectedCustomer.loyaltyPoints} pts · {selectedCustomer.totalVisits} visits
                      </span>
                    </div>
                  </div>
                  {matchedMemberProgram &&
                    matchedMemberProgram.discountPercent > 0 &&
                    totals.subtotalPoisha > 0 && (
                      <button
                        type="button"
                        onClick={applyMemberDiscount}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#1D4ED8] text-white text-[11px] font-semibold rounded-lg hover:bg-[#1E40AF]"
                      >
                        <Sparkles className="w-3 h-3" />
                        Apply {matchedMemberProgram.discountPercent}% Off
                      </button>
                    )}
                </div>
              )}

              {!selectedCustomerId && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={walkInName}
                    onChange={(e) => setWalkInName(e.target.value)}
                    placeholder="Customer Name"
                    className="px-3 py-2 border border-slate-200 rounded-xl"
                  />
                  <input
                    type="tel"
                    value={walkInPhone}
                    onChange={(e) => setWalkInPhone(e.target.value)}
                    placeholder="Mobile (optional)"
                    className="px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="Customer email (auto-sends official digital bill copy)"
                  className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            {/* Cart Items */}
            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  Select services or products from the catalogue to start billing.
                </div>
              ) : (
                cart.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900 truncate">{item.name}</div>
                      {item.itemType === 'service' && (
                        <select
                          value={item.staffId || ''}
                          onChange={(e) => {
                            const b = staff.find((x) => x.id === e.target.value);
                            setCart((prev) =>
                              prev.map((row, rIdx) =>
                                rIdx === idx
                                  ? { ...row, staffId: b?.id, staffName: b?.name }
                                  : row
                              )
                            );
                          }}
                          className="mt-1 text-[11px] border border-slate-200 rounded-lg px-2 py-0.5 bg-slate-50 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                          style={{ colorScheme: 'light' }}
                        >
                          {staff.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(idx, -1)}
                        className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-mono-tabular w-5 text-center font-medium">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(idx, 1)}
                        className="p-1 border border-slate-200 rounded-lg hover:bg-slate-50"
                        aria-label="Increase quantity"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="font-mono-tabular font-semibold w-18 text-right text-slate-900">
                      {formatBDT(item.lineTotalPoisha, lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setCart((p) => p.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 p-1"
                      aria-label="Remove item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Discount & Totals */}
            <div className="border-t border-slate-200 pt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-mono-tabular font-medium">
                  {formatBDT(totals.subtotalPoisha, lang)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Discount (৳)</span>
                <input
                  type="number"
                  min={0}
                  value={discountTaka}
                  onChange={(e) => setDiscountTaka(e.target.value)}
                  className="w-24 px-2.5 py-1 text-right border border-slate-200 rounded-lg font-mono-tabular"
                />
              </div>
              <div className="flex items-center justify-between text-sm font-bold text-[#0B1B3A] pt-1.5 border-t border-slate-100">
                <span>Net Total</span>
                <span className="font-mono-tabular text-base">
                  {formatBDT(totals.totalPoisha, lang)}
                </span>
              </div>
            </div>

            {/* Split Payment Builder */}
            <div className="border-t border-slate-200 pt-3 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">Payment Tenders</span>
                <div className="flex items-center gap-2.5 font-medium">
                  <button
                    type="button"
                    onClick={() => setShowBanglaQr((v) => !v)}
                    className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Bangla QR
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSplitPayments([
                        {
                          method: splitPayments[0]?.method || 'cash',
                          amountTaka: String(poishaToTaka(totals.totalPoisha)),
                          reference: splitPayments[0]?.reference || '',
                        },
                      ])
                    }
                    className="text-[#1D4ED8] hover:underline"
                  >
                    Fill Exact
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSplitPayments((p) => [
                        ...p,
                        { method: 'bkash', amountTaka: '', reference: '' },
                      ])
                    }
                    className="text-[#1D4ED8] hover:underline"
                  >
                    + Split
                  </button>
                </div>
              </div>

              {(showBanglaQr ||
                splitPayments.some((sp) =>
                  ['bkash', 'nagad', 'bank_transfer'].includes(sp.method)
                )) && (
                <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl flex items-center gap-3">
                  {settings.banglaQrUrl ? (
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-white border border-blue-200 p-1 shrink-0">
                      <SafeImage
                        src={settings.banglaQrUrl}
                        alt="Bangla QR"
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-white border border-blue-200 flex items-center justify-center shrink-0">
                      <QrCode className="w-7 h-7 text-[#1D4ED8]" />
                    </div>
                  )}
                  <div className="space-y-0.5 text-[11px] text-slate-700 min-w-0">
                    <div className="font-semibold text-[#0B1B3A]">
                      Counter Bangla QR / Mobile Banking
                    </div>
                    {settings.bkashNumber && (
                      <div className="font-mono-tabular">bKash: {settings.bkashNumber}</div>
                    )}
                    {settings.nagadNumber && (
                      <div className="font-mono-tabular">Nagad: {settings.nagadNumber}</div>
                    )}
                    {settings.bankTransferInfo && (
                      <div className="truncate text-slate-600">{settings.bankTransferInfo}</div>
                    )}
                  </div>
                </div>
              )}

              {splitPayments.map((sp, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-1.5 items-center">
                  <select
                    value={sp.method}
                    onChange={(e) =>
                      setSplitPayments((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, method: e.target.value as PaymentMethod } : r
                        )
                      )
                    }
                    className="col-span-4 px-2 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                    style={{ colorScheme: 'light' }}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    placeholder="Amount ৳"
                    value={sp.amountTaka}
                    onChange={(e) =>
                      setSplitPayments((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, amountTaka: e.target.value } : r))
                      )
                    }
                    className="col-span-4 px-2 py-1.5 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="text"
                    placeholder="TrxID / Ref"
                    value={sp.reference}
                    onChange={(e) =>
                      setSplitPayments((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, reference: e.target.value } : r))
                      )
                    }
                    className={`${
                      splitPayments.length > 1 ? 'col-span-3' : 'col-span-4'
                    } px-2 py-1.5 border border-slate-200 rounded-lg`}
                  />
                  {splitPayments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSplitPayments((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 flex justify-center text-slate-400 hover:text-rose-600"
                      aria-label="Remove payment line"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}

              <div className="space-y-1 pt-1 bg-slate-50 rounded-xl p-2.5 border border-slate-200/70">
                <div className="flex justify-between text-slate-600">
                  <span>Paid Tendered</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {formatBDT(totals.paidPoisha, lang)}
                  </span>
                </div>
                {totals.balanceDuePoisha > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span>Balance Remaining (Partial Sale)</span>
                    <span className="font-mono-tabular font-semibold">
                      {formatBDT(totals.balanceDuePoisha, lang)}
                    </span>
                  </div>
                )}
                {totals.changePoisha > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Cash Change to Return</span>
                    <span className="font-mono-tabular font-semibold">
                      {formatBDT(totals.changePoisha, lang)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Invoice notes (optional)"
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />

            <button
              type="button"
              disabled={busy || cart.length === 0}
              onClick={handleCheckout}
              className="w-full py-3 text-xs font-semibold bg-[#1D4ED8] text-white rounded-xl hover:bg-[#1E40AF] disabled:opacity-40 transition-colors shadow-sm shadow-blue-700/20"
            >
              {busy ? 'Processing Sale...' : 'Complete Sale & Print Receipt'}
            </button>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              bKash/Nagad/Bank tenders record counter-verified payments. Automated gateway matching
              uses official merchant API credentials when connected.
            </p>
          </div>
        </div>

        {printSale && (
          <PrintReceiptModal
            mode={printMode}
            onChangeMode={setPrintMode}
            onClose={() => setPrintSale(null)}
            settings={settings}
            lang={lang}
            sale={printSale}
          />
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // SECTION 8 + 15: SALES & TRANSACTIONS + DAILY CASH CLOSING
  // -------------------------------------------------------------------------
  const todayStr = getDhakaTodayStr();
  const netSalesPoisha = sales.reduce(
    (sum, s) => sum + Math.max(0, s.totalPoisha - (s.refundedPoisha || 0)),
    0
  );
  const cashInflowPoisha = payments
    .filter((p) => p.direction === 'inflow' && p.method === 'cash')
    .reduce((sum, p) => sum + p.amountPoisha, 0);
  const digitalInflowPoisha = payments
    .filter((p) => p.direction === 'inflow' && p.method !== 'cash')
    .reduce((sum, p) => sum + p.amountPoisha, 0);
  const refundedPoishaTotal = sales.reduce((sum, s) => sum + (s.refundedPoisha || 0), 0);

  const filteredSales = useMemo(() => {
    const q = invoiceSearch.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter((s) =>
      `${s.invoiceNumber} ${s.customerName || ''} ${s.customerPhone || ''} ${s.dateStr}`
        .toLowerCase()
        .includes(q)
    );
  }, [sales, invoiceSearch]);

  const remainingRefundable = refundTarget
    ? Math.max(0, refundTarget.paidPoisha - (refundTarget.refundedPoisha || 0))
    : 0;
  const parsedRefundPoisha = Math.max(0, takaToPoisha(refundAmtTaka || 0));

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Net Sales ({sales.length})</span>
            <Receipt className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <div className="font-mono-tabular text-xl font-bold text-[#0B1B3A] mt-1">
            {formatBDT(netSalesPoisha, lang)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
            Today ({todayStr}):{' '}
            {formatBDT(
              sales
                .filter((s) => s.dateStr === todayStr)
                .reduce((acc, s) => acc + (s.totalPoisha - (s.refundedPoisha || 0)), 0),
              lang
            )}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Cash Inflow</span>
            <Wallet className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="font-mono-tabular text-xl font-bold text-emerald-700 mt-1">
            {formatBDT(cashInflowPoisha, lang)}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Digital & Card</span>
            <CreditCard className="w-4 h-4 text-[#1D4ED8]" />
          </div>
          <div className="font-mono-tabular text-xl font-bold text-[#1D4ED8] mt-1">
            {formatBDT(digitalInflowPoisha, lang)}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Refunds Issued</span>
            <RotateCcw className="w-4 h-4 text-rose-600" />
          </div>
          <div className="font-mono-tabular text-xl font-bold text-rose-700 mt-1">
            {formatBDT(refundedPoishaTotal, lang)}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setSalesSubTab('transactions')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              salesSubTab === 'transactions'
                ? 'bg-white text-[#0B1B3A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sales & Invoices ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setSalesSubTab('cash_closing')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              salesSubTab === 'cash_closing'
                ? 'bg-white text-[#0B1B3A] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Cash Closing ({cashSessions.length})
          </button>
        </div>

        {salesSubTab === 'transactions' && (
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              placeholder="Search invoice, customer, phone..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {salesSubTab === 'transactions' ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Invoice</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Methods</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((s) => (
                  <tr key={s.id} className="hover:bg-blue-50/30 transition-colors">
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0B1B3A]">
                      {s.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-500">{s.dateStr}</td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{s.customerName || 'Walk-in'}</div>
                      {s.customerPhone && (
                        <div className="text-[11px] font-mono-tabular text-slate-400">
                          {s.customerPhone}
                        </div>
                      )}
                      {s.customerEmail && (
                        <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {s.customerEmail}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 font-mono-tabular">
                      {(s.paymentMethodsSummary || [])
                        .map((p) => `${p.method}: ${formatBDT(p.amountPoisha, lang)}`)
                        .join(' · ')}
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
                          s.paymentStatus === 'paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : s.paymentStatus === 'refunded'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {s.paymentStatus}
                      </span>
                      {s.emailReceiptStatus && s.emailReceiptStatus !== 'none' && (
                        <div>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                              s.emailReceiptStatus === 'sent'
                                ? 'bg-blue-50 text-[#1D4ED8]'
                                : s.emailReceiptStatus === 'not_configured'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {s.emailReceiptStatus === 'sent'
                              ? 'Bill Emailed'
                              : s.emailReceiptStatus === 'not_configured'
                                ? 'SMTP Unconfigured'
                                : 'Email Failed'}
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                      {formatBDT(s.totalPoisha, lang)}
                      {(s.refundedPoisha || 0) > 0 && (
                        <div className="text-[11px] text-rose-600">
                          -{formatBDT(s.refundedPoisha || 0, lang)} ref
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setPrintSale(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-200 rounded-lg hover:bg-slate-100 font-medium"
                      >
                        <Printer className="w-3 h-3" /> Receipt
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEmailModalTarget(s);
                          setResendEmailTo(s.customerEmail || '');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-blue-200 text-[#1D4ED8] rounded-lg hover:bg-blue-50 font-medium"
                      >
                        <Mail className="w-3 h-3" /> Email
                      </button>
                      {s.paymentStatus !== 'refunded' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRefundTarget(s);
                            setRefundReason('');
                            setRefundAmtTaka(
                              String(poishaToTaka(Math.max(0, s.paidPoisha - (s.refundedPoisha || 0))))
                            );
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-rose-200 text-rose-700 rounded-lg hover:bg-rose-50 font-medium"
                        >
                          <RotateCcw className="w-3 h-3" /> Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredSales.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      No matching invoices found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* DAILY CASH CLOSING */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <h3 className="text-sm font-bold text-[#0B1B3A]">Active Cash Drawer Shift</h3>
            {!openSession ? (
              <div className="space-y-3 text-xs">
                <p className="text-slate-600">
                  No drawer shift is currently open. Enter starting petty cash float to begin:
                </p>
                <input
                  type="number"
                  min={0}
                  value={openingCashTaka}
                  onChange={(e) => setOpeningCashTaka(e.target.value)}
                  placeholder="Opening Cash (BDT)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setErrorMsg('');
                    setSuccessMsg('');
                    try {
                      await openCashSession(Math.max(0, takaToPoisha(openingCashTaka)), userAccount.uid);
                      setSuccessMsg('Cash drawer shift opened.');
                      await onRefresh();
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Unable to open cash shift.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="w-full py-2.5 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl transition-colors"
                >
                  Open Cash Shift
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 font-mono-tabular">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-600">Opening Float</span>
                    <span>{formatBDT(openSession.openingCashPoisha, lang)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-sans">+ Cash Sales</span>
                    <span>{formatBDT(openSession.cashSalesPoisha, lang)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-sans">+ Cash Added</span>
                    <span>{formatBDT(openSession.cashAddedPoisha || 0, lang)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span className="font-sans">- Cash Refunds</span>
                    <span>{formatBDT(openSession.cashRefundsPoisha, lang)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span className="font-sans">- Cash Expenses</span>
                    <span>{formatBDT(openSession.cashExpensesPoisha, lang)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span className="font-sans">- Cash Removed</span>
                    <span>{formatBDT(openSession.cashRemovedPoisha, lang)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm text-[#0B1B3A] border-t border-slate-300 pt-2">
                    <span className="font-sans">Expected Closing Cash</span>
                    <span>{formatBDT(openSession.expectedClosingPoisha, lang)}</span>
                  </div>
                </div>

                {/* Cash Added / Removed */}
                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="font-semibold text-slate-800">Record Cash Deposit / Removal</div>
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={drawerAdjType}
                      onChange={(e) => setDrawerAdjType(e.target.value as 'add' | 'remove')}
                      className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                      style={{ colorScheme: 'light' }}
                    >
                      <option value="remove">Cash Removed</option>
                      <option value="add">Cash Added</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      placeholder="Amount ৳"
                      value={drawerAdjTaka}
                      onChange={(e) => setDrawerAdjTaka(e.target.value)}
                      className="w-28 px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono-tabular"
                    />
                    <input
                      type="text"
                      placeholder="Reason *"
                      value={drawerAdjReason}
                      onChange={(e) => setDrawerAdjReason(e.target.value)}
                      className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={
                      busy ||
                      takaToPoisha(drawerAdjTaka) <= 0 ||
                      !drawerAdjReason.trim()
                    }
                    onClick={async () => {
                      setBusy(true);
                      setErrorMsg('');
                      setSuccessMsg('');
                      try {
                        await updateCashDrawerAdjustment(
                          openSession.id,
                          drawerAdjType,
                          takaToPoisha(drawerAdjTaka),
                          drawerAdjReason.trim(),
                          userAccount.uid
                        );
                        setDrawerAdjTaka('');
                        setDrawerAdjReason('');
                        setSuccessMsg('Cash drawer adjustment recorded.');
                        await onRefresh();
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Cash adjustment failed.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3.5 py-2 bg-[#0B1B3A] text-white rounded-xl font-semibold hover:bg-[#1D4ED8] transition-colors disabled:opacity-40"
                  >
                    Record Adjustment
                  </button>
                </div>

                {/* Close Shift */}
                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="font-semibold text-slate-800">Count & Close Shift</div>
                  <input
                    type="number"
                    min={0}
                    placeholder="Actual Counted Cash (৳)"
                    value={countedCashTaka}
                    onChange={(e) => setCountedCashTaka(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
                  />
                  {countedCashTaka !== '' && (
                    <div className="text-xs font-mono-tabular">
                      Variance:{' '}
                      <strong
                        className={
                          takaToPoisha(countedCashTaka) - openSession.expectedClosingPoisha < 0
                            ? 'text-rose-700'
                            : 'text-emerald-700'
                        }
                      >
                        {formatBDT(
                          takaToPoisha(countedCashTaka) - openSession.expectedClosingPoisha,
                          lang
                        )}
                      </strong>
                    </div>
                  )}
                  <input
                    type="text"
                    placeholder="Closing note / variance reason"
                    value={closeNote}
                    onChange={(e) => setCloseNote(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={busy || countedCashTaka === ''}
                    onClick={async () => {
                      setBusy(true);
                      setErrorMsg('');
                      setSuccessMsg('');
                      try {
                        await closeCashSession(
                          openSession.id,
                          Math.max(0, takaToPoisha(countedCashTaka)),
                          userAccount.uid,
                          closeNote
                        );
                        setCountedCashTaka('');
                        setCloseNote('');
                        setSuccessMsg('Cash shift closed and reconciled.');
                        await onRefresh();
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Cash closing failed.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="w-full py-2.5 font-semibold bg-[#0B1B3A] hover:bg-[#1D4ED8] text-white rounded-xl disabled:opacity-40 transition-colors"
                  >
                    Close & Lock Cash Shift
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="px-5 py-3.5 border-b border-slate-200 font-bold text-sm text-[#0B1B3A]">
              Shift Reconciliation History & Digital Totals
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Expected</th>
                    <th className="py-2.5 px-4 text-right">Counted</th>
                    <th className="py-2.5 px-4 text-right">Variance</th>
                    <th className="py-2.5 px-4">Digital Reconciled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono-tabular">
                  {cashSessions.map((cs) => (
                    <tr key={cs.id} className="hover:bg-blue-50/20">
                      <td className="py-2.5 px-4">{cs.dateStr}</td>
                      <td className="py-2.5 px-4 font-sans">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${
                            cs.status === 'open'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {cs.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {formatBDT(cs.expectedClosingPoisha, lang)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {cs.actualCountedPoisha !== undefined
                          ? formatBDT(cs.actualCountedPoisha, lang)
                          : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-semibold ${
                          (cs.variancePoisha || 0) < 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {cs.variancePoisha !== undefined
                          ? formatBDT(cs.variancePoisha, lang)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-sans text-slate-600">
                        {Object.entries(cs.digitalSummary || {})
                          .map(([m, v]) => `${m}: ${formatBDT(v, lang)}`)
                          .join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                  {cashSessions.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center font-sans text-slate-400">
                        No cash drawer shifts recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B1B3A]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1B3A]">
                  Refund {refundTarget.invoiceNumber}
                </h3>
                <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  Max refundable: {formatBDT(remainingRefundable, lang)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <input
                type="number"
                min={1}
                value={refundAmtTaka}
                onChange={(e) => setRefundAmtTaka(e.target.value)}
                placeholder="Refund Amount (৳)"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
              />
              {parsedRefundPoisha > remainingRefundable && (
                <div className="text-[11px] text-rose-700 font-medium">
                  Refund amount cannot exceed {formatBDT(remainingRefundable, lang)}.
                </div>
              )}
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                style={{ colorScheme: 'light' }}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Refund reason *"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
              {(refundTarget.items || []).some((i) => i.itemType === 'product') && (
                <label className="flex items-center gap-2 text-slate-700 pt-1">
                  <input
                    type="checkbox"
                    checked={restockProducts}
                    onChange={(e) => setRestockProducts(e.target.checked)}
                  />
                  <span>Return sold retail products to inventory stock</span>
                </label>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-slate-200 rounded-xl hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  !refundReason.trim() ||
                  parsedRefundPoisha <= 0 ||
                  parsedRefundPoisha > remainingRefundable
                }
                onClick={async () => {
                  setBusy(true);
                  setErrorMsg('');
                  setSuccessMsg('');
                  try {
                    await processPosRefund({
                      sale: refundTarget,
                      refundAmountPoisha: parsedRefundPoisha,
                      method: refundMethod,
                      reason: refundReason.trim(),
                      restockProducts,
                      cashSessionId: openSession?.id,
                      cashierUid: userAccount.uid,
                    });
                    setSuccessMsg(`Refund recorded for ${refundTarget.invoiceNumber}.`);
                    setRefundTarget(null);
                    setRefundReason('');
                    await onRefresh();
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'Refund failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-xl hover:bg-rose-700 disabled:opacity-40"
              >
                Confirm Refund & Reverse Commission
              </button>
            </div>
          </div>
        </div>
      )}

      {emailModalTarget && (
        <div className="fixed inset-0 z-50 bg-[#0B1B3A]/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1B3A]">
                  Email Bill Copy · {emailModalTarget.invoiceNumber}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  Send an official formatted invoice copy to the customer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEmailModalTarget(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="email"
              value={resendEmailTo}
              onChange={(e) => setResendEmailTo(e.target.value)}
              placeholder="customer@example.com"
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEmailModalTarget(null)}
                className="px-4 py-2 font-semibold border border-slate-200 rounded-xl hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(resendEmailTo.trim())}
                onClick={async () => {
                  if (!emailModalTarget) return;
                  setBusy(true);
                  setErrorMsg('');
                  setSuccessMsg('');
                  try {
                    const result = await dispatchInvoiceEmail(
                      emailModalTarget,
                      resendEmailTo.trim()
                    );
                    if (result.status === 'sent') {
                      setSuccessMsg(result.message);
                    } else {
                      setErrorMsg(result.message);
                    }
                    setEmailModalTarget(null);
                    await onRefresh();
                  } finally {
                    setBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
                {busy ? 'Sending...' : 'Send Bill Email'}
              </button>
            </div>
          </div>
        </div>
      )}

      {printSale && (
        <PrintReceiptModal
          mode={printMode}
          onChangeMode={setPrintMode}
          onClose={() => setPrintSale(null)}
          settings={settings}
          lang={lang}
          sale={printSale}
        />
      )}
    </div>
  );
}
