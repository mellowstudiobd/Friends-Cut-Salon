import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  DaySchedule,
  GalleryItem,
  LoyaltyProgram,
  Product,
  SalonSettings,
  Service,
  ServiceCategory,
  StaffPrivate,
  StaffProfile,
  Supplier,
} from '../types/salon';
import { getDhakaTodayStr } from '../utils/formatters';
import { SALON_IMAGES } from '../utils/salonImages';

export const DEFAULT_WEEK_SCHEDULE: Record<
  'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat',
  DaySchedule
> = {
  sun: { isOpen: true, openMin: 600, closeMin: 1320 }, // 10:00 AM - 10:00 PM
  mon: { isOpen: true, openMin: 600, closeMin: 1320 },
  tue: { isOpen: true, openMin: 600, closeMin: 1320 },
  wed: { isOpen: true, openMin: 600, closeMin: 1320 },
  thu: { isOpen: true, openMin: 600, closeMin: 1350 }, // 10:00 AM - 10:30 PM
  fri: { isOpen: true, openMin: 840, closeMin: 1350 }, // 2:00 PM - 10:30 PM (after Jummah)
  sat: { isOpen: true, openMin: 600, closeMin: 1350 },
};

export const DEFAULT_SALON_SETTINGS: SalonSettings = {
  id: 'default',
  salonName: 'Friends Cut Salon & Gents Parlour',
  salonNameBn: 'ফ্রেন্ডস কাট স্যালন অ্যান্ড জেন্টস পার্লার',
  tagline: 'Make Time For You · Aftabnagar, Dhaka',
  logoUrl: '/assets/aistudio/images__9__ba0201ee.jfif',
  address: 'Block-F, Toiwoba Tower, House-04, Road Av-09, Sector-01, Aftabnagar, Dhaka 1212',
  addressBn: 'ব্লক-এফ, তইয়বা টাওয়ার, হাউস-০৪, রোড এভিনিউ-০৯, সেক্টর-০১, আফতাবনগর, ঢাকা ১২১২',
  phone: '+880 1626-514525',
  whatsappNumber: '8801626514525',
  email: 'mellowglowbd@gmail.com',
  defaultLanguage: 'en',
  currency: 'BDT',
  timezone: 'Asia/Dhaka',
  slotIntervalMins: 30,
  defaultBufferMins: 5,
  bookingLeadTimeMins: 30,
  advanceBookingDays: 14,
  cancellationWindowMins: 120,
  rescheduleWindowMins: 120,
  depositRequired: false,
  depositPercent: 0,
  loyaltyEnabled: true,
  openingHours: DEFAULT_WEEK_SCHEDULE,
  weeklyOffDays: [],
  holidays: [],
  cancellationPolicy:
    'Free cancellation or rescheduling up to 2 hours before your reserved chair time. Please arrive 5 minutes early.',
  cancellationPolicyBn:
    'নির্ধারিত সময়ের ২ ঘণ্টা আগে পর্যন্ত বিনামূল্যে বুকিং বাতিল বা পরিবর্তন করা যাবে। অনুগ্রহ করে ৫ মিনিট আগে উপস্থিত হন।',
  receiptFooter: 'Thank you for visiting Friends Cut Salon & Gents Parlour. See you again soon.',
  developerCredit: 'Designed & Developed by Mellow Studio',
  banglaQrUrl: '',
  bkashNumber: '+880 1626-514525',
  nagadNumber: '+880 1626-514525',
  bankTransferInfo: 'Desk Bank Transfer / Card Available at Aftabnagar Reception',
};

export const DEMO_CATEGORIES: ServiceCategory[] = [
  { id: 'cat_haircut', name: 'Haircut', nameBn: 'হেয়ারকাট', slug: 'haircut', sortOrder: 1, isActive: true, isDemo: true },
  { id: 'cat_fade', name: 'Fade & Styling', nameBn: 'ফেড ও স্টাইলিং', slug: 'fade-styling', sortOrder: 2, isActive: true, isDemo: true },
  { id: 'cat_beard', name: 'Beard Grooming', nameBn: 'দাড়ি গ্রুমিং', slug: 'beard-grooming', sortOrder: 3, isActive: true, isDemo: true },
  { id: 'cat_combo', name: 'Hair & Beard Combo', nameBn: 'হেয়ার ও বিয়ার্ড কম্বো', slug: 'hair-beard-combo', sortOrder: 4, isActive: true, isDemo: true },
  { id: 'cat_wash', name: 'Hair Wash & Care', nameBn: 'হেয়ার ওয়াশ ও কেয়ার', slug: 'hair-wash', sortOrder: 5, isActive: true, isDemo: true },
];

export const DEMO_SERVICES: Service[] = [
  {
    id: 'svc_classic_cut',
    categoryId: 'cat_haircut',
    name: 'Classic Haircut',
    nameBn: 'ক্লাসিক হেয়ারকাট',
    description: 'Precision scissor and clipper cut tailored to head shape, finished with neck shave and blow-dry.',
    descriptionBn: 'মুখের গড়ন অনুযায়ী নিখুঁত কাঁচি ও ক্লিপার কাট, নেক শেভ ও ব্লো-ড্রাই সহ।',
    photoUrl: SALON_IMAGES.serviceHaircut,
    pricePoisha: 30000, // ৳300
    durationMins: 30,
    bufferMins: 5,
    eligibleStaffIds: ['barber_tariq', 'barber_rafi', 'barber_sohel'],
    isActive: true,
    isFeatured: true,
    isDemo: true,
  },
  {
    id: 'svc_skin_fade',
    categoryId: 'cat_fade',
    name: 'Signature Skin Fade',
    nameBn: 'সিগনেচার স্কিন ফেড',
    description: 'Seamless foil-zero fade blended into textured top styling with matte clay finish.',
    descriptionBn: 'ফয়েল-জিরো নিখুঁত স্কিন ফেড ও ম্যাট ক্লে স্টাইলিং ফিনিশ।',
    photoUrl: SALON_IMAGES.galleryFade,
    pricePoisha: 40000, // ৳400
    promoPricePoisha: 35000, // ৳350
    durationMins: 40,
    bufferMins: 5,
    eligibleStaffIds: ['barber_tariq', 'barber_rafi'],
    isActive: true,
    isFeatured: true,
    isDemo: true,
  },
  {
    id: 'svc_beard_trim',
    categoryId: 'cat_beard',
    name: 'Hot-Towel Beard Sculpt',
    nameBn: 'হট-টাওয়েল বিয়ার্ড গ্রুমিং',
    description: 'Precision beard shaping, warm eucalyptus towel wrap, straight-razor line-up, and argan beard oil.',
    descriptionBn: 'গরম তোয়ালে স্টিম, নিখুঁত রেজার লাইন-আপ ও আরগান অয়েল ফিনিশ।',
    photoUrl: SALON_IMAGES.serviceBeard,
    pricePoisha: 25000, // ৳250
    durationMins: 25,
    bufferMins: 5,
    eligibleStaffIds: ['barber_tariq', 'barber_rafi', 'barber_sohel'],
    isActive: true,
    isFeatured: true,
    isDemo: true,
  },
  {
    id: 'svc_combo_royal',
    categoryId: 'cat_combo',
    name: 'Executive Haircut + Beard',
    nameBn: 'এক্সিকিউটিভ হেয়ারকাট ও বিয়ার্ড কম্বো',
    description: 'Full custom haircut or fade paired with our signature hot-towel beard sculpt and refreshing wash.',
    descriptionBn: 'পছন্দমতো হেয়ারকাট বা ফেডের সাথে হট-টাওয়েল বিয়ার্ড ও রিফ্রেশিং ওয়াশ।',
    photoUrl: SALON_IMAGES.heroLounge,
    pricePoisha: 60000, // ৳600
    promoPricePoisha: 52000, // ৳520
    durationMins: 60,
    bufferMins: 10,
    eligibleStaffIds: ['barber_tariq', 'barber_rafi'],
    isActive: true,
    isFeatured: true,
    isDemo: true,
  },
  {
    id: 'svc_hair_wash',
    categoryId: 'cat_wash',
    name: 'Deep Scalp Detox & Wash',
    nameBn: 'ডিপ স্ক্যাল্প ডিটক্স ও ওয়াশ',
    description: 'Invigorating tea-tree cleanse, acupressure scalp massage, and condition styling.',
    descriptionBn: 'টি-ট্রি শ্যাম্পু ক্লিনজিং, স্ক্যাল্প ম্যাসাজ ও কন্ডিশনার স্টাইলিং।',
    photoUrl: SALON_IMAGES.serviceHaircut,
    pricePoisha: 18000, // ৳180
    durationMins: 20,
    bufferMins: 5,
    eligibleStaffIds: ['barber_tariq', 'barber_rafi', 'barber_sohel'],
    isActive: true,
    isFeatured: false,
    isDemo: true,
  },
  {
    id: 'svc_kids_cut',
    categoryId: 'cat_haircut',
    name: 'Junior Gentleman Cut',
    nameBn: 'জুনিয়র জেন্টলম্যান কাট',
    description: 'Patient, clean scissor and clipper haircut for boys under 12.',
    descriptionBn: '১২ বছরের কম বয়সী শিশুদের জন্য যত্নসহকারে পরিচ্ছন্ন হেয়ারকাট।',
    photoUrl: SALON_IMAGES.serviceHaircut,
    pricePoisha: 22000, // ৳220
    durationMins: 25,
    bufferMins: 5,
    eligibleStaffIds: ['barber_tariq', 'barber_sohel'],
    isActive: true,
    isFeatured: false,
    isDemo: true,
  },
];

export const DEMO_STAFF: StaffProfile[] = [
  {
    id: 'barber_tariq',
    name: 'Tariqul Islam',
    nameBn: 'তারিকুল ইসলাম',
    title: 'Master Barber & Creative Director',
    titleBn: 'মাস্টার বারবার ও ক্রিয়েটিভ ডিরেক্টর',
    role: 'barber',
    experienceYears: 9,
    specialities: ['Scissor Layering', 'Executive Taper', 'Straight Razor Beard'],
    bio: 'Nine years crafting precision executive cuts and bespoke beard geometry in Dhaka. Trained in classic English scissor-over-comb technique.',
    bioBn: 'ঢাকায় ৯ বছরের অভিজ্ঞতাসম্পন্ন মাস্টার বারবার। ক্লাসিক সিজার কাট ও এক্সিকিউটিভ বিয়ার্ড ডিজাইনে দক্ষ।',
    photoUrl: SALON_IMAGES.barber1,
    portfolioImages: [
      SALON_IMAGES.serviceHaircut,
      SALON_IMAGES.serviceBeard,
    ],
    eligibleServiceIds: [
      'svc_classic_cut',
      'svc_skin_fade',
      'svc_beard_trim',
      'svc_combo_royal',
      'svc_hair_wash',
      'svc_kids_cut',
    ],
    workingSchedule: DEFAULT_WEEK_SCHEDULE,
    offDays: ['tue'],
    breakTimes: [{ startMin: 840, endMin: 870, label: 'Lunch Break' }],
    leaveDates: [],
    isActive: true,
    isBookable: true,
    isDemo: true,
  },
  {
    id: 'barber_rafi',
    name: 'Rafi Chowdhury',
    nameBn: 'রাফি চৌধুরী',
    title: 'Senior Fade & Beard Specialist',
    titleBn: 'সিনিয়র ফেড ও বিয়ার্ড স্পেশালিস্ট',
    role: 'barber',
    experienceYears: 6,
    specialities: ['Zero Skin Fade', 'Textured Crop', 'Hot-Towel Ritual'],
    bio: 'Known across Aftabnagar for razor-sharp skin fades, seamless blends, and contemporary textured crops.',
    bioBn: 'আফতাবনগরে নিখুঁত স্কিন ফেড এবং আধুনিক টেক্সচার্ড ক্রপ কাটের জন্য বিশেষভাবে পরিচিত।',
    photoUrl: SALON_IMAGES.barber2,
    portfolioImages: [
      SALON_IMAGES.galleryFade,
      SALON_IMAGES.serviceBeard,
    ],
    eligibleServiceIds: [
      'svc_classic_cut',
      'svc_skin_fade',
      'svc_beard_trim',
      'svc_combo_royal',
      'svc_hair_wash',
    ],
    workingSchedule: DEFAULT_WEEK_SCHEDULE,
    offDays: ['wed'],
    breakTimes: [{ startMin: 870, endMin: 900, label: 'Lunch Break' }],
    leaveDates: [],
    isActive: true,
    isBookable: true,
    isDemo: true,
  },
  {
    id: 'barber_sohel',
    name: 'Sohel Ahmed',
    nameBn: 'সোহেল আহমেদ',
    title: 'Classic Stylist & Grooming Barber',
    titleBn: 'ক্লাসিক স্টাইলিস্ট ও গ্রুমিং বারবার',
    role: 'barber',
    experienceYears: 5,
    specialities: ['Classic Cut', 'Junior Cut', 'Scalp Detox'],
    bio: 'Focused on clean everyday gentleman cuts, comfortable kids grooming, and relaxing scalp treatments.',
    bioBn: 'প্রতিদিনের ক্লাসিক হেয়ারকাট, জুনিয়র কাট এবং আরামদায়ক স্ক্যাল্প ট্রিটমেন্টে অভিজ্ঞ।',
    photoUrl: SALON_IMAGES.serviceHaircut,
    portfolioImages: [SALON_IMAGES.heroLounge],
    eligibleServiceIds: ['svc_classic_cut', 'svc_beard_trim', 'svc_hair_wash', 'svc_kids_cut'],
    workingSchedule: DEFAULT_WEEK_SCHEDULE,
    offDays: ['mon'],
    breakTimes: [{ startMin: 840, endMin: 870, label: 'Lunch Break' }],
    leaveDates: [],
    isActive: true,
    isBookable: true,
    isDemo: true,
  },
];

export const DEMO_STAFF_PRIVATE: StaffPrivate[] = [
  {
    staffId: 'barber_tariq',
    phone: '+8801711000101',
    email: 'tariq.demo@friendscutsalon.example',
    employmentType: 'full_time',
    joiningDate: '2024-03-01',
    commissionType: 'percentage',
    commissionRate: 35,
    productCommissionRate: 10,
    monthlySalaryPoisha: 2200000, // ৳22,000
    dailyWagePoisha: 0,
    isDemo: true,
  },
  {
    staffId: 'barber_rafi',
    phone: '+8801711000102',
    email: 'rafi.demo@friendscutsalon.example',
    employmentType: 'full_time',
    joiningDate: '2024-06-15',
    commissionType: 'percentage',
    commissionRate: 30,
    productCommissionRate: 10,
    monthlySalaryPoisha: 1800000, // ৳18,000
    dailyWagePoisha: 0,
    isDemo: true,
  },
  {
    staffId: 'barber_sohel',
    phone: '+8801711000103',
    email: 'sohel.demo@friendscutsalon.example',
    employmentType: 'full_time',
    joiningDate: '2025-01-10',
    commissionType: 'percentage',
    commissionRate: 25,
    productCommissionRate: 8,
    monthlySalaryPoisha: 1500000, // ৳15,000
    dailyWagePoisha: 0,
    isDemo: true,
  },
];

export const DEMO_SUPPLIERS: Supplier[] = [
  {
    id: 'sup_dhaka_grooming',
    name: 'Dhaka Grooming Supply Co. (Demo)',
    contactPerson: 'Kamrul Hasan',
    phone: '+8801819000221',
    email: 'orders@dhakagrooming.example',
    address: 'Banani Road 11, Dhaka',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'sup_apex_blades',
    name: 'Apex Barber Tools BD (Demo)',
    contactPerson: 'Naimur Rahman',
    phone: '+8801911000332',
    address: 'New Market Commercial Complex, Dhaka',
    status: 'active',
    isDemo: true,
  },
];

export const DEMO_PRODUCTS: Product[] = [
  {
    id: 'prod_matte_clay',
    name: 'Matte Texture Hair Clay 100g',
    sku: 'FCS-CLAY-100',
    category: 'Hair Styling',
    purchaseCostPoisha: 38000,
    sellingPricePoisha: 65000, // ৳650
    currentStock: 18,
    minStock: 5,
    supplierId: 'sup_dhaka_grooming',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'prod_argan_beard_oil',
    name: 'Cedar & Argan Beard Oil 50ml',
    sku: 'FCS-OIL-050',
    category: 'Beard Care',
    purchaseCostPoisha: 32000,
    sellingPricePoisha: 55000, // ৳550
    currentStock: 12,
    minStock: 4,
    supplierId: 'sup_dhaka_grooming',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'prod_sea_salt_spray',
    name: 'Sea Salt Volume Mist 150ml',
    sku: 'FCS-MIST-150',
    category: 'Hair Styling',
    purchaseCostPoisha: 26000,
    sellingPricePoisha: 45000, // ৳450
    currentStock: 3, // intentionally low stock for alert testing
    minStock: 5,
    supplierId: 'sup_dhaka_grooming',
    status: 'active',
    isDemo: true,
  },
  {
    id: 'prod_aftershave_balm',
    name: 'Cooling Aftershave Balm 100ml',
    sku: 'FCS-BALM-100',
    category: 'Shave Care',
    purchaseCostPoisha: 29000,
    sellingPricePoisha: 48000, // ৳480
    currentStock: 9,
    minStock: 4,
    supplierId: 'sup_apex_blades',
    status: 'active',
    isDemo: true,
  },
];

export const DEMO_LOYALTY: LoyaltyProgram[] = [
  {
    id: 'loy_silver',
    name: 'Silver Club (5+ Visits)',
    nameBn: 'সিলভার ক্লাব (৫+ ভিজিট)',
    tier: 'silver',
    discountPercent: 5,
    pointsPer100Bdt: 5,
    validityDays: 365,
    pricePoisha: 0,
    isActive: true,
    isDemo: true,
  },
  {
    id: 'loy_vip',
    name: 'Aftabnagar VIP Grooming Pass',
    nameBn: 'আফতাবনগর ভিআইপি গ্রুমিং পাস',
    tier: 'vip',
    discountPercent: 15,
    pointsPer100Bdt: 10,
    validityDays: 180,
    pricePoisha: 150000, // ৳1,500
    isActive: true,
    isDemo: true,
  },
];

export const DEMO_GALLERY: GalleryItem[] = [
  {
    id: 'gal_skin_fade',
    title: 'Zero Skin Fade & Crop',
    titleBn: 'জিরো স্কিন ফেড ও ক্রপ',
    subtitle: 'Razor-clean foil taper finished with matte texture clay',
    category: 'Skin Fade',
    photoUrl: SALON_IMAGES.galleryFade,
    staffId: 'barber_rafi',
    sortOrder: 1,
    isActive: true,
    isDemo: true,
  },
  {
    id: 'gal_classic_cut',
    title: 'Executive Scissor Cut',
    titleBn: 'এক্সিকিউটিভ সিজার কাট',
    subtitle: 'Precision layering & side-part polish for corporate professionals',
    category: 'Classic Cut',
    photoUrl: SALON_IMAGES.serviceHaircut,
    staffId: 'barber_tariq',
    sortOrder: 2,
    isActive: true,
    isDemo: true,
  },
  {
    id: 'gal_beard_ritual',
    title: 'Hot-Towel Beard Sculpt',
    titleBn: 'হট-টাওয়েল বিয়ার্ড গ্রুমিং',
    subtitle: 'Eucalyptus steam compress & straight-razor jawline definition',
    category: 'Beard Ritual',
    photoUrl: SALON_IMAGES.serviceBeard,
    staffId: 'barber_tariq',
    sortOrder: 3,
    isActive: true,
    isDemo: true,
  },
  {
    id: 'gal_lounge',
    title: 'Aftabnagar Grooming Lounge',
    titleBn: 'আফতাবনগর গ্রুমিং লাউঞ্জ',
    subtitle: 'Private chairs, sterilized tools & unhurried service at Toiwoba Tower',
    category: 'Studio Lounge',
    photoUrl: SALON_IMAGES.heroLounge,
    staffId: '',
    sortOrder: 4,
    isActive: true,
    isDemo: true,
  },
];

export async function ensureSalonSettingsExists(uid: string): Promise<void> {
  const ref = doc(db, 'salonSettings', 'default');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const payload = { ...DEFAULT_SALON_SETTINGS };
      delete payload.id;
      await setDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'salonSettings/default');
  }
}

export async function seedIsolatedDemoDataset(uid: string): Promise<{ createdCount: number }> {
  const batch = writeBatch(db);
  let count = 0;
  const now = serverTimestamp();

  const settingsPayload = { ...DEFAULT_SALON_SETTINGS };
  delete settingsPayload.id;
  batch.set(doc(db, 'salonSettings', 'default'), {
    ...settingsPayload,
    updatedAt: now,
    updatedBy: uid,
  });
  count++;

  for (const cat of DEMO_CATEGORIES) {
    const { id, ...rest } = cat;
    batch.set(doc(db, 'serviceCategories', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  for (const svc of DEMO_SERVICES) {
    const { id, ...rest } = svc;
    batch.set(doc(db, 'services', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  for (const member of DEMO_STAFF) {
    const { id, ...rest } = member;
    batch.set(doc(db, 'staff', id), {
      ...rest,
      createdBy: uid,
      updatedBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    count++;
  }

  for (const priv of DEMO_STAFF_PRIVATE) {
    const { id: _ignored, ...rest } = priv;
    batch.set(doc(db, 'staffPrivate', priv.staffId), {
      ...rest,
      createdAt: now,
      updatedAt: now,
    });
    count++;
  }

  for (const sup of DEMO_SUPPLIERS) {
    const { id, ...rest } = sup;
    batch.set(doc(db, 'suppliers', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  for (const prod of DEMO_PRODUCTS) {
    const { id, ...rest } = prod;
    batch.set(doc(db, 'products', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  for (const loy of DEMO_LOYALTY) {
    const { id, ...rest } = loy;
    batch.set(doc(db, 'loyaltyPrograms', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  for (const gal of DEMO_GALLERY) {
    const { id, ...rest } = gal;
    batch.set(doc(db, 'galleryItems', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  const todayStr = getDhakaTodayStr();
  // Demo Customers
  const demoCustomers = [
    {
      id: 'cust_demo_1',
      name: 'Farhan Ahmed (Demo)',
      phone: '+8801712345601',
      email: 'farhan.demo@example.com',
      totalVisits: 6,
      totalSpentPoisha: 245000,
      lastVisitAt: todayStr,
      favouriteStaffId: 'barber_tariq',
      preferredHaircut: 'Low taper with scissor textured top',
      tags: ['VIP', 'Regular'],
      loyaltyPoints: 245,
      membershipTier: 'vip',
      status: 'active',
      isDemo: true,
    },
    {
      id: 'cust_demo_2',
      name: 'Nabil Hossain (Demo)',
      phone: '+8801812345602',
      totalVisits: 2,
      totalSpentPoisha: 75000,
      lastVisitAt: todayStr,
      favouriteStaffId: 'barber_rafi',
      preferredHaircut: 'Mid skin fade #1.5',
      tags: ['Regular'],
      loyaltyPoints: 75,
      membershipTier: 'silver',
      status: 'active',
      isDemo: true,
    },
  ];
  for (const c of demoCustomers) {
    const { id, ...rest } = c;
    batch.set(doc(db, 'customers', id), { ...rest, createdAt: now, updatedAt: now });
    count++;
  }

  // Demo Notification
  batch.set(doc(db, 'notifications', 'notif_demo_lowstock'), {
    type: 'low_stock',
    title: 'Low Stock Alert (Demo)',
    message: 'Sea Salt Volume Mist 150ml has 3 units remaining (minimum threshold: 5).',
    targetRole: 'all_staff',
    referenceId: 'prod_sea_salt_spray',
    isRead: false,
    isDemo: true,
    createdAt: now,
  });
  count++;

  // Initialize sequential counters only if absent (never decrement existing live counters)
  const [bkCounterSnap, invCounterSnap] = await Promise.all([
    getDoc(doc(db, 'counters', 'bookings')).catch(() => null),
    getDoc(doc(db, 'counters', 'invoices')).catch(() => null),
  ]);
  if (!bkCounterSnap || !bkCounterSnap.exists()) {
    batch.set(doc(db, 'counters', 'bookings'), { seq: 100, prefix: 'FCS-BK', updatedAt: now });
  }
  if (!invCounterSnap || !invCounterSnap.exists()) {
    batch.set(doc(db, 'counters', 'invoices'), { seq: 100, prefix: 'FCS-INV', updatedAt: now });
  }

  try {
    await batch.commit();
    return { createdCount: count };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'demo_seed_batch');
  }
}

export async function clearDemoCatalogRecords(): Promise<number> {
  const collectionsToClean = [
    'serviceCategories',
    'services',
    'staff',
    'staffPrivate',
    'suppliers',
    'products',
    'loyaltyPrograms',
    'customers',
    'galleryItems',
  ];
  let deleted = 0;
  for (const colName of collectionsToClean) {
    try {
      const snap = await getDocs(
        query(collection(db, colName), where('isDemo', '==', true), limit(50))
      );
      for (const d of snap.docs) {
        await deleteDoc(doc(db, colName, d.id));
        deleted++;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, colName);
    }
  }
  return deleted;
}
