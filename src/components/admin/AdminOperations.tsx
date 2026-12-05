import { useMemo, useState } from 'react';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  Image as ImageIcon,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { storage } from '../../lib/firebase';
import { SALON_IMAGES } from '../../utils/salonImages';
import { SafeImage } from '../SafeImage';
import {
  adjustProductStock,
  createExpense,
  deleteGalleryItem,
  deleteServiceItem,
  deleteStaffMember,
  saveCustomer,
  saveGalleryItem,
  saveProduct,
  saveService,
  saveServiceCategory,
  saveStaffMember,
  saveSupplier,
  verifyCustomerMembership,
} from '../../services/firestoreService';
import type {
  BreakRange,
  CashSession,
  Customer,
  DayOfWeekKey,
  Expense,
  ExpenseCategory,
  GalleryItem,
  Language,
  PaymentMethod,
  Product,
  Service,
  ServiceCategory,
  StaffPrivate,
  StaffProfile,
  StockMovement,
  Supplier,
  UserAccount,
} from '../../types/salon';
import { formatBDT, getDhakaTodayStr, poishaToTaka, takaToPoisha } from '../../utils/formatters';

interface AdminOperationsProps {
  section: 'customers' | 'services' | 'barbers' | 'gallery' | 'inventory' | 'suppliers' | 'expenses';
  lang: Language;
  userAccount: UserAccount;
  customers: Customer[];
  categories: ServiceCategory[];
  services: Service[];
  staff: StaffProfile[];
  staffPrivate: StaffPrivate[];
  galleryItems: GalleryItem[];
  products: Product[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  expenses: Expense[];
  cashSessions: CashSession[];
  onRefresh: () => Promise<void>;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'rent',
  'electricity',
  'water',
  'salary',
  'product_purchase',
  'equipment',
  'maintenance',
  'marketing',
  'other',
];

export function AdminOperations({
  section,
  lang,
  userAccount,
  customers,
  categories,
  services,
  staff,
  staffPrivate,
  galleryItems,
  products,
  stockMovements,
  suppliers,
  expenses,
  cashSessions,
  onRefresh,
}: AdminOperationsProps) {
  const [busy, setBusy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [err, setErr] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const uploadPhotoFile = async (file: File | undefined, folder: string): Promise<string | null> => {
    if (!file) return null;
    if (file.size > 2 * 1024 * 1024) {
      setErr('Image must be under 2 MB.');
      return null;
    }
    setUploadingPhoto(true);
    setErr('');
    try {
      const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
      const sRef = storageRef(storage, `${folder}/${Date.now()}.${ext}`);
      await uploadBytes(sRef, file);
      return await getDownloadURL(sRef);
    } catch (e) {
      setErr(
        e instanceof Error
          ? `Photo upload failed: ${e.message}. You can paste an image URL instead.`
          : 'Photo upload failed. You can paste an image URL instead.'
      );
      return null;
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Customer form
  const [custModal, setCustModal] = useState(false);
  const [custEditId, setCustEditId] = useState<string | undefined>();
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cHaircut, setCHaircut] = useState('');
  const [cTags, setCTags] = useState('Regular');
  const [cNotes, setCNotes] = useState('');

  // Service form
  const [svcModal, setSvcModal] = useState(false);
  const [svcEditId, setSvcEditId] = useState<string | undefined>();
  const [sName, setSName] = useState('');
  const [sNameBn, setSNameBn] = useState('');
  const [sCatId, setSCatId] = useState(categories[0]?.id || 'cat_haircut');
  const [sPrice, setSPrice] = useState('300');
  const [sPromo, setSPromo] = useState('0');
  const [sDur, setSDur] = useState('30');
  const [sBuf, setSBuf] = useState('5');
  const [sDesc, setSDesc] = useState('');
  const [sPhotoUrl, setSPhotoUrl] = useState('');
  const [sIsFeatured, setSIsFeatured] = useState(false);
  const [sActive, setSActive] = useState(true);
  const [newCatName, setNewCatName] = useState('');

  // Staff form
  const [staffModal, setStaffModal] = useState(false);
  const [staffEditId, setStaffEditId] = useState<string | undefined>();
  const [stName, setStName] = useState('');
  const [stNameBn, setStNameBn] = useState('');
  const [stTitle, setStTitle] = useState('Barber');
  const [stRole, setStRole] = useState<'owner' | 'manager' | 'cashier' | 'barber'>('barber');
  const [stPhone, setStPhone] = useState('');
  const [stCommRate, setStCommRate] = useState('30');
  const [stSalary, setStSalary] = useState('18000');
  const [stOffDays, setStOffDays] = useState('tue');
  const [stPhotoUrl, setStPhotoUrl] = useState('');
  const [stExpYears, setStExpYears] = useState('3');
  const [stSpecialities, setStSpecialities] = useState('Skin Fade, Beard Sculpt');
  const [stBio, setStBio] = useState('');
  const [stBioBn, setStBioBn] = useState('');
  const [stBreakRange, setStBreakRange] = useState('14:00-14:30');
  const [stLeaveDates, setStLeaveDates] = useState('');
  const [stIsActive, setStIsActive] = useState(true);
  const [stIsBookable, setStIsBookable] = useState(true);

  // Gallery form
  const [galModal, setGalModal] = useState(false);
  const [galEditId, setGalEditId] = useState<string | undefined>();
  const [gTitle, setGTitle] = useState('');
  const [gTitleBn, setGTitleBn] = useState('');
  const [gSubtitle, setGSubtitle] = useState('');
  const [gCategory, setGCategory] = useState('Signature Cuts');
  const [gPhotoUrl, setGPhotoUrl] = useState('');
  const [gStaffId, setGStaffId] = useState('');
  const [gSortOrder, setGSortOrder] = useState('1');
  const [gIsActive, setGIsActive] = useState(true);

  // Inventory & Stock Movement
  const [prodModal, setProdModal] = useState(false);
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCategory, setPCategory] = useState('Hair Styling');
  const [pCost, setPCost] = useState('250');
  const [pSell, setPSell] = useState('450');
  const [pStock, setPStock] = useState('10');
  const [pMin, setPMin] = useState('4');
  const [adjProdId, setAdjProdId] = useState('');
  const [adjType, setAdjType] = useState<'purchase' | 'adjustment' | 'consumption'>('purchase');
  const [adjQty, setAdjQty] = useState('5');
  const [adjReason, setAdjReason] = useState('');

  // Supplier form
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');

  // Expense form
  const [expCat, setExpCat] = useState<ExpenseCategory>('electricity');
  const [expAmt, setExpAmt] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expVendor, setExpVendor] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [expDate, setExpDate] = useState(getDhakaTodayStr());

  const openSession = useMemo(
    () => cashSessions.find((cs) => cs.status === 'open') || null,
    [cashSessions]
  );

  // -------------------------------------------------------------------------
  // 4. CUSTOMERS
  // -------------------------------------------------------------------------
  if (section === 'customers') {
    const filtered = customers.filter(
      (c) =>
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.phone.includes(searchTerm) ||
        (c.membershipTier || '').toLowerCase().includes(searchTerm.toLowerCase())
    );
    const verifiedMembers = customers.filter(
      (c) => c.membershipTier && c.membershipTier !== 'none'
    ).length;
    const pendingRequests = customers.filter(
      (c) => c.membershipPaymentStatus === 'pending_manual' && c.requestedMembershipTier
    ).length;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="text-xs text-slate-500">Total Clients</div>
            <div className="font-mono-tabular text-xl font-bold text-[#0B1B3A] mt-1">{customers.length}</div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="text-xs text-slate-500">Active Members</div>
            <div className="font-mono-tabular text-xl font-bold text-emerald-700 mt-1">{verifiedMembers}</div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="text-xs text-slate-500">Pending Tier Requests</div>
            <div className="font-mono-tabular text-xl font-bold text-amber-700 mt-1">{pendingRequests}</div>
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="text-xs text-slate-500">Total Visits</div>
            <div className="font-mono-tabular text-xl font-bold text-[#1D4ED8] mt-1">
              {customers.reduce((s, c) => s + (c.totalVisits || 0), 0)}
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer by name, mobile, or tier..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setCustEditId(undefined);
              setCName('');
              setCPhone('');
              setCEmail('');
              setCHaircut('');
              setCTags('New');
              setCNotes('');
              setErr('');
              setCustModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Customer
          </button>
        </div>

        {err && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{err}</span>
            <button type="button" onClick={() => setErr('')} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4 shrink-0" />{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice"><X className="w-4 h-4" /></button>
          </div>
        )}

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Phone</th>
                  <th className="py-2.5 px-4">Membership & Verification</th>
                  <th className="py-2.5 px-4">Preferred Cut</th>
                  <th className="py-2.5 px-4 text-right">Visits</th>
                  <th className="py-2.5 px-4 text-right">Loyalty Pts</th>
                  <th className="py-2.5 px-4 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{c.name}</div>
                      <div className="text-[11px] text-slate-500">{(c.tags || []).join(' · ')}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tabular">{c.phone}</td>
                    <td className="py-2.5 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                          {c.membershipTier && c.membershipTier !== 'none' ? c.membershipTier : 'Standard'}
                        </span>
                        {c.membershipPaymentStatus === 'pending_manual' && c.requestedMembershipTier && (
                          <div className="mt-1 p-2 bg-amber-50 border border-amber-200 rounded-lg space-y-1">
                            <div className="text-[11px] font-semibold text-amber-900 uppercase">
                              Req: {c.requestedMembershipTier} · TrxID:{' '}
                              <span className="font-mono-tabular">{c.membershipPaymentTrxId || '—'}</span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  setErr('');
                                  try {
                                    await verifyCustomerMembership(
                                      c.id,
                                      true,
                                      c.requestedMembershipTier!,
                                      userAccount.uid
                                    );
                                    await onRefresh();
                                  } catch (e) {
                                    setErr(e instanceof Error ? e.message : 'Approval failed.');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 text-white rounded text-[10px] font-semibold hover:bg-emerald-700"
                              >
                                <CheckCircle className="w-3 h-3" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  setErr('');
                                  try {
                                    await verifyCustomerMembership(
                                      c.id,
                                      false,
                                      c.requestedMembershipTier!,
                                      userAccount.uid
                                    );
                                    await onRefresh();
                                  } catch (e) {
                                    setErr(e instanceof Error ? e.message : 'Rejection failed.');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 border border-rose-200 text-rose-700 bg-white rounded text-[10px] font-semibold hover:bg-rose-50"
                              >
                                <XCircle className="w-3 h-3" /> Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{c.preferredHaircut || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{c.totalVisits}</td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">{c.loyaltyPoints}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setCustEditId(c.id);
                          setCName(c.name);
                          setCPhone(c.phone);
                          setCEmail(c.email || '');
                          setCHaircut(c.preferredHaircut || '');
                          setCTags((c.tags || []).join(', '));
                          setCNotes(c.notes || '');
                          setCustModal(true);
                        }}
                        className="text-blue-700 hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No matching customers found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {custModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-semibold">
                {custEditId ? 'Edit Customer' : 'Add Customer'}
              </h3>
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Full Name *"
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="tel"
                  placeholder="Mobile *"
                  value={cPhone}
                  onChange={(e) => setCPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
                <input
                  type="email"
                  placeholder="Email (optional)"
                  value={cEmail}
                  onChange={(e) => setCEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Preferred haircut"
                  value={cHaircut}
                  onChange={(e) => setCHaircut(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Tags (comma separated: VIP, Regular)"
                  value={cTags}
                  onChange={(e) => setCTags(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <textarea
                  rows={2}
                  placeholder="Special notes"
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCustModal(false)}
                  className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !cName.trim() || !cPhone.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setErr('');
                    setSuccessMsg('');
                    try {
                      await saveCustomer(
                        {
                          id: custEditId,
                          name: cName.trim(),
                          phone: cPhone.trim(),
                          email: cEmail.trim(),
                          preferredHaircut: cHaircut.trim(),
                          tags: cTags
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                          notes: cNotes.trim(),
                        },
                        userAccount.uid
                      );
                      setCustModal(false);
                      setSuccessMsg(`Customer "${cName.trim()}" saved.`);
                      await onRefresh();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Unable to save customer.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40"
                >
                  {busy ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 5. SERVICES & PRICING
  // -------------------------------------------------------------------------
  if (section === 'services') {
    return (
      <div className="space-y-5">
        {err && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{err}</span>
            <button type="button" onClick={() => setErr('')} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4 shrink-0" />{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice"><X className="w-4 h-4" /></button>
          </div>
        )}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="flex items-center gap-2 text-xs">
            <input
              type="text"
              placeholder="New category name..."
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-xl"
            />
            <button
              type="button"
              disabled={busy || !newCatName.trim()}
              onClick={async () => {
                setBusy(true);
                setErr('');
                setSuccessMsg('');
                try {
                  await saveServiceCategory(
                    {
                      name: newCatName.trim(),
                      slug: newCatName.trim().toLowerCase().replace(/\s+/g, '-'),
                      sortOrder: categories.length + 1,
                    },
                    userAccount.uid
                  );
                  setSuccessMsg(`Category "${newCatName.trim()}" added.`);
                  setNewCatName('');
                  await onRefresh();
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Unable to save category.');
                } finally {
                  setBusy(false);
                }
              }}
              className="px-3.5 py-2 bg-[#0B1B3A] hover:bg-[#1D4ED8] text-white rounded-xl font-semibold disabled:opacity-40 transition-colors"
            >
              + Add Category
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setSvcEditId(undefined);
              setSName('');
              setSNameBn('');
              setSCatId(categories[0]?.id || 'cat_haircut');
              setSPrice('300');
              setSPromo('0');
              setSDur('30');
              setSBuf('5');
              setSDesc('');
              setSPhotoUrl('');
              setSIsFeatured(false);
              setSActive(true);
              setErr('');
              setSvcModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" /> Add Service
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4">Service Name</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">Duration</th>
                  <th className="py-2.5 px-4 text-right">Price</th>
                  <th className="py-2.5 px-4 text-right">Promo</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {services.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        {s.photoUrl ? (
                          <div className="w-9 h-9 rounded-xl overflow-hidden border border-slate-200 shrink-0">
                            <SafeImage
                              src={s.photoUrl}
                              fallbackSrc={SALON_IMAGES.serviceHaircut}
                              alt={s.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ) : (
                          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-4 h-4 text-slate-400" />
                          </div>
                        )}
                        <div>
                          <div className="font-medium text-slate-900">
                            {s.name}
                            {s.isFeatured && (
                              <span className="ml-1.5 px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-800 font-semibold">
                                Featured
                              </span>
                            )}
                          </div>
                          {s.nameBn && <div className="text-slate-500">{s.nameBn}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {categories.find((c) => c.id === s.categoryId)?.name || s.categoryId}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {s.durationMins}m (+{s.bufferMins}m)
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">
                      {formatBDT(s.pricePoisha, lang)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-tabular">
                      {s.promoPricePoisha ? formatBDT(s.promoPricePoisha, lang) : '—'}
                    </td>
                    <td className="py-2.5 px-4">{s.isActive ? 'Active' : 'Inactive'}</td>
                    <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSvcEditId(s.id);
                          setSName(s.name);
                          setSNameBn(s.nameBn || '');
                          setSCatId(s.categoryId);
                          setSPrice(String(poishaToTaka(s.pricePoisha)));
                          setSPromo(String(poishaToTaka(s.promoPricePoisha || 0)));
                          setSDur(String(s.durationMins));
                          setSBuf(String(s.bufferMins));
                          setSDesc(s.description || '');
                          setSPhotoUrl(s.photoUrl || '');
                          setSIsFeatured(Boolean(s.isFeatured));
                          setSActive(s.isActive);
                          setErr('');
                          setSvcModal(true);
                        }}
                        className="text-blue-700 hover:underline font-medium"
                      >
                        Edit
                      </button>
                      {confirmDeleteId === s.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await deleteServiceItem(s.id, userAccount.uid);
                                setConfirmDeleteId(null);
                                await onRefresh();
                              } catch (e) {
                                setErr(e instanceof Error ? e.message : 'Delete failed.');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="text-rose-700 font-semibold hover:underline"
                          >
                            Confirm?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-slate-500 hover:underline"
                          >
                            No
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(s.id)}
                          className="text-rose-600 hover:underline"
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {svcModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <h3 className="text-base font-semibold">{svcEditId ? 'Edit Service' : 'New Service'}</h3>
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Service Name (EN) *"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Service Name (বাংলা)"
                  value={sNameBn}
                  onChange={(e) => setSNameBn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <select
                  value={sCatId}
                  onChange={(e) => setSCatId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    placeholder="Price (৳)"
                    value={sPrice}
                    onChange={(e) => setSPrice(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Promo Price (৳)"
                    value={sPromo}
                    onChange={(e) => setSPromo(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Duration (mins)"
                    value={sDur}
                    onChange={(e) => setSDur(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Buffer (mins)"
                    value={sBuf}
                    onChange={(e) => setSBuf(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-slate-500 font-medium">Service Photo URL or Upload</label>
                  <div className="flex items-center gap-2">
                    {sPhotoUrl && (
                      <img
                        src={sPhotoUrl}
                        alt="Service preview"
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded border border-slate-200 object-cover shrink-0"
                      />
                    )}
                    <input
                      type="text"
                      placeholder="https://..."
                      value={sPhotoUrl}
                      onChange={(e) => setSPhotoUrl(e.target.value)}
                      className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <label className="inline-flex items-center gap-1 px-2.5 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingPhoto ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const url = await uploadPhotoFile(e.target.files?.[0], 'services');
                          if (url) setSPhotoUrl(url);
                        }}
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={2}
                  placeholder="Description"
                  value={sDesc}
                  onChange={(e) => setSDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={sActive}
                      onChange={(e) => setSActive(e.target.checked)}
                    />
                    <span>Active on booking website</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={sIsFeatured}
                      onChange={(e) => setSIsFeatured(e.target.checked)}
                    />
                    <span>Featured (Signature)</span>
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSvcModal(false)}
                  className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || uploadingPhoto || !sName.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setErr('');
                    setSuccessMsg('');
                    try {
                      await saveService(
                        {
                          id: svcEditId,
                          categoryId: sCatId,
                          name: sName.trim(),
                          nameBn: sNameBn.trim(),
                          pricePoisha: Math.max(0, takaToPoisha(sPrice)),
                          promoPricePoisha: Math.max(0, takaToPoisha(sPromo)),
                          durationMins: Math.max(5, Number(sDur) || 30),
                          bufferMins: Math.max(0, Number(sBuf) || 0),
                          description: sDesc.trim(),
                          photoUrl: sPhotoUrl.trim(),
                          isFeatured: sIsFeatured,
                          isActive: sActive,
                        },
                        userAccount.uid
                      );
                      setSvcModal(false);
                      setSuccessMsg(`Service "${sName.trim()}" saved.`);
                      await onRefresh();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Unable to save service.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40"
                >
                  {busy ? 'Saving...' : 'Save Service'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 6. BARBER & STAFF MANAGEMENT
  // -------------------------------------------------------------------------
  if (section === 'barbers') {
    const parseBreakRanges = (str: string): BreakRange[] => {
      return str
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((chunk) => {
          const [startStr, endStr] = chunk.split('-').map((x) => x.trim());
          const [sh, sm] = (startStr || '').split(':').map(Number);
          const [eh, em] = (endStr || '').split(':').map(Number);
          if (
            Number.isFinite(sh) &&
            Number.isFinite(sm) &&
            Number.isFinite(eh) &&
            Number.isFinite(em)
          ) {
            return { startMin: sh * 60 + sm, endMin: eh * 60 + em, label: 'Break' };
          }
          return null;
        })
        .filter(Boolean) as BreakRange[];
    };

    const formatBreaks = (breaks?: BreakRange[]): string =>
      (breaks || [])
        .map(
          (b) =>
            `${String(Math.floor(b.startMin / 60)).padStart(2, '0')}:${String(b.startMin % 60).padStart(2, '0')}-${String(Math.floor(b.endMin / 60)).padStart(2, '0')}:${String(b.endMin % 60).padStart(2, '0')}`
        )
        .join(', ');

    return (
      <div className="space-y-4">
        {err && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{err}</span>
            <button type="button" onClick={() => setErr('')} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4 shrink-0" />{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice"><X className="w-4 h-4" /></button>
          </div>
        )}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="text-xs text-slate-600">
            <strong className="text-[#0B1B3A]">{staff.filter((b) => b.isActive).length}</strong> active team members ·{' '}
            <strong className="text-[#1D4ED8]">{staff.filter((b) => b.isActive && b.isBookable).length}</strong> bookable online
          </div>
          <button
            type="button"
            onClick={() => {
              setStaffEditId(undefined);
              setStName('');
              setStNameBn('');
              setStTitle('Senior Barber');
              setStRole('barber');
              setStPhone('');
              setStCommRate('30');
              setStSalary('18000');
              setStOffDays('tue');
              setStPhotoUrl('');
              setStExpYears('3');
              setStSpecialities('Skin Fade, Beard Sculpt');
              setStBio('');
              setStBioBn('');
              setStBreakRange('14:00-14:30');
              setStLeaveDates('');
              setStIsActive(true);
              setStIsBookable(true);
              setErr('');
              setStaffModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Staff / Barber
          </button>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Staff Member</th>
                  <th className="py-3 px-4">Role & Status</th>
                  <th className="py-3 px-4">Off Days</th>
                  <th className="py-3 px-4 text-right">Commission</th>
                  <th className="py-3 px-4 text-right">Monthly Salary</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staff.map((b) => {
                  const priv = staffPrivate.find((p) => p.staffId === b.id);
                  return (
                    <tr key={b.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 shrink-0">
                            <SafeImage
                              src={b.photoUrl}
                              fallbackSrc={SALON_IMAGES.barber1}
                              alt={b.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <div className="font-medium text-slate-900">{b.name}</div>
                            <div className="text-slate-500">
                              {b.title} · {b.experienceYears || 1}y exp
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="capitalize font-medium">{b.role}</div>
                        <div className="text-[11px] text-slate-500">
                          {b.isActive ? 'Active' : 'Inactive'} · {b.isBookable ? 'Bookable' : 'Hidden'}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 uppercase">{(b.offDays || []).join(', ') || 'None'}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {priv ? `${priv.commissionRate}%` : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">
                        {priv ? formatBDT(priv.monthlySalaryPoisha, lang) : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setStaffEditId(b.id);
                            setStName(b.name);
                            setStNameBn(b.nameBn || '');
                            setStTitle(b.title);
                            setStRole(b.role);
                            setStPhone(priv?.phone || '');
                            setStCommRate(String(priv?.commissionRate ?? 30));
                            setStSalary(String(poishaToTaka(priv?.monthlySalaryPoisha ?? 0)));
                            setStOffDays((b.offDays || []).join(','));
                            setStPhotoUrl(b.photoUrl || '');
                            setStExpYears(String(b.experienceYears ?? 1));
                            setStSpecialities((b.specialities || []).join(', '));
                            setStBio(b.bio || '');
                            setStBioBn(b.bioBn || '');
                            setStBreakRange(formatBreaks(b.breakTimes));
                            setStLeaveDates((b.leaveDates || []).join(', '));
                            setStIsActive(b.isActive);
                            setStIsBookable(b.isBookable);
                            setErr('');
                            setStaffModal(true);
                          }}
                          className="text-blue-700 hover:underline font-medium"
                        >
                          Edit
                        </button>
                        {confirmDeleteId === b.id ? (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  await deleteStaffMember(b.id, userAccount.uid);
                                  setConfirmDeleteId(null);
                                  await onRefresh();
                                } catch (e) {
                                  setErr(e instanceof Error ? e.message : 'Delete failed.');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="text-rose-700 font-semibold hover:underline"
                            >
                              Confirm?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-slate-500 hover:underline"
                            >
                              No
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(b.id)}
                            className="text-rose-600 hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {staffModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <h3 className="text-base font-semibold">
                {staffEditId ? 'Edit Staff Member' : 'Add Staff Member'}
              </h3>
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Full Name *"
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Name in বাংলা"
                    value={stNameBn}
                    onChange={(e) => setStNameBn(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Title (e.g. Senior Fade Specialist)"
                    value={stTitle}
                    onChange={(e) => setStTitle(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Experience (years)"
                    value={stExpYears}
                    onChange={(e) => setStExpYears(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={stRole}
                    onChange={(e) =>
                      setStRole(e.target.value as 'owner' | 'manager' | 'cashier' | 'barber')
                    }
                    className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                    style={{ colorScheme: 'light' }}
                  >
                    <option value="barber">Barber</option>
                    <option value="cashier">Cashier</option>
                    <option value="manager">Manager</option>
                    <option value="owner">Owner</option>
                  </select>
                  <input
                    type="tel"
                    placeholder="Phone"
                    value={stPhone}
                    onChange={(e) => setStPhone(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Commission %"
                    value={stCommRate}
                    onChange={(e) => setStCommRate(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Monthly Salary (৳)"
                    value={stSalary}
                    onChange={(e) => setStSalary(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-slate-500 font-medium">Barber Photo URL or Upload</label>
                  <div className="flex items-center gap-2">
                    {stPhotoUrl && (
                      <img
                        src={stPhotoUrl}
                        alt="Barber preview"
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full border border-slate-200 object-cover shrink-0"
                      />
                    )}
                    <input
                      type="text"
                      placeholder="https://..."
                      value={stPhotoUrl}
                      onChange={(e) => setStPhotoUrl(e.target.value)}
                      className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <label className="inline-flex items-center gap-1 px-2.5 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingPhoto ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const url = await uploadPhotoFile(e.target.files?.[0], 'staff');
                          if (url) setStPhotoUrl(url);
                        }}
                      />
                    </label>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Specialities (comma separated)"
                  value={stSpecialities}
                  onChange={(e) => setStSpecialities(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Off days (sun,mon,tue...)"
                    value={stOffDays}
                    onChange={(e) => setStOffDays(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Break (e.g. 14:00-14:30)"
                    value={stBreakRange}
                    onChange={(e) => setStBreakRange(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
                <input
                  type="text"
                  placeholder="Leave dates (YYYY-MM-DD, comma separated)"
                  value={stLeaveDates}
                  onChange={(e) => setStLeaveDates(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                />
                <textarea
                  rows={2}
                  placeholder="Short Bio (EN)"
                  value={stBio}
                  onChange={(e) => setStBio(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <textarea
                  rows={2}
                  placeholder="Short Bio (বাংলা)"
                  value={stBioBn}
                  onChange={(e) => setStBioBn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={stIsActive}
                      onChange={(e) => setStIsActive(e.target.checked)}
                    />
                    <span>Active staff member</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={stIsBookable}
                      onChange={(e) => setStIsBookable(e.target.checked)}
                    />
                    <span>Bookable on customer website</span>
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStaffModal(false)}
                  className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || uploadingPhoto || !stName.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setErr('');
                    setSuccessMsg('');
                    try {
                      await saveStaffMember(
                        {
                          id: staffEditId,
                          name: stName.trim(),
                          nameBn: stNameBn.trim(),
                          title: stTitle.trim(),
                          role: stRole,
                          experienceYears: Math.max(0, Number(stExpYears) || 1),
                          specialities: stSpecialities
                            .split(',')
                            .map((x) => x.trim())
                            .filter(Boolean),
                          bio: stBio.trim(),
                          bioBn: stBioBn.trim(),
                          photoUrl: stPhotoUrl.trim(),
                          offDays: stOffDays
                            .split(',')
                            .map((x) => x.trim().toLowerCase())
                            .filter(Boolean) as DayOfWeekKey[],
                          breakTimes: parseBreakRanges(stBreakRange),
                          leaveDates: stLeaveDates
                            .split(',')
                            .map((x) => x.trim())
                            .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)),
                          isActive: stIsActive,
                          isBookable: stIsBookable,
                        },
                        {
                          phone: stPhone.trim(),
                          commissionRate: Math.max(0, Number(stCommRate) || 0),
                          monthlySalaryPoisha: Math.max(0, takaToPoisha(stSalary)),
                          employmentType: 'full_time',
                          commissionType: 'percentage',
                        },
                        userAccount.uid
                      );
                      setStaffModal(false);
                      setSuccessMsg(`Staff member "${stName.trim()}" saved.`);
                      await onRefresh();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Unable to save staff profile.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40"
                >
                  {busy ? 'Saving...' : 'Save Staff'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 6B. GALLERY & LOOKBOOK PORTFOLIO
  // -------------------------------------------------------------------------
  if (section === 'gallery') {
    return (
      <div className="space-y-4">
        {err && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{err}</span>
            <button type="button" onClick={() => setErr('')} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4 shrink-0" />{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice"><X className="w-4 h-4" /></button>
          </div>
        )}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
          <div className="text-xs text-slate-600">
            <strong className="text-[#0B1B3A]">{galleryItems.filter((g) => g.isActive).length} published</strong> of{' '}
            {galleryItems.length} lookbook photos displayed on the customer website.
          </div>
          <button
            type="button"
            onClick={() => {
              setGalEditId(undefined);
              setGTitle('');
              setGTitleBn('');
              setGSubtitle('');
              setGCategory('Signature Cuts');
              setGPhotoUrl('');
              setGStaffId('');
              setGSortOrder(String(galleryItems.length + 1));
              setGIsActive(true);
              setErr('');
              setGalModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> Add Gallery Photo
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {galleryItems.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden flex flex-col justify-between shadow-[0_1px_2px_rgba(11,27,58,0.04)]"
            >
              <div>
                <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                  <SafeImage
                    src={item.photoUrl}
                    fallbackSrc={SALON_IMAGES.galleryFade}
                    alt={item.title}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/75 text-white text-[10px] font-medium">
                    #{item.sortOrder} · {item.category || 'Lookbook'}
                  </span>
                  {!item.isActive && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold">
                      Hidden
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-1 text-xs">
                  <div className="font-semibold text-slate-900">{item.title}</div>
                  {item.titleBn && <div className="text-slate-500">{item.titleBn}</div>}
                  {item.subtitle && <div className="text-slate-500">{item.subtitle}</div>}
                </div>
              </div>
              <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setGalEditId(item.id);
                    setGTitle(item.title);
                    setGTitleBn(item.titleBn || '');
                    setGSubtitle(item.subtitle || '');
                    setGCategory(item.category || 'Lookbook');
                    setGPhotoUrl(item.photoUrl);
                    setGStaffId(item.staffId || '');
                    setGSortOrder(String(item.sortOrder || 1));
                    setGIsActive(item.isActive);
                    setErr('');
                    setGalModal(true);
                  }}
                  className="text-blue-700 font-medium hover:underline"
                >
                  Edit
                </button>
                {confirmDeleteId === item.id ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await deleteGalleryItem(item.id, userAccount.uid);
                          setConfirmDeleteId(null);
                          await onRefresh();
                        } catch (e) {
                          setErr(e instanceof Error ? e.message : 'Delete failed.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="text-rose-700 font-semibold hover:underline"
                    >
                      Confirm Delete?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="text-slate-500 hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(item.id)}
                    className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                )}
              </div>
            </div>
          ))}
          {galleryItems.length === 0 && (
            <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
              No gallery items yet. Add lookbook photos above to showcase on the website.
            </div>
          )}
        </div>

        {galModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-semibold">
                {galEditId ? 'Edit Gallery Photo' : 'Add Gallery Photo'}
              </h3>
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Title (EN) *"
                  value={gTitle}
                  onChange={(e) => setGTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Title (বাংলা)"
                  value={gTitleBn}
                  onChange={(e) => setGTitleBn(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  placeholder="Subtitle / Style Note"
                  value={gSubtitle}
                  onChange={(e) => setGSubtitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="Category"
                    value={gCategory}
                    onChange={(e) => setGCategory(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Sort Order"
                    value={gSortOrder}
                    onChange={(e) => setGSortOrder(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
                <select
                  value={gStaffId}
                  onChange={(e) => setGStaffId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  style={{ colorScheme: 'light' }}
                >
                  <option value="">Any / Unassigned Barber</option>
                  {staff.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <div className="space-y-1.5">
                  <label className="block text-slate-500 font-medium">Photo URL or Upload *</label>
                  <div className="flex items-center gap-2">
                    {gPhotoUrl && (
                      <img
                        src={gPhotoUrl}
                        alt="Preview"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded border border-slate-200 object-cover shrink-0"
                      />
                    )}
                    <input
                      type="text"
                      placeholder="https://..."
                      value={gPhotoUrl}
                      onChange={(e) => setGPhotoUrl(e.target.value)}
                      className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
                    />
                    <label className="inline-flex items-center gap-1 px-2.5 py-2 border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingPhoto ? '...' : 'Upload'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const url = await uploadPhotoFile(e.target.files?.[0], 'gallery');
                          if (url) setGPhotoUrl(url);
                        }}
                      />
                    </label>
                  </div>
                </div>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={gIsActive}
                    onChange={(e) => setGIsActive(e.target.checked)}
                  />
                  <span>Visible on customer website</span>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGalModal(false)}
                  className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || uploadingPhoto || !gTitle.trim() || !gPhotoUrl.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setErr('');
                    setSuccessMsg('');
                    try {
                      await saveGalleryItem(
                        {
                          id: galEditId,
                          title: gTitle.trim(),
                          titleBn: gTitleBn.trim(),
                          subtitle: gSubtitle.trim(),
                          category: gCategory.trim() || 'Lookbook',
                          photoUrl: gPhotoUrl.trim(),
                          staffId: gStaffId,
                          sortOrder: Number(gSortOrder) || 1,
                          isActive: gIsActive,
                        },
                        userAccount.uid
                      );
                      setGalModal(false);
                      setSuccessMsg(`Lookbook item "${gTitle.trim()}" saved.`);
                      await onRefresh();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Unable to save gallery item.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40"
                >
                  {busy ? 'Saving...' : 'Save Photo'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 9. INVENTORY MANAGEMENT
  // -------------------------------------------------------------------------
  if (section === 'inventory') {
    const valuationCostPoisha = products.reduce(
      (sum, p) => sum + p.purchaseCostPoisha * p.currentStock,
      0
    );
    const valuationRetailPoisha = products.reduce(
      (sum, p) => sum + p.sellingPricePoisha * p.currentStock,
      0
    );

    return (
      <div className="space-y-5">
        {err && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            {err}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Cost Valuation (Weighted Purchase Cost)</div>
            <div className="font-mono-tabular text-xl font-bold mt-1">
              {formatBDT(valuationCostPoisha, lang)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500">Potential Retail Value</div>
            <div className="font-mono-tabular text-xl font-bold mt-1">
              {formatBDT(valuationRetailPoisha, lang)}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-500">Low Stock SKUs</div>
              <div className="font-mono-tabular text-xl font-bold text-amber-700 mt-1">
                {products.filter((p) => p.currentStock <= p.minStock).length}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProdModal(true)}
              className="px-3.5 py-2 text-xs font-semibold bg-blue-700 text-white rounded-lg"
            >
              + New Product
            </button>
          </div>
        </div>

        {/* Stock Adjustment Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-2 text-xs">
          <select
            value={adjProdId || products[0]?.id || ''}
            onChange={(e) => setAdjProdId(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            style={{ colorScheme: 'light' }}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} (Stock: {p.currentStock})
              </option>
            ))}
          </select>
          <select
            value={adjType}
            onChange={(e) =>
              setAdjType(e.target.value as 'purchase' | 'adjustment' | 'consumption')
            }
            className="px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            style={{ colorScheme: 'light' }}
          >
            <option value="purchase">Stock Purchase (+)</option>
            <option value="consumption">Salon Consumption (-)</option>
            <option value="adjustment">Manual Adjustment (+/-)</option>
          </select>
          <input
            type="number"
            value={adjQty}
            onChange={(e) => setAdjQty(e.target.value)}
            placeholder="Qty"
            className="w-20 px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
          />
          <input
            type="text"
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            placeholder="Audit reason *"
            className="flex-1 min-w-[160px] px-3 py-2 border border-slate-200 rounded-lg"
          />
          <button
            type="button"
            disabled={busy || !adjReason.trim()}
            onClick={async () => {
              const targetId = adjProdId || products[0]?.id;
              if (!targetId) return;
              const rawQty = Number(adjQty);
              const delta = adjType === 'consumption' ? -Math.abs(rawQty) : rawQty;
              setBusy(true);
              setErr('');
              try {
                await adjustProductStock({
                  productId: targetId,
                  type: adjType,
                  quantityDelta: delta,
                  reason: adjReason,
                  recordedBy: userAccount.uid,
                });
                setAdjReason('');
                await onRefresh();
              } catch (e) {
                setErr(e instanceof Error ? e.message : 'Stock adjustment failed');
              } finally {
                setBusy(false);
              }
            }}
            className="px-4 py-2 font-semibold bg-slate-900 text-white rounded-lg disabled:opacity-40"
          >
            Record Movement
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">
              Product Inventory
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2 px-4">Product</th>
                    <th className="py-2 px-4">SKU</th>
                    <th className="py-2 px-4 text-right">Cost</th>
                    <th className="py-2 px-4 text-right">Sell</th>
                    <th className="py-2 px-4 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-4 font-medium">{p.name}</td>
                      <td className="py-2 px-4 font-mono-tabular text-slate-500">{p.sku}</td>
                      <td className="py-2 px-4 text-right font-mono-tabular">
                        {formatBDT(p.purchaseCostPoisha, lang)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono-tabular">
                        {formatBDT(p.sellingPricePoisha, lang)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono-tabular">
                        <span
                          className={
                            p.currentStock <= p.minStock ? 'text-amber-700 font-bold' : ''
                          }
                        >
                          {p.currentStock}
                        </span>
                        {p.currentStock <= p.minStock && (
                          <AlertTriangle className="w-3 h-3 text-amber-600 inline ml-1" />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 text-sm font-semibold">
              Immutable Stock Movement Ledger
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto text-xs">
              {stockMovements.map((m) => (
                <div key={m.id} className="px-4 py-2.5 flex justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900">{m.productName || m.productId}</div>
                    <div className="text-slate-500">
                      {m.type} · {m.reason}
                    </div>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div
                      className={
                        m.quantityDelta > 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'
                      }
                    >
                      {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                    </div>
                    <div className="text-[11px] text-slate-400">Bal: {m.newStock}</div>
                  </div>
                </div>
              ))}
              {stockMovements.length === 0 && (
                <div className="p-6 text-center text-slate-400">No stock movements logged yet.</div>
              )}
            </div>
          </div>
        </div>

        {prodModal && (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4">
              <h3 className="text-base font-semibold">Add Inventory Product</h3>
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Product Name *"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder="SKU *"
                    value={pSku}
                    onChange={(e) => setPSku(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="text"
                    placeholder="Category"
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Purchase Cost ৳"
                    value={pCost}
                    onChange={(e) => setPCost(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Selling Price ৳"
                    value={pSell}
                    onChange={(e) => setPSell(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Initial Stock"
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                  <input
                    type="number"
                    placeholder="Min Stock Alert"
                    value={pMin}
                    onChange={(e) => setPMin(e.target.value)}
                    className="px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProdModal(false)}
                  className="px-4 py-2 text-xs border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy || !pName.trim() || !pSku.trim()}
                  onClick={async () => {
                    setBusy(true);
                    setErr('');
                    setSuccessMsg('');
                    try {
                      await saveProduct(
                        {
                          name: pName.trim(),
                          sku: pSku.trim(),
                          category: pCategory.trim() || 'General',
                          purchaseCostPoisha: Math.max(0, takaToPoisha(pCost)),
                          sellingPricePoisha: Math.max(0, takaToPoisha(pSell)),
                          currentStock: Math.max(0, Number(pStock) || 0),
                          minStock: Math.max(0, Number(pMin) || 3),
                        },
                        userAccount.uid
                      );
                      setProdModal(false);
                      setSuccessMsg(`Product "${pName.trim()}" added.`);
                      setPName('');
                      setPSku('');
                      await onRefresh();
                    } catch (e) {
                      setErr(e instanceof Error ? e.message : 'Unable to save product.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40"
                >
                  {busy ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // 10. SUPPLIERS & PURCHASES
  // -------------------------------------------------------------------------
  if (section === 'suppliers') {
    return (
      <div className="space-y-4">
        {err && (
          <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{err}</span>
            <button type="button" onClick={() => setErr('')} aria-label="Dismiss error"><X className="w-4 h-4" /></button>
          </div>
        )}
        {successMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2"><CheckCircle className="w-4 h-4 shrink-0" />{successMsg}</span>
            <button type="button" onClick={() => setSuccessMsg('')} aria-label="Dismiss notice"><X className="w-4 h-4" /></button>
          </div>
        )}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-3 text-xs shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <h3 className="text-sm font-bold text-[#0B1B3A]">Add Supplier</h3>
            <input
              type="text"
              placeholder="Supplier Name *"
              value={supName}
              onChange={(e) => setSupName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
            <input
              type="text"
              placeholder="Contact Person"
              value={supContact}
              onChange={(e) => setSupContact(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl"
            />
            <input
              type="tel"
              placeholder="Phone *"
              value={supPhone}
              onChange={(e) => setSupPhone(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono-tabular"
            />
            <button
              type="button"
              disabled={busy || !supName.trim() || !supPhone.trim()}
              onClick={async () => {
                setBusy(true);
                setErr('');
                setSuccessMsg('');
                try {
                  await saveSupplier(
                    {
                      name: supName.trim(),
                      contactPerson: supContact.trim(),
                      phone: supPhone.trim(),
                    },
                    userAccount.uid
                  );
                  setSuccessMsg(`Supplier "${supName.trim()}" saved.`);
                  setSupName('');
                  setSupContact('');
                  setSupPhone('');
                  await onRefresh();
                } catch (e) {
                  setErr(e instanceof Error ? e.message : 'Unable to save supplier.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full py-2.5 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40 transition-colors"
            >
              {busy ? 'Saving...' : 'Save Supplier'}
            </button>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(11,27,58,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Contact</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-blue-50/30 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-900">{s.name}</td>
                      <td className="py-3 px-4">{s.contactPerson || '—'}</td>
                      <td className="py-3 px-4 font-mono-tabular">{s.phone}</td>
                      <td className="py-3 px-4 capitalize">{s.status}</td>
                    </tr>
                  ))}
                  {suppliers.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-slate-400">
                        No suppliers registered yet.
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
  // 11. EXPENSES
  // -------------------------------------------------------------------------
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-slate-900">Record Expense</h3>
        <select
          value={expCat}
          onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium capitalize focus:outline-none focus:ring-2 focus:ring-blue-500"
          style={{ colorScheme: 'light' }}
        >
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace('_', ' ')}
            </option>
          ))}
        </select>
        <input
          type="number"
          placeholder="Amount (৳) *"
          value={expAmt}
          onChange={(e) => setExpAmt(e.target.value)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
        />
        <input
          type="text"
          placeholder="Description *"
          value={expDesc}
          onChange={(e) => setExpDesc(e.target.value)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
        />
        <input
          type="text"
          placeholder="Vendor / Payee"
          value={expVendor}
          onChange={(e) => setExpVendor(e.target.value)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
        />
        <select
          value={expMethod}
          onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
          style={{ colorScheme: 'light' }}
        >
          <option value="cash">Cash (Deducts from open drawer)</option>
          <option value="bkash">bKash</option>
          <option value="nagad">Nagad</option>
          <option value="bank_transfer">Bank Transfer</option>
          <option value="card_terminal">Card Terminal</option>
        </select>
        <input
          type="date"
          value={expDate}
          onChange={(e) => setExpDate(e.target.value)}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono-tabular"
        />
        <button
          type="button"
          disabled={busy || takaToPoisha(expAmt) <= 0 || !expDesc.trim()}
          onClick={async () => {
            setBusy(true);
            setErr('');
            setSuccessMsg('');
            try {
              await createExpense(
                {
                  category: expCat,
                  amountPoisha: takaToPoisha(expAmt),
                  description: expDesc.trim(),
                  vendor: expVendor.trim(),
                  paymentMethod: expMethod,
                  dateStr: expDate,
                  recordedBy: userAccount.uid,
                  isDemo: false,
                },
                openSession?.id
              );
              setExpAmt('');
              setExpDesc('');
              setExpVendor('');
              setSuccessMsg('Expense saved.');
              await onRefresh();
            } catch (e) {
              setErr(e instanceof Error ? e.message : 'Expense save failed.');
            } finally {
              setBusy(false);
            }
          }}
          className="w-full py-2.5 font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white rounded-xl disabled:opacity-40 transition-colors"
        >
          {busy ? 'Saving...' : 'Save Expense'}
        </button>
        {err && <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800">{err}</div>}
        {successMsg && <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800">{successMsg}</div>}
      </div>

      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex justify-between items-center">
          <span className="text-sm font-semibold">Expense History</span>
          <span className="font-mono-tabular text-xs font-semibold text-slate-700">
            Total: {formatBDT(expenses.reduce((s, e) => s + e.amountPoisha, 0), lang)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4">Method</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {expenses.map((e) => (
                <tr key={e.id}>
                  <td className="py-2.5 px-4 font-mono-tabular">{e.dateStr}</td>
                  <td className="py-2.5 px-4 capitalize">{e.category.replace('_', ' ')}</td>
                  <td className="py-2.5 px-4">
                    <div>{e.description}</div>
                    {e.vendor && <div className="text-slate-400">{e.vendor}</div>}
                  </td>
                  <td className="py-2.5 px-4 uppercase">{e.paymentMethod}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold">
                    {formatBDT(e.amountPoisha, lang)}
                  </td>
                </tr>
              ))}
              {expenses.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No expenses recorded yet.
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
