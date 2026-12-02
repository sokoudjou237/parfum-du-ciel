'use client';

import * as React from 'react';
import {
  FileText,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Package,
  Settings,
  ShoppingBag,
  Tag,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { ADMIN_NAV_ITEMS } from './admin-nav-items';
import { BoutonDeconnexionAdmin } from './bouton-deconnexion-admin';

interface BarreLateraleAdminProps {
  adminName: string;
  adminEmail: string;
  pendingReviewsCount: number;
}

function NavIcon({ id }: { id: string }) {
  const props = { className: 'h-4 w-4 shrink-0', strokeWidth: 1.6, 'aria-hidden': true as const };
  switch (id) {
    case 'dashboard':
      return <LayoutDashboard {...props} />;
    case 'produits':
      return <Package {...props} />;
    case 'promotions':
      return <Tag {...props} />;
    case 'commandes':
      return <ShoppingBag {...props} />;
    case 'avis':
      return <MessageSquare {...props} />;
    case 'clients':
      return <Users {...props} />;
    case 'contenu':
      return <FileText {...props} />;
    default:
      return <Settings {...props} />;
  }
}

function SidebarContent({
  pathname,
  adminName,
  adminEmail,
  pendingReviewsCount,
  onNavigate,
}: BarreLateraleAdminProps & { pathname: string; onNavigate?: () => void }) {
  return (
    <div className="flex min-h-full flex-col">
      <div className="border-b border-[#E4E2DD] px-5 py-4">
        <p className="font-serif text-lg font-semibold tracking-tight text-[#18181B]">
          PARFUM DU CIEL
        </p>
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#7E5E16]">
          Administration
        </p>
      </div>

      <nav aria-label="Navigation administration" className="flex-1 space-y-1 px-3 py-4">
        {ADMIN_NAV_ITEMS.map((item) => {
          const isActive =
            item.href === '/admin'
              ? pathname === '/admin'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.id}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? 'page' : undefined}
              data-admin-nav={item.id}
              className={cn(
                'focus-ring-light flex min-h-[44px] items-center justify-between gap-2 rounded-[8px] px-3 py-2 text-sm transition-colors duration-200 ease-out',
                isActive
                  ? 'bg-[#FBF0F2] font-semibold text-[#6B3541]'
                  : 'text-[#18181B] hover:bg-[#FFFFFF]',
              )}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <NavIcon id={item.id} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'avis' && pendingReviewsCount > 0 ? (
                <span
                  className="tabular-nums inline-flex min-w-[24px] items-center justify-center rounded-full bg-[#FBF0F2] px-2 py-0.5 text-xs font-semibold text-[#6B3541] border border-[#EBD5DA]"
                  aria-label={`${pendingReviewsCount} avis en attente`}
                >
                  {pendingReviewsCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="space-y-3 border-t border-[#E4E2DD] px-4 py-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#18181B]">{adminName}</p>
          <p className="truncate text-xs text-[#52525B]">{adminEmail}</p>
        </div>
        <Link
          href="/"
          onClick={onNavigate}
          className="focus-ring-light inline-flex min-h-[44px] w-full items-center rounded-[8px] px-2 text-sm text-[#18181B] underline underline-offset-4 hover:text-[#7E5E16]"
        >
          Voir le site public
        </Link>
        <BoutonDeconnexionAdmin />
      </div>
    </div>
  );
}

export function BarreLateraleAdmin({
  adminName,
  adminEmail,
  pendingReviewsCount,
}: BarreLateraleAdminProps) {
  const pathname = usePathname() ?? '/admin';
  const [open, setOpen] = React.useState(false);

  return (
    <>
      {/* Mobile & tablette (< lg) : barre supérieure + tiroir Sheet */}
      <header className="sticky top-0 z-30 flex min-h-[56px] items-center justify-between border-b border-[#E4E2DD] bg-[#FAF9F7] px-4 py-2 lg:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Ouvrir le menu d'administration"
              className="rounded-[8px]"
              data-admin="mobile-menu-trigger"
            >
              <Menu className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            closeLabel="Fermer le menu d'administration"
            className="overflow-y-auto bg-[#FAF9F7] p-0"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Menu d’administration</SheetTitle>
              <SheetDescription>Accès aux sections de gestion PARFUM DU CIEL</SheetDescription>
            </SheetHeader>
            <SidebarContent
              pathname={pathname}
              adminName={adminName}
              adminEmail={adminEmail}
              pendingReviewsCount={pendingReviewsCount}
              onNavigate={() => setOpen(false)}
            />
          </SheetContent>
        </Sheet>

        <span className="font-serif text-lg font-semibold text-[#18181B]">Administration</span>
        <span className="min-w-[44px]" aria-hidden="true" />
      </header>

      {/* Desktop (>= lg) : barre latérale fixe 240 px */}
      <aside
        aria-label="Menu d'administration"
        data-admin="sidebar"
        className="hidden lg:block lg:w-[240px] lg:shrink-0 lg:border-r lg:border-[#E4E2DD] lg:bg-[#FAF9F7]"
      >
        <div className="sticky top-0 h-screen overflow-y-auto">
          <SidebarContent
            pathname={pathname}
            adminName={adminName}
            adminEmail={adminEmail}
            pendingReviewsCount={pendingReviewsCount}
          />
        </div>
      </aside>
    </>
  );
}
