/* To Do : les tâches de la maison (version 9, partie B) — calculs, sans affichage.
   Données : magasin « taches » (onglet Taches) et « tachesFaites » (onglet TachesFaites : réalisations et reports).
   Deux types de rappel :
   - « tous » : N semaines ou N mois après la dernière fois (ou la durée réelle moyenne, si l'option est choisie) ;
   - « fixe » : un ou plusieurs mois de l'année (ex. pneus en avril et en octobre).
   « Plus tard » ajoute un report (+1 semaine) qui décale l'échéance sans compter dans les statistiques. */
import { decaler, depuisTexte, versTexte } from './jour.js';

export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS_PAR_MOIS = 30.44;

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const ecart = (a, b) => Math.round((depuisTexte(b) - depuisTexte(a)) / 86400000); // jours de a à b

/** Une tâche avec toutes ses colonnes (valeurs absentes = null), comme le Sheet la renvoie. */
export function normaliserTache(t) {
  const texte = (v) => (v == null || String(v).trim() === '' ? null : String(v));
  return {
    id: String(t.id),
    nom: texte(t.nom) || 'Tâche sans nom',
    icone: texte(t.icone) || 'outil',
    type_rappel: t.type_rappel === 'fixe' ? 'fixe' : 'tous',
    intervalle: num(t.intervalle),
    unite: t.unite === 'semaines' ? 'semaines' : 'mois',
    mois_fixes: texte(t.mois_fixes),
    duree_reelle: t.duree_reelle === 'oui' ? 'oui' : null,
    prevenir_semaines: num(t.prevenir_semaines) > 0 ? num(t.prevenir_semaines) : null,
    note: texte(t.note),
    photo: texte(t.photo),
    actif: t.actif === 'non' ? 'non' : 'oui',
    ordre: num(t.ordre),
  };
}

export const moisFixes = (t) => String(t.mois_fixes || '').split(',').map(Number).filter((m) => m >= 1 && m <= 12).sort((a, b) => a - b);

/** Les tâches de départ (identifiants fixes : jamais de doublon d'un téléphone à l'autre). */
export const TACHES_DEPART = [
  { id: 'depart-douche', nom: 'Nettoyer le filtre de douche', icone: 'douche', type_rappel: 'tous', intervalle: 2, unite: 'mois' },
  { id: 'depart-evier', nom: 'Nettoyer le filtre de l’évier de la salle de bain', icone: 'robinet', type_rappel: 'tous', intervalle: 2, unite: 'mois' },
  { id: 'depart-sel', nom: 'Mettre des pastilles de sel', icone: 'sel', type_rappel: 'tous', intervalle: 6, unite: 'semaines', prevenir_semaines: 1 },
  { id: 'depart-gaz', nom: 'Changer la bouteille de gaz', icone: 'gaz', type_rappel: 'tous', intervalle: 5, unite: 'mois', duree_reelle: 'oui', prevenir_semaines: 3 },
  { id: 'depart-vermifuge', nom: 'Donner le vermifuge à Moon', icone: 'pilule', type_rappel: 'tous', intervalle: 3, unite: 'mois' },
  { id: 'depart-pneus', nom: 'Pneus de la voiture', icone: 'pneu', type_rappel: 'fixe', mois_fixes: '4,10' },
  { id: 'depart-moto', nom: 'Révision de la moto', icone: 'casque', type_rappel: 'fixe', mois_fixes: '3' },
].map((t, i) => normaliserTache({ ...t, ordre: i + 1 }));

export const ICONES_TACHES = ['douche', 'robinet', 'sel', 'gaz', 'pilule', 'pneu', 'casque', 'outil', 'maison', 'patte', 'goutte', 'flamme'];

/* ---------- Durées en clair ---------- */

const nf1 = new Intl.NumberFormat('fr-CH', { maximumFractionDigits: 1 });

/** 12 → « 12 jours », 35 → « 5 semaines », 137 → « 4,5 mois ». */
export function dureeTexte(jours) {
  if (jours == null) return '—';
  const j = Math.max(0, Math.round(jours));
  if (j < 14) return `${j} jour${j > 1 ? 's' : ''}`;
  if (j < 60) { const s = Math.round(j / 7); return `${s} semaine${s > 1 ? 's' : ''}`; }
  const m = Math.round((j / JOURS_PAR_MOIS) * 2) / 2;
  return `${nf1.format(m)} mois`;
}

const listeEt = (l) => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} et ${l[l.length - 1]}`);

/** « Tous les 2 mois », « Toutes les 6 semaines », « Chaque année en avril et octobre ». */
export function rythmeTexte(t, stats) {
  if (t.type_rappel === 'fixe') {
    const m = moisFixes(t).map((x) => MOIS[x - 1]);
    return m.length ? `Chaque année en ${listeEt(m)}` : 'Date fixe à choisir';
  }
  const n = t.intervalle || 1;
  const base = t.unite === 'semaines' ? (n > 1 ? `Toutes les ${n} semaines` : 'Chaque semaine') : (n > 1 ? `Tous les ${n} mois` : 'Chaque mois');
  if (utiliseDureeReelle(t, stats)) return `${base} · durée réelle ${dureeTexte(stats.moyenne)}`;
  return base;
}

/* ---------- Réalisations, statistiques ---------- */

/** Réalisations et reports d'une tâche, triés par date. */
export function historique(tache, faites) {
  const l = faites.filter((f) => f.tache_id === tache.id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { faits: l.filter((f) => f.type !== 'report'), reports: l.filter((f) => f.type === 'report') };
}

/** Nombre de fois, durée moyenne réelle entre deux fois, plus courte, plus longue (en jours). */
export function statsTache(tache, faites) {
  const { faits } = historique(tache, faites);
  const intervalles = [];
  for (let i = 1; i < faits.length; i++) intervalles.push(ecart(faits[i - 1].date, faits[i].date));
  const moyenne = intervalles.length ? intervalles.reduce((a, b) => a + b, 0) / intervalles.length : null;
  return {
    nombre: faits.length,
    derniere: faits.length ? faits[faits.length - 1].date : null,
    moyenne,
    plusCourte: intervalles.length ? Math.min(...intervalles) : null,
    plusLongue: intervalles.length ? Math.max(...intervalles) : null,
    intervalles,
  };
}

/** L'option « durée réelle moyenne » n'est utilisable qu'après 3 réalisations. */
export const dureeReelleDisponible = (stats) => stats.nombre >= 3;
const utiliseDureeReelle = (t, stats) => t.type_rappel === 'tous' && t.duree_reelle === 'oui' && stats && dureeReelleDisponible(stats) && stats.moyenne != null;

function ajouterRythme(date, t, stats) {
  if (utiliseDureeReelle(t, stats)) return decaler(date, Math.round(stats.moyenne));
  const n = t.intervalle || 1;
  if (t.unite === 'semaines') return decaler(date, 7 * n);
  const d = depuisTexte(date);
  const jour = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const dernierJour = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(jour, dernierJour));
  return versTexte(d);
}

/** Fenêtres des mois fixes (du 1er au dernier jour du mois), de l'année précédente à dans deux ans. */
function fenetres(t, aujourdhui) {
  const an = Number(aujourdhui.slice(0, 4));
  const liste = [];
  for (let a = an - 1; a <= an + 2; a++) {
    for (const m of moisFixes(t)) {
      liste.push({ debut: versTexte(new Date(a, m - 1, 1)), fin: versTexte(new Date(a, m, 0)), mois: m, annee: a });
    }
  }
  return liste;
}

/**
 * État d'une tâche le jour `aujourdhui`.
 * @returns {{ voyant: 'rouge'|'orange'|'vert', echeance: string|null, debut: string|null, jours: number|null,
 *            jamais: boolean, texte: string, stats: object, rang: number }}
 */
export function etatTache(tache, faites, aujourdhui) {
  const stats = statsTache(tache, faites);
  const { reports } = historique(tache, faites);
  let echeance = null;
  let debut = null;
  let fenetre = null;
  if (tache.type_rappel === 'fixe') {
    const f = fenetres(tache, aujourdhui);
    fenetre = stats.derniere ? f.find((w) => decaler(w.debut, -31) > stats.derniere) : f.find((w) => w.fin >= aujourdhui);
    if (fenetre) { echeance = fenetre.fin; debut = fenetre.debut; }
  } else if (stats.derniere) {
    echeance = ajouterRythme(stats.derniere, tache, stats);
    debut = echeance;
  }
  // « Plus tard » : chaque report après la dernière fois décale l'échéance d'une semaine.
  let reporte = false;
  for (const r of reports) {
    if (stats.derniere && r.date <= stats.derniere) continue;
    const base = echeance && echeance > r.date ? echeance : r.date;
    echeance = decaler(base, 7);
    if (!debut || debut > echeance) debut = echeance;
    reporte = true;
  }
  const jamais = !stats.derniere && tache.type_rappel === 'tous' && !reporte;
  if (jamais || !echeance) {
    return { voyant: 'orange', echeance: null, debut: null, jours: null, jamais: true, texte: tache.type_rappel === 'fixe' ? 'Mois à choisir' : 'Pas encore noté', stats, rang: 0.5 };
  }
  const jours = ecart(aujourdhui, echeance); // négatif = en retard
  let voyant;
  let texte;
  if (jours < 0) {
    voyant = 'rouge';
    texte = `En retard de ${dureeTexte(-jours)}`;
  } else if (tache.type_rappel === 'fixe' && !reporte && aujourdhui >= debut) {
    voyant = 'orange';
    texte = 'Ce mois-ci';
  } else {
    const avantDebut = ecart(aujourdhui, tache.type_rappel === 'fixe' && !reporte ? debut : echeance);
    if (avantDebut <= 7) {
      voyant = 'orange';
      texte = avantDebut === 0 ? 'Aujourd’hui' : avantDebut === 1 ? 'Demain' : `Dans ${avantDebut} jours`;
    } else {
      voyant = 'vert';
      if (tache.type_rappel === 'fixe' && !reporte) {
        texte = `En ${MOIS[fenetre.mois - 1]}${ecart(aujourdhui, debut) > 330 ? ' ' + fenetre.annee : ''}`;
      } else if (avantDebut < 50) {
        const s = Math.round(avantDebut / 7);
        texte = `Dans ${s} semaine${s > 1 ? 's' : ''}`;
      } else {
        const d = depuisTexte(echeance);
        texte = `En ${MOIS[d.getMonth()]}${ecart(aujourdhui, echeance) > 330 ? ' ' + d.getFullYear() : ''}`;
      }
    }
  }
  return { voyant, echeance, debut, jours, jamais: false, texte, stats, rang: jours };
}

/** Toutes les tâches actives avec leur état, triées par urgence (rouges d'abord, les plus en retard en tête). */
export function tachesTriees(taches, faites, aujourdhui) {
  const ordreVoyant = { rouge: 0, orange: 1, vert: 2 };
  return taches.map(normaliserTache)
    .map((t) => ({ tache: t, etat: etatTache(t, faites, aujourdhui) }))
    .sort((a, b) => ordreVoyant[a.etat.voyant] - ordreVoyant[b.etat.voyant] || a.etat.rang - b.etat.rang
      || (a.tache.ordre ?? 999) - (b.tache.ordre ?? 999) || a.tache.nom.localeCompare(b.tache.nom));
}

/** Nombre de tâches actives en retard (pastille rouge du bouton To Do). */
export function nombreEnRetard(taches, faites, aujourdhui) {
  return taches.map(normaliserTache).filter((t) => t.actif !== 'non' && etatTache(t, faites, aujourdhui).voyant === 'rouge').length;
}

/* ---------- Prévision d'achat ---------- */

const PHRASES_PREVISION = {
  'depart-gaz': 'Ta bouteille de gaz a {age}. En moyenne, elle en tient {duree}. Une de réserve à la cave ?',
  'depart-sel': 'Les pastilles de sel ont {age}. En moyenne, elles tiennent {duree}. Il reste un sac à la cave ?',
};

/** Encadrés de prévision : tâches « tous les… » avec l'option, quand l'échéance approche (N semaines avant). */
export function previsionsAchat(taches, faites, aujourdhui) {
  const r = [];
  for (const t of taches.map(normaliserTache)) {
    if (t.actif === 'non' || t.type_rappel !== 'tous' || !t.prevenir_semaines) continue;
    const e = etatTache(t, faites, aujourdhui);
    if (!e.echeance || !e.stats.derniere) continue;
    if (ecart(aujourdhui, e.echeance) > t.prevenir_semaines * 7) continue;
    const age = dureeTexte(ecart(e.stats.derniere, aujourdhui));
    const dureeJours = e.stats.moyenne ?? ecart(e.stats.derniere, ajouterRythme(e.stats.derniere, { ...t, duree_reelle: null }, null));
    const modele = PHRASES_PREVISION[t.id] || '« {nom} » : {age} depuis la dernière fois, et ça tient en moyenne {duree}. Pense à en racheter.';
    r.push({ tache: t, texte: modele.replace('{age}', age).replace('{duree}', dureeTexte(dureeJours)).replace('{nom}', t.nom) });
  }
  return r;
}

/** Statistiques To Do : par tâche, nombre de fois cette année et au total, durée moyenne. */
export function statistiquesToDo(taches, faites, aujourdhui) {
  const an = aujourdhui.slice(0, 4);
  return taches.map(normaliserTache).map((t) => {
    const s = statsTache(t, faites);
    const { faits } = historique(t, faites);
    return { tache: t, annee: faits.filter((f) => f.date.startsWith(an)).length, total: s.nombre, moyenne: s.moyenne };
  }).sort((a, b) => (a.tache.ordre ?? 999) - (b.tache.ordre ?? 999) || a.tache.nom.localeCompare(b.tache.nom));
}

export const nouvelId = (prefixe) => `${prefixe}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---------- Version 9 C : bilan, livre, médaille, outils de test ---------- */

/** Bilan du dimanche : les tâches de la semaine à venir (en retard, ou à faire dans les 7 jours), vues depuis ce dimanche. */
export function tachesDeLaSemaine(taches, faites, dimanche) {
  const avant = faites.filter((f) => f.date <= dimanche);
  return tachesTriees(taches.filter((t) => t.actif !== 'non'), avant, dimanche)
    .filter((x) => !x.etat.jamais && (x.etat.voyant === 'rouge' || x.etat.voyant === 'orange'));
}

/** Livre de bord : tâches accomplies dans l'année (nombre de fois et dates), les plus fréquentes d'abord. */
export function tachesDeLAnnee(taches, faites, annee) {
  const parId = new Map(taches.map((t) => [t.id, normaliserTache(t)]));
  const groupes = new Map();
  for (const f of faites) {
    if (f.type === 'report' || !String(f.date).startsWith(String(annee)) || !parId.has(f.tache_id)) continue;
    if (!groupes.has(f.tache_id)) groupes.set(f.tache_id, []);
    groupes.get(f.tache_id).push(f.date);
  }
  return [...groupes].map(([id, dates]) => ({ tache: parId.get(id), dates: dates.sort() }))
    .sort((a, b) => b.dates.length - a.dates.length || a.tache.nom.localeCompare(b.tache.nom));
}

/** Date de création d'une réalisation, lue dans son identifiant (« f-<horodatage en base 36>… »). */
function creeLe(f) {
  const m = /^f-([0-9a-z]{8})/.exec(String(f.id || ''));
  if (!m) return null;
  const ms = parseInt(m[1], 36);
  return ms > Date.UTC(2024, 0, 1) && ms < Date.UTC(2100, 0, 1) ? versTexte(new Date(ms)) : null;
}

/**
 * Médaille « Fée du logis » : aucune tâche en retard pendant 91 jours d'affilée (3 mois).
 * On compte à partir du jour où l'app a commencé à suivre les tâches (première réalisation notée, et pas avant
 * le jour où elle a été saisie : une date d'avant l'app, rentrée après coup, ne donne pas de jours d'avance).
 * @returns {{ valeur: number, date: string|null }}  meilleure série (jours) et date où elle atteint 91 jours
 */
export function feeDuLogis(taches, faites, aujourdhui, cible = 91) {
  const actives = taches.map(normaliserTache).filter((t) => t.actif !== 'non');
  const faits = faites.filter((f) => f.date && f.tache_id).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!actives.length || !faits.length) return { valeur: 0, date: null };
  const creations = faits.map(creeLe).filter(Boolean).sort();
  let debut = faits[0].date;
  if (creations.length && creations[0] > debut) debut = creations[0];
  let courante = 0;
  let meilleure = 0;
  let date = null;
  let i = 0;
  const connues = [];
  for (let d = debut; d <= aujourdhui; d = decaler(d, 1)) {
    while (i < faits.length && faits[i].date <= d) connues.push(faits[i++]);
    const retard = actives.some((t) => etatTache(t, connues, d).voyant === 'rouge');
    courante = retard ? 0 : courante + 1;
    if (courante > meilleure) meilleure = courante;
    if (!date && courante >= cible) date = d;
  }
  return { valeur: meilleure, date };
}

/* Outils de test : une tâche « en retard » pour la session (rien n'est enregistré pour elle). */
const CLE_TEST = 'todaysMoodTacheEnRetard';
export function tacheEnRetardTest() {
  try { return sessionStorage.getItem(CLE_TEST) || null; } catch { return null; }
}
export function definirTacheEnRetardTest(id) {
  try { if (id) sessionStorage.setItem(CLE_TEST, id); else sessionStorage.removeItem(CLE_TEST); } catch { /* sans importance */ }
}
/** Réalisations avec la tâche de test mise en retard d'environ une semaine (ses vraies dates sont ignorées). */
export function avecTacheTest(taches, faites, aujourdhui) {
  const id = tacheEnRetardTest();
  const t = id && taches.find((x) => x.id === id);
  if (!t) return faites;
  const autres = faites.filter((f) => f.tache_id !== id);
  const tache = normaliserTache(t);
  for (let k = 7; k < 900; k++) {
    const essai = [...autres, { id: 'test-retard', tache_id: id, date: decaler(aujourdhui, -k), type: 'fait' }];
    const e = etatTache(tache, essai, aujourdhui);
    if (e.voyant === 'rouge' && e.jours <= -5) return essai;
  }
  return autres;
}
