export type Language = 'en' | 'bn';

export type UserRole = 'owner' | 'manager' | 'cashier' | 'barber' | 'customer';

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'waiting'
  | 'in_service'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export type PaymentMethod =
  | 'cash'
  | 'bkash'
  | 'nagad'
  | 'bank_transfer'
  | 'card_terminal'
  | 'other';

export type ExpenseCategory =
  | 'rent'
  | 'electricity'
  | 'water'
  | 'salary'
  | 'product_purchase'
  | 'equipment'
  | 'maintenance'
  | 'marketing'
  | 'other';

export interface DaySchedule {
  isOpen: boolean;
  openMin: number;  // minutes from midnight, e.g. 600 = 10:00 AM
  closeMin: number; // minutes from midnight, e.g. 1320 = 10:00 PM
}

export type DayOfWeekKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface SalonSettings {
  id?: string;
  salonName: string;
  salonNameBn?: string;
  tagline?: string;
  logoUrl?: string;
  address: string;
  addressBn?: string;
  phone: string;
  whatsappNumber?: string;
  email?: string;
  defaultLanguage: Language;
  currency: 'BDT';
  timezone: 'Asia/Dhaka';
  slotIntervalMins: number;
  defaultBufferMins: number;
  bookingLeadTimeMins: number;
  advanceBookingDays: number;
  cancellationWindowMins: number;
  rescheduleWindowMins: number;
  depositRequired: boolean;
  depositPercent: number;
  loyaltyEnabled: boolean;
  openingHours: Record<DayOfWeekKey, DaySchedule>;
  weeklyOffDays: DayOfWeekKey[];
  holidays: string[]; // YYYY-MM-DD
  cancellationPolicy?: string;
  cancellationPolicyBn?: string;
  receiptFooter?: string;
  developerCredit?: string;
  banglaQrUrl?: string;
  bkashNumber?: string;
  nagadNumber?: string;
  bankTransferInfo?: string;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  staffId?: string;
  phone?: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BreakRange {
  startMin: number;
  endMin: number;
  label?: string;
}

export interface StaffProfile {
  id: string;
  name: string;
  nameBn?: string;
  title: string;
  titleBn?: string;
  role: 'owner' | 'manager' | 'cashier' | 'barber';
  experienceYears?: number;
  specialities?: string[];
  bio?: string;
  bioBn?: string;
  photoUrl?: string;
  portfolioImages?: string[];
  eligibleServiceIds?: string[];
  workingSchedule?: Record<DayOfWeekKey, DaySchedule>;
  offDays?: DayOfWeekKey[];
  breakTimes?: BreakRange[];
  leaveDates?: string[]; // YYYY-MM-DD
  isActive: boolean;
  isBookable: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffPrivate {
  id?: string;
  staffId: string;
  phone?: string;
  email?: string;
  employmentType: 'full_time' | 'part_time' | 'commission_only';
  joiningDate?: string;
  commissionType: 'percentage' | 'fixed' | 'hybrid';
  commissionRate: number; // percentage e.g. 30, or fixed Poisha if fixed
  productCommissionRate?: number;
  monthlySalaryPoisha: number;
  dailyWagePoisha?: number;
  linkedUid?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceCategory {
  id: string;
  name: string;
  nameBn?: string;
  slug: string;
  sortOrder: number;
  isActive: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Service {
  id: string;
  categoryId: string;
  name: string;
  nameBn?: string;
  description?: string;
  descriptionBn?: string;
  photoUrl?: string;
  pricePoisha: number;
  promoPricePoisha?: number;
  durationMins: number;
  bufferMins: number;
  eligibleStaffIds?: string[];
  isActive: boolean;
  isFeatured?: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  totalVisits: number;
  totalSpentPoisha?: number;
  lastVisitAt?: string;
  favouriteStaffId?: string;
  preferredHaircut?: string;
  notes?: string;
  tags?: string[];
  loyaltyPoints: number;
  membershipTier?: 'none' | 'silver' | 'gold' | 'vip';
  membershipExpiry?: string;
  requestedMembershipTier?: 'silver' | 'gold' | 'vip';
  membershipPaymentTrxId?: string;
  membershipPaymentStatus?: 'none' | 'pending_manual' | 'verified' | 'rejected';
  status: 'active' | 'inactive' | 'blocked';
  linkedUid?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceSummaryItem {
  serviceId: string;
  name: string;
  nameBn?: string;
  durationMins: number;
  bufferMins: number;
  pricePoisha: number;
}

export interface StatusHistoryEntry {
  status: BookingStatus;
  at: string;
  by: string;
  note?: string;
}

export interface Appointment {
  id: string;
  bookingCode: string;
  lockId?: string;
  source: 'online' | 'walk_in' | 'admin';
  customerId?: string;
  customerUid?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  staffId: string;
  staffName?: string;
  serviceIds: string[];
  serviceSummary?: ServiceSummaryItem[];
  dateStr: string;
  startMin: number;
  endMin: number;
  totalDurationMins: number;
  totalPricePoisha: number;
  depositRequiredPoisha?: number;
  paymentMethod?: PaymentMethod;
  paymentTrxId?: string;
  paymentSenderLast4?: string;
  paymentVerificationStatus?: 'unpaid' | 'pending_manual' | 'verified' | 'rejected';
  status: BookingStatus;
  queueOrder?: number;
  notes?: string;
  haircutPreference?: string;
  statusHistory?: StatusHistoryEntry[];
  posSaleId?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  title: string;
  titleBn?: string;
  subtitle?: string;
  category?: string;
  photoUrl: string;
  staffId?: string;
  sortOrder: number;
  isActive: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookingLock {
  id: string;
  staffId: string;
  dateStr: string;
  startMin: number;
  endMin: number;
  status: 'held' | 'confirmed' | 'released';
  bookingCode?: string;
  appointmentId?: string;
  expiresAtMs: number;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookingReceipt {
  id: string;
  appointmentId: string;
  bookingCode: string;
  customerFirstName?: string;
  phoneLast4?: string;
  staffId: string;
  staffName?: string;
  serviceNames?: string[];
  dateStr: string;
  startMin: number;
  endMin: number;
  totalPricePoisha: number;
  status: BookingStatus;
  lockId?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PosCartItem {
  itemType: 'service' | 'product';
  refId: string;
  name: string;
  sku?: string;
  staffId?: string;
  staffName?: string;
  quantity: number;
  unitPricePoisha: number;
  lineTotalPoisha: number;
}

export interface PaymentSplitLine {
  method: PaymentMethod;
  amountPoisha: number;
  reference?: string;
}

export interface PosSale {
  id: string;
  invoiceNumber: string;
  saleType: 'appointment' | 'walk_in' | 'retail';
  appointmentId?: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  items: PosCartItem[];
  subtotalPoisha: number;
  discountPoisha: number;
  totalPoisha: number;
  paidPoisha: number;
  refundedPoisha?: number;
  paymentStatus: 'paid' | 'partial' | 'refunded' | 'void';
  paymentMethodsSummary?: PaymentSplitLine[];
  notes?: string;
  emailReceiptStatus?: 'none' | 'sent' | 'failed' | 'not_configured';
  emailReceiptSentAt?: string;
  cashSessionId?: string;
  cashierUid: string;
  dateStr: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  saleId: string;
  invoiceNumber?: string;
  method: PaymentMethod;
  amountPoisha: number;
  direction: 'inflow' | 'refund';
  verificationStatus: 'verified' | 'pending_manual' | 'reversed';
  reference?: string;
  cashSessionId?: string;
  recordedBy: string;
  dateStr: string;
  isDemo: boolean;
  createdAt?: unknown;
}

export interface Expense {
  id: string;
  category: ExpenseCategory;
  amountPoisha: number;
  description: string;
  vendor?: string;
  paymentMethod: PaymentMethod;
  dateStr: string;
  receiptUrl?: string;
  cashSessionId?: string;
  recordedBy: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  category: string;
  photoUrl?: string;
  purchaseCostPoisha: number;
  sellingPricePoisha: number;
  currentStock: number;
  minStock: number;
  supplierId?: string;
  status: 'active' | 'inactive';
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  productId: string;
  productName?: string;
  type: 'purchase' | 'sale' | 'adjustment' | 'consumption' | 'refund_return';
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  unitCostPoisha?: number;
  referenceId?: string;
  reason?: string;
  recordedBy: string;
  isDemo: boolean;
  createdAt?: unknown;
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
  status: 'active' | 'inactive';
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Attendance {
  id: string;
  staffId: string;
  staffName?: string;
  dateStr: string;
  status: 'present' | 'late' | 'half_day' | 'leave' | 'absent';
  checkInTime?: string;
  checkOutTime?: string;
  notes?: string;
  recordedBy: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CashSession {
  id: string;
  dateStr: string;
  openedBy: string;
  closedBy?: string;
  status: 'open' | 'closed';
  openingCashPoisha: number;
  cashSalesPoisha: number;
  cashRefundsPoisha: number;
  cashExpensesPoisha: number;
  cashAddedPoisha?: number;
  cashRemovedPoisha: number;
  expectedClosingPoisha: number;
  actualCountedPoisha?: number;
  variancePoisha?: number;
  digitalSummary?: Record<string, number>;
  adjustmentReason?: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Commission {
  id: string;
  staffId: string;
  staffName?: string;
  saleId: string;
  invoiceNumber?: string;
  itemName?: string;
  itemType: 'service' | 'product';
  baseAmountPoisha: number;
  commissionRate?: number;
  commissionPoisha: number;
  status: 'earned' | 'reversed' | 'paid';
  dateStr: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SalaryRecord {
  id: string;
  staffId: string;
  staffName?: string;
  periodMonth: string; // YYYY-MM
  baseSalaryPoisha: number;
  commissionPoisha: number;
  advanceDeductedPoisha?: number;
  attendanceDeductionPoisha?: number;
  netPayablePoisha: number;
  status: 'draft' | 'approved' | 'paid';
  paidAt?: string;
  notes?: string;
  recordedBy: string;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoyaltyProgram {
  id: string;
  name: string;
  nameBn?: string;
  tier: 'silver' | 'gold' | 'vip' | 'package';
  discountPercent: number;
  pointsPer100Bdt: number;
  validityDays?: number;
  pricePoisha?: number;
  isActive: boolean;
  isDemo: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  type:
    | 'booking_new'
    | 'booking_confirmed'
    | 'booking_cancelled'
    | 'booking_rescheduled'
    | 'reminder'
    | 'low_stock'
    | 'system';
  title: string;
  message: string;
  targetRole: 'all_staff' | 'owner' | 'manager' | 'cashier' | 'barber';
  targetStaffId?: string;
  referenceId?: string;
  isRead: boolean;
  isDemo: boolean;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: string;
  createdAt?: unknown;
}
