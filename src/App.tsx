/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FloatingNotifications } from './components/FloatingNotifications';
import { AppProvider } from './context/AppContext';
import { AdminDashboard, type AdminSectionId } from './pages/AdminDashboard';
import { PublicWebsite } from './pages/PublicWebsite';
import type { NotificationItem } from './types/salon';

function isAdminPath(): boolean {
  return window.location.pathname.startsWith('/admin');
}

function SalonRouter() {
  const [adminMode, setAdminMode] = useState<boolean>(() => isAdminPath());
  const [pendingSection, setPendingSection] = useState<AdminSectionId | null>(null);

  useEffect(() => {
    const onPopState = () => {
      setAdminMode(isAdminPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateAdmin = (toAdmin: boolean, targetSection?: AdminSectionId) => {
    const targetPath = toAdmin ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    if (toAdmin && targetSection) {
      setPendingSection(targetSection);
    }
    setAdminMode(toAdmin);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenNotification = (item: NotificationItem) => {
    const target: AdminSectionId =
      item.type === 'low_stock'
        ? 'inventory'
        : item.type === 'booking_new' ||
            item.type === 'booking_confirmed' ||
            item.type === 'booking_cancelled' ||
            item.type === 'booking_rescheduled'
          ? 'calendar'
          : 'notifications';
    navigateAdmin(true, target);
  };

  return (
    <>
      <FloatingNotifications onOpenNotification={handleOpenNotification} />
      {adminMode ? (
        <AdminDashboard
          onBackToPublic={() => navigateAdmin(false)}
          requestedSection={pendingSection}
          onClearRequestedSection={() => setPendingSection(null)}
        />
      ) : (
        <PublicWebsite onOpenAdmin={() => navigateAdmin(true)} />
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <SalonRouter />
      </AppProvider>
    </ErrorBoundary>
  );
}
