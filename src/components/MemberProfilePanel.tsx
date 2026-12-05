import { useEffect, useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  Clock,
  CreditCard,
  Crown,
  LogOut,
  QrCode,
  RefreshCw,
  Scissors,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { STATUS_LABELS } from '../i18n/translations';
import {
  fetchMyAppointments,
  requestMembershipUpgrade,
  saveMyCustomerProfile,
} from '../services/firestoreService';
import type { Appointment, LoyaltyProgram } from '../types/salon';
import { formatBDT, formatDateDhaka, minutesToTimeLabel } from '../utils/formatters';
import { BrandLogo } from './BrandLogo';

interface MemberProfilePanelProps {
  onBookNow?: (staffId?: string) => void;
  onManageReceipt?: (code: string, phoneLast4: string) => void;
}

export function MemberProfilePanel({ onBookNow, onManageReceipt }: MemberProfilePanelProps) {
  const {
    lang,
    settings,
    staff,
    loyaltyPrograms,
    firebaseUser,
    customerProfile,
    reloadCustomerProfile,
    signInWithGoogle,
    signOutUser,
  } = useAppContext();

  const [tab, setTab] = useState<'profile' | 'membership' | 'appointments'>('profile');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [favouriteStaffId, setFavouriteStaffId] = useState('');
  const [preferredHaircut, setPreferredHaircut] = useState('');

  const [selectedProgram, setSelectedProgram] = useState<LoyaltyProgram | null>(null);
  const [trxId, setTrxId] = useState('');

  const [myAppointments, setMyAppointments] = useState<Appointment[]>([]);
  const [loadingAppts, setLoadingAppts] = useState(false);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (customerProfile) {
      setName(customerProfile.name || firebaseUser?.displayName || '');
      setPhone(customerProfile.phone || '');
      setEmail(customerProfile.email || firebaseUser?.email || '');
      setFavouriteStaffId(customerProfile.favouriteStaffId || '');
      setPreferredHaircut(customerProfile.preferredHaircut || '');
    } else if (firebaseUser) {
      setName(firebaseUser.displayName || '');
      setEmail(firebaseUser.email || '');
    }
  }, [customerProfile, firebaseUser]);

  const loadAppointments = async () => {
    if (!firebaseUser) return;
    setLoadingAppts(true);
    try {
      const list = await fetchMyAppointments(firebaseUser.uid);
      setMyAppointments(list);
    } catch {
      setMyAppointments([]);
    } finally {
      setLoadingAppts(false);
    }
  };

  useEffect(() => {
    if (firebaseUser) {
      void loadAppointments();
    } else {
      setMyAppointments([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser?.uid]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setError('');
    setMsg('');
    if (name.trim().length < 2) {
      setError(lang === 'bn' ? 'অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন।' : 'Please enter your full name.');
      return;
    }
    if (phone.replace(/[^\d]/g, '').length < 10) {
      setError(
        lang === 'bn'
          ? 'অনুগ্রহ করে সঠিক বাংলাদেশি মোবাইল নম্বর দিন (যেমন 017XXXXXXXX)।'
          : 'Please enter a valid mobile number (at least 10 digits).'
      );
      return;
    }
    setBusy(true);
    try {
      await saveMyCustomerProfile(firebaseUser.uid, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        favouriteStaffId,
        preferredHaircut,
      });
      await reloadCustomerProfile();
      setMsg(lang === 'bn' ? 'প্রোফাইল সফলভাবে সংরক্ষিত হয়েছে।' : 'Your grooming profile has been saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyMembership = async (prog: LoyaltyProgram) => {
    if (!firebaseUser) return;
    setError('');
    setMsg('');

    const cleanDigits = phone.replace(/[^\d]/g, '');
    if (cleanDigits.length < 10 || name.trim().length < 2) {
      setTab('profile');
      setError(
        lang === 'bn'
          ? 'মেম্বারশিপ নেওয়ার আগে অনুগ্রহ করে আপনার নাম ও মোবাইল নম্বর সেভ করুন।'
          : 'Please enter your Name and Mobile Number in Profile & Save before applying for membership.'
      );
      return;
    }

    const isPaid = (prog.pricePoisha || 0) > 0 && prog.tier !== 'silver';
    if (isPaid && trxId.trim().length < 4) {
      setError(
        lang === 'bn'
          ? 'অনুগ্রহ করে বাংলা QR / বিকাশ / নগদ পেমেন্টের Transaction ID (TrxID) লিখুন।'
          : 'Please enter the Transaction ID (TrxID) after scanning Bangla QR or sending via bKash/Nagad.'
      );
      return;
    }

    const targetTier: 'silver' | 'gold' | 'vip' =
      prog.tier === 'vip' || prog.tier === 'gold' ? prog.tier : 'silver';

    setBusy(true);
    try {
      await requestMembershipUpgrade(firebaseUser.uid, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        tier: targetTier,
        trxId: isPaid ? trxId.trim() : undefined,
      });
      await reloadCustomerProfile();
      setTrxId('');
      setSelectedProgram(null);
      setMsg(
        isPaid
          ? lang === 'bn'
            ? 'আপনার মেম্বারশিপ পেমেন্ট রিকোয়েস্ট জমা হয়েছে। স্যালন ডেস্ক থেকে TrxID যাচাই করে মেম্বারশিপ অ্যাক্টিভ করা হবে।'
            : 'Membership payment submitted! Our salon desk will verify your TrxID and activate your pass shortly.'
          : lang === 'bn'
            ? 'সিলভার মেম্বারশিপ সফলভাবে অ্যাক্টিভ হয়েছে!'
            : 'Silver Club Membership activated!'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Membership submission failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!firebaseUser) {
    return (
      <div className="max-w-4xl mx-auto rounded-3xl overflow-hidden border border-blue-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg shadow-blue-900/5">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-5 bg-gradient-to-br from-[#0B1B3A] via-[#173673] to-[#1D4ED8] text-white p-8 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <BrandLogo logoUrl={settings.logoUrl} salonName={settings.salonName} size="lg" variant="dark" />
                <div>
                  <div className="text-[11px] uppercase tracking-[0.2em] text-sky-200 font-semibold">
                    {lang === 'bn' ? 'রয়্যাল ক্লাব কার্ড' : 'Royal Club Pass'}
                  </div>
                  <div className="font-display text-lg font-semibold text-white">
                    {lang === 'bn' && settings.salonNameBn ? settings.salonNameBn : settings.salonName}
                  </div>
                </div>
              </div>
              <h3 className="font-display text-3xl font-semibold leading-tight pt-2">
                {lang === 'bn'
                  ? 'আপনার প্রোফাইল ও ভিআইপি মেম্বারশিপ তৈরি করুন'
                  : 'Create Your Client Profile & Join the Club'}
              </h3>
              <p className="text-sm text-blue-100/90 leading-relaxed">
                {lang === 'bn'
                  ? 'গেস্ট হিসেবে বুকিং সবসময় উন্মুক্ত। তবে গুগল অ্যাকাউন্ট দিয়ে সাইন ইন করলে আপনার পছন্দের হেয়ারকাট, বুকিং ইতিহাস, লয়্যালটি পয়েন্ট ও মেম্বারশিপ পাস সবসময় সংরক্ষিত থাকবে।'
                  : 'Guest booking is always open to everyone. Sign in with Google to save your cut preferences, track appointments, earn loyalty points, and apply for Silver or VIP Membership.'}
              </p>
            </div>
            <div className="pt-6 border-t border-white/15 mt-6 text-xs text-sky-100/80 space-y-1.5">
              <div>· {lang === 'bn' ? 'পছন্দের বারবার ও হেয়ারকাট নোট সংরক্ষণ' : 'Save favourite barber & haircut specs'}</div>
              <div>· {lang === 'bn' ? 'বুকিংয়ে অটো-ফিল ও রিয়েল-টাইম স্ট্যাটাস' : 'One-tap auto-fill at booking checkout'}</div>
              <div>· {lang === 'bn' ? 'বাংলা QR এর মাধ্যমে মেম্বারশিপ আপগ্রেড' : 'VIP discount card via Bangla QR'}</div>
            </div>
          </div>

          <div className="md:col-span-7 p-8 md:p-10 flex flex-col justify-center space-y-6">
            <div>
              <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#1D4ED8] dark:text-sky-400">
                {lang === 'bn' ? 'ক্লায়েন্ট মেম্বার পোর্টাল' : 'Client Member Portal'}
              </span>
              <h4 className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-1">
                {lang === 'bn' ? 'এক ক্লিকে মেম্বার অ্যাকাউন্ট খুলুন' : 'Sign In to Access Your Member Account'}
              </h4>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                {lang === 'bn'
                  ? 'কোনো পাসওয়ার্ড মনে রাখার ঝামেলা নেই। আপনার গুগল অ্যাকাউন্ট দিয়ে নিরাপদে প্রবেশ করুন।'
                  : 'Instant, password-free sign-in powered by Google. Your phone number and cut preferences stay private to you and the salon desk.'}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={async () => {
                  setError('');
                  setBusy(true);
                  try {
                    await signInWithGoogle();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Google sign-in failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                disabled={busy}
                className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold shadow-md shadow-blue-700/25 transition-colors disabled:opacity-60"
              >
                <UserCheck className="w-4 h-4" />
                {busy
                  ? lang === 'bn'
                    ? 'সংযুক্ত হচ্ছে...'
                    : 'Connecting...'
                  : lang === 'bn'
                    ? 'গুগল দিয়ে লগইন / অ্যাকাউন্ট তৈরি করুন'
                    : 'Sign In / Create Member Account with Google'}
              </button>
              {onBookNow && (
                <button
                  type="button"
                  onClick={() => onBookNow()}
                  className="px-5 py-3 rounded-xl border border-blue-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
                >
                  {lang === 'bn' ? 'অতিথি হিসেবে বুক করুন' : 'Continue as Guest Booking'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeTier = customerProfile?.membershipTier || 'none';
  const tierLabel =
    activeTier === 'vip'
      ? 'VIP Member'
      : activeTier === 'gold'
        ? 'Gold Member'
        : activeTier === 'silver'
          ? 'Silver Club'
          : lang === 'bn'
            ? 'স্ট্যান্ডার্ড ক্লায়েন্ট'
            : 'Standard Client';

  const activePrograms = loyaltyPrograms.filter((p) => p.isActive);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Royal Member Pass Header Card */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0B1B3A] via-[#15357A] to-[#1D4ED8] text-white p-6 md:p-8 shadow-xl shadow-blue-950/20">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <BrandLogo logoUrl={settings.logoUrl} salonName={settings.salonName} size="lg" variant="dark" />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-sky-200 font-medium">
                <Crown className="w-3.5 h-3.5 text-amber-300" />
                <span>{tierLabel}</span>
                {customerProfile?.membershipExpiry && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Exp: {customerProfile.membershipExpiry}</span>
                  </>
                )}
              </div>
              <h3 className="font-display text-2xl md:text-3xl font-semibold text-white mt-0.5">
                {customerProfile?.name || firebaseUser.displayName || 'Valued Client'}
              </h3>
              <p className="text-xs text-blue-100/85 mt-0.5">
                {customerProfile?.phone || firebaseUser.email}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 md:gap-6">
            <div className="px-4 py-2.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <div className="text-[11px] uppercase tracking-wider text-sky-200">
                {lang === 'bn' ? 'লয়্যালটি পয়েন্ট' : 'Loyalty Points'}
              </div>
              <div className="text-xl font-bold font-mono-tabular text-white">
                {customerProfile?.loyaltyPoints ?? 0} pts
              </div>
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
              <div className="text-[11px] uppercase tracking-wider text-sky-200">
                {lang === 'bn' ? 'মোট ভিজিট' : 'Total Visits'}
              </div>
              <div className="text-xl font-bold font-mono-tabular text-white">
                {customerProfile?.totalVisits ?? 0}
              </div>
            </div>
            <button
              type="button"
              onClick={signOutUser}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-medium text-white transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'লগআউট' : 'Sign Out'}
            </button>
          </div>
        </div>

        {customerProfile?.membershipPaymentStatus === 'pending_manual' && (
          <div className="mt-5 px-4 py-3 rounded-xl bg-amber-400/15 border border-amber-300/35 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>{lang === 'bn' ? 'মেম্বারশিপ যাচাই অপেক্ষমাণ:' : 'Pending Verification:'}</strong>{' '}
              {(customerProfile.requestedMembershipTier || 'VIP').toUpperCase()} · TrxID:{' '}
              <span className="font-mono-tabular font-semibold">
                {customerProfile.membershipPaymentTrxId || 'Submitted'}
              </span>
            </span>
            <span className="opacity-85">
              {lang === 'bn' ? 'অ্যাডমিন যাচাই করলে অ্যাক্টিভ হবে' : 'Salon desk will verify shortly'}
            </span>
          </div>
        )}
      </div>

      {/* Sub Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-blue-100 dark:border-slate-800 pb-3">
        {[
          {
            id: 'profile' as const,
            label: lang === 'bn' ? 'প্রোফাইল ও পছন্দ' : 'Profile & Cut Notes',
            icon: UserCheck,
          },
          {
            id: 'membership' as const,
            label: lang === 'bn' ? 'মেম্বারশিপ প্ল্যান' : 'Membership Tiers',
            icon: Award,
          },
          {
            id: 'appointments' as const,
            label: `${lang === 'bn' ? 'আমার বুকিংসমূহ' : 'My Appointments'} (${myAppointments.length})`,
            icon: Calendar,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setError('');
                setMsg('');
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#1D4ED8] text-white shadow-sm shadow-blue-700/20'
                  : 'bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* TAB 1: PROFILE */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl p-6 md:p-8 space-y-5 shadow-sm"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'bn' ? 'পূর্ণ নাম *' : 'Full Name *'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+880 17XX-XXXXXX"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono-tabular focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'bn' ? 'ইমেইল' : 'Email'}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'bn' ? 'পছন্দের বারবার' : 'Preferred Master Barber'}
              </label>
              <select
                value={favouriteStaffId}
                onChange={(e) => setFavouriteStaffId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="" className="bg-white dark:bg-slate-950 text-slate-900 dark:text-white">
                  {lang === 'bn' ? 'যেকোনো উপলব্ধ বারবার' : 'Any Available Barber'}
                </option>
                {staff
                  .filter((s) => s.isActive && s.isBookable)
                  .map((s) => (
                    <option
                      key={s.id}
                      value={s.id}
                      className="bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                    >
                      {lang === 'bn' && s.nameBn ? s.nameBn : s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {lang === 'bn' ? 'পছন্দের হেয়ারকাট / স্টাইল নোট' : 'Saved Haircut & Beard Specifications'}
              </label>
              <input
                type="text"
                value={preferredHaircut}
                onChange={(e) => setPreferredHaircut(e.target.value)}
                placeholder="e.g. Low fade #1 on sides, scissor texture on top, light beard trim"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {lang === 'bn'
                ? 'বুকিংয়ের সময় এই তথ্য স্বয়ংক্রিয়ভাবে পূরণ হবে।'
                : 'These details auto-fill whenever you book a chair.'}
            </span>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {busy
                ? lang === 'bn'
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Saving...'
                : lang === 'bn'
                  ? 'প্রোফাইল সেভ করুন'
                  : 'Save Profile'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 2: MEMBERSHIP TIERS */}
      {tab === 'membership' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {activePrograms.map((prog) => {
              const isCurrent = activeTier === prog.tier;
              const isPaid = (prog.pricePoisha || 0) > 0 && prog.tier !== 'silver';
              const isSelected = selectedProgram?.id === prog.id;

              return (
                <div
                  key={prog.id}
                  className={`rounded-2xl p-6 border transition-all flex flex-col justify-between ${
                    isCurrent
                      ? 'border-[#1D4ED8] bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-blue-100 dark:border-slate-800 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-400">
                          {prog.tier.toUpperCase()}
                        </span>
                        <h4 className="font-display text-2xl font-semibold text-slate-900 dark:text-white mt-0.5">
                          {lang === 'bn' && prog.nameBn ? prog.nameBn : prog.name}
                        </h4>
                      </div>
                      <div className="text-right">
                        <div className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
                          {prog.pricePoisha ? formatBDT(prog.pricePoisha, lang) : lang === 'bn' ? 'ফ্রি' : 'Free'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {prog.validityDays || 180} {lang === 'bn' ? 'দিন মেয়াদ' : 'days validity'}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 text-sm text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400 shrink-0" />
                        <span>
                          {prog.discountPercent}% {lang === 'bn' ? 'ডিসকাউন্ট সব সার্ভিসে' : 'instant discount on services'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#1D4ED8] dark:text-sky-400 shrink-0" />
                        <span>
                          {prog.pointsPer100Bdt} pts / ৳100 {lang === 'bn' ? 'খরচে লয়্যালটি পয়েন্ট' : 'loyalty earn rate'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-blue-100 dark:border-slate-800">
                    {isCurrent ? (
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        <ShieldCheck className="w-4 h-4" />
                        {lang === 'bn' ? 'আপনার বর্তমান সক্রিয় প্ল্যান' : 'Active on Your Account'}
                      </div>
                    ) : isPaid ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProgram(isSelected ? null : prog);
                          setError('');
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#0B1B3A] dark:bg-[#1D4ED8] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors"
                      >
                        {isSelected
                          ? lang === 'bn'
                            ? 'পেমেন্ট বক্স বন্ধ করুন'
                            : 'Hide Payment Panel'
                          : lang === 'bn'
                            ? 'বাংলা QR দিয়ে আপগ্রেড করুন'
                            : 'Upgrade via Bangla QR / bKash'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApplyMembership(prog)}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        {lang === 'bn' ? 'ফ্রি সিলভার ক্লাবে যোগ দিন' : 'Join Free Silver Club'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {selectedProgram && (
            <div className="rounded-2xl border border-blue-200 dark:border-slate-700 bg-blue-50/60 dark:bg-slate-900 p-6 md:p-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                    <QrCode className="w-5 h-5 text-[#1D4ED8] dark:text-sky-400" />
                    {lang === 'bn' ? 'বাংলা QR মেম্বারশিপ পেমেন্ট' : 'Bangla QR Membership Payment'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {lang === 'bn'
                      ? `${selectedProgram.nameBn || selectedProgram.name} ফি: ${formatBDT(selectedProgram.pricePoisha || 0, lang)} পাঠিয়ে TrxID লিখুন।`
                      : `Send ${formatBDT(selectedProgram.pricePoisha || 0, lang)} for ${selectedProgram.name} and submit your Transaction ID below for desk verification.`}
                  </p>
                </div>
                <div className="text-lg font-bold font-mono-tabular text-[#1D4ED8] dark:text-sky-400">
                  {formatBDT(selectedProgram.pricePoisha || 0, lang)}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4 flex flex-col items-center justify-center bg-white dark:bg-slate-950 border border-blue-100 dark:border-slate-800 rounded-2xl p-4">
                  {settings.banglaQrUrl ? (
                    <img
                      src={settings.banglaQrUrl}
                      alt="Bangla QR Code"
                      referrerPolicy="no-referrer"
                      className="w-44 h-44 object-contain rounded-lg"
                    />
                  ) : (
                    <div className="w-44 h-44 rounded-xl bg-blue-50 dark:bg-slate-900 border border-dashed border-blue-300 dark:border-slate-700 flex flex-col items-center justify-center text-center p-4">
                      <QrCode className="w-10 h-10 text-[#1D4ED8] dark:text-sky-400 mb-2" />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {lang === 'bn'
                          ? 'ডিজিটাল পেমেন্ট নম্বর ব্যবহার করুন'
                          : 'Use bKash / Nagad numbers listed'}
                      </span>
                    </div>
                  )}
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-2">
                    Bangla QR · bKash · Nagad · Bank
                  </span>
                </div>

                <div className="md:col-span-8 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-blue-100 dark:border-slate-800">
                      <div className="text-slate-500 dark:text-slate-400">bKash (Send Money / Merchant)</div>
                      <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                        {settings.bkashNumber || settings.phone}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-blue-100 dark:border-slate-800">
                      <div className="text-slate-500 dark:text-slate-400">Nagad</div>
                      <div className="font-mono-tabular font-semibold text-slate-900 dark:text-white mt-0.5">
                        {settings.nagadNumber || settings.phone}
                      </div>
                    </div>
                  </div>

                  {settings.bankTransferInfo && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-blue-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <strong className="text-slate-900 dark:text-white">Bank / Desk:</strong>{' '}
                      {settings.bankTransferInfo}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={trxId}
                      onChange={(e) => setTrxId(e.target.value.toUpperCase())}
                      placeholder={
                        lang === 'bn'
                          ? 'Transaction ID (যেমন BH84K92X10)'
                          : 'Enter Transaction ID (e.g. BH84K92X10)'
                      }
                      className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-blue-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white font-mono-tabular focus:outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleApplyMembership(selectedProgram)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <CreditCard className="w-4 h-4" />
                      {busy
                        ? lang === 'bn'
                          ? 'পাঠানো হচ্ছে...'
                          : 'Submitting...'
                        : lang === 'bn'
                          ? 'রিকোয়েস্ট জমা দিন'
                          : 'Submit Payment TrxID'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY APPOINTMENTS */}
      {tab === 'appointments' && (
        <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
              {lang === 'bn' ? 'আপনার বুকিং ইতিহাস' : 'Your Appointment History'}
            </h4>
            <button
              type="button"
              onClick={loadAppointments}
              disabled={loadingAppts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAppts ? 'animate-spin' : ''}`} />
              {lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
            </button>
          </div>

          {myAppointments.length === 0 ? (
            <div className="text-center py-10 space-y-3">
              <Scissors className="w-8 h-8 text-blue-400 mx-auto" />
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'আপনার অ্যাকাউন্টে এখনো কোনো বুকিং রেকর্ড নেই।'
                  : 'No appointments linked to this account yet.'}
              </p>
              {onBookNow && (
                <button
                  type="button"
                  onClick={() => onBookNow(favouriteStaffId || undefined)}
                  className="px-5 py-2.5 rounded-xl bg-[#1D4ED8] text-white text-xs font-semibold hover:bg-[#1E40AF]"
                >
                  {lang === 'bn' ? 'নতুন বুকিং করুন' : 'Book Your First Chair'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {myAppointments.map((appt) => {
                const st = STATUS_LABELS[appt.status];
                const last4 = appt.customerPhone.replace(/[^\d]/g, '').slice(-4);
                return (
                  <div
                    key={appt.id}
                    className="p-4 rounded-xl border border-blue-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular font-bold text-sm text-[#0B1B3A] dark:text-sky-300">
                          {appt.bookingCode}
                        </span>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-medium border rounded ${st?.colorClass || ''}`}
                        >
                          {lang === 'bn' ? st?.bn : st?.en || appt.status}
                        </span>
                        {appt.paymentVerificationStatus && appt.paymentVerificationStatus !== 'unpaid' && (
                          <span className="text-[11px] font-medium text-blue-700 dark:text-sky-400">
                            · {appt.paymentMethod?.toUpperCase()} ({appt.paymentVerificationStatus})
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-medium text-slate-900 dark:text-white">
                        {(appt.serviceSummary || []).map((s) => (lang === 'bn' && s.nameBn ? s.nameBn : s.name)).join(', ')}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {formatDateDhaka(appt.dateStr, lang)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono-tabular">
                          <Clock className="w-3.5 h-3.5" />
                          {minutesToTimeLabel(appt.startMin, lang)}
                        </span>
                        <span>{appt.staffName}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono-tabular font-bold text-sm text-slate-900 dark:text-white">
                        {formatBDT(appt.totalPricePoisha, lang)}
                      </span>
                      {onManageReceipt && last4.length === 4 && (
                        <button
                          type="button"
                          onClick={() => onManageReceipt(appt.bookingCode, last4)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-200 dark:border-slate-700 text-[#1D4ED8] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-slate-800"
                        >
                          {lang === 'bn' ? 'দেখুন' : 'Manage'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
