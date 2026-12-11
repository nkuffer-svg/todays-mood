/* Tendances (version 7) : calculs qui croisent les données des fiches.
   Fonctions pures, sans affichage. Jamais de champ de l'onglet Perso
   (energie_sexuelle, biscotte_*, mylove*) : ils ne sont lus nulle part ici. */
import { decrireCode } from './meteo.js';
import { meteoDe, humeurDuJour } from './ecran-historique.js';
import { ACCORDS, LIBELLES } from './donnees.js';
import { decaler, lundiDe } from './jour.js';

/** Nombre minimal de jours pour qu'une moyenne soit affichée (sinon « pas assez de jours »). */
export const MIN_PAR_GROUPE = 3;
/** Nombre minimal de jours utiles pour qu'un graphique soit tracé. */
export const MIN_JOURS = 7;

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const moyenne = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

/** Mot de l'humeur pour une moyenne (1–9). */
export const motHumeur = (m) => (m == null ? null : LIBELLES.humeur[Math.min(9, Math.max(1, Math.round(m))) - 1]);

/* ---------- Périodes ---------- */

export const PERIODES = [
  { valeur: '30', libelle: '30 jours', jours: 30 },
  { valeur: '90', libelle: '3 mois', jours: 91 },
  { valeur: '365', libelle: '1 an', jours: 365 },
  { valeur: 'tout', libelle: 'Tout', jours: null },
];

/** Fiches de la période qui se termine le jour `fin` (inclus). */
export function fichesDeLaPeriode(fiches, periode, fin) {
  const p = PERIODES.find((x) => x.valeur === periode) || PERIODES[0];
  const debut = p.jours ? decaler(fin, -(p.jours - 1)) : '0000-00-00';
  return fiches.filter((f) => f.date >= debut && f.date <= fin).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Groupe une liste de valeurs : { libelle, moyenne, n } (moyenne nulle si moins de MIN_PAR_GROUPE). */
function groupe(libelle, valeurs, extra = {}) {
  return { libelle, n: valeurs.length, moyenne: valeurs.length >= MIN_PAR_GROUPE ? moyenne(valeurs) : null, ...extra };
}

/* ---------- 1. Humeur × météo ---------- */

/** Catégorie de temps d'une journée (d'après le code météo du jour). */
export function tempsDuJour(m) {
  const ic = decrireCode(m.code)?.icone;
  if (ic === 'soleil') return 'soleil';
  if (ic === 'neige') return 'neige';
  if (ic === 'pluie' || ic === 'orage') return 'pluie';
  if (ic) return 'nuages';
  return null;
}

export function humeurMeteo(fiches) {
  const jours = [];
  for (const f of fiches) {
    const h = humeurDuJour(f);
    const m = meteoDe(f, 'journee');
    if (h == null || !m) continue;
    jours.push({ h, temps: tempsDuJour(m), bise: m.bise, tmax: m.tmax });
  }
  const parTemps = [
    { cle: 'soleil', libelle: 'Soleil', icone: 'soleil' },
    { cle: 'nuages', libelle: 'Nuages', icone: 'nuage' },
    { cle: 'pluie', libelle: 'Pluie', icone: 'pluie' },
    { cle: 'neige', libelle: 'Neige', icone: 'neige' },
  ].map((t) => groupe(t.libelle, jours.filter((j) => j.temps === t.cle).map((j) => j.h), { icone: t.icone, cle: t.cle }));
  parTemps.push(groupe('Bise', jours.filter((j) => j.bise).map((j) => j.h), { icone: 'vent', cle: 'bise' }));

  const TRANCHES = [
    { libelle: 'Sous 0°', test: (t) => t < 0 },
    { libelle: '0 à 10°', test: (t) => t >= 0 && t < 10 },
    { libelle: '10 à 20°', test: (t) => t >= 10 && t < 20 },
    { libelle: '20 à 25°', test: (t) => t >= 20 && t < 25 },
    { libelle: '25° et plus', test: (t) => t >= 25 },
  ];
  const parTemperature = TRANCHES.map((tr) => groupe(tr.libelle, jours.filter((j) => j.tmax != null && tr.test(j.tmax)).map((j) => j.h)));
  return { n: jours.length, moyenne: moyenne(jours.map((j) => j.h)), parTemps, parTemperature };
}

/* ---------- 2. Matin × soir ---------- */

export function matinSoir(fiches) {
  const points = fiches
    .filter((f) => num(f.humeur_matin) != null || num(f.humeur_soir) != null)
    .map((f) => ({ date: f.date, matin: num(f.humeur_matin), soir: num(f.humeur_soir) }));
  const complets = points.filter((p) => p.matin != null && p.soir != null);
  const monte = complets.filter((p) => p.soir > p.matin).length;
  const baisse = complets.filter((p) => p.soir < p.matin).length;
  return {
    points,
    n: complets.length,
    monte,
    baisse,
    egal: complets.length - monte - baisse,
    ecart: moyenne(complets.map((p) => p.soir - p.matin)),
    moyenneMatin: moyenne(points.map((p) => p.matin).filter((x) => x != null)),
    moyenneSoir: moyenne(points.map((p) => p.soir).filter((x) => x != null)),
  };
}

/** Moyennes par semaine (lundi), pour lisser une longue période. */
export function parSemaine(points, champs) {
  const semaines = new Map();
  for (const p of points) {
    const l = lundiDe(p.date);
    if (!semaines.has(l)) semaines.set(l, []);
    semaines.get(l).push(p);
  }
  return [...semaines.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, liste]) => {
    const r = { date };
    for (const c of champs) r[c] = moyenne(liste.map((p) => p[c]).filter((x) => x != null));
    return r;
  });
}

/* ---------- 3. Accords dans le temps ---------- */

export function accordsDansLeTemps(fiches) {
  return ACCORDS.map((a) => {
    const points = fiches.filter((f) => num(f[a.champ]) != null).map((f) => ({ date: f.date, v: num(f[a.champ]) }));
    const semaines = parSemaine(points, ['v']);
    const moitie = Math.floor(semaines.length / 2);
    const avant = moyenne(semaines.slice(0, moitie).map((s) => s.v).filter((x) => x != null));
    const apres = moyenne(semaines.slice(moitie).map((s) => s.v).filter((x) => x != null));
    return {
      champ: a.champ,
      nom: a.nom,
      n: points.length,
      moyenne: moyenne(points.map((p) => p.v)),
      semaines,
      // Tendance : seconde moitié de la période comparée à la première (au moins 4 semaines).
      tendance: semaines.length >= 4 && avant != null && apres != null ? apres - avant : null,
    };
  });
}

/* ---------- 4. Sommeil × humeur ---------- */

export function sommeilHumeur(fiches) {
  const nuits = fiches
    .filter((f) => num(f.humeur_matin) != null && (num(f.sommeil_duree_min) != null || num(f.sommeil_qualite) != null))
    .map((f) => ({ h: num(f.humeur_matin), duree: num(f.sommeil_duree_min), qualite: num(f.sommeil_qualite) }));
  const avecDuree = nuits.filter((x) => x.duree != null);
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
  const longues = avecDuree.filter((x) => x.duree >= 420).map((x) => x.h);
  const courtes = avecDuree.filter((x) => x.duree < 420).map((x) => x.h);
  return {
    n: nuits.length,
    moyenne: moyenne(nuits.map((x) => x.h)),
    parDuree: DUREES.map((t) => groupe(t.libelle, avecDuree.filter((x) => t.test(x.duree)).map((x) => x.h))),
    parQualite: QUALITES.map((t) => groupe(t.libelle, nuits.filter((x) => x.qualite != null && t.test(x.qualite)).map((x) => x.h))),
    // Comparaison simple pour la phrase : nuits d'au moins 7 h contre les plus courtes.
    longues: longues.length >= MIN_PAR_GROUPE ? moyenne(longues) : null,
    courtes: courtes.length >= MIN_PAR_GROUPE ? moyenne(courtes) : null,
  };
}

/* ---------- 6. Activité × humeur (version 7, partie B) ---------- */

/**
 * Humeur du jour avec et sans chaque activité : marche (au moins une), guitare, balade du chien.
 * Seuls les jours où l'humeur est notée comptent.
 */
export function activiteHumeur(fiches, marches) {
  const joursMarche = new Set(marches.map((m) => m.date));
  const jours = fiches.map((f) => ({ f, h: humeurDuJour(f) })).filter((j) => j.h != null);
  const ACTIVITES = [
    { cle: 'marche', libelle: 'Marche', icone: 'botte', test: (f) => joursMarche.has(f.date) },
    { cle: 'guitare', libelle: 'Guitare', icone: 'mediator', test: (f) => (num(f.guitare) ?? 0) > 0 },
    { cle: 'chien', libelle: 'Balade du chien', icone: 'patte', test: (f) => (num(f.chien_balades) ?? 0) > 0 },
  ];
  return {
    n: jours.length,
    moyenne: moyenne(jours.map((j) => j.h)),
    activites: ACTIVITES.map((a) => {
      const avec = jours.filter((j) => a.test(j.f)).map((j) => j.h);
      const sans = jours.filter((j) => !a.test(j.f)).map((j) => j.h);
      const gAvec = groupe('Avec', avec);
      const gSans = groupe('Sans', sans);
      return {
        ...a, avec: gAvec, sans: gSans,
        ecart: gAvec.moyenne != null && gSans.moyenne != null ? gAvec.moyenne - gSans.moyenne : null,
      };
    }),
  };
}

/* ---------- 7. Lune et humeur (pour rire) ---------- */

/** Quatre moments du cycle, centrés sur les grandes phases (phase : 0 = nouvelle, 0,5 = pleine). */
export function luneHumeur(fiches, phaseDe) {
  const jours = fiches.map((f) => ({ h: humeurDuJour(f), p: num(f.lune_phase) ?? phaseDe(f.date) })).filter((j) => j.h != null && j.p != null);
  const MOMENTS = [
    { cle: 'nouvelle', libelle: 'Nouvelle lune', test: (p) => p < 0.125 || p >= 0.875 },
    { cle: 'premier', libelle: 'Premier quartier', test: (p) => p >= 0.125 && p < 0.375 },
    { cle: 'pleine', libelle: 'Pleine lune', test: (p) => p >= 0.375 && p < 0.625 },
    { cle: 'dernier', libelle: 'Dernier quartier', test: (p) => p >= 0.625 && p < 0.875 },
  ];
  return {
    n: jours.length,
    moyenne: moyenne(jours.map((j) => j.h)),
    moments: MOMENTS.map((m) => groupe(m.libelle, jours.filter((j) => m.test(j.p)).map((j) => j.h), { cle: m.cle, icone: 'croissant' })),
  };
}

/* ---------- 8. Maison et poêle ---------- */

/** Température intérieure à 7 h et à 20 h, jour par jour, avec les jours de feu. */
export function maisonPoele(fiches) {
  const points = fiches
    .filter((f) => num(f.maison7_temp) != null || num(f.maison20_temp) != null)
    .map((f) => ({ date: f.date, matin: num(f.maison7_temp), soir: num(f.maison20_temp), feu: (num(f.feux_poele) ?? 0) > 0 }));
  const soirs = points.filter((p) => p.soir != null);
  const avec = soirs.filter((p) => p.feu).map((p) => p.soir);
  const sans = soirs.filter((p) => !p.feu).map((p) => p.soir);
  const valeurs = points.flatMap((p) => [p.matin, p.soir]).filter((x) => x != null);
  return {
    points,
    n: points.length,
    feux: points.filter((p) => p.feu).length,
    min: valeurs.length ? Math.min(...valeurs) : null,
    max: valeurs.length ? Math.max(...valeurs) : null,
    avecFeu: avec.length >= MIN_PAR_GROUPE ? moyenne(avec) : null,
    sansFeu: sans.length >= MIN_PAR_GROUPE ? moyenne(sans) : null,
    nAvec: avec.length,
    nSans: sans.length,
  };
}
