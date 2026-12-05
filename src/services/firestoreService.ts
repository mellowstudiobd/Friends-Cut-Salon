import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User as FirebaseUser } from 'firebase/auth';
import { BOOTSTRAP_OWNER_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Appointment,
  Attendance,
  AuditLog,
  BookingLock,
  BookingReceipt,
  BookingStatus,
  CashSession,
  Commission,
  Customer,
  Expense,
  GalleryItem,
  LoyaltyProgram,
  NotificationItem,
  Payment,
  PaymentMethod,
  PaymentSplitLine,
  PosCartItem,
  PosSale,
  Product,
  SalaryRecord,
  SalonSettings,
  Service,
  ServiceCategory,
  StaffPrivate,
  StaffProfile,
  StockMovement,
  Supplier,
  UserAccount,
} from '../types/salon';
import { getDhakaTodayStr, minutesToTimeLabel } from '../utils/formatters';
import { DEFAULT_SALON_SETTINGS, DEMO_GALLERY } from './demoSeed';

function safeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function getBucketStarts(startMin: number, endWithBufferMin: number): number[] {
  const first = Math.floor(startMin / 15) * 15;
  const buckets: number[] = [];
  for (let m = first; m < endWithBufferMin; m += 15) {
    buckets.push(m);
  }
  return buckets.length > 0 ? buckets : [first];
}

// ---------------------------------------------------------------------------
// Auth & User Profile Sync
// ---------------------------------------------------------------------------
export async function syncUserAccountOnSignIn(fbUser: FirebaseUser): Promise<UserAccount> {
  const path = `users/${fbUser.uid}`;
  try {
    const ref = doc(db, 'users', fbUser.uid);
    const snap = await getDoc(ref);
    const isBootstrap =
      fbUser.emailVerified && fbUser.email?.toLowerCase() === BOOTSTRAP_OWNER_EMAIL.toLowerCase();

    if (!snap.exists()) {
      const account: UserAccount = {
        uid: fbUser.uid,
        email: (fbUser.email || '').slice(0, 160),
        displayName: (fbUser.displayName || fbUser.email || 'User').slice(0, 120),
        photoURL: (fbUser.photoURL || '').slice(0, 1200),
        role: isBootstrap ? 'owner' : 'customer',
        isActive: true,
      };
      await setDoc(ref, {
        ...account,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return account;
    }

    const existing = snap.data() as UserAccount;
    if (isBootstrap && existing.role !== 'owner') {
      await updateDoc(ref, {
        role: 'owner',
        updatedAt: serverTimestamp(),
      });
      return { ...existing, role: 'owner' };
    }
    return existing;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listUsers(): Promise<UserAccount[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as UserAccount), uid: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserRole(
  uid: string,
  updates: { role: UserAccount['role']; staffId?: string; isActive: boolean },
  actorUid: string,
  actorEmail?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      role: updates.role,
      staffId: updates.staffId || '',
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      actorEmail,
      action: 'user_role_updated',
      entityType: 'users',
      entityId: uid,
      details: `Role set to ${updates.role}, active=${updates.isActive}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// ---------------------------------------------------------------------------
// Public Catalog & Settings Reads
// ---------------------------------------------------------------------------
export async function fetchSalonSettings(): Promise<SalonSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'salonSettings', 'default'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as SalonSettings) };
  } catch {
    return null;
  }
}

export async function saveSalonSettings(settings: SalonSettings, uid: string): Promise<void> {
  try {
    const { id: _id, updatedAt: _u, ...rest } = settings;
    await setDoc(doc(db, 'salonSettings', 'default'), {
      ...rest,
      salonName: rest.salonName.slice(0, 120),
      salonNameBn: (rest.salonNameBn || '').slice(0, 120),
      tagline: (rest.tagline || '').slice(0, 160),
      logoUrl: (rest.logoUrl || '').slice(0, 1200),
      address: rest.address.slice(0, 300),
      addressBn: (rest.addressBn || '').slice(0, 300),
      phone: rest.phone.slice(0, 32),
      banglaQrUrl: (rest.banglaQrUrl || '').slice(0, 1200),
      bkashNumber: (rest.bkashNumber || '').slice(0, 32),
      nagadNumber: (rest.nagadNumber || '').slice(0, 32),
      bankTransferInfo: (rest.bankTransferInfo || '').slice(0, 300),
      currency: 'BDT',
      timezone: 'Asia/Dhaka',
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    await recordAuditLog({
      actorUid: uid,
      action: 'settings_updated',
      entityType: 'salonSettings',
      entityId: 'default',
      details: `Updated salon settings for ${rest.salonName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'salonSettings/default');
  }
}

export async function fetchPublicCatalog(): Promise<{
  settings: SalonSettings;
  categories: ServiceCategory[];
  services: Service[];
  staff: StaffProfile[];
  loyaltyPrograms: LoyaltyProgram[];
  galleryItems: GalleryItem[];
  isFromFirestore: boolean;
}> {
  const [settingsSnap, catSnap, svcSnap, staffSnap, loySnap, galSnap] = await Promise.all([
    getDoc(doc(db, 'salonSettings', 'default')).catch(() => null),
    getDocs(query(collection(db, 'serviceCategories'), limit(50))).catch(() => null),
    getDocs(query(collection(db, 'services'), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'staff'), limit(50))).catch(() => null),
    getDocs(query(collection(db, 'loyaltyPrograms'), limit(20))).catch(() => null),
    getDocs(query(collection(db, 'galleryItems'), limit(60))).catch(() => null),
  ]);

  const hasSettings = Boolean(settingsSnap && settingsSnap.exists());
  const rawSettings = hasSettings
    ? ({ id: 'default', ...(settingsSnap!.data() as SalonSettings) })
    : DEFAULT_SALON_SETTINGS;

  const settings: SalonSettings = {
    ...DEFAULT_SALON_SETTINGS,
    ...rawSettings,
    salonName:
      !rawSettings.salonName || rawSettings.salonName === 'Friends Cut Salon'
        ? DEFAULT_SALON_SETTINGS.salonName
        : rawSettings.salonName,
    salonNameBn:
      !rawSettings.salonNameBn || rawSettings.salonNameBn === 'ফ্রেন্ডস কাট স্যালন'
        ? DEFAULT_SALON_SETTINGS.salonNameBn
        : rawSettings.salonNameBn,
  };

  const categories = catSnap
    ? catSnap.docs
        .map((d) => ({ ...(d.data() as ServiceCategory), id: d.id }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];
  const services = svcSnap ? svcSnap.docs.map((d) => ({ ...(d.data() as Service), id: d.id })) : [];
  const staff = staffSnap ? staffSnap.docs.map((d) => ({ ...(d.data() as StaffProfile), id: d.id })) : [];
  const loyaltyPrograms = loySnap
    ? loySnap.docs.map((d) => ({ ...(d.data() as LoyaltyProgram), id: d.id }))
    : [];
  const galleryItems = galSnap
    ? galSnap.docs
        .map((d) => ({ ...(d.data() as GalleryItem), id: d.id }))
        .sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99))
    : [];

  return {
    settings,
    categories,
    services,
    staff,
    loyaltyPrograms,
    galleryItems: galleryItems.length > 0 ? galleryItems : DEMO_GALLERY,
    isFromFirestore: hasSettings || services.length > 0 || staff.length > 0 || galleryItems.length > 0,
  };
}

export async function fetchLocksForDate(dateStr: string): Promise<BookingLock[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'bookingLocks'), where('dateStr', '==', dateStr), limit(200))
    );
    return snap.docs.map((d) => ({ ...(d.data() as BookingLock), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'bookingLocks');
  }
}

// ---------------------------------------------------------------------------
// Atomic Slot Hold & Booking Confirmation (Customer + Staff)
// ---------------------------------------------------------------------------
export async function createAtomicBooking(input: {
  source: 'online' | 'walk_in' | 'admin';
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerUid?: string;
  customerId?: string;
  staff: StaffProfile;
  services: Service[];
  dateStr: string;
  startMin: number;
  settings: SalonSettings;
  notes?: string;
  haircutPreference?: string;
  paymentMethod?: PaymentMethod;
  paymentTrxId?: string;
  paymentSenderLast4?: string;
  paymentVerificationStatus?: Appointment['paymentVerificationStatus'];
  initialStatus?: BookingStatus;
  isDemo?: boolean;
}): Promise<{ appointment: Appointment; receiptKey: string }> {
  const {
    source,
    customerName,
    customerPhone,
    customerEmail,
    customerUid,
    customerId,
    staff,
    services,
    dateStr,
    startMin,
    settings,
    notes,
    haircutPreference,
    paymentMethod,
    paymentTrxId,
    paymentSenderLast4,
    paymentVerificationStatus,
    initialStatus = 'confirmed',
    isDemo = false,
  } = input;

  // Server-side quote verification
  let totalDurationMins = 0;
  let maxBuffer = 0;
  let totalPricePoisha = 0;
  const serviceSummary = services.map((s) => {
    const effectivePrice =
      typeof s.promoPricePoisha === 'number' && s.promoPricePoisha > 0 && s.promoPricePoisha < s.pricePoisha
        ? s.promoPricePoisha
        : s.pricePoisha;
    totalDurationMins += s.durationMins;
    maxBuffer = Math.max(maxBuffer, s.bufferMins ?? settings.defaultBufferMins ?? 0);
    totalPricePoisha += effectivePrice;
    return {
      serviceId: s.id,
      name: s.name,
      nameBn: s.nameBn || '',
      durationMins: s.durationMins,
      bufferMins: s.bufferMins ?? 0,
      pricePoisha: effectivePrice,
    };
  });

  try {
    const quoteResp = await fetch('/api/bookings/validate-quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ services, settings }),
    });
    if (quoteResp.ok) {
      const verified = (await quoteResp.json()) as {
        totalDurationMins: number;
        bufferMins: number;
        totalPricePoisha: number;
      };
      totalDurationMins = verified.totalDurationMins;
      maxBuffer = verified.bufferMins;
      totalPricePoisha = verified.totalPricePoisha;
    }
  } catch {
    // Offline fallback uses identical calculation above
  }

  const endMin = startMin + totalDurationMins;
  if (startMin < 0 || startMin >= 1440 || endMin > 1440) {
    throw new Error('Selected slot exceeds salon operating day bounds.');
  }
  const endWithBufferMin = Math.min(1440, endMin + maxBuffer);
  const buckets = getBucketStarts(startMin, endWithBufferMin);
  const appointmentId = safeId('appt');
  const primaryLockId = `slot_${staff.id}_${dateStr}_${buckets[0]}`;
  const digitsOnly = customerPhone.replace(/[^\d]/g, '');
  const cleanPhone = (
    customerPhone.trim().startsWith('+') ? `+${digitsOnly}` : digitsOnly
  ).slice(0, 32);
  const phoneLast4 = digitsOnly.slice(-4).padStart(4, '0');
  const nowMs = Date.now();

  try {
    const result = await runTransaction(db, async (tx) => {
      // 1. Read & verify all 15-min lock buckets for overlap prevention
      const lockSnaps = await Promise.all(
        buckets.map((b) => tx.get(doc(db, 'bookingLocks', `slot_${staff.id}_${dateStr}_${b}`)))
      );
      for (const ls of lockSnaps) {
        if (ls.exists()) {
          const lock = ls.data() as BookingLock;
          const activeHeld = lock.status === 'held' && lock.expiresAtMs > nowMs;
          if (lock.status === 'confirmed' || activeHeld) {
            throw new Error('Selected slot was just reserved. Please select another time slot.');
          }
        }
      }

      // 2. Read & increment sequential booking counter
      const counterRef = doc(db, 'counters', 'bookings');
      const counterSnap = await tx.get(counterRef);
      const currentSeq = counterSnap.exists() ? Number(counterSnap.data().seq || 100) : 100;
      const nextSeq = currentSeq + 1;
      const bookingCode = `FCS-BK-${String(nextSeq).padStart(4, '0')}`;

      tx.set(counterRef, {
        seq: nextSeq,
        prefix: 'FCS-BK',
        updatedAt: serverTimestamp(),
      });

      // 3. Claim every bucket lock doc atomically
      const lockExpiryMs = nowMs + 30 * 24 * 60 * 60 * 1000;
      for (let i = 0; i < buckets.length; i++) {
        const bStart = buckets[i];
        const bRef = doc(db, 'bookingLocks', `slot_${staff.id}_${dateStr}_${bStart}`);
        const lockDocData = {
          staffId: staff.id,
          dateStr,
          startMin,
          endMin: endWithBufferMin,
          status: 'confirmed',
          bookingCode,
          appointmentId,
          expiresAtMs: lockExpiryMs,
          isDemo,
          createdAt: lockSnaps[i].exists() ? lockSnaps[i].data()!.createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (lockSnaps[i].exists()) {
          tx.update(bRef, {
            status: 'confirmed',
            bookingCode,
            appointmentId,
            startMin,
            endMin: endWithBufferMin,
            expiresAtMs: lockExpiryMs,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(bRef, lockDocData);
        }
      }

      // 4. Create Appointment
      const depositRequiredPoisha = settings.depositRequired
        ? Math.round((totalPricePoisha * (settings.depositPercent || 0)) / 100)
        : 0;

      const statusHistory = [
        {
          status: initialStatus,
          at: new Date().toISOString(),
          by: customerUid || source,
          note: `Booked via ${source}`,
        },
      ];

      const cleanTrx = (paymentTrxId || '').trim().slice(0, 120);
      const cleanSenderLast4 = (paymentSenderLast4 || '').trim().replace(/[^\d]/g, '').slice(-4);
      const resolvedVerifyStatus: Appointment['paymentVerificationStatus'] =
        paymentVerificationStatus || (cleanTrx ? 'pending_manual' : 'unpaid');

      const apptPayload: Omit<Appointment, 'id'> = {
        bookingCode,
        lockId: primaryLockId,
        source,
        customerId: customerId || '',
        customerUid: customerUid || '',
        customerName: customerName.trim().slice(0, 120),
        customerPhone: cleanPhone,
        customerEmail: (customerEmail || '').trim().slice(0, 160),
        staffId: staff.id,
        staffName: staff.name.slice(0, 120),
        serviceIds: services.map((s) => s.id),
        serviceSummary,
        dateStr,
        startMin,
        endMin,
        totalDurationMins,
        totalPricePoisha,
        depositRequiredPoisha,
        ...(paymentMethod ? { paymentMethod } : {}),
        ...(cleanTrx ? { paymentTrxId: cleanTrx } : {}),
        ...(cleanSenderLast4 ? { paymentSenderLast4: cleanSenderLast4 } : {}),
        paymentVerificationStatus: resolvedVerifyStatus,
        status: initialStatus,
        notes: (notes || '').trim().slice(0, 500),
        haircutPreference: (haircutPreference || '').trim().slice(0, 200),
        statusHistory,
        isDemo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'appointments', appointmentId), apptPayload);

      // 5. Create Secret-Key Confirmation Receipt for "My Booking" lookup
      const receiptKey = `${bookingCode}_${phoneLast4}`;
      tx.set(doc(db, 'bookingReceipts', receiptKey), {
        appointmentId,
        bookingCode,
        customerFirstName: customerName.trim().split(/\s+/)[0].slice(0, 60),
        phoneLast4,
        staffId: staff.id,
        staffName: staff.name.slice(0, 120),
        serviceNames: services.map((s) => s.name),
        dateStr,
        startMin,
        endMin,
        totalPricePoisha,
        status: initialStatus,
        lockId: primaryLockId,
        isDemo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 6. Create Dual Notifications (Admin / Reception + Assigned Staff Barber)
      const serviceListLabel = services.map((s) => s.name).join(', ').slice(0, 120);
      const timeLabel = minutesToTimeLabel(startMin);
      tx.set(doc(db, 'notifications', safeId('notif')), {
        type: 'booking_new',
        title: `New ${source === 'walk_in' ? 'Walk-In' : 'Booking'}: ${bookingCode}`,
        message: `${customerName.trim()} booked ${staff.name} (${serviceListLabel}) on ${dateStr} at ${timeLabel}${cleanTrx ? ` · TrxID: ${cleanTrx}` : ''}.`.slice(0, 400),
        targetRole: 'owner',
        targetStaffId: staff.id,
        referenceId: appointmentId,
        isRead: false,
        isDemo,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', safeId('notif')), {
        type: 'booking_new',
        title: `Chair Booking (${bookingCode}): ${customerName.trim()}`,
        message: `Assigned to ${staff.name}: ${serviceListLabel} on ${dateStr} at ${timeLabel}.`.slice(0, 400),
        targetRole: 'barber',
        targetStaffId: staff.id,
        referenceId: appointmentId,
        isRead: false,
        isDemo,
        createdAt: serverTimestamp(),
      });

      return {
        appointment: { id: appointmentId, ...apptPayload },
        receiptKey,
      };
    });

    return result;
  } catch (err) {
    if (err instanceof Error && err.message.includes('just reserved')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, 'appointments');
  }
}

export async function lookupBookingReceipt(
  bookingCode: string,
  phoneLast4: string
): Promise<BookingReceipt | null> {
  const cleanCode = bookingCode.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '');
  const cleanLast4 = phoneLast4.trim().replace(/[^\d]/g, '').slice(-4);
  if (!cleanCode || cleanLast4.length !== 4) return null;
  const key = `${cleanCode}_${cleanLast4}`;
  try {
    const snap = await getDoc(doc(db, 'bookingReceipts', key));
    if (!snap.exists()) return null;
    return { ...(snap.data() as BookingReceipt), id: snap.id };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `bookingReceipts/${key}`);
  }
}

export async function cancelBookingViaReceipt(receipt: BookingReceipt): Promise<void> {
  const receiptKey = receipt.id;
  try {
    await runTransaction(db, async (tx) => {
      const apptRef = doc(db, 'appointments', receipt.appointmentId);
      const apptSnap = await tx.get(apptRef);
      if (!apptSnap.exists()) throw new Error('Appointment record not found.');
      const appt = apptSnap.data() as Appointment;
      if (appt.status === 'cancelled' || appt.status === 'completed' || appt.status === 'no_show') {
        throw new Error(`Appointment is already ${appt.status} and cannot be cancelled.`);
      }

      const maxServiceBuf = (appt.serviceSummary || []).reduce(
        (m, s) => Math.max(m, s.bufferMins || 0),
        0
      );
      const scanEndMin = Math.min(1440, appt.endMin + Math.max(maxServiceBuf, 60));
      const buckets = getBucketStarts(appt.startMin, scanEndMin);
      const lockRefs = buckets.map((b) =>
        doc(db, 'bookingLocks', `slot_${appt.staffId}_${appt.dateStr}_${b}`)
      );
      const lockSnaps = await Promise.all(lockRefs.map((r) => tx.get(r)));

      const history = [
        ...(appt.statusHistory || []),
        { status: 'cancelled' as BookingStatus, at: new Date().toISOString(), by: 'customer', note: 'Cancelled via My Booking' },
      ];

      tx.update(doc(db, 'bookingReceipts', receiptKey), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });

      tx.update(apptRef, {
        status: 'cancelled',
        statusHistory: history,
        updatedAt: serverTimestamp(),
      });

      lockSnaps.forEach((ls, idx) => {
        if (ls.exists() && ls.data()?.bookingCode === appt.bookingCode && ls.data()?.status !== 'released') {
          tx.update(lockRefs[idx], {
            status: 'released',
            updatedAt: serverTimestamp(),
          });
        }
      });

      tx.set(doc(db, 'notifications', safeId('notif')), {
        type: 'booking_cancelled',
        title: `Booking Cancelled: ${appt.bookingCode}`,
        message: `${appt.customerName} cancelled ${appt.dateStr} at ${minutesToTimeLabel(appt.startMin)} (${appt.staffName || appt.staffId}).`.slice(0, 400),
        targetRole: 'owner',
        targetStaffId: appt.staffId,
        referenceId: receipt.appointmentId,
        isRead: false,
        isDemo: Boolean(appt.isDemo),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', safeId('notif')), {
        type: 'booking_cancelled',
        title: `Chair Freed (${appt.bookingCode})`,
        message: `${appt.customerName} cancelled your ${appt.dateStr} ${minutesToTimeLabel(appt.startMin)} slot.`.slice(0, 400),
        targetRole: 'barber',
        targetStaffId: appt.staffId,
        referenceId: receipt.appointmentId,
        isRead: false,
        isDemo: Boolean(appt.isDemo),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('cannot be cancelled') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${receipt.appointmentId}`);
  }
}

export async function rescheduleBookingViaReceipt(
  receipt: BookingReceipt,
  newDateStr: string,
  newStartMin: number,
  durationMins: number,
  bufferMins: number
): Promise<void> {
  const newEndMin = newStartMin + durationMins;
  if (newStartMin < 0 || newStartMin >= 1440 || newEndMin > 1440) {
    throw new Error('Selected slot exceeds salon operating day bounds.');
  }
  const newEndWithBufferMin = Math.min(1440, newEndMin + Math.max(0, bufferMins));
  const newBuckets = getBucketStarts(newStartMin, newEndWithBufferMin);
  const newPrimaryLockId = `slot_${receipt.staffId}_${newDateStr}_${newBuckets[0]}`;
  const nowMs = Date.now();

  try {
    await runTransaction(db, async (tx) => {
      const apptRef = doc(db, 'appointments', receipt.appointmentId);
      const apptSnap = await tx.get(apptRef);
      if (!apptSnap.exists()) throw new Error('Appointment record not found.');
      const appt = apptSnap.data() as Appointment;
      if (appt.status !== 'pending' && appt.status !== 'confirmed') {
        throw new Error(`Only pending or confirmed appointments can be rescheduled.`);
      }

      // Read new buckets & old buckets (all reads before writes)
      const newLockRefs = newBuckets.map((b) =>
        doc(db, 'bookingLocks', `slot_${appt.staffId}_${newDateStr}_${b}`)
      );
      const newLockSnaps = await Promise.all(newLockRefs.map((r) => tx.get(r)));

      for (const ls of newLockSnaps) {
        if (ls.exists()) {
          const ld = ls.data() as BookingLock;
          if (
            ld.bookingCode !== appt.bookingCode &&
            (ld.status === 'confirmed' || (ld.status === 'held' && ld.expiresAtMs > nowMs))
          ) {
            throw new Error('New time slot is no longer available.');
          }
        }
      }

      const maxServiceBuf = (appt.serviceSummary || []).reduce(
        (m, s) => Math.max(m, s.bufferMins || 0),
        0
      );
      const oldScanEnd = Math.min(1440, appt.endMin + Math.max(bufferMins, maxServiceBuf, 60));
      const allOldBuckets = getBucketStarts(appt.startMin, oldScanEnd);
      const newBucketSet = new Set(newBuckets);
      // Skip any bucket doc that will be updated as part of newBuckets on the same date
      const bucketsToRelease = allOldBuckets.filter(
        (b) => newDateStr !== appt.dateStr || !newBucketSet.has(b)
      );
      const oldLockRefs = bucketsToRelease.map((b) =>
        doc(db, 'bookingLocks', `slot_${appt.staffId}_${appt.dateStr}_${b}`)
      );
      const oldLockSnaps = await Promise.all(oldLockRefs.map((r) => tx.get(r)));

      // Release non-overlapping old locks
      oldLockSnaps.forEach((ls, idx) => {
        if (ls.exists() && ls.data()?.bookingCode === appt.bookingCode && ls.data()?.status !== 'released') {
          tx.update(oldLockRefs[idx], {
            status: 'released',
            updatedAt: serverTimestamp(),
          });
        }
      });

      // Claim new locks
      const expiryMs = nowMs + 30 * 24 * 60 * 60 * 1000;
      newLockSnaps.forEach((ls, idx) => {
        if (ls.exists()) {
          tx.update(newLockRefs[idx], {
            status: 'confirmed',
            bookingCode: appt.bookingCode,
            appointmentId: receipt.appointmentId,
            startMin: newStartMin,
            endMin: newEndWithBufferMin,
            expiresAtMs: expiryMs,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(newLockRefs[idx], {
            staffId: appt.staffId,
            dateStr: newDateStr,
            startMin: newStartMin,
            endMin: newEndWithBufferMin,
            status: 'confirmed',
            bookingCode: appt.bookingCode,
            appointmentId: receipt.appointmentId,
            expiresAtMs: expiryMs,
            isDemo: appt.isDemo,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });

      const history = [
        ...(appt.statusHistory || []),
        {
          status: 'confirmed' as BookingStatus,
          at: new Date().toISOString(),
          by: 'customer',
          note: `Rescheduled to ${newDateStr} ${minutesToTimeLabel(newStartMin)}`,
        },
      ];

      tx.update(doc(db, 'bookingReceipts', receipt.id), {
        status: 'confirmed',
        dateStr: newDateStr,
        startMin: newStartMin,
        endMin: newEndMin,
        lockId: newPrimaryLockId,
        updatedAt: serverTimestamp(),
      });

      tx.update(apptRef, {
        status: 'confirmed',
        dateStr: newDateStr,
        startMin: newStartMin,
        endMin: newEndMin,
        lockId: newPrimaryLockId,
        statusHistory: history,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', safeId('notif')), {
        type: 'booking_rescheduled',
        title: `Booking Rescheduled: ${appt.bookingCode}`,
        message: `${appt.customerName} moved to ${newDateStr} at ${minutesToTimeLabel(newStartMin)} (${appt.staffName || appt.staffId}).`.slice(0, 400),
        targetRole: 'owner',
        targetStaffId: appt.staffId,
        referenceId: receipt.appointmentId,
        isRead: false,
        isDemo: Boolean(appt.isDemo),
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'notifications', safeId('notif')), {
        type: 'booking_rescheduled',
        title: `Slot Rescheduled (${appt.bookingCode})`,
        message: `${appt.customerName} moved to ${newDateStr} at ${minutesToTimeLabel(newStartMin)}.`.slice(0, 400),
        targetRole: 'barber',
        targetStaffId: appt.staffId,
        referenceId: receipt.appointmentId,
        isRead: false,
        isDemo: Boolean(appt.isDemo),
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('no longer available') || err.message.includes('rescheduled'))) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${receipt.appointmentId}`);
  }
}

// ---------------------------------------------------------------------------
// Staff & Admin Operations
// ---------------------------------------------------------------------------
export async function updateAppointmentStatus(
  appointment: Appointment,
  nextStatus: BookingStatus,
  actorUid: string,
  note?: string
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const apptRef = doc(db, 'appointments', appointment.id);
      const snap = await tx.get(apptRef);
      if (!snap.exists()) throw new Error('Appointment not found');
      const current = snap.data() as Appointment;

      const history = [
        ...(current.statusHistory || []),
        {
          status: nextStatus,
          at: new Date().toISOString(),
          by: actorUid,
          note: note || `Status changed to ${nextStatus}`,
        },
      ];

      // Read locks if releasing on cancel/no_show (scan up to +60m to cover large buffers)
      const shouldRelease = nextStatus === 'cancelled' || nextStatus === 'no_show';
      const maxServiceBuf = (current.serviceSummary || []).reduce(
        (m, s) => Math.max(m, s.bufferMins || 0),
        0
      );
      const scanEnd = Math.min(1440, current.endMin + Math.max(maxServiceBuf, 60));
      const buckets = shouldRelease
        ? getBucketStarts(current.startMin, scanEnd)
        : [];
      const lockRefs = buckets.map((b) =>
        doc(db, 'bookingLocks', `slot_${current.staffId}_${current.dateStr}_${b}`)
      );
      const lockSnaps = await Promise.all(lockRefs.map((r) => tx.get(r)));

      tx.update(apptRef, {
        status: nextStatus,
        statusHistory: history,
        updatedAt: serverTimestamp(),
      });

      if (current.customerPhone && current.customerPhone.replace(/[^\d]/g, '').length >= 4) {
        const last4 = current.customerPhone.replace(/[^\d]/g, '').slice(-4).padStart(4, '0');
        const rRef = doc(db, 'bookingReceipts', `${current.bookingCode}_${last4}`);
        const rSnap = await tx.get(rRef);
        if (rSnap.exists()) {
          tx.update(rRef, { status: nextStatus, updatedAt: serverTimestamp() });
        }
      }

      if (shouldRelease) {
        lockSnaps.forEach((ls, idx) => {
          if (ls.exists() && ls.data()?.bookingCode === current.bookingCode) {
            tx.update(lockRefs[idx], { status: 'released', updatedAt: serverTimestamp() });
          }
        });
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${appointment.id}`);
  }
}

export async function listAppointmentsRange(limitCount = 150): Promise<Appointment[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'appointments'), orderBy('dateStr', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as Appointment), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

export async function listCustomers(limitCount = 150): Promise<Customer[]> {
  try {
    const snap = await getDocs(query(collection(db, 'customers'), limit(limitCount)));
    return snap.docs.map((d) => ({ ...(d.data() as Customer), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function saveCustomer(
  customer: Partial<Customer> & { name: string; phone: string },
  actorUid: string
): Promise<string> {
  const id = customer.id || safeId('cust');
  try {
    const ref = doc(db, 'customers', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        name: customer.name.slice(0, 120),
        phone: customer.phone.slice(0, 32),
        email: (customer.email || '').slice(0, 160),
        favouriteStaffId: customer.favouriteStaffId || '',
        preferredHaircut: (customer.preferredHaircut || '').slice(0, 200),
        notes: (customer.notes || '').slice(0, 600),
        tags: (customer.tags || []).slice(0, 12),
        membershipTier: customer.membershipTier || 'none',
        membershipExpiry: customer.membershipExpiry || '',
        status: customer.status || 'active',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        name: customer.name.slice(0, 120),
        phone: customer.phone.slice(0, 32),
        email: (customer.email || '').slice(0, 160),
        totalVisits: customer.totalVisits ?? 0,
        totalSpentPoisha: customer.totalSpentPoisha ?? 0,
        lastVisitAt: customer.lastVisitAt || '',
        favouriteStaffId: customer.favouriteStaffId || '',
        preferredHaircut: (customer.preferredHaircut || '').slice(0, 200),
        notes: (customer.notes || '').slice(0, 600),
        tags: (customer.tags || ['New']).slice(0, 12),
        loyaltyPoints: customer.loyaltyPoints ?? 0,
        membershipTier: customer.membershipTier || 'none',
        membershipExpiry: customer.membershipExpiry || '',
        status: customer.status || 'active',
        isDemo: Boolean(customer.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      actorUid,
      action: snap.exists() ? 'customer_updated' : 'customer_created',
      entityType: 'customers',
      entityId: id,
      details: `Customer ${customer.name}`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
  }
}

export async function saveService(service: Partial<Service> & { name: string; categoryId: string }, uid: string): Promise<string> {
  const id = service.id || safeId('svc');
  try {
    const ref = doc(db, 'services', id);
    const snap = await getDoc(ref);
    const payload = {
      categoryId: service.categoryId,
      name: service.name.slice(0, 120),
      nameBn: (service.nameBn || '').slice(0, 120),
      description: (service.description || '').slice(0, 500),
      descriptionBn: (service.descriptionBn || '').slice(0, 500),
      photoUrl: (service.photoUrl || '').slice(0, 1200),
      pricePoisha: Math.max(0, Math.round(service.pricePoisha ?? 0)),
      promoPricePoisha: Math.max(0, Math.round(service.promoPricePoisha ?? 0)),
      durationMins: Math.max(5, Math.round(service.durationMins ?? 30)),
      bufferMins: Math.max(0, Math.round(service.bufferMins ?? 5)),
      eligibleStaffIds: (service.eligibleStaffIds || []).slice(0, 50),
      isActive: service.isActive ?? true,
      isFeatured: service.isFeatured ?? false,
      isDemo: Boolean(service.isDemo),
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    await recordAuditLog({
      actorUid: uid,
      action: snap.exists() ? 'service_updated' : 'service_created',
      entityType: 'services',
      entityId: id,
      details: `${service.name} (${payload.pricePoisha} Poisha)`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `services/${id}`);
  }
}

export async function deleteServiceItem(serviceId: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'services', serviceId));
    await recordAuditLog({
      actorUid: uid,
      action: 'service_deleted',
      entityType: 'services',
      entityId: serviceId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `services/${serviceId}`);
  }
}

export async function saveServiceCategory(cat: Partial<ServiceCategory> & { name: string; slug: string }, uid: string): Promise<string> {
  const id = cat.id || safeId('cat');
  try {
    const ref = doc(db, 'serviceCategories', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      name: cat.name.slice(0, 80),
      nameBn: (cat.nameBn || '').slice(0, 80),
      slug: cat.slug.toLowerCase().replace(/[^a-z0-9_\-]/g, '-').slice(0, 80),
      sortOrder: Math.round(cat.sortOrder ?? 1),
      isActive: cat.isActive ?? true,
      isDemo: Boolean(cat.isDemo),
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({ actorUid: uid, action: 'category_saved', entityType: 'serviceCategories', entityId: id });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `serviceCategories/${id}`);
  }
}

export async function saveStaffMember(
  profile: Partial<StaffProfile> & { name: string; title: string },
  priv: Partial<StaffPrivate>,
  uid: string
): Promise<string> {
  const id = profile.id || safeId('staff');
  try {
    const pubRef = doc(db, 'staff', id);
    const privRef = doc(db, 'staffPrivate', id);
    const [pubSnap, privSnap] = await Promise.all([getDoc(pubRef), getDoc(privRef)]);
    const batch = writeBatch(db);

    batch.set(pubRef, {
      name: profile.name.slice(0, 100),
      nameBn: (profile.nameBn || '').slice(0, 100),
      title: profile.title.slice(0, 100),
      titleBn: (profile.titleBn || '').slice(0, 100),
      role: profile.role || 'barber',
      experienceYears: Math.max(0, Math.round(profile.experienceYears ?? 1)),
      specialities: (profile.specialities || []).slice(0, 12),
      bio: (profile.bio || '').slice(0, 600),
      bioBn: (profile.bioBn || '').slice(0, 600),
      photoUrl: (profile.photoUrl || '').slice(0, 1200),
      portfolioImages: (profile.portfolioImages || []).slice(0, 12),
      eligibleServiceIds: (profile.eligibleServiceIds || []).slice(0, 50),
      workingSchedule: profile.workingSchedule || DEFAULT_SALON_SETTINGS.openingHours,
      offDays: (profile.offDays || []).slice(0, 7),
      breakTimes: (profile.breakTimes || []).slice(0, 10),
      leaveDates: (profile.leaveDates || []).slice(0, 60),
      isActive: profile.isActive ?? true,
      isBookable: profile.isBookable ?? true,
      isDemo: Boolean(profile.isDemo),
      createdBy: pubSnap.exists() ? pubSnap.data()!.createdBy || uid : uid,
      updatedBy: uid,
      createdAt: pubSnap.exists() ? pubSnap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(privRef, {
      staffId: id,
      phone: (priv.phone || '').slice(0, 32),
      email: (priv.email || '').slice(0, 160),
      employmentType: priv.employmentType || 'full_time',
      joiningDate: (priv.joiningDate || getDhakaTodayStr()).slice(0, 32),
      commissionType: priv.commissionType || 'percentage',
      commissionRate: Number(priv.commissionRate ?? 30),
      productCommissionRate: Number(priv.productCommissionRate ?? 10),
      monthlySalaryPoisha: Math.max(0, Math.round(priv.monthlySalaryPoisha ?? 0)),
      dailyWagePoisha: Math.max(0, Math.round(priv.dailyWagePoisha ?? 0)),
      linkedUid: (priv.linkedUid || '').slice(0, 128),
      isDemo: Boolean(profile.isDemo),
      createdAt: privSnap.exists() ? privSnap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    await recordAuditLog({
      actorUid: uid,
      action: pubSnap.exists() ? 'staff_updated' : 'staff_created',
      entityType: 'staff',
      entityId: id,
      details: profile.name,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `staff/${id}`);
  }
}

export async function deleteStaffMember(staffId: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff', staffId));
    await deleteDoc(doc(db, 'staffPrivate', staffId)).catch(() => {});
    await recordAuditLog({
      actorUid: uid,
      action: 'staff_deleted',
      entityType: 'staff',
      entityId: staffId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff/${staffId}`);
  }
}

export async function saveGalleryItem(
  item: Partial<GalleryItem> & { title: string; photoUrl: string },
  uid: string
): Promise<string> {
  const id = item.id || safeId('gal');
  try {
    const ref = doc(db, 'galleryItems', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      title: item.title.slice(0, 120),
      titleBn: (item.titleBn || '').slice(0, 120),
      subtitle: (item.subtitle || '').slice(0, 160),
      category: (item.category || 'Lookbook').slice(0, 80),
      photoUrl: item.photoUrl.slice(0, 1200),
      staffId: (item.staffId || '').slice(0, 128),
      sortOrder: Math.round(item.sortOrder ?? 1),
      isActive: item.isActive ?? true,
      isDemo: Boolean(item.isDemo),
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: uid,
      action: snap.exists() ? 'gallery_updated' : 'gallery_created',
      entityType: 'galleryItems',
      entityId: id,
      details: item.title,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `galleryItems/${id}`);
  }
}

export async function deleteGalleryItem(itemId: string, uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'galleryItems', itemId));
    await recordAuditLog({
      actorUid: uid,
      action: 'gallery_deleted',
      entityType: 'galleryItems',
      entityId: itemId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `galleryItems/${itemId}`);
  }
}

export async function verifyAppointmentPayment(
  apptId: string,
  status: 'verified' | 'rejected',
  actorUid: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'appointments', apptId), {
      paymentVerificationStatus: status,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: `appointment_payment_${status}`,
      entityType: 'appointments',
      entityId: apptId,
      details: `Marked payment ${status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${apptId}`);
  }
}

export async function verifyCustomerMembership(
  customerId: string,
  approve: boolean,
  tier: 'silver' | 'gold' | 'vip',
  actorUid: string
): Promise<void> {
  try {
    const expiry = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await updateDoc(doc(db, 'customers', customerId), {
      ...(approve ? { membershipTier: tier, membershipExpiry: expiry } : {}),
      membershipPaymentStatus: approve ? 'verified' : 'rejected',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid,
      action: approve ? 'membership_approved' : 'membership_rejected',
      entityType: 'customers',
      entityId: customerId,
      details: approve ? `Approved ${tier} tier` : `Rejected ${tier} request`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${customerId}`);
  }
}

export async function getMyCustomerProfile(uid: string): Promise<Customer | null> {
  try {
    const snap = await getDoc(doc(db, 'customers', `cust_${uid}`));
    if (!snap.exists()) return null;
    return { ...(snap.data() as Customer), id: snap.id };
  } catch {
    return null;
  }
}

export async function saveMyCustomerProfile(
  uid: string,
  data: {
    name: string;
    phone: string;
    email?: string;
    favouriteStaffId?: string;
    preferredHaircut?: string;
    membershipTier?: 'none' | 'silver';
  }
): Promise<Customer> {
  const id = `cust_${uid}`;
  const cleanPhone = data.phone.trim().slice(0, 32);
  if (cleanPhone.length < 6) {
    throw new Error('Please enter a valid phone number (at least 6 digits).');
  }
  try {
    const ref = doc(db, 'customers', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as Customer;
      const tierToSet =
        data.membershipTier === 'silver' && (!existing.membershipTier || existing.membershipTier === 'none')
          ? 'silver'
          : existing.membershipTier || 'none';
      await updateDoc(ref, {
        name: data.name.trim().slice(0, 120),
        phone: cleanPhone,
        email: (data.email || '').trim().slice(0, 160),
        favouriteStaffId: data.favouriteStaffId || '',
        preferredHaircut: (data.preferredHaircut || '').trim().slice(0, 200),
        membershipTier: tierToSet,
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        id,
        name: data.name.trim().slice(0, 120),
        phone: cleanPhone,
        email: (data.email || '').trim().slice(0, 160),
        favouriteStaffId: data.favouriteStaffId || '',
        preferredHaircut: (data.preferredHaircut || '').trim().slice(0, 200),
        membershipTier: tierToSet,
      };
    }

    const created: Omit<Customer, 'id'> = {
      name: data.name.trim().slice(0, 120),
      phone: cleanPhone,
      email: (data.email || '').trim().slice(0, 160),
      totalVisits: 0,
      totalSpentPoisha: 0,
      favouriteStaffId: data.favouriteStaffId || '',
      preferredHaircut: (data.preferredHaircut || '').trim().slice(0, 200),
      loyaltyPoints: 0,
      membershipTier: data.membershipTier === 'silver' ? 'silver' : 'none',
      membershipPaymentStatus: 'none',
      status: 'active',
      linkedUid: uid,
      isDemo: false,
    };
    await setDoc(ref, {
      ...created,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { ...created, id };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
  }
}

export async function requestMembershipUpgrade(
  uid: string,
  data: {
    name: string;
    phone: string;
    email?: string;
    tier: 'silver' | 'gold' | 'vip';
    trxId?: string;
  }
): Promise<Customer> {
  const id = `cust_${uid}`;
  const cleanPhone = data.phone.trim().slice(0, 32);
  if (cleanPhone.length < 6) {
    throw new Error('Please enter a valid mobile number before applying for membership.');
  }
  const cleanTrx = (data.trxId || '').trim().slice(0, 120);
  const isFreeSilver = data.tier === 'silver' && !cleanTrx;

  try {
    const ref = doc(db, 'customers', id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload: Omit<Customer, 'id'> = {
        name: data.name.trim().slice(0, 120),
        phone: cleanPhone,
        email: (data.email || '').trim().slice(0, 160),
        totalVisits: 0,
        totalSpentPoisha: 0,
        loyaltyPoints: 0,
        membershipTier: isFreeSilver ? 'silver' : 'none',
        ...(isFreeSilver ? {} : { requestedMembershipTier: data.tier }),
        ...(cleanTrx ? { membershipPaymentTrxId: cleanTrx } : {}),
        membershipPaymentStatus: isFreeSilver ? 'verified' : 'pending_manual',
        status: 'active',
        linkedUid: uid,
        isDemo: false,
      };
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ...payload, id };
    }

    const existing = snap.data() as Customer;
    if (isFreeSilver) {
      const nextTier =
        existing.membershipTier && existing.membershipTier !== 'none'
          ? existing.membershipTier
          : 'silver';
      await updateDoc(ref, {
        name: data.name.trim().slice(0, 120),
        phone: cleanPhone,
        email: (data.email || existing.email || '').trim().slice(0, 160),
        membershipTier: nextTier,
        updatedAt: serverTimestamp(),
      });
      return { ...existing, id, membershipTier: nextTier };
    }

    await updateDoc(ref, {
      name: data.name.trim().slice(0, 120),
      phone: cleanPhone,
      email: (data.email || existing.email || '').trim().slice(0, 160),
      requestedMembershipTier: data.tier,
      membershipPaymentTrxId: cleanTrx,
      membershipPaymentStatus: 'pending_manual',
      updatedAt: serverTimestamp(),
    });
    return {
      ...existing,
      id,
      requestedMembershipTier: data.tier,
      membershipPaymentTrxId: cleanTrx,
      membershipPaymentStatus: 'pending_manual',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
  }
}

export async function fetchMyAppointments(uid: string): Promise<Appointment[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'appointments'), where('customerUid', '==', uid), limit(30))
    );
    return snap.docs
      .map((d) => ({ ...(d.data() as Appointment), id: d.id }))
      .sort((a, b) => (a.dateStr === b.dateStr ? b.startMin - a.startMin : b.dateStr.localeCompare(a.dateStr)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

export async function listStaffPrivate(): Promise<StaffPrivate[]> {
  try {
    const snap = await getDocs(query(collection(db, 'staffPrivate'), limit(50)));
    return snap.docs.map((d) => ({ ...(d.data() as StaffPrivate), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staffPrivate');
  }
}

// ---------------------------------------------------------------------------
// POS Checkout, Split Payments, Inventory Deduction & Commission Transaction
// ---------------------------------------------------------------------------
export async function completePosCheckout(params: {
  saleType: 'appointment' | 'walk_in' | 'retail';
  appointmentId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  items: PosCartItem[];
  discountPoisha: number;
  payments: PaymentSplitLine[];
  notes?: string;
  cashSessionId?: string;
  cashierUid: string;
  staffPrivateMap: Record<string, StaffPrivate>;
  isDemo?: boolean;
}): Promise<PosSale> {
  const {
    saleType,
    appointmentId,
    customerId,
    customerName,
    customerPhone,
    customerEmail,
    items,
    discountPoisha,
    payments,
    notes,
    cashSessionId,
    cashierUid,
    staffPrivateMap,
    isDemo = false,
  } = params;

  if (items.length === 0) throw new Error('Cart is empty.');
  const totalPaid = payments.reduce((s, p) => s + Math.max(0, Math.round(p.amountPoisha)), 0);
  if (totalPaid <= 0) throw new Error('Record at least one payment tender.');

  const dateStr = getDhakaTodayStr();
  const saleId = safeId('sale');

  try {
    return await runTransaction(db, async (tx) => {
      // 1. Sequential Invoice Counter
      const invCounterRef = doc(db, 'counters', 'invoices');
      const invSnap = await tx.get(invCounterRef);
      const curSeq = invSnap.exists() ? Number(invSnap.data().seq || 100) : 100;
      const nextSeq = curSeq + 1;
      const invoiceNumber = `FCS-INV-${String(nextSeq).padStart(4, '0')}`;

      // 2. Read Products to verify stock & authoritative selling price
      const productItems = items.filter((i) => i.itemType === 'product');
      const productSnaps = await Promise.all(
        productItems.map((i) => tx.get(doc(db, 'products', i.refId)))
      );

      // 3. Read Open Cash Session if provided
      const sessionRef = cashSessionId ? doc(db, 'cashSessions', cashSessionId) : null;
      const sessionSnap = sessionRef ? await tx.get(sessionRef) : null;

      // 4. Read Appointment if linked (+ linked receipt)
      const apptRef = appointmentId ? doc(db, 'appointments', appointmentId) : null;
      const apptSnap = apptRef ? await tx.get(apptRef) : null;
      let receiptRefToSync: ReturnType<typeof doc> | null = null;
      let receiptExistsToSync = false;
      if (apptSnap && apptSnap.exists()) {
        const appt = apptSnap.data() as Appointment;
        if (appt.posSaleId) {
          throw new Error(`Appointment ${appt.bookingCode} is already settled in POS.`);
        }
        if (appt.status === 'cancelled') {
          throw new Error(`Appointment ${appt.bookingCode} is cancelled and cannot be billed.`);
        }
        const digits = (appt.customerPhone || '').replace(/[^\d]/g, '');
        if (digits.length >= 4) {
          const last4 = digits.slice(-4).padStart(4, '0');
          receiptRefToSync = doc(db, 'bookingReceipts', `${appt.bookingCode}_${last4}`);
          const rSnap = await tx.get(receiptRefToSync);
          receiptExistsToSync = rSnap.exists();
        }
      }

      // 5. Read Customer if linked
      const custRef = customerId ? doc(db, 'customers', customerId) : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      // Authoritative subtotal & stock check
      let subtotalPoisha = 0;
      const verifiedItems: PosCartItem[] = items.map((item) => {
        let unitPrice = Math.max(0, Math.round(item.unitPricePoisha));
        if (item.itemType === 'product') {
          const pIdx = productItems.findIndex((p) => p.refId === item.refId);
          const pSnap = productSnaps[pIdx];
          if (!pSnap || !pSnap.exists()) {
            throw new Error(`Product ${item.name} not found.`);
          }
          const prod = pSnap.data() as Product;
          if (prod.currentStock < item.quantity) {
            throw new Error(`Insufficient stock for ${prod.name} (Available: ${prod.currentStock}).`);
          }
          unitPrice = prod.sellingPricePoisha;
        }
        const lineTotalPoisha = unitPrice * item.quantity;
        subtotalPoisha += lineTotalPoisha;
        return { ...item, unitPricePoisha: unitPrice, lineTotalPoisha };
      });

      const cappedDiscount = Math.min(subtotalPoisha, Math.max(0, Math.round(discountPoisha)));
      const totalPoisha = Math.max(0, subtotalPoisha - cappedDiscount);

      // Separate cash vs non-cash tenders; calculate cash change vs net drawer inflow
      let cashTendered = 0;
      let nonCashTendered = 0;
      for (const p of payments) {
        const amt = Math.max(0, Math.round(p.amountPoisha));
        if (p.method === 'cash') cashTendered += amt;
        else nonCashTendered += amt;
      }
      if (nonCashTendered > totalPoisha) {
        throw new Error('Digital/card tenders cannot exceed the net invoice total.');
      }
      const changePoisha = Math.max(0, totalPaid - totalPoisha);
      const netSettledPoisha = Math.min(totalPaid, totalPoisha);
      const netCashInflow = Math.max(0, cashTendered - changePoisha);
      const paymentStatus: PosSale['paymentStatus'] = netSettledPoisha >= totalPoisha ? 'paid' : 'partial';

      // Build net settled payment summary (deduct cash change from cash tender line)
      let remainingCashToRecord = netCashInflow;
      const settledSummary: PaymentSplitLine[] = [];
      for (const p of payments) {
        const amt = Math.max(0, Math.round(p.amountPoisha));
        if (amt <= 0) continue;
        if (p.method === 'cash') {
          const netLine = Math.min(amt, remainingCashToRecord);
          remainingCashToRecord -= netLine;
          if (netLine > 0) settledSummary.push({ ...p, amountPoisha: netLine });
        } else {
          settledSummary.push({ ...p, amountPoisha: amt });
        }
      }
      const changeNote =
        changePoisha > 0
          ? `Cash tendered: ৳${(cashTendered / 100).toFixed(cashTendered % 100 ? 2 : 0)} · Change: ৳${(changePoisha / 100).toFixed(changePoisha % 100 ? 2 : 0)}`
          : '';
      const combinedNotes = [notes?.trim(), changeNote].filter(Boolean).join(' | ').slice(0, 500);

      // Writes start here
      tx.set(invCounterRef, { seq: nextSeq, prefix: 'FCS-INV', updatedAt: serverTimestamp() });

      const salePayload: Omit<PosSale, 'id'> = {
        invoiceNumber,
        saleType,
        appointmentId: appointmentId || '',
        customerId: customerId || '',
        customerName: (customerName || 'Walk-in Guest').slice(0, 120),
        customerPhone: (customerPhone || '').slice(0, 32),
        customerEmail: (customerEmail || '').trim().slice(0, 160),
        items: verifiedItems,
        subtotalPoisha,
        discountPoisha: cappedDiscount,
        totalPoisha,
        paidPoisha: netSettledPoisha,
        refundedPoisha: 0,
        paymentStatus,
        paymentMethodsSummary: settledSummary,
        notes: combinedNotes,
        emailReceiptStatus: 'none',
        cashSessionId: cashSessionId || '',
        cashierUid,
        dateStr,
        isDemo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      tx.set(doc(db, 'posSales', saleId), salePayload);

      // Payment records (exact net inflows matching cash drawer & digital reconciliation)
      let cashInflow = 0;
      const digitalDelta: Record<string, number> = {};
      for (const p of settledSummary) {
        const amt = Math.max(0, Math.round(p.amountPoisha));
        if (amt <= 0) continue;
        if (p.method === 'cash') cashInflow += amt;
        else digitalDelta[p.method] = (digitalDelta[p.method] || 0) + amt;

        tx.set(doc(db, 'payments', safeId('pay')), {
          saleId,
          invoiceNumber,
          method: p.method,
          amountPoisha: amt,
          direction: 'inflow',
          verificationStatus: p.method === 'cash' ? 'verified' : 'pending_manual',
          reference: (p.reference || '').slice(0, 120),
          cashSessionId: cashSessionId || '',
          recordedBy: cashierUid,
          dateStr,
          isDemo,
          createdAt: serverTimestamp(),
        });
      }

      // Inventory stock deduction + immutable StockMovement
      productItems.forEach((pItem, idx) => {
        const pSnap = productSnaps[idx];
        const prod = pSnap.data() as Product;
        const prevStock = prod.currentStock;
        const newStock = prevStock - pItem.quantity;
        tx.update(doc(db, 'products', pItem.refId), {
          currentStock: newStock,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'stockMovements', safeId('sm')), {
          productId: pItem.refId,
          productName: prod.name.slice(0, 120),
          type: 'sale',
          quantityDelta: -pItem.quantity,
          previousStock: prevStock,
          newStock,
          unitCostPoisha: prod.purchaseCostPoisha,
          referenceId: saleId,
          reason: `POS Sale ${invoiceNumber}`,
          recordedBy: cashierUid,
          isDemo,
          createdAt: serverTimestamp(),
        });
      });

      // Barber Commission records (based on net discount-adjusted line total, scaled if partial)
      const discountRatio = subtotalPoisha > 0 ? totalPoisha / subtotalPoisha : 1;
      const settledRatio = totalPoisha > 0 ? netSettledPoisha / totalPoisha : 1;
      for (const item of verifiedItems) {
        if (!item.staffId) continue;
        const sp = staffPrivateMap[item.staffId];
        if (!sp) continue;
        const netItemBase = Math.round(item.lineTotalPoisha * discountRatio * settledRatio);
        const rate = item.itemType === 'product' ? (sp.productCommissionRate ?? 10) : sp.commissionRate;
        let commPoisha = 0;
        if (item.itemType === 'service' && sp.commissionType === 'fixed') {
          commPoisha = Math.round(rate * item.quantity * settledRatio);
        } else {
          commPoisha = Math.round((netItemBase * rate) / 100);
        }
        if (commPoisha > 0) {
          tx.set(doc(db, 'commissions', safeId('comm')), {
            staffId: item.staffId,
            staffName: (item.staffName || '').slice(0, 120),
            saleId,
            invoiceNumber,
            itemName: item.name.slice(0, 120),
            itemType: item.itemType,
            baseAmountPoisha: netItemBase,
            commissionRate: rate,
            commissionPoisha: commPoisha,
            status: 'earned',
            dateStr,
            isDemo,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Update Cash Session if open
      if (sessionRef && sessionSnap && sessionSnap.exists() && sessionSnap.data()?.status === 'open') {
        const cs = sessionSnap.data() as CashSession;
        const newCashSales = cs.cashSalesPoisha + cashInflow;
        const newExpected =
          cs.openingCashPoisha +
          newCashSales +
          (cs.cashAddedPoisha || 0) -
          cs.cashRefundsPoisha -
          cs.cashExpensesPoisha -
          cs.cashRemovedPoisha;
        const updatedDigital = { ...(cs.digitalSummary || {}) };
        for (const [m, v] of Object.entries(digitalDelta)) {
          updatedDigital[m] = (updatedDigital[m] || 0) + v;
        }
        tx.update(sessionRef, {
          cashSalesPoisha: newCashSales,
          expectedClosingPoisha: newExpected,
          digitalSummary: updatedDigital,
          updatedAt: serverTimestamp(),
        });
      }

      // Mark Appointment & Receipt Completed + link invoice
      if (apptRef && apptSnap && apptSnap.exists()) {
        const appt = apptSnap.data() as Appointment;
        const history = [
          ...(appt.statusHistory || []),
          { status: 'completed' as BookingStatus, at: new Date().toISOString(), by: cashierUid, note: `Settled via ${invoiceNumber}` },
        ];
        tx.update(apptRef, {
          status: 'completed',
          posSaleId: saleId,
          statusHistory: history,
          updatedAt: serverTimestamp(),
        });
        if (receiptRefToSync && receiptExistsToSync) {
          tx.update(receiptRefToSync, {
            status: 'completed',
            updatedAt: serverTimestamp(),
          });
        }
      }

      // Update Customer stats & loyalty points using actual settled spend
      if (custRef && custSnap && custSnap.exists()) {
        const cust = custSnap.data() as Customer;
        const earnedPoints = Math.floor(netSettledPoisha / 10000) * 5;
        tx.update(custRef, {
          totalVisits: (cust.totalVisits || 0) + 1,
          totalSpentPoisha: (cust.totalSpentPoisha || 0) + netSettledPoisha,
          lastVisitAt: dateStr,
          loyaltyPoints: (cust.loyaltyPoints || 0) + earnedPoints,
          updatedAt: serverTimestamp(),
        });
      }

      return { id: saleId, ...salePayload };
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Insufficient stock') ||
        err.message.includes('already settled') ||
        err.message.includes('cancelled') ||
        err.message.includes('Digital/card'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, 'posSales');
  }
}

export async function processPosRefund(params: {
  sale: PosSale;
  refundAmountPoisha: number;
  method: PaymentMethod;
  reason: string;
  restockProducts?: boolean;
  cashSessionId?: string;
  cashierUid: string;
}): Promise<void> {
  const { sale, refundAmountPoisha, method, reason, restockProducts = false, cashSessionId, cashierUid } = params;
  const maxRefundable = sale.paidPoisha - (sale.refundedPoisha || 0);
  if (refundAmountPoisha <= 0 || refundAmountPoisha > maxRefundable) {
    throw new Error(`Refund must be between 1 and ${maxRefundable} Poisha.`);
  }
  const dateStr = getDhakaTodayStr();

  try {
    // Query linked commissions before transaction
    const commSnap = await getDocs(
      query(collection(db, 'commissions'), where('saleId', '==', sale.id), limit(40))
    );

    await runTransaction(db, async (tx) => {
      const saleRef = doc(db, 'posSales', sale.id);
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) throw new Error('Sale not found.');
      const curSale = saleSnap.data() as PosSale;
      const freshMaxRefundable = curSale.paidPoisha - (curSale.refundedPoisha || 0);
      if (refundAmountPoisha <= 0 || refundAmountPoisha > freshMaxRefundable) {
        throw new Error(`Refund exceeds remaining refundable balance (${freshMaxRefundable} Poisha).`);
      }

      const newRefunded = (curSale.refundedPoisha || 0) + refundAmountPoisha;
      const newStatus: PosSale['paymentStatus'] =
        newRefunded >= curSale.paidPoisha ? 'refunded' : 'partial';

      const sessionRef = cashSessionId ? doc(db, 'cashSessions', cashSessionId) : null;
      const sessionSnap = sessionRef ? await tx.get(sessionRef) : null;

      // Read products before writes if restocking retail items
      const productItems = restockProducts
        ? (curSale.items || []).filter((i) => i.itemType === 'product' && i.refId)
        : [];
      const productSnaps = await Promise.all(
        productItems.map((i) => tx.get(doc(db, 'products', i.refId)))
      );

      tx.update(saleRef, {
        refundedPoisha: newRefunded,
        paymentStatus: newStatus,
        notes: `${curSale.notes ? curSale.notes + ' | ' : ''}Refund: ${reason}`.slice(0, 500),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'payments', safeId('pay')), {
        saleId: sale.id,
        invoiceNumber: sale.invoiceNumber,
        method,
        amountPoisha: refundAmountPoisha,
        direction: 'refund',
        verificationStatus: 'verified',
        reference: reason.slice(0, 120),
        cashSessionId: cashSessionId || '',
        recordedBy: cashierUid,
        dateStr,
        isDemo: sale.isDemo,
        createdAt: serverTimestamp(),
      });

      if (method === 'cash' && sessionRef && sessionSnap?.exists() && sessionSnap.data()?.status === 'open') {
        const cs = sessionSnap.data() as CashSession;
        const newCashRefunds = cs.cashRefundsPoisha + refundAmountPoisha;
        const expected =
          cs.openingCashPoisha +
          cs.cashSalesPoisha +
          (cs.cashAddedPoisha || 0) -
          newCashRefunds -
          cs.cashExpensesPoisha -
          cs.cashRemovedPoisha;
        tx.update(sessionRef, {
          cashRefundsPoisha: newCashRefunds,
          expectedClosingPoisha: expected,
          updatedAt: serverTimestamp(),
        });
      }

      // Optional product restock with immutable stock movement audit entry
      if (restockProducts && productItems.length > 0) {
        productItems.forEach((pItem, idx) => {
          const pSnap = productSnaps[idx];
          if (!pSnap || !pSnap.exists()) return;
          const prod = pSnap.data() as Product;
          const prevStock = prod.currentStock;
          const nextStock = prevStock + pItem.quantity;
          tx.update(doc(db, 'products', pItem.refId), {
            currentStock: nextStock,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'stockMovements', safeId('sm')), {
            productId: pItem.refId,
            productName: prod.name.slice(0, 120),
            type: 'refund_return',
            quantityDelta: pItem.quantity,
            previousStock: prevStock,
            newStock: nextStock,
            unitCostPoisha: prod.purchaseCostPoisha,
            referenceId: sale.id,
            reason: `Refund Return ${sale.invoiceNumber}: ${reason}`.slice(0, 240),
            recordedBy: cashierUid,
            isDemo: sale.isDemo,
            createdAt: serverTimestamp(),
          });
        });
      }

      // Record proportional commission reversals capped to remaining unreversed commission
      const ratio = curSale.paidPoisha > 0 ? refundAmountPoisha / curSale.paidPoisha : 1;
      const alreadyReversedTotal = commSnap.docs
        .map((d) => d.data() as Commission)
        .filter((c) => c.status === 'reversed')
        .reduce((s, c) => s + Math.abs(c.commissionPoisha), 0);
      const earnedTotal = commSnap.docs
        .map((d) => d.data() as Commission)
        .filter((c) => c.status !== 'reversed' && c.commissionPoisha > 0)
        .reduce((s, c) => s + c.commissionPoisha, 0);
      let remainingReversible = Math.max(0, earnedTotal - alreadyReversedTotal);

      for (const cd of commSnap.docs) {
        const c = cd.data() as Commission;
        if (c.status === 'reversed' || c.commissionPoisha <= 0 || remainingReversible <= 0) continue;
        const desiredReversal = Math.min(remainingReversible, Math.round(c.commissionPoisha * ratio));
        remainingReversible -= desiredReversal;
        const reversalAmt = -desiredReversal;
        if (reversalAmt < 0) {
          tx.set(doc(db, 'commissions', safeId('comm')), {
            staffId: c.staffId,
            staffName: c.staffName || '',
            saleId: sale.id,
            invoiceNumber: sale.invoiceNumber,
            itemName: `${c.itemName || 'Item'} (Refund Reversal)`,
            itemType: c.itemType,
            baseAmountPoisha: c.baseAmountPoisha,
            commissionRate: c.commissionRate || 0,
            commissionPoisha: reversalAmt,
            status: 'reversed',
            dateStr,
            isDemo: sale.isDemo,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });

    await recordAuditLog({
      actorUid: cashierUid,
      action: 'pos_refund',
      entityType: 'posSales',
      entityId: sale.id,
      details: `Refunded ${refundAmountPoisha} Poisha via ${method}: ${reason}`,
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('Refund')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `posSales/${sale.id}`);
  }
}

export async function listPosSales(limitCount = 100): Promise<PosSale[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'posSales'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as PosSale), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'posSales');
  }
}

export async function listPayments(limitCount = 150): Promise<Payment[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as Payment), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payments');
  }
}

// ---------------------------------------------------------------------------
// Inventory, Products, Suppliers & Expenses
// ---------------------------------------------------------------------------
export async function listProducts(): Promise<Product[]> {
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(150)));
    return snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'products');
  }
}

export async function saveProduct(prod: Partial<Product> & { name: string; sku: string }, uid: string): Promise<string> {
  const id = prod.id || safeId('prod');
  try {
    const ref = doc(db, 'products', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      name: prod.name.slice(0, 120),
      sku: prod.sku.slice(0, 64),
      category: (prod.category || 'General').slice(0, 80),
      photoUrl: (prod.photoUrl || '').slice(0, 500),
      purchaseCostPoisha: Math.max(0, Math.round(prod.purchaseCostPoisha ?? 0)),
      sellingPricePoisha: Math.max(0, Math.round(prod.sellingPricePoisha ?? 0)),
      currentStock: Math.max(0, Math.round(prod.currentStock ?? 0)),
      minStock: Math.max(0, Math.round(prod.minStock ?? 5)),
      supplierId: prod.supplierId || '',
      status: prod.status || 'active',
      isDemo: Boolean(prod.isDemo),
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({ actorUid: uid, action: 'product_saved', entityType: 'products', entityId: id, details: prod.name });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
  }
}

export async function adjustProductStock(params: {
  productId: string;
  type: StockMovement['type'];
  quantityDelta: number;
  reason: string;
  unitCostPoisha?: number;
  recordedBy: string;
}): Promise<void> {
  const { productId, type, quantityDelta, reason, unitCostPoisha, recordedBy } = params;
  if (quantityDelta === 0) throw new Error('Quantity delta cannot be zero.');
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'products', productId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Product not found.');
      const prod = snap.data() as Product;
      const newStock = prod.currentStock + quantityDelta;
      if (newStock < 0) throw new Error('Resulting stock cannot be negative.');

      tx.update(ref, {
        currentStock: newStock,
        ...(unitCostPoisha !== undefined ? { purchaseCostPoisha: Math.max(0, Math.round(unitCostPoisha)) } : {}),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'stockMovements', safeId('sm')), {
        productId,
        productName: prod.name.slice(0, 120),
        type,
        quantityDelta,
        previousStock: prod.currentStock,
        newStock,
        unitCostPoisha: unitCostPoisha ?? prod.purchaseCostPoisha,
        reason: reason.slice(0, 240),
        recordedBy,
        isDemo: prod.isDemo,
        createdAt: serverTimestamp(),
      });

      if (newStock <= prod.minStock) {
        tx.set(doc(db, 'notifications', safeId('notif')), {
          type: 'low_stock',
          title: `Low Stock: ${prod.name}`,
          message: `${prod.name} stock is now ${newStock} (min threshold ${prod.minStock}).`,
          targetRole: 'all_staff',
          referenceId: productId,
          isRead: false,
          isDemo: prod.isDemo,
          createdAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('negative')) throw err;
    handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function listStockMovements(limitCount = 120): Promise<StockMovement[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'stockMovements'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as StockMovement), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stockMovements');
  }
}

export async function listSuppliers(): Promise<Supplier[]> {
  try {
    const snap = await getDocs(query(collection(db, 'suppliers'), limit(100)));
    return snap.docs.map((d) => ({ ...(d.data() as Supplier), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'suppliers');
  }
}

export async function saveSupplier(sup: Partial<Supplier> & { name: string; phone: string }, uid: string): Promise<string> {
  const id = sup.id || safeId('sup');
  try {
    const ref = doc(db, 'suppliers', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      name: sup.name.slice(0, 120),
      contactPerson: (sup.contactPerson || '').slice(0, 120),
      phone: sup.phone.slice(0, 32),
      email: (sup.email || '').slice(0, 160),
      address: (sup.address || '').slice(0, 300),
      notes: (sup.notes || '').slice(0, 400),
      status: sup.status || 'active',
      isDemo: Boolean(sup.isDemo),
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({ actorUid: uid, action: 'supplier_saved', entityType: 'suppliers', entityId: id });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `suppliers/${id}`);
  }
}

export async function listExpenses(limitCount = 120): Promise<Expense[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'expenses'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as Expense), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'expenses');
  }
}

export async function createExpense(
  exp: Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>,
  cashSessionId?: string
): Promise<string> {
  const id = safeId('exp');
  try {
    await runTransaction(db, async (tx) => {
      const sessionRef = cashSessionId ? doc(db, 'cashSessions', cashSessionId) : null;
      const sessionSnap = sessionRef ? await tx.get(sessionRef) : null;

      tx.set(doc(db, 'expenses', id), {
        category: exp.category,
        amountPoisha: Math.max(1, Math.round(exp.amountPoisha)),
        description: exp.description.slice(0, 300),
        vendor: (exp.vendor || '').slice(0, 120),
        paymentMethod: exp.paymentMethod,
        dateStr: exp.dateStr,
        receiptUrl: (exp.receiptUrl || '').slice(0, 500),
        cashSessionId: cashSessionId || '',
        recordedBy: exp.recordedBy,
        isDemo: exp.isDemo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (
        exp.paymentMethod === 'cash' &&
        sessionRef &&
        sessionSnap?.exists() &&
        sessionSnap.data()?.status === 'open'
      ) {
        const cs = sessionSnap.data() as CashSession;
        const newCashExp = cs.cashExpensesPoisha + Math.round(exp.amountPoisha);
        const expected =
          cs.openingCashPoisha +
          cs.cashSalesPoisha +
          (cs.cashAddedPoisha || 0) -
          cs.cashRefundsPoisha -
          newCashExp -
          cs.cashRemovedPoisha;
        tx.update(sessionRef, {
          cashExpensesPoisha: newCashExp,
          expectedClosingPoisha: expected,
          updatedAt: serverTimestamp(),
        });
      }
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'expenses');
  }
}

// ---------------------------------------------------------------------------
// Cash Sessions, Commissions, Attendance, Salary, Notifications & Audit Logs
// ---------------------------------------------------------------------------
export async function listCashSessions(limitCount = 40): Promise<CashSession[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'cashSessions'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as CashSession), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cashSessions');
  }
}

export async function openCashSession(openingCashPoisha: number, uid: string, isDemo = false): Promise<string> {
  const id = safeId('cash');
  try {
    const openAmt = Math.max(0, Math.round(openingCashPoisha));
    await setDoc(doc(db, 'cashSessions', id), {
      dateStr: getDhakaTodayStr(),
      openedBy: uid,
      status: 'open',
      openingCashPoisha: openAmt,
      cashSalesPoisha: 0,
      cashRefundsPoisha: 0,
      cashExpensesPoisha: 0,
      cashAddedPoisha: 0,
      cashRemovedPoisha: 0,
      expectedClosingPoisha: openAmt,
      digitalSummary: {},
      isDemo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({ actorUid: uid, action: 'cash_session_opened', entityType: 'cashSessions', entityId: id });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cashSessions/${id}`);
  }
}

export async function updateCashDrawerAdjustment(
  sessionId: string,
  type: 'add' | 'remove',
  amountPoisha: number,
  reason: string,
  uid: string
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'cashSessions', sessionId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Cash session not found');
      const cs = snap.data() as CashSession;
      if (cs.status !== 'open') throw new Error('Cannot alter a closed cash session.');
      const amt = Math.max(1, Math.round(amountPoisha));
      const newAdded = type === 'add' ? (cs.cashAddedPoisha || 0) + amt : (cs.cashAddedPoisha || 0);
      const newRemoved = type === 'remove' ? cs.cashRemovedPoisha + amt : cs.cashRemovedPoisha;
      const expected =
        cs.openingCashPoisha +
        cs.cashSalesPoisha +
        newAdded -
        cs.cashRefundsPoisha -
        cs.cashExpensesPoisha -
        newRemoved;
      tx.update(ref, {
        cashAddedPoisha: newAdded,
        cashRemovedPoisha: newRemoved,
        expectedClosingPoisha: expected,
        adjustmentReason: reason.slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    });
    await recordAuditLog({
      actorUid: uid,
      action: `cash_drawer_${type}`,
      entityType: 'cashSessions',
      entityId: sessionId,
      details: `${amountPoisha} Poisha: ${reason}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cashSessions/${sessionId}`);
  }
}

export async function closeCashSession(
  sessionId: string,
  actualCountedPoisha: number,
  uid: string,
  note?: string
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'cashSessions', sessionId);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Cash session not found.');
      const cs = snap.data() as CashSession;
      if (cs.status === 'closed') throw new Error('Cash session is already closed.');

      const expected =
        cs.openingCashPoisha +
        cs.cashSalesPoisha +
        (cs.cashAddedPoisha || 0) -
        cs.cashRefundsPoisha -
        cs.cashExpensesPoisha -
        cs.cashRemovedPoisha;
      const actual = Math.max(0, Math.round(actualCountedPoisha));
      const variance = actual - expected;

      tx.update(ref, {
        status: 'closed',
        closedBy: uid,
        expectedClosingPoisha: expected,
        actualCountedPoisha: actual,
        variancePoisha: variance,
        adjustmentReason: (note || cs.adjustmentReason || '').slice(0, 400),
        updatedAt: serverTimestamp(),
      });
    });
    await recordAuditLog({
      actorUid: uid,
      action: 'cash_session_closed',
      entityType: 'cashSessions',
      entityId: sessionId,
      details: `Counted ${actualCountedPoisha} Poisha`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cashSessions/${sessionId}`);
  }
}

export async function listCommissions(limitCount = 150, staffIdFilter?: string): Promise<Commission[]> {
  try {
    const q = staffIdFilter
      ? query(collection(db, 'commissions'), where('staffId', '==', staffIdFilter), limit(limitCount))
      : query(collection(db, 'commissions'), orderBy('createdAt', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as Commission), id: d.id }))
      .sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'commissions');
  }
}

export async function markCommissionPaid(commissionId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'commissions', commissionId), {
      status: 'paid',
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({ actorUid: uid, action: 'commission_paid', entityType: 'commissions', entityId: commissionId });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `commissions/${commissionId}`);
  }
}

export async function listAttendance(limitCount = 150, staffIdFilter?: string): Promise<Attendance[]> {
  try {
    const q = staffIdFilter
      ? query(collection(db, 'attendance'), where('staffId', '==', staffIdFilter), limit(limitCount))
      : query(collection(db, 'attendance'), orderBy('dateStr', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as Attendance), id: d.id }))
      .sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attendance');
  }
}

export async function saveAttendance(att: Omit<Attendance, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<string> {
  const id = att.id || `${att.staffId}_${att.dateStr}`;
  try {
    const ref = doc(db, 'attendance', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      staffId: att.staffId,
      staffName: (att.staffName || '').slice(0, 120),
      dateStr: att.dateStr,
      status: att.status,
      checkInTime: (att.checkInTime || '').slice(0, 32),
      checkOutTime: (att.checkOutTime || '').slice(0, 32),
      notes: (att.notes || '').slice(0, 300),
      recordedBy: att.recordedBy,
      isDemo: att.isDemo,
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: att.recordedBy,
      action: 'attendance_recorded',
      entityType: 'attendance',
      entityId: id,
      details: `${att.staffName || att.staffId} -> ${att.status} (${att.dateStr})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `attendance/${id}`);
  }
}

export async function listSalaryRecords(limitCount = 100, staffIdFilter?: string): Promise<SalaryRecord[]> {
  try {
    const q = staffIdFilter
      ? query(collection(db, 'salaryRecords'), where('staffId', '==', staffIdFilter), limit(limitCount))
      : query(collection(db, 'salaryRecords'), orderBy('createdAt', 'desc'), limit(limitCount));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as SalaryRecord), id: d.id }))
      .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'salaryRecords');
  }
}

export async function saveSalaryRecord(rec: Omit<SalaryRecord, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Promise<string> {
  const id = rec.id || `${rec.staffId}_${rec.periodMonth}`;
  try {
    const ref = doc(db, 'salaryRecords', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      staffId: rec.staffId,
      staffName: (rec.staffName || '').slice(0, 120),
      periodMonth: rec.periodMonth,
      baseSalaryPoisha: Math.max(0, Math.round(rec.baseSalaryPoisha)),
      commissionPoisha: Math.round(rec.commissionPoisha),
      advanceDeductedPoisha: Math.max(0, Math.round(rec.advanceDeductedPoisha || 0)),
      attendanceDeductionPoisha: Math.max(0, Math.round(rec.attendanceDeductionPoisha || 0)),
      netPayablePoisha: Math.round(rec.netPayablePoisha),
      status: rec.status,
      paidAt: rec.paidAt || '',
      notes: (rec.notes || '').slice(0, 300),
      recordedBy: rec.recordedBy,
      isDemo: rec.isDemo,
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: rec.recordedBy,
      action: 'salary_saved',
      entityType: 'salaryRecords',
      entityId: id,
      details: `${rec.staffName} ${rec.periodMonth} (${rec.status})`,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `salaryRecords/${id}`);
  }
}

export async function saveLoyaltyProgram(prog: Partial<LoyaltyProgram> & { name: string }, uid: string): Promise<string> {
  const id = prog.id || safeId('loy');
  try {
    const ref = doc(db, 'loyaltyPrograms', id);
    const snap = await getDoc(ref);
    await setDoc(ref, {
      name: prog.name.slice(0, 120),
      nameBn: (prog.nameBn || '').slice(0, 120),
      tier: prog.tier || 'silver',
      discountPercent: Math.min(100, Math.max(0, Math.round(prog.discountPercent ?? 0))),
      pointsPer100Bdt: Math.max(0, Math.round(prog.pointsPer100Bdt ?? 5)),
      validityDays: Math.max(1, Math.round(prog.validityDays ?? 365)),
      pricePoisha: Math.max(0, Math.round(prog.pricePoisha ?? 0)),
      isActive: prog.isActive ?? true,
      isDemo: Boolean(prog.isDemo),
      createdAt: snap.exists() ? snap.data()!.createdAt : serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({ actorUid: uid, action: 'loyalty_saved', entityType: 'loyaltyPrograms', entityId: id });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `loyaltyPrograms/${id}`);
  }
}

export async function updatePosSaleEmailStatus(
  saleId: string,
  status: NonNullable<PosSale['emailReceiptStatus']>,
  customerEmail?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'posSales', saleId), {
      emailReceiptStatus: status,
      ...(status === 'sent' ? { emailReceiptSentAt: new Date().toISOString().slice(0, 64) } : {}),
      ...(customerEmail ? { customerEmail: customerEmail.trim().slice(0, 160) } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `posSales/${saleId}`);
  }
}

export function filterNotificationsForUser(
  items: NotificationItem[],
  user: UserAccount | null
): NotificationItem[] {
  if (!user || !user.isActive || user.role === 'customer') return [];
  if (user.role === 'barber') {
    return items.filter(
      (n) =>
        (n.targetRole === 'barber' && Boolean(user.staffId) && n.targetStaffId === user.staffId) ||
        (n.targetRole === 'all_staff' && (!n.targetStaffId || n.targetStaffId === user.staffId))
    );
  }
  return items.filter((n) => n.targetRole !== 'barber');
}

export async function listNotifications(limitCount = 60): Promise<NotificationItem[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export function subscribeNotifications(
  user: UserAccount,
  onData: (items: NotificationItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const raw = snap.docs.map((d) => ({ ...(d.data() as NotificationItem), id: d.id }));
      onData(filterNotificationsForUser(raw, user));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeAppointmentsRange(
  limitCount: number,
  onData: (items: Appointment[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'appointments'), orderBy('dateStr', 'desc'), limit(limitCount));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as Appointment), id: d.id })));
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const batch = writeBatch(db);
    ids.slice(0, 40).forEach((id) => {
      batch.update(doc(db, 'notifications', id), { isRead: true });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications/batch');
  }
}

export async function listAuditLogs(limitCount = 80): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(limitCount))
    );
    return snap.docs.map((d) => ({ ...(d.data() as AuditLog), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function recordAuditLog(entry: {
  actorUid: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: string;
}): Promise<void> {
  try {
    await setDoc(doc(db, 'auditLogs', safeId('log')), {
      actorUid: entry.actorUid.slice(0, 128),
      actorEmail: (entry.actorEmail || '').slice(0, 160),
      action: entry.action.slice(0, 80),
      entityType: entry.entityType.slice(0, 64),
      entityId: entry.entityId.slice(0, 128),
      details: (entry.details || '').slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Audit logging must not crash secondary flows if unauthenticated
  }
}
