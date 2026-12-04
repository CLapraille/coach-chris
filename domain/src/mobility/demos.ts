import { byCode } from './library.ts';

/**
 * Démonstrations des exercices de renforcement et de mobilité (D167) : animation du mannequin (D80) quand une
 * figure existe, et toujours un lien de recherche vidéo. Le lien est une recherche, pas une vidéo choisie :
 * Claude ne regarde pas les vidéos et ne peut pas en garantir une.
 */

/** Nom d'exercice (plan Claude ou bibliothèque) → code de la figure animée, du plus précis au plus général. */
const FIGURES: [RegExp, string][] = [
  [/fente (statique|arrière)|fentes? marchées?/, 'X1'],
  [/squat/, 'X2'],
  [/soulevé de terre roumain/, 'X3'],
  [/^mont[ée]+s? (de )?mollet.*genou fléchi/, 'X4'],
  [/^mont[ée]+s? (de )?mollet|descente lente sur une marche/, 'C6'],
  // Variantes de nom courantes (D201) : mollets excentriques, élévations, relevés de mollets.
  [
    /mollets?.*excentrique|excentrique.*mollets?|(élévations?|relevés?|extensions?) (de |des )?mollets?/,
    'C6',
  ],
  [/montées? sur (les )?pointes/, 'X5'],
  [/tibial/, 'X6'],
  [/pont fessier unipodal|pont fessier sur une jambe/, 'X7'],
  [/pont fessier|hip thrust/, 'H9'],
  [/planche latérale|gainage latéral/, 'X8'],
  [/dead bug/, 'X9'],
  [/bird dog/, 'X10'],
  [/glissement nerveux.*assis/, 'X11'],
  [/glissement nerveux.*allongé/, 'X12'],
  [/sciatique/, 'X11'],
  [/marche latérale/, 'X13'],
  [/montées de genoux|genoux hauts/, 'X14'],
  [/respiration ventrale/, 'X15'],
  [/genou au mur/, 'C1'],
  [/balancier.*latéra/, 'H12'],
  [/balancier/, 'H11'],
  [/mollet et soléaire/, 'C2'],
  [/soléaire/, 'C3'],
  [/étirement (du )?mollet|mollet jambe tendue/, 'C2'],
  [/fléchisseur de hanche|fente basse/, 'H2'],
  [/balle sous le pied|fascia plantaire|aponévrose|rouler? (la )?plante/, 'P4'],
  [/quadriceps/, 'G1'],
  [/^chat-vache$/, 'T1'],
  [/90\/90/, 'H1'],
  [/pied court|doming|voûte plantaire/, 'P3'],
  [/équilibre (unipodal|sur une jambe)/, 'C5'],
  [/écarter les orteils/, 'P2'],
  [/gros orteil|hallux|(relevés?|extensions?) (des |d')?orteils/, 'P1'],
  [/orteils retournés/, 'P5'],
  [/clamshell/, 'H10'],
  [/pigeon/, 'H5'],
  [/couch stretch/, 'H3'],
  [/essuie-glace/, 'H4'],
  [/grenouille/, 'H6'],
  [/fente latérale/, 'H7'],
  [/fentes?/, 'X1'],
  [/cercles de hanche/, 'H8'],
  [/cercles de cheville/, 'C4'],
  [/glissés de talon/, 'G2'],
  [/ischios.*sangle/, 'G3'],
  [/charnière de hanche/, 'G4'],
  [/livre ouvert/, 'T2'],
  [/jambes au mur/, 'R1'],
];

/** Figures dessinées pour le plan Claude (D167), listées dans la bibliothèque de démonstrations, avec leur consigne (D202). */
export const PLAN_FIGURES: { code: string; name: string; instruction: string }[] = [
  {
    code: 'X1',
    name: 'Fente (statique, arrière, marchée)',
    instruction:
      'Grand pas, descends le genou arrière vers le sol sans le poser, buste droit. Genou avant au-dessus de la cheville ; remonte en poussant dans le talon avant.',
  },
  {
    code: 'X2',
    name: 'Squat poids du corps',
    instruction:
      'Pieds largeur de hanches, hanches en arrière comme pour t’asseoir, genoux dans l’axe des pieds, talons au sol, dos droit. Descends tant que tu restes gainé.',
  },
  {
    code: 'X3',
    name: 'Soulevé de terre roumain sur une jambe',
    instruction:
      'Sur une jambe, genou légèrement fléchi : bascule le buste en avant en tendant l’autre jambe derrière, dos plat, bassin horizontal. Remonte en serrant le fessier.',
  },
  {
    code: 'X4',
    name: 'Montée mollet genou fléchi (soléaire)',
    instruction:
      'Sur une marche, genou plié d’environ 30° : monte sur la pointe, puis redescends lentement sous le niveau de la marche. Le genou reste plié tout du long.',
  },
  {
    code: 'X5',
    name: 'Montées sur pointes',
    instruction:
      'Debout, monte sur la pointe des pieds, poids sur le gros orteil, tiens une seconde, redescends lentement.',
  },
  {
    code: 'X6',
    name: 'Relevés tibial dos au mur',
    instruction:
      'Dos au mur, talons à 20–30 cm du mur, jambes tendues : relève la pointe des pieds le plus haut possible, puis repose lentement.',
  },
  {
    code: 'X7',
    name: 'Pont fessier sur une jambe',
    instruction:
      'Sur le dos, un pied au sol, l’autre jambe tendue en l’air : monte le bassin en poussant dans le talon jusqu’à aligner épaule, hanche et genou, bassin horizontal.',
  },
  {
    code: 'X8',
    name: 'Planche latérale',
    instruction:
      'Sur le côté, coude sous l’épaule, jambes tendues l’une sur l’autre : monte le bassin pour aligner chevilles, hanches et épaules, sans laisser tomber la hanche. Plus facile : genoux au sol.',
  },
  {
    code: 'X9',
    name: 'Dead bug',
    instruction:
      'Sur le dos, bras vers le plafond, hanches et genoux à 90°. Allonge un bras derrière la tête et la jambe opposée sans toucher le sol, bas du dos plaqué au sol ; expire en allongeant, alterne.',
  },
  {
    code: 'X10',
    name: 'Bird dog',
    instruction:
      'À quatre pattes, mains sous les épaules, genoux sous les hanches : tends un bras devant et la jambe opposée derrière, dos plat, bassin immobile. Tiens 2 s, reviens, alterne.',
  },
  {
    code: 'X11',
    name: 'Glissement nerveux sciatique assis',
    instruction:
      'Assis au bord d’une chaise, dos arrondi : tends la jambe en relevant la tête, puis plie-la en baissant la tête. Mouvement fluide, sans douleur ni fourmillement qui dure.',
  },
  {
    code: 'X12',
    name: 'Glissement nerveux sciatique allongé',
    instruction:
      'Sur le dos, tiens la cuisse à la verticale : tends la jambe jusqu’à une légère tension derrière la cuisse, puis plie-la. Sans forcer, sans douleur ni fourmillement qui dure.',
  },
  {
    code: 'X13',
    name: 'Marche latérale élastique',
    instruction:
      'Élastique au-dessus des genoux, en demi-flexion : pas chassés sur le côté, élastique toujours tendu, genoux poussés vers l’extérieur, buste stable.',
  },
  {
    code: 'X14',
    name: 'Montées de genoux sur place',
    instruction:
      'Sur place, monte les genoux à hauteur de hanche en alternant, appuis sur l’avant du pied, bras qui accompagnent.',
  },
  {
    code: 'X15',
    name: 'Respiration ventrale',
    instruction:
      'Sur le dos, genoux pliés, une main sur le ventre, l’autre sur la poitrine : inspire par le nez en gonflant le ventre (la main du haut bouge peu), expire lentement par la bouche.',
  },
];

/** Consigne d'une figure (D202) : celle de la bibliothèque de mobilité, sinon celle des figures du plan. */
export function figureInstruction(code: string | undefined): string | undefined {
  if (!code) return undefined;
  return byCode.get(code)?.instruction ?? PLAN_FIGURES.find((f) => f.code === code)?.instruction;
}

/** Étapes d'échauffement cardio (marche, course, vélo, rameur) : pas des exercices à démontrer. */
const NOT_AN_EXERCISE =
  /^(marche( rapide)?|course.*|pédalage.*|rame.*|palier|accélérations|montée progressive)$/i;

export interface ExerciseDemo {
  /** Figure animée du mannequin, si l'exercice en a une. */
  figure?: string;
  /** Recherche YouTube de l'exercice (toujours présente). */
  videoUrl: string;
}

/** Démonstration d'un exercice ; `null` pour une étape cardio (marche, course, vélo, rameur). */
export function demoFor(name: string, code?: string): ExerciseDemo | null {
  const n = name.trim();
  if (!n || NOT_AN_EXERCISE.test(n)) return null;
  const key = n.toLowerCase();
  const figure = code ?? FIGURES.find(([re]) => re.test(key))?.[1];
  const query = `${n} exercice`;
  return {
    ...(figure && { figure }),
    videoUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
  };
}
