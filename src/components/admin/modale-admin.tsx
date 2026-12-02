'use client';

import * as React from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { Button } from '@/components/ui/button';

interface ModaleAdminProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmTone?: 'destructive' | 'primary';
  pending?: boolean;
  onConfirm: () => void | Promise<void>;
  children?: React.ReactNode;
}

/**
 * Single-level accessible admin confirmation modal (`UX-DR31`).
 * Always places initial focus on the `Annuler` button for irreversible actions.
 */
export function ModaleAdmin({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Annuler',
  confirmTone = 'destructive',
  pending = false,
  onConfirm,
  children,
}: ModaleAdminProps) {
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!pending) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[#18181B]/40 transition-opacity duration-200 ease-out" />
        <DialogPrimitive.Content
          data-admin="modal"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelRef.current?.focus();
          }}
          className="fixed left-1/2 top-1/2 z-50 w-[min(480px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-[#E4E2DD] bg-[#FFFFFF] p-6 text-[#18181B] shadow-[0_16px_40px_rgba(24,24,27,0.18)] focus:outline-none"
        >
          <DialogPrimitive.Title className="font-serif text-xl font-semibold text-[#18181B]">
            {title}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="mt-2 text-sm leading-relaxed text-[#52525B]">
            {description}
          </DialogPrimitive.Description>

          {children ? <div className="mt-4">{children}</div> : null}

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              ref={cancelRef}
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
              className="rounded-[8px]"
              data-admin="modal-cancel"
            >
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={confirmTone === 'destructive' ? 'destructive' : 'card'}
              disabled={pending}
              onClick={() => {
                void onConfirm();
              }}
              data-admin="modal-confirm"
            >
              {pending ? 'Traitement…' : confirmLabel}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
