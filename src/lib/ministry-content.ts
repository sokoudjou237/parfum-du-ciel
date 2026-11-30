// Contenus statiques de l'accueil du ministère (sans I/O).
// Destinés à être déplacés en administration (Story 7.5).

export const MINISTRY_SUBTITLE = 'Ministère des Femmes';

export const MINISTRY_MISSION =
  'Un ministère de femmes ouvert aux hommes, pour soutenir les personnes brisées, en quête de reconstruction, et lever des acteurs de réveil pour enflammer le monde.';

export const MINISTRY_HOME_TITLE = 'PARFUM DU CIEL — Ministère de femmes ouvert aux hommes';

export const MINISTRY_HOME_DESCRIPTION =
  "Parfum du Ciel est un ministère de femmes ouvert aux hommes : soutenir les personnes brisées, accompagner la reconstruction et lever des acteurs de réveil.";

export const MINISTRY_QUOTE = {
  text: 'Le Seigneur dit une parole, et les messagères de bonnes nouvelles sont une grande armée',
  reference: 'Psaumes 68:11',
} as const;

export interface MinistryActivity {
  id: string;
  title: string;
  description: string;
  tone: 'gold' | 'rose';
}

export const MINISTRY_ACTIVITIES: readonly MinistryActivity[] = [
  {
    id: 'conferences',
    title: 'Conférences',
    description:
      'Des rassemblements pour entendre la Parole, être encouragé et repartir fortifié.',
    tone: 'gold',
  },
  {
    id: 'retraites-femmes',
    title: 'Retraites des femmes',
    description:
      'Des temps à l’écart pour se poser, être restaurée et se reconstruire dans la présence de Dieu.',
    tone: 'rose',
  },
  {
    id: 'retraites-chantres',
    title: 'Retraites des chantres',
    description:
      'Des retraites dédiées à celles et ceux qui conduisent la louange et l’adoration.',
    tone: 'gold',
  },
];
