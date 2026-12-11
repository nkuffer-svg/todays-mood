/* Carte « Tableau de bord » de l'onglet Perso (version 8, partie A), repliée par défaut.
   Visible seulement quand Perso est déverrouillé ; ces chiffres ne sortent jamais de l'onglet. */
import { el, svg, icone, segments } from './ui.js';
import { depuisTexte, formatLong } from './jour.js';
import { cadranFixe } from './jauge.js';
import { phrase, legende, courbes, barres } from './ecran-tendances.js';
import { LIBELLES } from './donnees.js';
import { lune } from './astro.js';
import { PERIODES, MIN_JOURS, fichesDeLaPeriode, parSemaine } from './tendances.js';
import {
  energieDansLeTemps, happyDicky, happyDickyRecords, myLove, serieMyLove,
  energieHumeurSoir, energieSommeil, happyDickyLendemain, energieLune, energieMeteo,
} from './perso-stats.js';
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

/* ---------- D. Croisements privés (partie B) ---------- */

const motDe = (liste, m) => liste[Math.min(9, Math.max(1, Math.round(m))) - 1];
const fHumeur = (m) => `${nf.format(m)} · ${motDe(LIBELLES.humeur, m)}`;
const fQualite = (m) => `${nf.format(m)} · ${motDe(LIBELLES.sommeil, m)}`;
const fEnergie = (m) => nf.format(m);
const pasAssezCroisement = (n, quoi) => vide(`Pas encore assez de ${quoi} pour cette période (${n} / ${MIN_JOURS}).`);
const extremes = (groupes) => {
  const ok = groupes.filter((g) => g.moyenne != null).sort((a, b) => b.moyenne - a.moyenne);
  return ok.length >= 2 ? { haut: ok[0], bas: ok[ok.length - 1] } : null;
};

function blocEnergieHumeur(fiches) {
  const r = energieHumeurSoir(fiches);
  const titre = 'Énergie × humeur du soir';
  if (r.n < MIN_JOURS) return bloc(titre, pasAssezCroisement(r.n, 'jours avec énergie et humeur du soir'));
  const [bas, , haut] = r.groupes;
  let texte;
  if (haut.moyenne != null && bas.moyenne != null) {
    const d = haut.moyenne - bas.moyenne;
    texte = d >= 0.3
      ? `Les jours où le moteur monte dans les tours, ton humeur du soir est en moyenne de ${nf.format(haut.moyenne)}, contre ${nf.format(bas.moyenne)} les jours au ralenti (${signe(d)}). Tout se tient.`
      : d <= -0.3
        ? `Curieux : les jours au ralenti, ton humeur du soir est plus haute (${nf.format(bas.moyenne)} contre ${nf.format(haut.moyenne)}). La sérénité, ça compte aussi.`
        : `Moteur au ralenti ou dans les tours, ton humeur du soir reste à peu près la même (autour de ${nf.format(r.moyenne)}).`;
  } else {
    const e = extremes(r.groupes);
    texte = e && e.haut.moyenne - e.bas.moyenne >= 0.3
      ? `Ton humeur du soir est la plus haute les jours « ${e.haut.libelle.toLowerCase()} » (${nf.format(e.haut.moyenne)}, contre ${nf.format(e.bas.moyenne)}).`
      : 'Ton énergie reste souvent dans la même zone : encore un peu de variété avant de comparer.';
  }
  return bloc(titre, phrase(texte), barres(r.groupes, { reference: r.moyenne, format: fHumeur }),
    legende(['repere', 'ton humeur du soir moyenne']));
}

function blocEnergieSommeil(fiches) {
  const r = energieSommeil(fiches);
  const titre = 'Énergie × sommeil';
  if (r.n < MIN_JOURS) return bloc(titre, pasAssezCroisement(r.n, 'jours avec énergie et sommeil'));
  let texte;
  if (r.longues != null && r.courtes != null) {
    const d = r.longues - r.courtes;
    texte = d >= 0.3
      ? `Après une nuit d’au moins 7 h, le compte-tours monte en moyenne à ${nf.format(r.longues)}, contre ${nf.format(r.courtes)} après une nuit plus courte (${signe(d)}). Le sommeil, meilleur des carburants ?`
      : d <= -0.3
        ? `Étonnant : les nuits courtes ne freinent pas le moteur, au contraire (${nf.format(r.courtes)} contre ${nf.format(r.longues)} après les longues nuits).`
        : `La durée de la nuit ne change pas grand-chose au régime du moteur (autour de ${nf.format(r.moyenne)}).`;
  } else {
    texte = 'Il faut au moins 3 nuits de 7 h ou plus et 3 nuits plus courtes pour les comparer.';
  }
  return bloc(titre, phrase(texte),
    el('p', { class: 'sous-titre-champ' }, 'Selon la durée de la nuit'),
    barres(r.parDuree, { reference: r.moyenne, format: fEnergie }),
    el('p', { class: 'sous-titre-champ' }, 'Selon la qualité de la nuit'),
    barres(r.parQualite, { reference: r.moyenne, format: fEnergie }),
    legende(['repere', 'ton énergie moyenne']));
}

function avecSansBarres(r, format) {
  return barres([{ ...r.avec, libelle: 'Avec' }, { ...r.sans, libelle: 'Sans' }], { format });
}

function blocLendemain(fiches, toutes) {
  const r = happyDickyLendemain(fiches, toutes);
  const titre = 'Happy Dicky × lendemain';
  const parties = [];
  // D3. Humeur du lendemain matin
  if (r.humeur.n < MIN_JOURS) parties.push(el('p', { class: 'sous-titre-champ' }, 'Humeur du lendemain matin'), pasAssezCroisement(r.humeur.n, 'lendemains avec humeur du matin'));
  else {
    const d = r.humeur.ecart;
    const texte = d == null
      ? 'Il faut au moins 3 lendemains avec et 3 sans pour comparer ton humeur du matin.'
      : d >= 0.3
        ? `Le lendemain d’un Happy Dicky, ton humeur du matin est en moyenne de ${nf.format(r.humeur.avec.moyenne)}, contre ${nf.format(r.humeur.sans.moyenne)} les autres matins (${signe(d)}). Ça met de bonne humeur, apparemment.`
        : d <= -0.3
          ? `Le lendemain d’un Happy Dicky, ton humeur du matin est un peu plus basse (${signe(d)}) : la fatigue, peut-être ?`
          : 'Pas d’effet visible sur ton humeur du lendemain matin : ni euphorie, ni gueule de bois.';
    parties.push(el('p', { class: 'sous-titre-champ' }, 'Humeur du lendemain matin'), phrase(texte), avecSansBarres(r.humeur, fHumeur));
  }
  // D4. Qualité de la nuit qui suit
  if (r.sommeil.n < MIN_JOURS) parties.push(el('p', { class: 'sous-titre-champ' }, 'Qualité de la nuit qui suit'), pasAssezCroisement(r.sommeil.n, 'nuits notées'));
  else {
    const d = r.sommeil.ecart;
    const texte = d == null
      ? 'Il faut au moins 3 nuits après et 3 nuits sans pour comparer la qualité du sommeil.'
      : d >= 0.3
        ? `Et la nuit qui suit est meilleure : qualité ${nf.format(r.sommeil.avec.moyenne)} contre ${nf.format(r.sommeil.sans.moyenne)} (${signe(d)}). Le meilleur des somnifères ?`
        : d <= -0.3
          ? `La nuit qui suit est un peu moins bonne (${nf.format(r.sommeil.avec.moyenne)} contre ${nf.format(r.sommeil.sans.moyenne)}).`
          : 'La qualité de la nuit qui suit n’en est pas changée.';
    parties.push(el('p', { class: 'sous-titre-champ' }, 'Qualité de la nuit qui suit'), phrase(texte), avecSansBarres(r.sommeil, fQualite));
  }
  return bloc(titre, ...parties,
    el('p', { class: 'discret note-tendance' }, '« Avec » : le lendemain d’un jour avec au moins un Happy Dicky (bouton 1 ou 2).'));
}

function blocEnergieMeteo(fiches) {
  const r = energieMeteo(fiches);
  const titre = 'Énergie × météo';
  if (r.n < MIN_JOURS) return bloc(titre, pasAssezCroisement(r.n, 'jours avec énergie et météo'));
  const ok = r.parTemps.filter((t) => t.moyenne != null);
  const meilleur = [...ok].sort((a, b) => b.moyenne - a.moyenne)[0];
  const pire = [...ok].sort((a, b) => a.moyenne - b.moyenne)[0];
  const morceaux = [];
  if (meilleur && meilleur.moyenne - r.moyenne >= 0.3) {
    morceaux.push(meilleur.cle === 'bise'
      ? `Les jours de bise, le moteur tourne à ${nf.format(meilleur.moyenne)} (${signe(meilleur.moyenne - r.moyenne)} par rapport à ta moyenne). On se réchauffe comme on peut.`
      : `Les jours de ${meilleur.libelle.toLowerCase()}, le moteur tourne à ${nf.format(meilleur.moyenne)} (${signe(meilleur.moyenne - r.moyenne)} par rapport à ta moyenne de ${nf.format(r.moyenne)}).`);
  }
  if (pire && pire !== meilleur && pire.moyenne - r.moyenne <= -0.3) {
    morceaux.push(`Par temps de ${pire.libelle.toLowerCase()}, il descend à ${nf.format(pire.moyenne)} (${signe(pire.moyenne - r.moyenne)}).`);
  }
  if (!morceaux.length) morceaux.push(`Beau temps ou pas, le régime du moteur ne bouge guère (moyenne ${nf.format(r.moyenne)}).`);
  return bloc(titre, phrase(morceaux.join(' ')),
    el('p', { class: 'sous-titre-champ' }, 'Selon le temps'),
    barres(r.parTemps, { reference: r.moyenne, format: fEnergie }),
    el('p', { class: 'sous-titre-champ' }, 'Selon la température max'),
    barres(r.parTemperature, { reference: r.moyenne, format: fEnergie }),
    legende(['repere', 'ton énergie moyenne']));
}

function blocEnergieLune(fiches) {
  const r = energieLune(fiches, (d) => lune(d).phase);
  const titre = 'Énergie × lune';
  if (r.n < MIN_JOURS) return bloc(titre, pasAssezCroisement(r.n, 'jours notés'));
  const pleine = r.moments.find((m) => m.cle === 'pleine');
  let texte;
  if (pleine.moyenne == null) texte = 'Encore quelques pleines lunes avant de savoir si tu hurles à la lune.';
  else {
    const d = pleine.moyenne - r.moyenne;
    texte = d >= 0.3
      ? `Les jours de pleine lune, le compte-tours grimpe à ${nf.format(pleine.moyenne)} (${signe(d)} par rapport à ta moyenne). Instinct de loup-garou ?`
      : d <= -0.3
        ? `À la pleine lune, le moteur se calme (${nf.format(pleine.moyenne)}, ${signe(d)}). Loup-garou, oui, mais en pantoufles.`
        : `La pleine lune ne change rien au régime du moteur (${nf.format(pleine.moyenne)}) : pas de loup-garou ici.`;
  }
  return bloc(titre, phrase(texte),
    barres(r.moments, { reference: r.moyenne, format: fEnergie }),
    legende(['repere', 'ton énergie moyenne']),
    el('p', { class: 'discret note-tendance' }, 'Pour rire : la lune n’y est très probablement pour rien.'));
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
      blocMyLove(fiches, toutes, fin, ctx),
      el('section', { class: 'bloc-perso intro-croisements' },
        el('h3', {}, 'Croisements'),
        el('p', { class: 'discret note-tendance' }, 'Des moyennes calculées sur tes propres jours : elles montrent des tendances, pas des causes.')),
      blocEnergieHumeur(fiches),
      blocEnergieSommeil(fiches),
      blocLendemain(fiches, toutes),
      blocEnergieMeteo(fiches),
      blocEnergieLune(fiches));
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

