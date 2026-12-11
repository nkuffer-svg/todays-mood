/* Tableau de bord de l'onglet Perso (version 8) : calculs sur l'énergie sexuelle, Happy Dicky et My Love.
   Fonctions pures, sans affichage. Ces chiffres ne sont utilisés QUE dans l'onglet Perso déverrouillé :
   jamais dans Tendances, le bilan du dimanche, le livre de bord, les médailles ou les notifications. */
import { decaler, lundiDe } from './jour.js';
import { MIN_PAR_GROUPE, tempsDuJour } from './tendances.js';
import { meteoDe } from './ecran-historique.js';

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

/* ---------- D. Croisements privés (version 8, partie B) ---------- */

/** Groupe : { libelle, n, moyenne } (moyenne nulle sous MIN_PAR_GROUPE jours), comme dans Tendances. */
function groupe(libelle, valeurs, extra = {}) {
  return { libelle, n: valeurs.length, moyenne: valeurs.length >= MIN_PAR_GROUPE ? moyenne(valeurs) : null, ...extra };
}
const avecSans = (avec, sans) => {
  const a = groupe('Avec', avec);
  const b = groupe('Sans', sans);
  return { n: avec.length + sans.length, avec: a, sans: b, ecart: a.moyenne != null && b.moyenne != null ? a.moyenne - b.moyenne : null };
};
const es = (f) => num(f.energie_sexuelle);

const TRANCHES_ENERGIE = [
  { cle: 'bas', libelle: 'Au ralenti (1–3)', test: (e) => e <= 3 },
  { cle: 'moyen', libelle: 'Régime moyen (4–6)', test: (e) => e >= 4 && e <= 6 },
  { cle: 'haut', libelle: 'Dans les tours (7–9)', test: (e) => e >= 7 },
];

/** D1. Humeur du soir selon l'énergie sexuelle du jour. */
export function energieHumeurSoir(fiches) {
  const jours = fiches.filter((f) => es(f) != null && num(f.humeur_soir) != null).map((f) => ({ e: es(f), h: num(f.humeur_soir) }));
  return {
    n: jours.length,
    moyenne: moyenne(jours.map((j) => j.h)),
    groupes: TRANCHES_ENERGIE.map((t) => groupe(t.libelle, jours.filter((j) => t.test(j.e)).map((j) => j.h), { cle: t.cle })),
  };
}

/** D2. Énergie sexuelle selon la nuit précédente (durée et qualité, notées sur la fiche du jour). */
export function energieSommeil(fiches) {
  const jours = fiches
    .filter((f) => es(f) != null && (num(f.sommeil_duree_min) != null || num(f.sommeil_qualite) != null))
    .map((f) => ({ e: es(f), duree: num(f.sommeil_duree_min), qualite: num(f.sommeil_qualite) }));
  const avecDuree = jours.filter((j) => j.duree != null);
  const DUREES = [
    { libelle: 'Moins de 6 h', test: (d) => d < 360 },
    { libelle: '6 h à 7 h', test: (d) => d >= 360 && d < 420 },
    { libelle: '7 h à 8 h', test: (d) => d >= 420 && d < 480 },
    { libelle: '8 h et plus', test: (d) => d >= 480 },
  ];
  const QUALITES = [
    { libelle: 'Nuit difficile (1–3)', test: (q) => q <= 3 },
    { libelle: 'Nuit moyenne (4–6)', test: (q) => q >= 4 && q <= 6 },
    { libelle: 'Bonne nuit (7–9)', test: (q) => q >= 7 },
  ];
  const longues = avecDuree.filter((j) => j.duree >= 420).map((j) => j.e);
  const courtes = avecDuree.filter((j) => j.duree < 420).map((j) => j.e);
  return {
    n: jours.length,
    moyenne: moyenne(jours.map((j) => j.e)),
    parDuree: DUREES.map((t) => groupe(t.libelle, avecDuree.filter((j) => t.test(j.duree)).map((j) => j.e))),
    parQualite: QUALITES.map((t) => groupe(t.libelle, jours.filter((j) => j.qualite != null && t.test(j.qualite)).map((j) => j.e))),
    longues: longues.length >= MIN_PAR_GROUPE ? moyenne(longues) : null,
    courtes: courtes.length >= MIN_PAR_GROUPE ? moyenne(courtes) : null,
  };
}

/**
 * D3 et D4. Le lendemain d'un jour avec (ou sans) Happy Dicky : humeur du matin et qualité de la nuit
 * (notées sur la fiche du lendemain). fiches : jours de la période ; toutes : pour trouver les lendemains.
 */
export function happyDickyLendemain(fiches, toutes) {
  const parDate = new Map(toutes.map((f) => [f.date, f]));
  const humeur = { avec: [], sans: [] };
  const sommeil = { avec: [], sans: [] };
  for (const f of fiches) {
    const l = parDate.get(decaler(f.date, 1));
    if (!l) continue;
    const cote = compte(f.biscotte_1) + compte(f.biscotte_2) > 0 ? 'avec' : 'sans';
    if (num(l.humeur_matin) != null) humeur[cote].push(num(l.humeur_matin));
    if (num(l.sommeil_qualite) != null) sommeil[cote].push(num(l.sommeil_qualite));
  }
  return { humeur: avecSans(humeur.avec, humeur.sans), sommeil: avecSans(sommeil.avec, sommeil.sans) };
}

/** D5. Énergie sexuelle selon le moment du cycle lunaire (pour rire). */
export function energieLune(fiches, phaseDe) {
  const jours = fiches.map((f) => ({ e: es(f), p: num(f.lune_phase) ?? phaseDe(f.date) })).filter((j) => j.e != null && j.p != null);
  const MOMENTS = [
    { cle: 'nouvelle', libelle: 'Nouvelle lune', test: (p) => p < 0.125 || p >= 0.875 },
    { cle: 'premier', libelle: 'Premier quartier', test: (p) => p >= 0.125 && p < 0.375 },
    { cle: 'pleine', libelle: 'Pleine lune', test: (p) => p >= 0.375 && p < 0.625 },
    { cle: 'dernier', libelle: 'Dernier quartier', test: (p) => p >= 0.625 && p < 0.875 },
  ];
  return {
    n: jours.length,
    moyenne: moyenne(jours.map((j) => j.e)),
    moments: MOMENTS.map((m) => groupe(m.libelle, jours.filter((j) => m.test(j.p)).map((j) => j.e), { cle: m.cle, icone: 'croissant' })),
  };
}

/** D6. Énergie sexuelle selon le temps de la journée (code météo, bise) et la température max. */
export function energieMeteo(fiches) {
  const jours = [];
  for (const f of fiches) {
    const m = meteoDe(f, 'journee');
    if (es(f) == null || !m) continue;
    jours.push({ e: es(f), temps: tempsDuJour(m), bise: m.bise, tmax: m.tmax });
  }
  const parTemps = [
    { cle: 'soleil', libelle: 'Soleil', icone: 'soleil' },
    { cle: 'nuages', libelle: 'Nuages', icone: 'nuage' },
    { cle: 'pluie', libelle: 'Pluie', icone: 'pluie' },
    { cle: 'neige', libelle: 'Neige', icone: 'neige' },
  ].map((t) => groupe(t.libelle, jours.filter((j) => j.temps === t.cle).map((j) => j.e), { icone: t.icone, cle: t.cle }));
  parTemps.push(groupe('Bise', jours.filter((j) => j.bise).map((j) => j.e), { icone: 'vent', cle: 'bise' }));
  const TRANCHES = [
    { libelle: 'Sous 10°', test: (t) => t < 10 },
    { libelle: '10 à 20°', test: (t) => t >= 10 && t < 20 },
    { libelle: '20 à 25°', test: (t) => t >= 20 && t < 25 },
    { libelle: '25° et plus', test: (t) => t >= 25 },
  ];
  return {
    n: jours.length,
    moyenne: moyenne(jours.map((j) => j.e)),
    parTemps,
    parTemperature: TRANCHES.map((tr) => groupe(tr.libelle, jours.filter((j) => j.tmax != null && tr.test(j.tmax)).map((j) => j.e))),
  };
}
