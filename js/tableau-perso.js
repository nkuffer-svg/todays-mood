/* Carte « Tableau de bord » de l'onglet Perso (version 8, partie A), repliée par défaut.
   Visible seulement quand Perso est déverrouillé ; ces chiffres ne sortent jamais de l'onglet. */
import { el, svg, icone, segments } from './ui.js';
import { depuisTexte, formatLong } from './jour.js';
import { cadranFixe } from './jauge.js';
import { phrase, legende, courbes } from './ecran-tendances.js';
import { PERIODES, MIN_JOURS, fichesDeLaPeriode, parSemaine } from './tendances.js';
import { energieDansLeTemps, happyDicky, happyDickyRecords, myLove, serieMyLove } from './perso-stats.js';
import { plaque } from './series.js';

const nf = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('fr-CH', { maximumFractionDigits: 0 });
const fmtJour = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'short' });
const fmtMois = new Intl.DateTimeFormat('fr-CH', { month: 'short' });
const fmtMoisAnnee = new Intl.DateTimeFormat('fr-CH', { month: 'long', year: 'numeric' });
const JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const signe = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + nf.format(Math.abs(x));
const fois = (n) => `${nf0.format(n)} fois`;

// État de la carte pendant la session (repliée par défaut ; repliée de nouveau au verrouillage).
let ouvert = false;
let periode = '90';
export function replierTableau() { ouvert = false; }

/* ---------- Petits composants ---------- */

function bloc(titre, ...contenu) {
  return el('section', { class: 'bloc-perso' }, el('h3', {}, titre), ...contenu.filter(Boolean));
}

const vide = (texte) => el('p', { class: 'etat-vide' }, texte);

/**
 * Colonnes verticales (une ou deux séries côte à côte). groupes : [{ libelle, valeurs: [a, b?] }]
 * classes : classe de chaque série (« creme », « laiton »).
 */
function colonnes(groupes, classes, { hauteur = 120, etiquette = '' } = {}) {
  const L = 320;
  const H = hauteur;
  const g = 22;
  const b = 18;
  const n = groupes.length;
  const max = Math.max(1, ...groupes.flatMap((x) => x.valeurs));
  const haut = Math.max(2, Math.ceil(max / 2) * 2); // graduations entières (moitié et haut)
  const larg = (L - g - 4) / Math.max(1, n);
  const ecart = Math.min(4, larg * 0.2);
  const barre = (larg - ecart) / classes.length;
  const y = (v) => 6 + (1 - v / haut) * (H - b - 10);
  const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'graphique-tendance colonnes-perso', role: 'img', 'aria-label': etiquette });
  for (const v of [haut / 2, haut]) {
    s.append(svg('line', { x1: g, x2: L, y1: y(v), y2: y(v), class: 'grille' }),
      svg('text', { x: g - 5, y: y(v) + 4, class: 'graduation' }, nf0.format(v)));
  }
  s.append(svg('line', { x1: g, x2: L, y1: y(0), y2: y(0), class: 'axe' }));
  const pasLibelle = Math.ceil(n / 8); // au plus 8 libellés sous l'axe
  groupes.forEach((gr, i) => {
    const x0 = g + i * larg + ecart / 2;
    gr.valeurs.forEach((v, k) => {
      if (!v) return;
      s.append(svg('rect', { x: x0 + k * barre, y: y(v), width: Math.max(1, barre - 1), height: y(0) - y(v), rx: 1.5, class: 'colonne ' + classes[k] }));
    });
    if (i % pasLibelle === 0) s.append(svg('text', { x: x0 + (larg - ecart) / 2, y: H - 4, class: 'date-axe centre' }, gr.libelle));
  });
  return s;
}

const libelleGroupe = (g, pas) => (pas === 'semaine' ? fmtJour.format(depuisTexte(g.debut)) : fmtMois.format(depuisTexte(g.debut)).replace('.', ''));

/* ---------- A. Énergie sexuelle ---------- */

function regime(m) {
  if (m < 3) return `Moteur au ralenti : ${nf.format(m)} de moyenne. Même les plus belles mécaniques ont besoin de repos.`;
  if (m < 5) return `Régime de balade : ${nf.format(m)} de moyenne. Ça ronronne gentiment.`;
  if (m < 7) return `Ça tourne rond : ${nf.format(m)} de moyenne, régime de croisière.`;
  if (m < 8) return `Ça monte dans les tours : ${nf.format(m)} de moyenne. Belle mécanique.`;
  return `Zone rouge : ${nf.format(m)} de moyenne. Surveille la température du moteur.`;
}

function blocEnergie(fiches, toutes, fin) {
  const r = energieDansLeTemps(fiches, toutes, fin);
  const tachy = el('div', { class: 'tachy-mois' },
    cadranFixe(r.moisCourant.moyenne),
    el('p', { class: 'tachy-legende' }, 'Moyenne du mois', el('br'),
      el('small', {}, r.moisCourant.moyenne == null ? `${r.moisCourant.n} j, pas assez` : `${r.moisCourant.n} jours notés`)));
  if (r.n < MIN_JOURS) {
    return bloc('Énergie sexuelle', tachy, vide(`Pas encore assez de jours notés sur cette période (${r.n} / ${MIN_JOURS}).`));
  }
  let fleche = '→';
  let suite = '';
  if (r.tendance != null && r.tendance >= 0.3) { fleche = '↗'; suite = ` Et ça grimpe : ${signe(r.tendance)} depuis le début de la période.`; }
  if (r.tendance != null && r.tendance <= -0.3) { fleche = '↘'; suite = ` Petit coup de mou (${signe(r.tendance)} depuis le début de la période) : le moteur a calé, il n’est pas cassé.`; }
  const lisse = r.points.length > 60;
  const points = lisse ? parSemaine(r.points, ['energie']) : r.points;
  return bloc('Énergie sexuelle',
    phrase(regime(r.moyenne) + suite),
    el('div', { class: 'energie-resume' },
      tachy,
      el('dl', { class: 'totaux totaux-energie' },
        el('div', {}, el('dt', {}, 'Moyenne'), el('dd', {}, `${nf.format(r.moyenne)} ${fleche}`)),
        el('div', {}, el('dt', {}, 'Jours notés'), el('dd', {}, String(r.n))))),
    courbes(points, [{ champ: 'energie', classe: 'soir', nom: 'Énergie sexuelle' }], { graduations: [3, 6, 9] }),
    lisse ? el('p', { class: 'discret note-tendance' }, 'Moyenne par semaine (période longue).') : null,
    r.tendance == null ? el('p', { class: 'discret note-tendance' }, 'La flèche apparaît à partir de 14 jours notés.') : null);
}

/* ---------- B. Happy Dicky ---------- */

function depuis(derniere, fin) {
  if (!derniere) return 'Jamais encore';
  const j = Math.round((Date.parse(fin) - Date.parse(derniere)) / 864e5);
  if (j === 0) return 'Aujourd’hui';
  if (j === 1) return 'Hier';
  return `Il y a ${j} jours`;
}

function blocHappyDicky(fiches, toutes, fin) {
  const r = happyDicky(fiches, fin);
  const rec = happyDickyRecords(toutes, fin);
  const records = el('dl', { class: 'totaux' },
    el('div', {}, el('dt', {}, 'Dernière fois'), el('dd', {}, depuis(rec.derniere, fin))),
    el('div', {}, el('dt', {}, 'Meilleur mois'), el('dd', {}, rec.meilleurMois ? fmtMoisAnnee.format(depuisTexte(rec.meilleurMois.mois + '-01')) : '–'),
      rec.meilleurMois ? el('dd', { class: 'detail' }, fois(rec.meilleurMois.n)) : null));
  if (!r.total) {
    return bloc('Happy Dicky', vide('Rien sur cette période. Le moteur attend son heure.'), records,
      el('p', { class: 'discret note-tendance' }, 'Dernière fois et meilleur mois : depuis le début.'));
  }
  const morceaux = [`${nf.format(r.parSemaine)} par semaine en moyenne sur la période (${nf0.format(r.total1)} au bouton\u00a01, ${nf0.format(r.total2)} au bouton\u00a02).`];
  const maxJour = Math.max(...r.joursSemaine);
  const prefere = r.joursSemaine.indexOf(maxJour);
  const exaequo = r.joursSemaine.filter((x) => x === maxJour).length > 1;
  if (r.total >= 5 && !exaequo) {
    morceaux.push(prefere >= 5
      ? `Ton jour préféré : le ${JOURS[prefere]}. Le week-end, le moteur tourne à plein régime.`
      : `Ton jour préféré : le ${JOURS[prefere]}. Qui l’eût cru, en pleine semaine !`);
  }
  if (rec.derniere && Math.round((Date.parse(fin) - Date.parse(rec.derniere)) / 864e5) > 14) morceaux.push('Le moteur refroidit… pense à le faire tourner de temps en temps.');
  return bloc('Happy Dicky',
    phrase(morceaux.join(' ')),
    colonnes(r.groupes.map((g) => ({ libelle: libelleGroupe(g, r.pas), valeurs: [g.h1, g.h2] })), ['creme', 'laiton'],
      { etiquette: `Happy Dicky 1 et 2 par ${r.pas}` }),
    legende(['matin', 'Happy Dicky 1'], ['soir', 'Happy Dicky 2']),
    el('p', { class: 'discret note-tendance' }, r.pas === 'semaine' ? 'Par semaine.' : 'Par mois.'),
    el('p', { class: 'sous-titre-champ' }, 'Par jour de la semaine'),
    colonnes(r.joursSemaine.map((v, i) => ({ libelle: JOURS[i].slice(0, 2), valeurs: [v] })), ['laiton'],
      { hauteur: 100, etiquette: 'Répartition par jour de la semaine' }),
    records,
    el('p', { class: 'discret note-tendance' }, 'Dernière fois et meilleur mois : depuis le début.'));
}

/* ---------- C. My Love ---------- */

function blocMyLove(fiches, toutes, fin, ctx) {
  const r = myLove(fiches, fin);
  const serie = plaque(serieMyLove(toutes, fin), 'My Love');
  if (!r.n) return bloc('My Love', serie, vide('Aucun mémo sur cette période.'));
  const morceaux = [`${r.n} ${r.n > 1 ? 'mémos' : 'mémo'} sur la période, dont ${r.favoris} en favori et ${r.piments} ${r.piments > 1 ? 'pimentés' : 'pimenté'}.`];
  if (r.n >= 3 && r.piments / r.n >= 0.3) morceaux.push('Ça chauffe : au moins un mémo sur trois est pimenté.');
  else if (r.n >= 3 && r.favoris / r.n >= 0.5) morceaux.push('Plus d’un mémo sur deux en favori : tu as la plume tendre.');
  const long = r.plusLong;
  return bloc('My Love',
    serie,
    phrase(morceaux.join(' ')),
    colonnes(r.groupes.map((g) => ({ libelle: libelleGroupe(g, r.pas), valeurs: [g.n] })), ['laiton'],
      { hauteur: 100, etiquette: `Mémos My Love par ${r.pas}` }),
    el('p', { class: 'discret note-tendance' }, r.pas === 'semaine' ? 'Mémos par semaine.' : 'Mémos par mois.'),
    el('dl', { class: 'totaux' },
      el('div', {}, el('dt', {}, 'Mémos'), el('dd', {}, String(r.n))),
      el('div', {}, el('dt', {}, 'Favoris'), el('dd', {}, String(r.favoris))),
      el('div', {}, el('dt', {}, 'Piment'), el('dd', {}, String(r.piments)))),
    el('div', { class: 'memo-long' },
      el('p', {}, 'Ton plus long mémo : ', el('strong', {}, `${nf0.format(long.mots)} mots`), `, ${formatLong(long.date, fin).replace(/^./, (c) => c.toLowerCase())}.`),
      el('button', { type: 'button', class: 'bouton petit discret', onClick: () => ctx.allerA(long.date, 'perso') }, 'Ouvrir')));
}

/* ---------- Carte ---------- */

export function carteTableauPerso(ctx) {
  const contenu = el('div', { class: 'tableau-perso-contenu' });
  const bouton = el('button', { type: 'button', class: 'tableau-perso-bascule', 'aria-expanded': String(ouvert) },
    el('span', {}, 'Tableau de bord'), icone(ouvert ? 'haut' : 'bas', 'petite'));
  const section = el('section', { class: 'carte tableau-perso' + (ouvert ? ' ouvert' : '') }, el('h2', {}, bouton), contenu);

  async function dessiner() {
    if (!ouvert) { contenu.replaceChildren(); return; }
    const fin = ctx.aujourdhui;
    // En simulation, la fiche affichée n'est pas enregistrée : on tient compte de ce qui est à l'écran.
    const toutes = (await ctx.fiches()).filter((f) => f.date !== ctx.fiche.date).concat([ctx.fiche])
      .filter((f) => f.date <= fin).sort((a, b) => (a.date < b.date ? -1 : 1));
    const fiches = fichesDeLaPeriode(toutes, periode, fin);
    contenu.replaceChildren(
      el('p', { class: 'discret avertissement-tendances' }, 'Rien que pour toi : ces chiffres restent dans cet onglet.'),
      segments({
        etiquette: 'Période', obligatoire: true, valeur: periode,
        options: PERIODES.map((p) => ({ valeur: p.valeur, libelle: p.libelle })),
        onChange: (v) => { periode = v; dessiner(); },
      }),
      blocEnergie(fiches, toutes, fin),
      blocHappyDicky(fiches, toutes, fin),
      blocMyLove(fiches, toutes, fin, ctx));
  }

  bouton.addEventListener('click', () => {
    ouvert = !ouvert;
    bouton.setAttribute('aria-expanded', String(ouvert));
    bouton.lastChild.replaceWith(icone(ouvert ? 'haut' : 'bas', 'petite'));
    section.classList.toggle('ouvert', ouvert);
    dessiner();
  });
  dessiner();
  return { noeud: section, rafraichir: () => { if (ouvert) dessiner(); } };
}

