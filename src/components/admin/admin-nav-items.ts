export interface AdminNavItem {
  id: string;
  label: string;
  href: string;
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  { id: 'dashboard', label: 'Tableau de bord', href: '/admin' },
  { id: 'produits', label: 'Produits & Stocks', href: '/admin/produits' },
  { id: 'promotions', label: 'Promotions', href: '/admin/promotions' },
  { id: 'commandes', label: 'Commandes & Précommandes', href: '/admin/commandes' },
  { id: 'avis', label: 'Avis clients', href: '/admin/avis' },
  { id: 'clients', label: 'Clients & RGPD', href: '/admin/clients' },
  { id: 'contenu', label: 'Bannières & Pages', href: '/admin/contenu' },
  { id: 'parametres', label: 'Livraison & Paramètres', href: '/admin/parametres' },
] as const;
