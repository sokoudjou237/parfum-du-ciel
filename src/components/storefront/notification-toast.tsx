'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ToastVariant = 'default' | 'destructive';

export interface ToastInput {
  id?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface ToastEntry extends ToastInput {
  id: string;
  variant: ToastVariant;
  durationMs: number;
}

export const MIN_INFO_TOAST_DURATION_MS = 6000;
export const MAX_VISIBLE_TOASTS = 3;

export function resolveToastDuration(input: Pick<ToastInput, 'variant' | 'action' | 'durationMs'>): number {
  if (input.variant === 'destructive' || input.action) {
    return Number.POSITIVE_INFINITY;
  }
  if (typeof input.durationMs === 'number' && input.durationMs >= MIN_INFO_TOAST_DURATION_MS) {
    return input.durationMs;
  }
  return MIN_INFO_TOAST_DURATION_MS;
}

export function isOverlayFreeRoute(pathname: string | null | undefined): boolean {
  if (!pathname) {
    return false;
  }
  return (
    pathname === '/commande' ||
    pathname.startsWith('/commande/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/')
  );
}

export function getToastViewportPositionClass(pathname: string | null | undefined): string {
  const mobileBottomClass = isOverlayFreeRoute(pathname) ? 'bottom-4' : 'bottom-20';
  return `${mobileBottomClass} left-1/2 -translate-x-1/2 sm:bottom-4 sm:right-4 sm:left-auto sm:translate-x-0`;
}

interface NotificationToastContextValue {
  toasts: ToastEntry[];
  notify: (input: ToastInput) => string;
  dismiss: (id: string) => void;
}

const NotificationToastContext = React.createContext<NotificationToastContextValue | null>(null);

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastEntry;
  onDismiss: (id: string) => void;
}) {
  const [isHovered, setIsHovered] = React.useState(false);
  const [isFocused, setIsFocused] = React.useState(false);
  const isPaused = isHovered || isFocused;

  React.useEffect(() => {
    if (!Number.isFinite(toast.durationMs) || isPaused) {
      return;
    }

    const timer = window.setTimeout(() => {
      onDismiss(toast.id);
    }, toast.durationMs);

    return () => window.clearTimeout(timer);
  }, [toast.id, toast.durationMs, isPaused, onDismiss]);

  const isError = toast.variant === 'destructive';

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocused(false);
        }
      }}
      className={cn(
        'pointer-events-auto flex w-[min(360px,calc(100vw-24px))] items-start justify-between gap-3 rounded-[12px] border p-4 shadow-[0_6px_20px_rgba(24,24,27,0.12)] transition-opacity duration-200 ease-out',
        isError
          ? 'border-[#B91C1C] bg-[#B91C1C] text-[#FFFFFF]'
          : 'border-[#E4E2DD] bg-[#FFFFFF] text-[#18181B]',
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-semibold leading-snug">{toast.title}</p>
        {toast.description ? (
          <p
            className={cn(
              'text-xs leading-relaxed',
              isError ? 'text-[#FFFFFF]' : 'text-[#52525B]',
            )}
          >
            {toast.description}
          </p>
        ) : null}
        {toast.action ? (
          <div className="pt-1">
            <button
              type="button"
              onClick={toast.action.onClick}
              className={cn(
                'inline-flex min-h-[44px] items-center rounded-[8px] px-3 text-xs font-semibold underline underline-offset-4',
                isError
                  ? 'text-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#B91C1C]'
                  : 'text-[#18181B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] focus-visible:ring-offset-2 focus-visible:ring-offset-white',
              )}
            >
              {toast.action.label}
            </button>
          </div>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Fermer la notification"
        className={cn(
          'inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full transition-colors duration-200',
          isError
            ? 'text-[#FFFFFF] hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#B91C1C]'
            : 'text-[#18181B] hover:bg-[#FAF9F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] focus-visible:ring-offset-2 focus-visible:ring-offset-white',
        )}
      >
        <X className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
      </button>
    </div>
  );
}

export function NotificationToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<ToastEntry[]>([]);
  const pathname = usePathname();
  const idSeq = React.useRef(0);

  const dismiss = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = React.useCallback((input: ToastInput): string => {
    idSeq.current += 1;
    const id = input.id ?? `toast-${idSeq.current}`;
    const entry: ToastEntry = {
      ...input,
      id,
      variant: input.variant ?? 'default',
      durationMs: resolveToastDuration(input),
    };

    setToasts((prev) =>
      [...prev.filter((item) => item.id !== id), entry].slice(-MAX_VISIBLE_TOASTS),
    );
    return id;
  }, []);

  const contextValue = React.useMemo(
    () => ({ toasts, notify, dismiss }),
    [toasts, notify, dismiss],
  );

  return (
    <NotificationToastContext.Provider value={contextValue}>
      {children}
      <div
        aria-label="Notifications"
        data-toast-viewport="true"
        className={cn(
          'pointer-events-none fixed z-50 flex flex-col gap-2',
          getToastViewportPositionClass(pathname),
        )}
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </NotificationToastContext.Provider>
  );
}

export function useNotificationToast(): NotificationToastContextValue {
  const ctx = React.useContext(NotificationToastContext);
  if (!ctx) {
    throw new Error('useNotificationToast must be used inside NotificationToastProvider');
  }
  return ctx;
}
