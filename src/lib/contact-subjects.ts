export const CONTACT_SUBJECTS = ['commande', 'creation', 'rgpd', 'autre'] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

export const CONTACT_SUBJECT_LABELS: Record<ContactSubject, string> = {
  commande: 'Question sur une commande ou un retrait Toulouse',
  creation: 'Information sur nos agendas & calendriers 2027',
  rgpd: 'Demande RGPD (export / effacement)',
  autre: 'Autre demande',
};
