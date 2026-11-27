'use client';

import Link from 'next/link';
import { ShoppingBag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import type { StoreSettings } from '@/modules/settings';
import { useStorefrontShell } from './storefront-shell-provider';

export function TiroirPanierVide({ storeSettings }: { storeSettings: StoreSettings }) {
  const { isCartOpen, setIsCartOpen, closeCart } = useStorefrontShell();

  return (
    <Sheet open={isCartOpen} onOpenChange={setIsCartOpen}>
      <SheetContent
        id="storefront-cart-drawer"
        side="right"
        closeLabel="Fermer le tiroir panier"
      >
        <SheetHeader>
          <div className="flex items-center gap-2.5">
            <SheetTitle>Votre panier</SheetTitle>
            <Badge variant="blush" className="tabular-nums">
              0
            </Badge>
          </div>
          <SheetDescription>
            Consultez vos articles avant le passage en caisse.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-5">
          <p className="rounded-[8px] border border-[#E4E2DD] bg-[#FAF9F7] px-3.5 py-2.5 text-xs leading-relaxed text-[#52525B]">
            L&apos;ajout au panier ne réserve pas le stock ; vos articles seront réservés au moment du paiement.
          </p>

          <div className="flex flex-1 flex-col items-center justify-center rounded-[12px] border border-[#E4E2DD] bg-[#FFFFFF] px-5 py-10 text-center">
            <span
              aria-hidden="true"
              className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#EBD5DA] bg-[#FBF0F2] text-[#6B3541]"
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
            </span>
            <p className="font-serif text-lg font-semibold text-[#18181B]">
              Votre panier est encore vide
            </p>
            <p className="mt-2 max-w-[28ch] text-sm text-[#52525B]">
              Découvrez nos agendas et calendriers 2027 illustrés à la main.
            </p>
          </div>
        </div>

        <SheetFooter className="space-y-3 bg-[#FFFFFF]">
          <div className="rounded-[8px] border border-[#EBD5DA] bg-[#FBF0F2] px-3.5 py-2.5 text-xs font-semibold text-[#6B3541]">
            {storeSettings.pickupSummary}
          </div>
          <p className="text-xs text-[#52525B]">{storeSettings.vatMention}</p>
          <Button asChild className="w-full rounded-full">
            <Link href="/collections/toutes" onClick={closeCart}>
              Découvrir la collection
            </Link>
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
