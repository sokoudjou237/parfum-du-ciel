export const CONTACT_SUBJECTS = [
  'commande',
  'creation',
  'rgpd',
  'autre',
  'invitation',
  'question',
  'priere',
] as const;

export type ContactSubject = (typeof CONTACT_SUBJECTS)[number];

export const CONTACT_SUBJECT_LABELS: Record<ContactSubject, string> = {
  commande: 'Question sur une commande ou un retrait Toulouse',
  creation: 'Information sur nos agendas & calendriers 2027',
  rgpd: 'Demande RGPD (export / effacement)',
  autre: 'Autre demande',
  invitation: 'Inviter la servante Déborah Giroux',
  question: 'Poser une question au ministère',
  priere: 'Confier un sujet de prière',
};
