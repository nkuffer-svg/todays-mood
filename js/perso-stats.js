/* Tableau de bord de l'onglet Perso (version 8) : calculs sur l'énergie sexuelle, Happy Dicky et My Love.
   Fonctions pures, sans affichage. Ces chiffres ne sont utilisés QUE dans l'onglet Perso déverrouillé :
   jamais dans Tendances, le bilan du dimanche, le livre de bord, les médailles ou les notifications. */
import { decaler, lundiDe } from './jour.js';

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const compte = (v) => num(v) ?? 0;
const moyenne = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const texteMemo = (f) => String(f.mylove ?? '').trim();

/** Premier jour de la période (la plus ancienne fiche pour « Tout »). */
export function debutPeriode(fiches, fin) {
  return fiches.length ? fiches[0].date : fin;
}

/**
 * Découpe [debut, fin] en semaines (lundi) ou en mois, selon la longueur.
 * Renvoie { pas: 'semaine' | 'mois', groupes: [{ cle, debut }] } dans l'ordre.
 */
export function decouper(debut, fin) {
  const jours = Math.round((Date.parse(fin) - Date.parse(debut)) / 864e5) + 1;
  const groupes = [];
  if (jours <= 100) {
    for (let d = lundiDe(debut); d <= fin; d = decaler(d, 7)) groupes.push({ cle: d, debut: d });
    return { pas: 'semaine', groupes };
  }
  let [a, m] = debut.slice(0, 7).split('-').map(Number);
  const finMois = fin.slice(0, 7);
  for (;;) {
    const cle = `${a}-${String(m).padStart(2, '0')}`;
    groupes.push({ cle, debut: cle + '-01' });
    if (cle >= finMois) break;
    m++;
    if (m > 12) { m = 1; a++; }
  }
  return { pas: 'mois', groupes };
}

const cleDe = (date, pas) => (pas === 'semaine' ? lundiDe(date) : date.slice(0, 7));

/* ---------- A. Énergie sexuelle ---------- */

/**
 * fiches : fiches de la période (triées). toutes : toutes les fiches (pour la moyenne du mois en cours).
 * → { n, moyenne, points: [{ date, energie }], tendance | null, moisCourant: { moyenne | null, n } }
 */
export function energieDansLeTemps(fiches, toutes, fin) {
  const points = fiches.filter((f) => num(f.energie_sexuelle) != null).map((f) => ({ date: f.date, energie: num(f.energie_sexuelle) }));
  const valeurs = points.map((p) => p.energie);
  // Tendance : seconde moitié des jours notés comparée à la première (à partir de 14 jours).
  let tendance = null;
  if (valeurs.length >= 14) {
    const milieu = Math.floor(valeurs.length / 2);
    tendance = moyenne(valeurs.slice(milieu)) - moyenne(valeurs.slice(0, milieu));
  }
  const mois = fin.slice(0, 7);
  const duMois = toutes.filter((f) => f.date.startsWith(mois) && f.date <= fin && num(f.energie_sexuelle) != null).map((f) => num(f.energie_sexuelle));
  return {
    n: valeurs.length,
    moyenne: moyenne(valeurs),
    points,
    tendance,
    moisCourant: { n: duMois.length, moyenne: duMois.length >= 3 ? moyenne(duMois) : null },
  };
}

/* ---------- B. Happy Dicky ---------- */

/**
 * → { total1, total2, total, jours, parSemaine, pas, groupes: [{ cle, debut, h1, h2 }], joursSemaine: [7] (lundi → dimanche) }
 */
export function happyDicky(fiches, fin) {
  const debut = debutPeriode(fiches, fin);
  const { pas, groupes } = decouper(debut, fin);
  const parCle = new Map(groupes.map((g) => [g.cle, { ...g, h1: 0, h2: 0 }]));
  const joursSemaine = [0, 0, 0, 0, 0, 0, 0];
  let total1 = 0;
  let total2 = 0;
  let jours = 0;
  for (const f of fiches) {
    const a = compte(f.biscotte_1);
    const b = compte(f.biscotte_2);
    if (!a && !b) continue;
    total1 += a;
    total2 += b;
    jours++;
    const g = parCle.get(cleDe(f.date, pas));
    if (g) { g.h1 += a; g.h2 += b; }
    joursSemaine[(new Date(f.date + 'T12:00:00').getDay() + 6) % 7] += a + b;
  }
  const nbJours = Math.round((Date.parse(fin) - Date.parse(debut)) / 864e5) + 1;
  return {
    total1, total2, total: total1 + total2, jours, pas,
    parSemaine: (total1 + total2) / Math.max(1, nbJours / 7),
    groupes: [...parCle.values()],
    joursSemaine,
  };
}

/** De tous les temps : meilleur mois et dernière fois. → { meilleurMois: { mois, n } | null, derniere: date | null } */
export function happyDickyRecords(toutes, fin) {
  const parMois = new Map();
  let derniere = null;
  for (const f of toutes) {
    if (f.date > fin) continue;
    const s = compte(f.biscotte_1) + compte(f.biscotte_2);
    if (!s) continue;
    const m = f.date.slice(0, 7);
    parMois.set(m, (parMois.get(m) || 0) + s);
    if (!derniere || f.date > derniere) derniere = f.date;
  }
  let meilleurMois = null;
  for (const [mois, n] of parMois) if (!meilleurMois || n > meilleurMois.n) meilleurMois = { mois, n };
  return { meilleurMois, derniere };
}

/* ---------- C. My Love ---------- */

export const nombreDeMots = (t) => (t ? t.split(/\s+/).filter(Boolean).length : 0);

/** → { n, favoris, piments, mots, plusLong: { date, mots } | null, pas, groupes: [{ cle, debut, n }] } */
export function myLove(fiches, fin) {
  const debut = debutPeriode(fiches, fin);
  const { pas, groupes } = decouper(debut, fin);
  const parCle = new Map(groupes.map((g) => [g.cle, { ...g, n: 0 }]));
  let n = 0;
  let favoris = 0;
  let piments = 0;
  let mots = 0;
  let plusLong = null;
  for (const f of fiches) {
    const t = texteMemo(f);
    if (!t) continue;
    n++;
    if (f.mylove_favori) favoris++;
    if (f.mylove_piment) piments++;
    const m = nombreDeMots(t);
    mots += m;
    if (!plusLong || m > plusLong.mots) plusLong = { date: f.date, mots: m };
    const g = parCle.get(cleDe(f.date, pas));
    if (g) g.n++;
  }
  return { n, favoris, piments, mots, plusLong, pas, groupes: [...parCle.values()] };
}

/** Série My Love : jours d'affilée avec un mémo, jusqu'à `date` (ou la veille si pas encore de mémo ce jour-là). */
export function serieMyLove(toutes, date) {
  const avec = new Set(toutes.filter((f) => texteMemo(f)).map((f) => f.date));
  let d = avec.has(date) ? date : decaler(date, -1);
  let n = 0;
  while (avec.has(d) && n < 5000) { n++; d = decaler(d, -1); }
  return n;
}
