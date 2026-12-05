import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User as FirebaseUser } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  DEFAULT_SALON_SETTINGS,
  DEMO_CATEGORIES,
  DEMO_GALLERY,
  DEMO_LOYALTY,
  DEMO_SERVICES,
  DEMO_STAFF,
} from '../services/demoSeed';
import {
  fetchPublicCatalog,
  getMyCustomerProfile,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeNotifications,
  syncUserAccountOnSignIn,
} from '../services/firestoreService';
import type {
  Customer,
  GalleryItem,
  Language,
  LoyaltyProgram,
  NotificationItem,
  SalonSettings,
  Service,
  ServiceCategory,
  StaffProfile,
  UserAccount,
} from '../types/salon';

export type ThemeMode = 'light' | 'dark';
export type BrowserNotifStatus = NotificationPermission | 'unsupported';

function playBookingAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [659.25, 880]; // E5 -> A5 crisp chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.26);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay / audio context restrictions
  }
}

interface AppContextValue {
  lang: Language;
  setLang: (l: Language) => void;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  userAccount: UserAccount | null;
  customerProfile: Customer | null;
  reloadCustomerProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<UserAccount | null>;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  settings: SalonSettings;
  categories: ServiceCategory[];
  services: Service[];
  staff: StaffProfile[];
  loyaltyPrograms: LoyaltyProgram[];
  galleryItems: GalleryItem[];
  isFromFirestore: boolean;
  catalogLoading: boolean;
  reloadCatalog: () => Promise<void>;
  staffNotifications: NotificationItem[];
  unreadNotificationCount: number;
  floatingToasts: NotificationItem[];
  dismissFloatingToast: (id: string) => void;
  markNotificationAsRead: (id: string) => Promise<void>;
  markAllNotificationsAsRead: () => Promise<void>;
  browserNotifPermission: BrowserNotifStatus;
  requestBrowserNotifPermission: () => Promise<BrowserNotifStatus>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem('fcs_lang');
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('fcs_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [customerProfile, setCustomerProfile] = useState<Customer | null>(null);

  const [settings, setSettings] = useState<SalonSettings>(DEFAULT_SALON_SETTINGS);
  const [categories, setCategories] = useState<ServiceCategory[]>(DEMO_CATEGORIES);
  const [services, setServices] = useState<Service[]>(DEMO_SERVICES);
  const [staff, setStaff] = useState<StaffProfile[]>(DEMO_STAFF);
  const [loyaltyPrograms, setLoyaltyPrograms] = useState<LoyaltyProgram[]>(DEMO_LOYALTY);
  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>(DEMO_GALLERY);
  const [isFromFirestore, setIsFromFirestore] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);

  const [staffNotifications, setStaffNotifications] = useState<NotificationItem[]>([]);
  const [floatingToasts, setFloatingToasts] = useState<NotificationItem[]>([]);
  const [browserNotifPermission, setBrowserNotifPermission] = useState<BrowserNotifStatus>(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });

  const hydratedNotifUidRef = useRef<string | null>(null);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('fcs_theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem('fcs_lang', next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const reloadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const cat = await fetchPublicCatalog();
      setSettings(cat.settings);
      if (cat.isFromFirestore) {
        setCategories(cat.categories);
        setServices(cat.services);
        setStaff(cat.staff);
        setLoyaltyPrograms(cat.loyaltyPrograms);
        setGalleryItems(cat.galleryItems);
        setIsFromFirestore(true);
      } else {
        setCategories(DEMO_CATEGORIES);
        setServices(DEMO_SERVICES);
        setStaff(DEMO_STAFF);
        setLoyaltyPrograms(DEMO_LOYALTY);
        setGalleryItems(DEMO_GALLERY);
        setIsFromFirestore(false);
      }
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const reloadCustomerProfile = useCallback(async () => {
    const u = auth.currentUser;
    if (!u) {
      setCustomerProfile(null);
      return;
    }
    const prof = await getMyCustomerProfile(u.uid);
    setCustomerProfile(prof);
  }, []);

  useEffect(() => {
    void reloadCatalog();
  }, [reloadCatalog]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const [synced, prof] = await Promise.all([
            syncUserAccountOnSignIn(user),
            getMyCustomerProfile(user.uid),
          ]);
          setUserAccount(synced);
          setCustomerProfile(prof);
        } catch {
          setUserAccount(null);
          setCustomerProfile(null);
        }
      } else {
        setUserAccount(null);
        setCustomerProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Real-time dual notification listener for logged-in staff/admin users (works on every page/device)
  useEffect(() => {
    const isActiveStaff = Boolean(
      authReady &&
        userAccount &&
        userAccount.isActive &&
        ['owner', 'manager', 'cashier', 'barber'].includes(userAccount.role)
    );

    if (!isActiveStaff || !userAccount) {
      hydratedNotifUidRef.current = null;
      seenNotifIdsRef.current.clear();
      setStaffNotifications([]);
      setFloatingToasts([]);
      return;
    }

    const sessionKey = `${userAccount.uid}:${userAccount.role}:${userAccount.staffId || ''}`;
    if (hydratedNotifUidRef.current !== sessionKey) {
      hydratedNotifUidRef.current = null;
      seenNotifIdsRef.current.clear();
    }

    const unsubscribe = subscribeNotifications(
      userAccount,
      (items) => {
        setStaffNotifications(items);

        if (hydratedNotifUidRef.current !== sessionKey) {
          hydratedNotifUidRef.current = sessionKey;
          items.forEach((n) => seenNotifIdsRef.current.add(n.id));
          return;
        }

        const newlyArrived = items.filter((n) => !seenNotifIdsRef.current.has(n.id));
        items.forEach((n) => seenNotifIdsRef.current.add(n.id));

        const unreadIncoming = newlyArrived.filter((n) => !n.isRead);
        if (unreadIncoming.length === 0) return;

        setFloatingToasts((prev) => {
          const existingIds = new Set(prev.map((x) => x.id));
          const merged = [...unreadIncoming.filter((n) => !existingIds.has(n.id)), ...prev];
          return merged.slice(0, 4);
        });

        unreadIncoming.forEach((n) => {
          window.setTimeout(() => {
            setFloatingToasts((prev) => prev.filter((item) => item.id !== n.id));
          }, 12000);

          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
              new Notification(n.title, {
                body: n.message,
                tag: n.id,
              });
            } catch {
              // Ignore OS notification errors on restricted frames
            }
          }
        });

        playBookingAlertChime();
      },
      () => {
        // Ignore transient listener warnings
      }
    );

    return () => unsubscribe();
  }, [authReady, userAccount]);

  const dismissFloatingToast = useCallback((id: string) => {
    setFloatingToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const markNotificationAsRead = useCallback(async (id: string) => {
    setStaffNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setFloatingToasts((prev) => prev.filter((t) => t.id !== id));
    await markNotificationRead(id);
  }, []);

  const markAllNotificationsAsRead = useCallback(async () => {
    const unreadIds = staffNotifications.filter((n) => !n.isRead).map((n) => n.id);
    if (unreadIds.length === 0) return;
    setStaffNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setFloatingToasts([]);
    await markAllNotificationsRead(unreadIds);
  }, [staffNotifications]);

  const requestBrowserNotifPermission = useCallback(async (): Promise<BrowserNotifStatus> => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      setBrowserNotifPermission('unsupported');
      return 'unsupported';
    }
    try {
      const result = await Notification.requestPermission();
      setBrowserNotifPermission(result);
      return result;
    } catch {
      const current = Notification.permission;
      setBrowserNotifPermission(current);
      return current;
    }
  }, []);

  const unreadNotificationCount = useMemo(
    () => staffNotifications.filter((n) => !n.isRead).length,
    [staffNotifications]
  );

  const signInWithGoogle = useCallback(async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    const [synced, prof] = await Promise.all([
      syncUserAccountOnSignIn(cred.user),
      getMyCustomerProfile(cred.user.uid),
    ]);
    setUserAccount(synced);
    setCustomerProfile(prof);
    return synced;
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setUserAccount(null);
    setCustomerProfile(null);
    setStaffNotifications([]);
    setFloatingToasts([]);
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        theme,
        setTheme,
        toggleTheme,
        authReady,
        firebaseUser,
        userAccount,
        customerProfile,
        reloadCustomerProfile,
        signInWithGoogle,
        signOutUser,
        getIdToken,
        settings,
        categories,
        services,
        staff,
        loyaltyPrograms,
        galleryItems,
        isFromFirestore,
        catalogLoading,
        reloadCatalog,
        staffNotifications,
        unreadNotificationCount,
        floatingToasts,
        dismissFloatingToast,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        browserNotifPermission,
        requestBrowserNotifPermission,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProvider');
  return ctx;
}
