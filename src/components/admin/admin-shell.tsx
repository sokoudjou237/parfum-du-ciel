import type { ReactNode } from 'react';
import { BarreLateraleAdmin } from './barre-laterale-admin';

interface AdminShellProps {
  adminName: string;
  adminEmail: string;
  pendingReviewsCount: number;
  children: ReactNode;
}

export function AdminShell({
  adminName,
  adminEmail,
  pendingReviewsCount,
  children,
}: AdminShellProps) {
  return (
    <div
      data-admin-shell="true"
      className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#18181B] lg:flex-row"
    >
      <BarreLateraleAdmin
        adminName={adminName}
        adminEmail={adminEmail}
        pendingReviewsCount={pendingReviewsCount}
      />
      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
