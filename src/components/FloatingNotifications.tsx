import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CalendarCheck2,
  Check,
  X,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import type { NotificationItem } from '../types/salon';

interface FloatingNotificationsProps {
  onOpenNotification: (item: NotificationItem) => void;
}

export function FloatingNotifications({ onOpenNotification }: FloatingNotificationsProps) {
  const {
    lang,
    userAccount,
    floatingToasts,
    dismissFloatingToast,
    markNotificationAsRead,
  } = useAppContext();

  if (floatingToasts.length === 0) return null;

  const isStaffBarber = userAccount?.role === 'barber';

  return (
    <div
      aria-live="polite"
      className="fixed top-3 left-3 right-3 sm:left-auto sm:right-5 sm:top-5 sm:w-[400px] z-[70] print:hidden space-y-2.5 pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {floatingToasts.map((item) => {
          const isAlert = item.type === 'booking_cancelled' || item.type === 'low_stock';
          const isBooking =
            item.type === 'booking_new' ||
            item.type === 'booking_confirmed' ||
            item.type === 'booking_rescheduled';

          const eventLabel =
            item.type === 'booking_new'
              ? lang === 'bn'
                ? 'নতুন বুকিং'
                : 'New Booking'
              : item.type === 'booking_cancelled'
                ? lang === 'bn'
                  ? 'বুকিং বাতিল'
                  : 'Booking Cancelled'
                : item.type === 'booking_rescheduled'
                  ? lang === 'bn'
                    ? 'সময় পরিবর্তন'
                    : 'Rescheduled'
                  : item.type === 'low_stock'
                    ? lang === 'bn'
                      ? 'স্টক কম'
                      : 'Low Stock'
                    : lang === 'bn'
                      ? 'বিজ্ঞপ্তি'
                      : 'Alert';

          return (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: -18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 32, scale: 0.95 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="pointer-events-auto bg-white/95 dark:bg-[#0F1B33]/95 backdrop-blur-md border border-blue-200 dark:border-blue-800 rounded-2xl shadow-2xl shadow-blue-950/20 p-4 text-xs"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    isAlert
                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                      : 'bg-blue-50 dark:bg-blue-950/60 text-[#1D4ED8] dark:text-sky-300 border-blue-200 dark:border-blue-800'
                  }`}
                >
                  {isAlert ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : isBooking ? (
                    <CalendarCheck2 className="w-4 h-4" />
                  ) : (
                    <BellRing className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide ${
                          isAlert
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                            : 'bg-blue-100 text-[#1D4ED8] dark:bg-blue-900/60 dark:text-sky-200'
                        }`}
                      >
                        {eventLabel}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        {isStaffBarber
                          ? lang === 'bn'
                            ? 'স্টাফ চেয়ার অ্যালার্ট'
                            : 'Staff Chair'
                          : lang === 'bn'
                            ? 'অ্যাডমিন ডেস্ক'
                            : 'Admin Desk'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => dismissFloatingToast(item.id)}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg shrink-0"
                      aria-label="Dismiss notification"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="font-bold text-sm text-[#0B1B3A] dark:text-white leading-snug">
                    {item.title}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.message}
                  </p>

                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void markNotificationAsRead(item.id);
                        onOpenNotification(item);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-semibold transition-colors"
                    >
                      <span>{lang === 'bn' ? 'ড্যাশবোর্ডে দেখুন' : 'View in Dashboard'}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void markNotificationAsRead(item.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold transition-colors"
                    >
                      <Check className="w-3 h-3" />
                      <span>{lang === 'bn' ? 'পঠিত' : 'Mark Read'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
