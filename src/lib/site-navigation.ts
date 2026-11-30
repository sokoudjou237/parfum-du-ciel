/**
 * Configuration des 9 rubriques du site du ministère (module pur, sans I/O).
 * Une rubrique `visible: false` n'apparaît nulle part dans la navigation.
 * La source pourra devenir configurable par l'admin (Story 7.5) sans changer les composants.
 */
export type SiteSectionKey =
  | 'accueil'
  | 'a-propos'
  | 'enseignements'
  | 'devant-le-trone'
  | 'formations'
  | 'actualites'
  | 'boutique'
  | 'nous-soutenir'
  | 'contact';

export interface SiteSection {
  key: SiteSectionKey;
  label: string;
  href: string;
  visible: boolean;
}

export const SITE_SECTIONS: readonly SiteSection[] = [
  { key: 'accueil', label: 'Accueil', href: '/', visible: true },
  { key: 'a-propos', label: 'À propos', href: '/a-propos', visible: true },
  { key: 'enseignements', label: 'Enseignements', href: '/enseignements', visible: false },
  { key: 'devant-le-trone', label: 'Devant le trône', href: '/devant-le-trone', visible: false },
  { key: 'formations', label: 'Formations', href: '/formations', visible: false },
  { key: 'actualites', label: 'Actualités', href: '/actualites', visible: false },
  { key: 'boutique', label: 'Boutique', href: '/boutique', visible: true },
  { key: 'nous-soutenir', label: 'Nous soutenir', href: '/nous-soutenir', visible: false },
  { key: 'contact', label: 'Nous contacter', href: '/contact', visible: true },
];

export function getVisibleSections(
  sections: readonly SiteSection[] = SITE_SECTIONS,
): SiteSection[] {
  return sections.filter((section) => section.visible);
}
