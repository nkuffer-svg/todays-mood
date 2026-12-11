/* Écran « Tendances » (version 7) : graphiques qui croisent les données, dessinés sans bibliothèque.
   Accessible depuis l'Historique. Chaque graphique est accompagné d'une phrase simple. */
import { el, svg, icone, segments } from './ui.js';
import { ouvrirEcran } from './ecran.js';
import { depuisTexte } from './jour.js';
import {
  PERIODES, MIN_JOURS, MIN_PAR_GROUPE, fichesDeLaPeriode, motHumeur,
  humeurMeteo, matinSoir, parSemaine, accordsDansLeTemps, sommeilHumeur,
  activiteHumeur, luneHumeur, maisonPoele,
} from './tendances.js';
import { lune } from './astro.js';

const nf = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtJour = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'short' });
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const signe = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + nf.format(Math.abs(x));
const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/* ---------- Petits composants ---------- */

function carteTendance(titre, nomIcone, ...contenu) {
  return el('section', { class: 'carte carte-tendance' },
    el('h2', {}, nomIcone ? icone(nomIcone, 'icone-titre') : null, titre),
    ...contenu.filter(Boolean));
}

export const phrase = (texte) => el('p', { class: 'phrase-tendance' }, texte);

function pasAssez(n, quoi = 'jours') {
  return el('p', { class: 'etat-vide' }, `Pas encore assez de ${quoi} pour cette période (${n} / ${MIN_JOURS}). Reviens dans quelques jours, ou choisis une période plus longue.`);
}

/**
 * Barres horizontales sur une échelle min → max, avec un repère (la moyenne générale).
 * items : [{ libelle, moyenne|null, n, icone? }]
 */
export function barres(items, { min = 1, max = 9, reference = null, format = (m) => `${nf.format(m)} · ${motHumeur(m)}` } = {}) {
  const position = (v) => `${Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100))}%`;
  return el('ul', { class: 'barres-tendance' }, ...items.map((it) => el('li', {},
    el('span', { class: 'barre-libelle' }, it.icone ? icone(it.icone, 'petite') : null, it.libelle),
    el('span', { class: 'barre-piste' + (it.moyenne == null ? ' vide' : '') },
      it.moyenne != null ? el('span', { class: 'barre-remplie', style: `width:${position(it.moyenne)}` }) : null,
      reference != null ? el('span', { class: 'barre-repere', style: `left:${position(reference)}`, title: 'Ta moyenne' }) : null),
    el('span', { class: 'barre-valeur' },
      it.moyenne != null ? format(it.moyenne) : (it.n ? `${it.n} j, pas assez` : 'aucun jour'),
      it.moyenne != null ? el('small', {}, ` · ${it.n} j`) : null))));
}

export function legende(...entrees) {
  return el('p', { class: 'legende-tendance' }, ...entrees.flatMap(([classe, texte]) => [el('span', { class: 'puce-legende ' + classe }), texte]));
}

/** Courbes dans le temps (une ou plusieurs séries), y de ymin à ymax. Les trous ne sont pas reliés. */
export function courbes(points, series, { ymin = 1, ymax = 9, graduations = [3, 6, 9], hauteur = 150, marques = null, format = String } = {}) {
  const L = 320;
  const H = hauteur;
  const g = 26; // marge gauche (graduations)
  const b = 18; // marge basse (dates)
  const n = points.length;
  const x = (i) => g + (n <= 1 ? (L - g) / 2 : (i / (n - 1)) * (L - g - 6));
  const y = (v) => 6 + (1 - (v - ymin) / (ymax - ymin)) * (H - b - 12);
  const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'graphique-tendance', role: 'img' });
  for (const v of graduations) {
    s.append(svg('line', { x1: g, x2: L, y1: y(v), y2: y(v), class: 'grille' }),
      svg('text', { x: g - 6, y: y(v) + 4, class: 'graduation' }, format(v)));
  }
  // Repères sous la courbe (ex. jours de feu) : petits traits orange au pied du graphique.
  if (marques) {
    points.forEach((p, i) => {
      if (marques[i]) s.append(svg('line', { x1: x(i), x2: x(i), y1: H - b - 5, y2: H - b + 1, class: 'marque' }));
    });
  }
  for (const serie of series) {
    let d = '';
    let ouvert = false;
    points.forEach((p, i) => {
      const v = p[serie.champ];
      if (v == null) { ouvert = false; return; }
      d += `${ouvert ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
      ouvert = true;
    });
    if (d) s.append(svg('path', { d, class: 'courbe ' + serie.classe }));
    if (n <= 40) {
      points.forEach((p, i) => { if (p[serie.champ] != null) s.append(svg('circle', { cx: x(i), cy: y(p[serie.champ]), r: 2.4, class: 'point ' + serie.classe })); });
    }
  }
  if (n) {
    const premier = points[0].date;
    const dernier = points[n - 1].date;
    s.append(svg('text', { x: g, y: H - 3, class: 'date-axe debut' }, fmtJour.format(depuisTexte(premier))));
    if (n > 1) s.append(svg('text', { x: L - 2, y: H - 3, class: 'date-axe fin' }, fmtJour.format(depuisTexte(dernier))));
  }
  s.setAttribute('aria-label', series.map((x2) => x2.nom).join(' et ') + ` sur ${n} ${n > 1 ? 'points' : 'point'}`);
  return s;
}

/* ---------- 1. Humeur × météo ---------- */

function carteMeteo(fiches) {
  const r = humeurMeteo(fiches);
  if (r.n < MIN_JOURS) return carteTendance('Humeur × météo', 'soleil', pasAssez(r.n, 'jours avec humeur et météo'));
  const avecMoyenne = r.parTemps.filter((t) => t.moyenne != null);
  const meilleur = [...avecMoyenne].sort((a, b) => b.moyenne - a.moyenne)[0];
  const pire = [...avecMoyenne].sort((a, b) => a.moyenne - b.moyenne)[0];
  const morceaux = [];
  if (meilleur && meilleur.moyenne - r.moyenne >= 0.3) {
    morceaux.push(`Les jours de ${lowerFirst(meilleur.libelle)}, ton humeur est en moyenne de ${nf.format(meilleur.moyenne)} (${motHumeur(meilleur.moyenne)}), soit ${signe(meilleur.moyenne - r.moyenne)} par rapport à ta moyenne de ${nf.format(r.moyenne)}.`);
  }
  if (pire && pire !== meilleur && pire.moyenne - r.moyenne <= -0.3) {
    morceaux.push(`Les jours de ${lowerFirst(pire.libelle)}, elle descend à ${nf.format(pire.moyenne)} (${signe(pire.moyenne - r.moyenne)}).`);
  }
  if (!morceaux.length) morceaux.push(`Pour l’instant, le temps ne semble pas changer grand-chose à ton humeur (moyenne ${nf.format(r.moyenne)}, ${motHumeur(r.moyenne)}).`);
  return carteTendance('Humeur × météo', 'soleil',
    phrase(morceaux.join(' ')),
    el('h3', { class: 'sous-titre-champ' }, 'Selon le temps de la journée'),
    barres(r.parTemps, { reference: r.moyenne }),
    el('h3', { class: 'sous-titre-champ' }, 'Selon la température maximale'),
    barres(r.parTemperature, { reference: r.moyenne }),
    legende(['repere', 'ta moyenne sur la période']));
}

/* ---------- 2. Matin × soir ---------- */

function carteMatinSoir(fiches) {
  const r = matinSoir(fiches);
  if (r.points.length < MIN_JOURS) return carteTendance('Matin × soir', 'coucher', pasAssez(r.points.length));
  let texte;
  if (r.n < MIN_PAR_GROUPE) texte = 'Note ton humeur le matin et le soir pour voir si tes journées te remontent.';
  else if (r.ecart >= 0.2) texte = `Tes journées te remontent : ton humeur du soir est plus haute que celle du matin ${pct(r.monte, r.n)} % des jours (${signe(r.ecart)} en moyenne).`;
  else if (r.ecart <= -0.2) texte = `Tes journées te fatiguent un peu : ton humeur du soir est plus basse que celle du matin ${pct(r.baisse, r.n)} % des jours (${signe(r.ecart)} en moyenne).`;
  else texte = `Matin et soir se ressemblent : en moyenne ${nf.format(r.moyenneMatin ?? 0)} le matin, ${nf.format(r.moyenneSoir ?? 0)} le soir.`;
  // Au-delà de 60 jours, une moyenne par semaine reste lisible.
  const lisse = r.points.length > 60;
  const points = lisse ? parSemaine(r.points, ['matin', 'soir']) : r.points;
  return carteTendance('Matin × soir', 'coucher',
    phrase(texte),
    courbes(points, [{ champ: 'matin', classe: 'matin', nom: 'Humeur du matin' }, { champ: 'soir', classe: 'soir', nom: 'Humeur du soir' }]),
    legende(['matin', 'Matin'], ['soir', 'Soir']),
    lisse ? el('p', { class: 'discret note-tendance' }, 'Moyenne par semaine (période longue).') : null,
    r.n >= MIN_PAR_GROUPE ? el('dl', { class: 'totaux' },
      el('div', {}, el('dt', {}, 'Ça monte'), el('dd', {}, `${pct(r.monte, r.n)} %`)),
      el('div', {}, el('dt', {}, 'Pareil'), el('dd', {}, `${pct(r.egal, r.n)} %`)),
      el('div', {}, el('dt', {}, 'Ça baisse'), el('dd', {}, `${pct(r.baisse, r.n)} %`))) : null);
}

/* ---------- 3. Accords dans le temps ---------- */

function fleche(t) {
  if (t == null) return '';
  return t >= 0.15 ? ' ↗' : t <= -0.15 ? ' ↘' : ' →';
}

function carteAccords(fiches) {
  const accords = accordsDansLeTemps(fiches);
  const total = Math.max(...accords.map((a) => a.n));
  if (total < MIN_JOURS) return carteTendance('Les accords dans le temps', 'feuille', pasAssez(total, 'jours avec les accords'));
  const notes = accords.filter((a) => a.n >= MIN_PAR_GROUPE);
  const fort = [...notes].sort((a, b) => b.moyenne - a.moyenne)[0];
  const faible = [...notes].sort((a, b) => a.moyenne - b.moyenne)[0];
  const progres = notes.filter((a) => a.tendance != null && a.tendance >= 0.15).map((a) => a.nom);
  const morceaux = [];
  if (fort && faible && fort !== faible && fort.moyenne - faible.moyenne >= 0.2) {
    morceaux.push(`Ton point fort : ${fort.nom} (${nf.format(fort.moyenne)} / 3). À travailler : ${faible.nom} (${nf.format(faible.moyenne)} / 3).`);
  } else if (fort) {
    morceaux.push(`Tes quatre accords sont au même niveau, autour de ${nf.format(fort.moyenne)} / 3.`);
  }
  if (progres.length) morceaux.push(`En progrès : ${progres.join(', ')}.`);
  return carteTendance('Les accords dans le temps', 'feuille',
    phrase(morceaux.join(' ')),
    el('ul', { class: 'accords-tendance' }, ...accords.map((a) => el('li', {},
      el('div', { class: 'accord-tendance-tete' },
        el('span', { class: 'accord-nom' }, a.nom),
        el('span', { class: 'accord-moyenne' }, a.moyenne == null ? '—' : `${nf.format(a.moyenne)} / 3${fleche(a.tendance)}`)),
      a.semaines.length >= 2
        ? courbes(a.semaines, [{ champ: 'v', classe: 'accord', nom: a.nom }], { ymin: 1, ymax: 3, graduations: [1, 2, 3], hauteur: 70 })
        : el('p', { class: 'discret' }, 'Pas encore assez de semaines.')))),
    el('p', { class: 'discret note-tendance' }, 'Moyenne par semaine : 3 = Bon, 2 = Moyen, 1 = Pas bon. La flèche compare la seconde moitié de la période à la première.'));
}

/* ---------- 4. Sommeil × humeur ---------- */

function carteSommeil(fiches) {
  const r = sommeilHumeur(fiches);
  if (r.n < MIN_JOURS) return carteTendance('Sommeil × humeur', 'reveil', pasAssez(r.n, 'nuits notées avec l’humeur du matin'));
  let texte;
  if (r.longues != null && r.courtes != null) {
    const d = r.longues - r.courtes;
    texte = d >= 0.3
      ? `Après une nuit d’au moins 7 h, ton humeur du matin est en moyenne plus haute de ${nf.format(d)} (${nf.format(r.longues)} contre ${nf.format(r.courtes)}).`
      : d <= -0.3
        ? `Étonnant : après une nuit d’au moins 7 h, ton humeur du matin est en moyenne plus basse de ${nf.format(-d)} (${nf.format(r.longues)} contre ${nf.format(r.courtes)}).`
        : 'Pour l’instant, la durée de la nuit ne change pas vraiment ton humeur du matin.';
  } else {
    texte = 'Il faut quelques nuits courtes et quelques nuits d’au moins 7 h pour les comparer.';
  }
  return carteTendance('Sommeil × humeur', 'reveil',
    phrase(texte),
    el('h3', { class: 'sous-titre-champ' }, 'Humeur du matin selon la durée de la nuit'),
    barres(r.parDuree, { reference: r.moyenne }),
    el('h3', { class: 'sous-titre-champ' }, 'Selon la qualité de la nuit'),
    barres(r.parQualite, { reference: r.moyenne }),
    legende(['repere', 'ton humeur du matin moyenne']));
}

/* ---------- 6. Activité × humeur ---------- */

function carteActivite(fiches, marches) {
  const r = activiteHumeur(fiches, marches);
  if (r.n < MIN_JOURS) return carteTendance('Activité × humeur', 'botte', pasAssez(r.n, 'jours avec ton humeur'));
  const comparables = r.activites.filter((a) => a.ecart != null);
  const meilleure = [...comparables].sort((a, b) => b.ecart - a.ecart)[0];
  const pire = [...comparables].sort((a, b) => a.ecart - b.ecart)[0];
  const morceaux = [];
  if (meilleure && meilleure.ecart >= 0.3) {
    morceaux.push(`Les jours avec ${lowerFirst(meilleure.libelle)}, ton humeur est en moyenne plus haute de ${nf.format(meilleure.ecart)} (${nf.format(meilleure.avec.moyenne)} contre ${nf.format(meilleure.sans.moyenne)}).`);
  }
  if (pire && pire !== meilleure && pire.ecart <= -0.3) {
    morceaux.push(`Avec ${lowerFirst(pire.libelle)}, elle est un peu plus basse (${signe(pire.ecart)}) : peut-être que c’est ce qui te fait du bien les jours moins faciles ?`);
  }
  if (!morceaux.length) {
    morceaux.push(comparables.length
      ? 'Pour l’instant, tes activités ne changent pas grand-chose à ton humeur moyenne.'
      : 'Il faut quelques jours avec et quelques jours sans chaque activité pour les comparer.');
  }
  return carteTendance('Activité × humeur', 'botte',
    phrase(morceaux.join(' ')),
    ...r.activites.map((a) => el('div', { class: 'bloc-activite' },
      el('h3', { class: 'sous-titre-champ' }, icone(a.icone, 'petite'), ` ${a.libelle}`,
        a.ecart != null ? el('span', { class: 'ecart-activite' + (a.ecart >= 0.3 ? ' plus' : a.ecart <= -0.3 ? ' moins' : '') }, ` ${signe(a.ecart)}`) : null),
      barres([{ libelle: 'Avec', ...a.avec }, { libelle: 'Sans', ...a.sans }], { reference: r.moyenne }))),
    legende(['repere', 'ton humeur moyenne']));
}

/* ---------- 7. Lune et humeur ---------- */

function carteLune(fiches) {
  const r = luneHumeur(fiches, (d) => lune(d).phase);
  if (r.n < MIN_JOURS) return carteTendance('Lune et humeur', 'croissant', pasAssez(r.n, 'jours avec ton humeur'));
  const pleine = r.moments.find((m) => m.cle === 'pleine');
  let texte;
  if (pleine.moyenne == null) texte = 'Encore quelques pleines lunes avant de se prononcer sur ta part de loup-garou.';
  else {
    const d = pleine.moyenne - r.moyenne;
    texte = d >= 0.3
      ? `Les jours de pleine lune, ton humeur grimpe à ${nf.format(pleine.moyenne)} (${signe(d)} par rapport à ta moyenne). Coïncidence… ou loup-garou ?`
      : d <= -0.3
        ? `Les jours de pleine lune, ton humeur descend à ${nf.format(pleine.moyenne)} (${signe(d)}). Ferme bien les volets.`
        : `La pleine lune n’a aucun effet visible sur ton humeur (${nf.format(pleine.moyenne)}) : tu n’es pas un loup-garou, désolé.`;
  }
  return carteTendance('Lune et humeur', 'croissant',
    phrase(texte),
    barres(r.moments, { reference: r.moyenne }),
    legende(['repere', 'ton humeur moyenne']),
    el('p', { class: 'discret note-tendance' }, 'Pour rire : la lune n’y est très probablement pour rien.'));
}

/* ---------- 8. Maison et poêle ---------- */

const nfTemp = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function carteMaison(fiches) {
  const r = maisonPoele(fiches);
  if (r.n < MIN_JOURS) return carteTendance('La maison et le poêle', 'maison', pasAssez(r.n, 'relevés de la maison'));
  let texte;
  if (r.avecFeu != null && r.sansFeu != null) {
    const d = r.avecFeu - r.sansFeu;
    texte = `Les soirs avec feu, il fait en moyenne ${nfTemp.format(r.avecFeu)}° à 20\u00a0h, contre ${nfTemp.format(r.sansFeu)}° les soirs sans (${d >= 0 ? '+' : '−'}${nfTemp.format(Math.abs(d))}°).`;
  } else if (r.feux === 0) {
    texte = `Aucun feu sur cette période : la maison a oscillé entre ${nfTemp.format(r.min)}° et ${nfTemp.format(r.max)}°.`;
  } else {
    texte = 'Il faut au moins 3 soirs avec feu et 3 soirs sans pour les comparer.';
  }
  const bas = Math.floor(r.min) - 1;
  const haut = Math.ceil(r.max) + 1;
  const milieu = Math.round((bas + haut) / 2);
  const lisse = r.points.length > 120;
  const points = lisse ? parSemaine(r.points, ['matin', 'soir']) : r.points;
  return carteTendance('La maison et le poêle', 'maison',
    phrase(texte),
    courbes(points, [{ champ: 'matin', classe: 'matin', nom: 'Maison à 7 h' }, { champ: 'soir', classe: 'soir', nom: 'Maison à 20 h' }],
      { ymin: bas, ymax: haut, graduations: [bas + 1, milieu, haut - 1], format: (v) => `${v}°`, marques: lisse ? null : points.map((p) => p.feu) }),
    legende(['matin', 'À 7 h'], ['soir', 'À 20 h'], ...(lisse ? [] : [['feu', 'Jour de feu']])),
    lisse ? el('p', { class: 'discret note-tendance' }, 'Moyenne par semaine (période longue).') : null,
    el('dl', { class: 'totaux' },
      el('div', {}, el('dt', {}, 'Plus froid'), el('dd', {}, `${nfTemp.format(r.min)}°`)),
      el('div', {}, el('dt', {}, 'Plus chaud'), el('dd', {}, `${nfTemp.format(r.max)}°`)),
      el('div', {}, el('dt', {}, 'Jours de feu'), el('dd', {}, String(r.feux)))),
    el('p', { class: 'discret note-tendance' }, 'Comparaison simple, sans tenir compte du temps dehors : la carte L’effet poêle (What’s up) compare les soirs à température extérieure égale.'));
}

/* ---------- Écran ---------- */

export async function ouvrirTendances({ aujourdhui }) {
  const { corps } = ouvrirEcran({ titre: 'Tendances', classe: 'ecran-tendances' });
  const zone = el('div', { class: 'tendances-contenu' });
  let periode = '90';

  async function dessiner() {
    const [toutes, toutesMarches] = await Promise.all([TMDB.tout('fiches'), TMDB.tout('marches')]);
    const fiches = fichesDeLaPeriode(toutes, periode, aujourdhui);
    const debut = fiches.length ? fiches[0].date : aujourdhui;
    const marches = toutesMarches.filter((m) => m.date >= debut && m.date <= aujourdhui);
    zone.replaceChildren(
      carteMeteo(fiches),
      carteMatinSoir(fiches),
      carteAccords(fiches),
      carteSommeil(fiches),
      carteActivite(fiches, marches),
      carteLune(fiches),
      carteMaison(fiches));
  }

  corps.append(
    segments({
      etiquette: 'Période', obligatoire: true, valeur: periode,
      options: PERIODES.map((p) => ({ valeur: p.valeur, libelle: p.libelle })),
      onChange: (v) => { periode = v; dessiner(); },
    }),
    el('p', { class: 'discret avertissement-tendances' },
      `Des moyennes calculées sur tes propres jours : elles montrent des tendances, pas des causes. Une moyenne n’apparaît qu’à partir de ${MIN_PAR_GROUPE} jours.`),
    zone);
  await dessiner();
}
