/* Today's Mood — point d'entrée de l'app. */
import { el, icone, clac } from './ui.js';
import { COLONNES, ONGLETS, PASTILLES_DEFAUT } from './donnees.js';
import { jourCourant, decaler, formatLong, relatif, maintenant, simulationActive, arreterSimulation, estLeSoir } from './jour.js';
import { chargerReglages, reglage, definirReglage } from './reglages.js';
import { synchroniser, planifier, surEtat, surDonnees, surPhotoEnvoyee, appeler } from './sync.js';
import { rendreOnglet } from './onglets.js';
import { carteMeteoMatin, carteMeteoSoir, carteCoucher, contenuLune } from './cartes-meteo.js';
import { chercherMeteo, chercherDerniersJours, chercherArchives, heurePassee, HEURES_RELEVES } from './meteo.js';
import { lune } from './astro.js';
import { evaluerDefi } from './defis.js';
import { annoncerResultat } from './carte-defi.js';
import { carteMaison } from './maison.js';
import { signalerStockVide } from './poele.js';
import { calculerMedailles } from './medailles.js';
import { celebrerMedaille, ouvrirVitrine } from './ecran-medailles.js';
import { ouvrirLivre, proposerLivre } from './livre.js';
import { enregistrerPhoto, supprimerPhoto, photoAffichable } from './photos.js';
import { calculerTotaux } from './stats.js';
import { calculerSeries } from './series.js';
import { ouvrirReglages } from './ecran-reglages.js';
import { traiterPartage } from './ecran-partage.js';
import * as verrou from './verrou.js';
import { tirerPensee, definirFavori, chargerBase } from './pensees.js';
import { ouvrirBilan, bilanAutomatique } from './ecran-bilan.js';
import { attendreAucunEcran } from './ecran.js';
import { afficherPensee, ouvrirFavoris } from './ecran-pensee.js';
import { ouvrirHistorique } from './ecran-historique.js';
import { ouvrirTaches } from './ecran-taches.js';
import { nombreEnRetard, avecTacheTest, TACHES_DEPART, normaliserTache } from './taches.js';

export const VERSION = 'v9c-1';

const etat = {
  aujourdhui: null, // jour courant selon l'heure de bascule
  date: null,       // jour affiché
  onglet: 'matin',
  fiche: null,
  pastilles: [],    // [{ nom, ordre, visible }]
};

const $ = (id) => document.getElementById(id);

/* ---------- Fiches ---------- */

function ficheVide(date) {
  const f = {};
  for (const c of COLONNES) f[c] = null;
  f.date = date;
  return f;
}

async function chargerFiche(date) {
  const f = await TMDB.lire('fiches', date);
  return { ...ficheVide(date), ...(f || {}) };
}

/* Enregistrement : seuls les champs modifiés sont écrits (et envoyés au Sheet).
   Les écritures sont mises à la suite pour garder l'ordre. */
let chaine = Promise.resolve();
let minuteurTexte = null;
let texteEnAttente = null; // { date, modifs } : texte en cours de frappe

function sauver(date, modifs) {
  // Mode simulation : on montre l'effet à l'écran, mais rien n'est enregistré.
  if (simulationActive()) {
    majVoyants();
    return chaine;
  }
  const modifieLe = new Date().toISOString();
  if (etat.fiche && etat.fiche.date === date) etat.fiche.modifie_le = modifieLe;
  chaine = chaine.then(() => TMDB.modifierFiche(date, modifs, modifieLe)).catch((err) => {
    console.error(err);
    alert('Impossible d’enregistrer sur le téléphone : ' + err.message);
  });
  planifier();
  chaine.then(() => majVoyants());
  planifierMedailles();
  return chaine;
}

/** Enregistre tout de suite une saisie en attente (texte en cours de frappe). */
function viderSaisieEnAttente() {
  clearTimeout(minuteurTexte);
  if (texteEnAttente) {
    const { date, modifs } = texteEnAttente;
    texteEnAttente = null;
    return sauver(date, modifs);
  }
  return chaine;
}

function normaliser(valeur) {
  if (typeof valeur === 'string' && valeur.trim() === '') return null;
  return valeur ?? null;
}

/** Applique des valeurs à la fiche d'un jour (celle affichée ou une autre) et les enregistre. */
function appliquerChamps(date, champs) {
  const modifs = {};
  for (const [k, v] of Object.entries(champs)) modifs[k] = normaliser(v);
  if (etat.fiche && etat.fiche.date === date) Object.assign(etat.fiche, modifs);
  if (texteEnAttente && texteEnAttente.date === date) {
    for (const k of Object.keys(modifs)) delete texteEnAttente.modifs[k];
  }
  return sauver(date, modifs);
}

/* ---------- Météo ---------- */

const meteoEtat = { date: null, etat: 'repos', message: '', lieu: '' };
const meteoTentees = new Set(); // « date:quoi » déjà tentés automatiquement (une fois par ouverture)

/** Redessine les cartes météo affichées (la carte du coucher seulement si demandé : elle contient une photo). */
function majCartesMeteo(avecCoucher = false) {
  const remplacer = (id, fabrique) => {
    const ancienne = document.getElementById(id);
    if (ancienne) ancienne.replaceWith(fabrique(ctx));
  };
  remplacer('carte-meteo', carteMeteoMatin);
  remplacer('carte-meteo-soir', carteMeteoSoir);
  if (avecCoucher) remplacer('carte-coucher', carteCoucher);
}

/* Données météo gardées sur ce téléphone seulement (pas de colonne dans le Sheet) :
   tendance de la pression sur 3 h (t8, t16) et durées du jour et de la veille en secondes (jourS, veilleS). */
const extrasMeteo = () => reglage('meteoExtra') || {};

async function memoriserExtras(parDate) {
  if (simulationActive() || !Object.keys(parDate).length) return;
  const tout = { ...extrasMeteo() };
  for (const [date, e] of Object.entries(parDate)) tout[date] = { ...(tout[date] || {}), ...e };
  await definirReglage('meteoExtra', tout);
}

/**
 * Inscrit dans la fiche d'un jour les données reçues d'Open-Meteo.
 * Les relevés de 8 h et 16 h ne sont pris que si leur heure est passée.
 * `remplacer` : faux = ne remplit que les champs vides (automatique), vrai = met tout à jour (bouton Actualiser).
 * Renvoie les données « extra » à mémoriser sur le téléphone.
 */
async function enregistrerMeteoJour(date, d, { remplacer, journee = true }) {
  const quand = maintenant();
  let champs = { ...(journee ? d.journee : {}), ...d.soleil };
  const extra = { jourS: d.extra.jourS, veilleS: d.extra.veilleS };
  for (const h of HEURES_RELEVES) {
    if (!d.releves[h] || !heurePassee(date, h, quand)) continue;
    Object.assign(champs, d.releves[h]);
    extra['t' + h] = d.extra['t' + h];
  }
  const f = etat.fiche && etat.fiche.date === date ? etat.fiche : await chargerFiche(date);
  champs = Object.fromEntries(Object.entries(champs)
    .filter(([k, v]) => v != null && (remplacer || f[k] == null || f[k] === '')));
  if (Object.keys(champs).length) await appliquerChamps(date, champs);
  return Object.fromEntries(Object.entries(extra).filter(([, v]) => v != null));
}

async function actualiserMeteo(date, { auto = false, quoi = 'jour' } = {}) {
  if (auto) {
    const cle = `${date}:${quoi}`;
    if (meteoTentees.has(cle) || !navigator.onLine) return;
    meteoTentees.add(cle);
  }
  Object.assign(meteoEtat, { date, etat: 'encours', message: '' });
  majCartesMeteo();
  try {
    const { lieu, jours } = await chercherMeteo(date);
    const d = jours.get(date);
    if (!d) throw new Error('Open-Meteo n’a pas renvoyé de données pour ce jour.');
    const extra = await enregistrerMeteoJour(date, d, { remplacer: !auto });
    await memoriserExtras({ [date]: extra });
    Object.assign(meteoEtat, { date, etat: 'ok', lieu });
  } catch (err) {
    Object.assign(meteoEtat, { date, etat: 'erreur', message: err.message });
  }
  majCartesMeteo(true);
}

/**
 * Météo automatique de la fiche du jour :
 *  - à la première ouverture du jour : résumé de la journée et coucher du soleil ;
 *  - à la première ouverture de l'onglet Matin après 8 h : relevé de 8 h ;
 *  - à la première ouverture de l'onglet Soir après 16 h : relevé de 16 h.
 */
async function meteoAutomatique() {
  if (simulationActive()) return;
  const date = etat.aujourdhui;
  const f = etat.fiche && etat.fiche.date === date ? etat.fiche : await chargerFiche(date);
  const quand = maintenant();
  const surOnglet = (o) => etat.date === date && etat.onglet === o;
  const pasTente = (quoi) => !meteoTentees.has(`${date}:${quoi}`);
  if ((f.meteo_code == null || f.coucher_soleil == null) && pasTente('jour')) return actualiserMeteo(date, { auto: true, quoi: 'jour' });
  if (surOnglet('matin') && f.meteo8_temp == null && heurePassee(date, 8, quand) && pasTente('r8')) return actualiserMeteo(date, { auto: true, quoi: 'r8' });
  if (surOnglet('soir') && f.meteo16_temp == null && heurePassee(date, 16, quand) && pasTente('r16')) return actualiserMeteo(date, { auto: true, quoi: 'r16' });
}

/**
 * Rattrapage (une fois par jour) pour les fiches déjà existantes :
 * phase de la lune (calculée), relevés de 8 h et 16 h, coucher du soleil et durée du jour (Open-Meteo :
 * les 92 derniers jours d'un coup avec past_days, les fiches plus anciennes depuis les archives).
 * Aucune fiche n'est créée.
 */
async function completerHistorique() {
  const auj = etat.aujourdhui;
  if (simulationActive() || reglage('retroMeteoLe') === auj) return;
  try {
    await viderSaisieEnAttente();
    const fiches = (await TMDB.tout('fiches')).filter((f) => f.date <= auj);
    for (const f of fiches) {
      if (f.lune_pct != null && f.lune_phase != null) continue;
      const l = lune(f.date);
      await appliquerChamps(f.date, { lune_phase: l.phase, lune_pct: l.pct });
    }
    if (!navigator.onLine) return;
    const extras = extrasMeteo();
    const manque = fiches.filter((f) => f.date < auj && (f.meteo8_temp == null || f.meteo16_temp == null
      || f.coucher_soleil == null || f.duree_jour_min == null || !extras[f.date]));
    const limite = decaler(auj, -90);
    const recentes = manque.filter((f) => f.date >= limite);
    const anciennes = manque.filter((f) => f.date < limite).map((f) => f.date).sort();
    const donnees = new Map();
    if (recentes.length) (await chercherDerniersJours()).jours.forEach((v, k) => donnees.set(k, v));
    if (anciennes.length) (await chercherArchives(anciennes[0], anciennes[anciennes.length - 1])).jours.forEach((v, k) => donnees.set(k, v));
    const nouveaux = {};
    for (const f of manque) {
      const d = donnees.get(f.date);
      if (d) nouveaux[f.date] = await enregistrerMeteoJour(f.date, d, { remplacer: false, journee: false });
    }
    await memoriserExtras(nouveaux);
    await definirReglage('retroMeteoLe', auj);
    if (nouveaux[etat.date]) majCartesMeteo(true);
  } catch (err) {
    console.warn('Rattrapage météo :', err);
  }
}

/* ---------- Netatmo : la maison, le vent, le module extérieur et le pluviomètre ---------- */

const netatmoEtat = { etat: 'repos', message: '', code: null };
const netatmoEssais = new Map(); // date → heure du dernier essai automatique (réessai après 10 min)
const DELAI_REESSAI = 10 * 60 * 1000;

/** Heure à laquelle un champ Netatmo est mesuré (la pluie du jour : seulement une fois la journée finie). */
function heureNetatmo(champ) {
  const m = /^(?:maison|nt)(\d+)_/.exec(champ);
  return m ? Number(m[1]) : 24;
}

const modulesNetatmo = () => reglage('netatmoModules') || null;

function majCartesMaison() {
  for (const h of [7, 20]) {
    const a = document.getElementById(`carte-maison-${h}`);
    if (a) a.replaceWith(carteMaison(ctx, h));
  }
}

/** Inscrit les relevés Netatmo d'un jour : seulement les champs vides et les heures déjà passées. */
async function enregistrerNetatmo(date, valeurs) {
  const f = etat.fiche && etat.fiche.date === date ? etat.fiche : await chargerFiche(date);
  const quand = maintenant();
  const champs = {};
  for (const [k, v] of Object.entries(valeurs || {})) {
    if (v == null || (f[k] != null && f[k] !== '')) continue;
    const h = heureNetatmo(k);
    if (h === 24 ? date >= etat.aujourdhui : !heurePassee(date, h, quand)) continue;
    champs[k] = v;
  }
  if (Object.keys(champs).some((k) => k.startsWith('maison')) && !f.maison_source) champs.maison_source = 'netatmo';
  if (Object.keys(champs).length) await appliquerChamps(date, champs);
  return Object.keys(champs).length;
}

async function appelNetatmo(dates, delai) {
  const rep = await appeler('netatmo', { dates }, { delai });
  if (rep.modules && JSON.stringify(rep.modules) !== JSON.stringify(modulesNetatmo())) await definirReglage('netatmoModules', rep.modules);
  return rep;
}

/** Ce qu'il manque aujourd'hui (heures passées seulement), selon les modules connus. */
function manqueNetatmo(f, date, quand) {
  const mods = modulesNetatmo();
  const passe = (h) => heurePassee(date, h, quand);
  const manque = (c) => f[c] == null || f[c] === '';
  return (passe(7) && manque('maison7_temp')) || (passe(20) && manque('maison20_temp'))
    || ((!mods || mods.vent) && ((passe(8) && manque('nt8_vent')) || (passe(16) && manque('nt16_vent'))))
    || (!!mods?.exterieur && ((passe(8) && manque('nt8_temp_ext')) || (passe(16) && manque('nt16_temp_ext'))));
}

/**
 * Relevés Netatmo de la fiche du jour, quand l'onglet Matin ou Soir est ouvert et qu'une heure de relevé est passée.
 * En cas d'échec, l'app réessaie au plus tôt 10 minutes après (ou tout de suite avec « Réessayer »).
 */
async function netatmoAutomatique(force = false) {
  if (simulationActive() || !navigator.onLine || !reglage('url') || !reglage('jeton')) return;
  const date = etat.aujourdhui;
  if (!force && (etat.date !== date || !['matin', 'soir'].includes(etat.onglet))) return;
  const f = etat.fiche && etat.fiche.date === date ? etat.fiche : await chargerFiche(date);
  if (!force && !manqueNetatmo(f, date, maintenant())) return;
  const dernier = netatmoEssais.get(date);
  if (!force && dernier && Date.now() - dernier < DELAI_REESSAI) return;
  if (netatmoEtat.etat === 'encours') return;
  netatmoEssais.set(date, Date.now());
  Object.assign(netatmoEtat, { etat: 'encours', message: '', code: null });
  majCartesMaison();
  try {
    const rep = await appelNetatmo([date]);
    await enregistrerNetatmo(date, rep.releves?.[date]);
    Object.assign(netatmoEtat, { etat: 'ok' });
  } catch (err) {
    Object.assign(netatmoEtat, { etat: 'erreur', message: err.message, code: err.code || null });
    // Netatmo pas encore configuré : inutile de réessayer toutes les 10 minutes.
    if (err.code === 'netatmo_config') netatmoEssais.set(date, Date.now() + 6 * 3600 * 1000);
  }
  majCartesMaison();
  majCartesMeteo();
}

/** Rattrapage (une fois par jour) : complète les fiches existantes avec l'historique Netatmo, 31 jours à la fois. */
async function completerNetatmo() {
  const auj = etat.aujourdhui;
  if (simulationActive() || !navigator.onLine || !reglage('url') || reglage('retroNetatmoLe') === auj) return;
  try {
    await viderSaisieEnAttente();
    let mods = modulesNetatmo();
    if (!mods) mods = (await appelNetatmo([auj])).modules || {};
    const debut = (cle) => mods[cle]?.installe || '9999-12-31';
    const manque = (f, c) => f[c] == null || f[c] === '';
    const fiches = (await TMDB.tout('fiches')).filter((f) => f.date < auj && (
      (f.date >= debut('interieur') && (manque(f, 'maison7_temp') || manque(f, 'maison20_temp')))
      || (f.date >= debut('vent') && (manque(f, 'nt8_vent') || manque(f, 'nt16_vent')))
      || (f.date >= debut('exterieur') && (manque(f, 'nt8_temp_ext') || manque(f, 'nt16_temp_ext')))
      || (f.date >= debut('pluie') && manque(f, 'nt_pluie_jour'))));
    const dates = fiches.map((f) => f.date).sort().reverse();
    let change = false;
    for (let i = 0; i < dates.length; i += 31) {
      const lot = dates.slice(i, i + 31);
      const rep = await appelNetatmo(lot, 120000);
      for (const d of lot) if (await enregistrerNetatmo(d, rep.releves?.[d])) change = true;
    }
    await definirReglage('retroNetatmoLe', auj);
    if (change && etat.date !== auj) rendre();
  } catch (err) {
    console.warn('Rattrapage Netatmo :', err);
    if (err.code === 'netatmo_config') await definirReglage('retroNetatmoLe', auj);
  }
}

/* ---------- Lune (pastille de l'en-tête) ---------- */

function majLune() {
  const f = etat.fiche;
  let phase = f.lune_phase;
  let pct = f.lune_pct;
  if (phase == null || pct == null) {
    ({ phase, pct } = lune(f.date));
    // Enregistrée dans la fiche du jour (les fiches passées sont complétées par le rattrapage).
    if (f.date === etat.aujourdhui && !simulationActive()) appliquerChamps(f.date, { lune_phase: phase, lune_pct: pct });
  }
  const { noeuds, libelle } = contenuLune(phase, pct);
  const zone = $('lune');
  zone.replaceChildren(...noeuds);
  zone.setAttribute('aria-label', 'Lune : ' + libelle);
  zone.title = libelle;
}

/* ---------- Eau : pile des ajouts du jour (pour « annuler le dernier ajout ») ---------- */

const cleAjoutsEau = (date) => 'eauAjouts:' + date;
const ajoutsEau = (date) => reglage(cleAjoutsEau(date)) || [];

/* ---------- Pensée du jour ---------- */

const dureePensee = () => Number(reglage('dureePensee')) || 30;

let penseeEnCours = null;

/** À la première ouverture du jour : tire la pensée (si la fiche n'en a pas) et l'affiche une fois. */
function penseeDuJour() {
  if (!penseeEnCours) penseeEnCours = executerPenseeDuJour().finally(() => { penseeEnCours = null; });
  return penseeEnCours;
}

async function executerPenseeDuJour() {
  const date = etat.aujourdhui;
  try {
    let id = (etat.fiche && etat.fiche.date === date ? etat.fiche : await chargerFiche(date)).pensee_id;
    if (!id && simulationActive()) {
      // Simulation : une pensée au hasard, sans rien enregistrer.
      const base = await chargerBase();
      id = base[Math.floor(Math.random() * base.length)].id;
    } else if (!id) {
      id = await tirerPensee(date);
      await appliquerChamps(date, { pensee_id: id });
      planifier();
      if (etat.date === date && etat.onglet === 'matin') rendre();
    }
    if (reglage('penseeAfficheeLe') === date) return;
    await definirReglage('penseeAfficheeLe', date);
    await afficherPensee({ id, date, duree: dureePensee(), surFavori: () => planifier() });
  } catch (err) {
    console.warn('Pensée du jour :', err);
  }
}

/* ---------- Bilan du dimanche ---------- */

/** Le dimanche, à la première ouverture après l'heure du soir : le bilan de la semaine (une fois). */
async function bilanDuDimanche() {
  await penseeEnCours;
  await attendreAucunEcran();
  await bilanAutomatique({
    aujourdhui: etat.aujourdhui,
    heureSoir: heureSoir(),
    objectifEau: ctx.objectifEau,
    hiver: ctx.hiver,
    reports: ctx.reportsSaisons,
    ouvrirVitrine: afficherVitrine,
  });
}

/* ---------- Défi du mois : résultat à la fin du mois ---------- */

/** Données dont un défi a besoin pour être calculé. */
async function donneesDefi() {
  await viderSaisieEnAttente();
  const [fiches, marches, tentations] = await Promise.all([TMDB.tout('fiches'), TMDB.tout('marches'), TMDB.tout('tentations')]);
  return { fiches, marches, tentations, objectifEau: ctx.objectifEau };
}

/**
 * Les défis des mois terminés reçoivent leur résultat (réussi / raté), enregistré dans le Sheet.
 * Celui du mois précédent est annoncé une fois, à la première ouverture du mois.
 */
async function resultatsDefis() {
  try {
    await penseeEnCours;
    await attendreAucunEcran();
    const mois = etat.aujourdhui.slice(0, 7);
    const termines = (await TMDB.tout('defis')).filter((d) => d.mois < mois).sort((a, b) => (a.mois < b.mois ? -1 : 1));
    if (!termines.length) return;
    const donnees = await donneesDefi();
    for (const d of termines) {
      if (d.resultat) continue;
      const e = evaluerDefi(d, donnees, etat.aujourdhui);
      d.resultat = e.reussi ? 'reussi' : 'rate';
      if (!simulationActive()) { await TMDB.ecrireEnregistrement('defis', d); planifier(); }
    }
    const dernier = termines[termines.length - 1];
    const precedent = decaler(mois + '-01', -1).slice(0, 7);
    if (dernier.mois !== precedent || reglage('defiAnnonce') === dernier.mois) return;
    if (!simulationActive()) await definirReglage('defiAnnonce', dernier.mois);
    await annoncerResultat(dernier, evaluerDefi(dernier, donnees, etat.aujourdhui));
  } catch (err) {
    console.warn('Défi du mois :', err);
  }
}

/* ---------- Médailles du garage ---------- */

/** Toutes les données utiles aux médailles et au livre de bord (jamais de contenu Perso n'en sort). */
async function donneesCompletes() {
  await viderSaisieEnAttente();
  const [fiches, marches, tentations, defis, medailles, taches, tachesFaites] = await Promise.all(
    ['fiches', 'marches', 'tentations', 'defis', 'medailles', 'taches', 'tachesFaites'].map((m) => TMDB.tout(m)));
  return {
    fiches, marches, tentations, defis, medaillesObtenues: medailles, taches, tachesFaites, aujourdhui: etat.aujourdhui,
    cagnotte: ctx.cagnotte, reports: ctx.reportsSaisons, objectifEau: ctx.objectifEau, hiver: ctx.hiver,
    balanceObjectif: reglage('balanceObjectif'),
  };
}

/* Outils de test : médailles « forcées », seulement pour la session (jamais enregistrées). */
const CLE_FORCEES = 'todaysMoodMedaillesForcees';
function medaillesForcees() {
  try { return JSON.parse(sessionStorage.getItem(CLE_FORCEES) || '[]'); } catch { return []; }
}

async function medaillesObtenues() {
  const m = new Map((await TMDB.tout('medailles')).map((x) => [x.id, { date: x.date }]));
  for (const id of medaillesForcees()) if (!m.has(id)) m.set(id, { date: etat.aujourdhui, test: true });
  return m;
}

export async function afficherVitrine() {
  const d = await donneesCompletes();
  ouvrirVitrine(calculerMedailles(d), await medaillesObtenues());
}

/** Outils de test : fait tomber une médaille (animation et vitrine), le temps de la session seulement. */
export async function forcerMedaille(id) {
  const m = calculerMedailles(await donneesCompletes()).find((x) => x.id === id);
  if (!m) return;
  try { sessionStorage.setItem(CLE_FORCEES, JSON.stringify([...new Set([...medaillesForcees(), id])])); } catch { /* sans importance */ }
  await attendreAucunEcran();
  await celebrerMedaille(m, etat.aujourdhui, { test: true });
}

let verificationMedailles = null;
let minuteurMedailles = null;
function planifierMedailles() {
  clearTimeout(minuteurMedailles);
  minuteurMedailles = setTimeout(() => verifierMedailles(), 2500);
}

/**
 * Cherche les médailles nouvellement gagnées : elles sont enregistrées (avec leur date) puis fêtées une par une.
 * La toute première fois sur ce téléphone, celles déjà gagnées avant (rétroactivement) sont enregistrées sans fête.
 */
function verifierMedailles() {
  if (simulationActive()) return Promise.resolve();
  if (verificationMedailles) return verificationMedailles;
  verificationMedailles = (async () => {
    const d = await donneesCompletes();
    const deja = new Set(d.medaillesObtenues.map((m) => m.id));
    const nouvelles = calculerMedailles(d).filter((m) => m.date && !deja.has(m.id));
    const premiereFois = !reglage('medaillesInit');
    if (premiereFois) await definirReglage('medaillesInit', true);
    if (!nouvelles.length) return;
    for (const m of nouvelles) await TMDB.ecrireEnregistrement('medailles', { id: m.id, date: m.date });
    planifier();
    if (premiereFois) {
      afficherMessage(`${nouvelles.length} médaille${nouvelles.length > 1 ? 's' : ''} déjà gagnée${nouvelles.length > 1 ? 's' : ''} : va voir la vitrine (Réglages)`);
      return;
    }
    for (const m of nouvelles) {
      await attendreAucunEcran();
      await celebrerMedaille(m, m.date);
    }
  })().catch((err) => console.warn('Médailles :', err)).finally(() => { verificationMedailles = null; });
  return verificationMedailles;
}

/* ---------- Livre de bord annuel ---------- */

/** Le 31 décembre, à la première ouverture : « Ton livre de bord de l'année est prêt ». */
let livrePropose = false;
async function livreDuJour() {
  if (!etat.aujourdhui.endsWith('-12-31')) return;
  const annee = etat.aujourdhui.slice(0, 4);
  if (livrePropose || (!simulationActive() && reglage('livreProposeLe') === annee)) return;
  livrePropose = true;
  if (!simulationActive()) await definirReglage('livreProposeLe', annee);
  await attendreAucunEcran();
  proposerLivre({ annee, donnees: donneesCompletes });
}

/* ---------- Voyants du tableau de bord ---------- */

const heureSoir = () => Number(reglage('heureSoir')) || 18;

/** Champs à remplir chaque jour, par onglet (`soir` : seulement à partir de l'heure du soir). */
const VOYANTS = {
  matin: { soir: false, champs: ['humeur_matin', 'energie', 'inspiration', 'meteo_ressenti', 'sommeil_coucher', 'sommeil_lever', 'sommeil_qualite'] },
  journee: { soir: true, champs: ['pas'] },
  soir: { soir: true, champs: ['meteo_soir_ressenti', 'humeur_soir', 'bilan', 'mot_du_jour', 'evt_appreciation', 'accord_parole', 'accord_personnel', 'accord_supposition', 'accord_mieux'] },
  whatsup: { soir: true, champs: ['cuisine', 'deplacement'], tard: { heure: 21, champs: ['ecran_min'] } },
};

let voyantsEnCours = null;
async function majVoyants() {
  if (voyantsEnCours) return voyantsEnCours;
  voyantsEnCours = (async () => {
    const jour = etat.aujourdhui;
    if (!jour) return;
    const f = etat.fiche && etat.fiche.date === jour ? etat.fiche : await chargerFiche(jour);
    const leSoir = estLeSoir(jour, heureSoir(), maintenant());
    for (const b of document.querySelectorAll('.onglet')) {
      const regle = VOYANTS[b.dataset.onglet];
      const vide = (c) => f[c] == null || f[c] === '';
      // `tard` : champs attendus seulement à partir d'une heure plus tardive (temps d'écran dès 21 h).
      const tard = regle?.tard && estLeSoir(jour, regle.tard.heure, maintenant()) && regle.tard.champs.some(vide);
      const allume = !!regle && (((!regle.soir || leSoir) && regle.champs.some(vide)) || !!tard);
      const voyant = b.querySelector('.voyant');
      if (!voyant) continue;
      voyant.classList.toggle('allume', allume);
      b.setAttribute('aria-description', allume ? 'reste à remplir aujourd’hui' : '');
    }
  })().finally(() => { voyantsEnCours = null; });
  return voyantsEnCours;
}

let demandeEmpreinte = false;

const CUISINIERS_DEFAUT = 'Nico,Danis,Commande';

const ctx = {
  get fiche() { return etat.fiche; },
  /** Séries en cours (jours d'affilée) au jour affiché. */
  async series() {
    await viderSaisieEnAttente();
    const [fiches, marches] = await Promise.all([TMDB.tout('fiches'), TMDB.tout('marches')]);
    // En simulation, la fiche affichée n'est pas enregistrée : on tient compte de ce qui est à l'écran.
    const avecCourante = fiches.filter((f) => f.date !== etat.fiche.date).concat([etat.fiche]);
    return calculerSeries(avecCourante, marches, etat.date, ctx.objectifEau);
  },
  /** Toutes les fiches locales, après enregistrement de la saisie en cours. */
  async fiches() {
    await viderSaisieEnAttente();
    return TMDB.tout('fiches');
  },
  get cuisiniers() {
    return String(reglage('cuisiniers') ?? CUISINIERS_DEFAUT).split(',').map((x) => x.trim()).filter(Boolean);
  },
  /** Reports de saison (Réglages) : [{ type: 'hiver' | 'ete', saison, nombre, premier? }] */
  get reportsSaisons() {
    try {
      const r = JSON.parse(reglage('reportsSaisons') || '[]');
      return Array.isArray(r) ? r : [];
    } catch {
      return [];
    }
  },
  get hiver() {
    return { debut: reglage('hiverDebut') || '10-01', fin: reglage('hiverFin') || '04-30' };
  },
  pensee: {
    revoir: (id) => afficherPensee({ id, duree: dureePensee(), surFavori: () => { planifier(); rendre(); } }),
    async favori(id, v) { await definirFavori(id, v); planifier(); },
    ouvrirFavoris: () => ouvrirFavoris({ surChangement: () => { planifier(); if (etat.onglet === 'matin') rendre(); } }),
  },
  /** Vrai une seule fois juste après un appui sur l'onglet Perso : l'empreinte est alors demandée tout de suite. */
  consommerDemandeEmpreinte() {
    const d = demandeEmpreinte;
    demandeEmpreinte = false;
    return d;
  },
  get objectifEau() { return Number(reglage('objectifEau')) || 2000; },
  /** Objectif de cagnotte (Réglages) : { nom, montant, debut } ou null. */
  get cagnotte() {
    const montant = Number(reglage('cagnotteMontant'));
    if (!Number.isFinite(montant) || montant <= 0) return null;
    return { nom: reglage('cagnotteNom') || '', montant, debut: reglage('cagnotteDebut') || '2000-01-01' };
  },
  ouvrirReglages: () => ouvrirLesReglages(),
  /** Défi du mois `mois` (AAAA-MM) et son état au jour `jusqua`, ou null. */
  async defi(mois, jusqua) {
    const d = await TMDB.lire('defis', mois);
    return d ? { defi: d, etat: evaluerDefi(d, await donneesDefi(), jusqua) } : null;
  },
  tentations: {
    liste: async () => { await viderSaisieEnAttente(); return TMDB.tout('tentations'); },
    async ajouter({ gagnant, quoi, montant_chf }) {
      if (simulationActive()) { afficherMessage('Simulation : rien n’est enregistré'); return; }
      const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      await TMDB.ecrireEnregistrement('tentations', { id, date: etat.date, gagnant, quoi: quoi ?? null, montant_chf: montant_chf ?? null });
      planifier();
      planifierMedailles();
    },
    async supprimer(id) {
      if (simulationActive()) return;
      await TMDB.supprimerEnregistrement('tentations', id);
      planifier();
    },
  },
  async totaux() {
    await viderSaisieEnAttente();
    return calculerTotaux(etat.date, ctx.objectifEau);
  },
  eau: {
    ajouts: () => ajoutsEau(etat.date),
    async ajouter(ml) {
      const date = etat.date;
      await definirReglage(cleAjoutsEau(date), [...ajoutsEau(date), ml]);
      return appliquerChamps(date, { eau_ml: (etat.fiche.eau_ml || 0) + ml });
    },
    async annuler() {
      const date = etat.date;
      const pile = ajoutsEau(date);
      if (!pile.length) return;
      const ml = pile[pile.length - 1];
      await definirReglage(cleAjoutsEau(date), pile.slice(0, -1));
      const reste = Math.max(0, (etat.fiche.eau_ml || 0) - ml);
      return appliquerChamps(date, { eau_ml: reste === 0 ? null : reste });
    },
  },
  marches: {
    async ajouter(km) {
      if (simulationActive()) return;
      const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
      await TMDB.ajouterMarche({ id, date: etat.date, km });
      planifier();
      planifierMedailles();
    },
    async supprimer(id) {
      await TMDB.supprimerMarche(id);
      planifier();
    },
  },
  get meteo() { return meteoEtat.date === etat.date ? meteoEtat : { etat: 'repos' }; },
  /** Tendances de pression et durées du jour gardées sur le téléphone, pour une date. */
  meteoExtra: (date) => extrasMeteo()[date] || {},
  get aujourdhui() { return etat.aujourdhui; },
  /** Jour affiché. */
  get date() { return etat.date; },
  allerA: (date, onglet) => allerA(date, { onglet }),
  get netatmo() { return etat.date === etat.aujourdhui ? netatmoEtat : { etat: 'repos' }; },
  releverMaison: () => netatmoAutomatique(true),
  bois: {
    liste: () => TMDB.tout('bois'),
    async ajouter(date, steres) {
      if (simulationActive()) { afficherMessage('Simulation : rien n’est enregistré'); return; }
      const existante = await TMDB.lire('bois', date);
      await TMDB.ecrireEnregistrement('bois', { date, steres: Math.round(((Number(existante?.steres) || 0) + steres) * 10) / 10 });
      planifier();
    },
    async supprimer(date) {
      if (simulationActive()) return;
      await TMDB.supprimerEnregistrement('bois', date);
      planifier();
    },
    async stockVide(e) {
      if (simulationActive()) return 'Simulation : rien n’est enregistré.';
      const texte = await signalerStockVide(e, etat.aujourdhui);
      planifier();
      return texte;
    },
  },
  actualiserMeteo: () => actualiserMeteo(etat.date),
  photo: {
    affichable: (champ) => photoAffichable(etat.date, champ, etat.fiche[champ]),
    async ajouter(champ, fichier) {
      const date = etat.date;
      await enregistrerPhoto(date, champ, fichier, etat.fiche[champ]);
      planifier(500);
    },
    async supprimer(champ) {
      const date = etat.date;
      await supprimerPhoto(date, champ, etat.fiche[champ]);
      await appliquerChamps(date, { [champ]: null });
    },
  },
  get pastilles() { return etat.pastilles.filter((p) => p.visible !== false).sort((a, b) => a.ordre - b.ordre).map((p) => p.nom); },
  modifier(champ, valeur) {
    return appliquerChamps(etat.fiche.date, { [champ]: valeur });
  },
  /** Plusieurs champs d'un coup (ex. coucher, lever et durée du sommeil). */
  modifierChamps(champs) {
    return appliquerChamps(etat.fiche.date, champs);
  },
  modifierTexte(champ, valeur) {
    const date = etat.fiche.date;
    etat.fiche[champ] = normaliser(valeur);
    if (texteEnAttente && texteEnAttente.date !== date) viderSaisieEnAttente();
    texteEnAttente = texteEnAttente || { date, modifs: {} };
    texteEnAttente.modifs[champ] = etat.fiche[champ];
    clearTimeout(minuteurTexte);
    minuteurTexte = setTimeout(viderSaisieEnAttente, 600);
  },
  async ajouterPastille(nom) {
    if (etat.pastilles.some((p) => p.nom.toLowerCase() === nom.toLowerCase())) {
      const p = etat.pastilles.find((x) => x.nom.toLowerCase() === nom.toLowerCase());
      if (p.visible === false) { p.visible = true; await TMDB.enregistrerPastilles(etat.pastilles); planifier(); }
      return;
    }
    const ordre = Math.max(0, ...etat.pastilles.map((p) => p.ordre || 0)) + 1;
    etat.pastilles = [...etat.pastilles, { nom, ordre, visible: true }];
    await TMDB.enregistrerPastilles(etat.pastilles);
    planifier();
  },
};

/* ---------- Catégories d'événement (Réglages) ---------- */

const triees = () => [...etat.pastilles].sort((a, b) => a.ordre - b.ordre);

async function enregistrerCategories(liste) {
  etat.pastilles = liste.map((p, i) => ({ ...p, ordre: i + 1 }));
  await TMDB.enregistrerPastilles(etat.pastilles);
  planifier();
}

const categories = {
  liste: triees,
  async ajouter(nom) {
    if (etat.pastilles.some((p) => p.nom.toLowerCase() === nom.toLowerCase())) return { ok: false, message: 'Cette catégorie existe déjà.' };
    await enregistrerCategories([...triees(), { nom, visible: true }]);
    return { ok: true };
  },
  async renommer(ancien, nouveau) {
    if (!nouveau) return { ok: false, message: 'Le nom ne peut pas être vide.' };
    if (nouveau === ancien) return { ok: true };
    if (etat.pastilles.some((p) => p.nom !== ancien && p.nom.toLowerCase() === nouveau.toLowerCase())) {
      return { ok: false, message: 'Une autre catégorie porte déjà ce nom.' };
    }
    await enregistrerCategories(triees().map((p) => (p.nom === ancien ? { ...p, nom: nouveau } : p)));
    // Les fiches qui utilisaient l'ancien nom suivent le renommage.
    await viderSaisieEnAttente();
    const concernees = (await TMDB.tout('fiches')).filter((f) => f.evt_categorie === ancien);
    for (const f of concernees) await appliquerChamps(f.date, { evt_categorie: nouveau });
    return { ok: true, message: concernees.length ? `${concernees.length} fiche(s) mise(s) à jour.` : '' };
  },
  async basculerVisible(nom) {
    await enregistrerCategories(triees().map((p) => (p.nom === nom ? { ...p, visible: p.visible === false } : p)));
  },
  async deplacer(nom, delta) {
    const liste = triees();
    const i = liste.findIndex((p) => p.nom === nom);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= liste.length) return;
    [liste[i], liste[j]] = [liste[j], liste[i]];
    await enregistrerCategories(liste);
  },
};

async function chargerPastilles() {
  const stockees = await TMDB.tout('pastilles');
  etat.pastilles = stockees.length
    ? stockees
    : PASTILLES_DEFAUT.map((nom, i) => ({ nom, ordre: i + 1, visible: true }));
}

/* ---------- Affichage ---------- */

function majEntete() {
  const rel = relatif(etat.date, etat.aujourdhui);
  $('date-libelle').textContent = formatLong(etat.date, etat.aujourdhui);
  $('date-relatif').textContent = rel || 'Fiche passée';
  $('date-relatif').classList.toggle('passe', !rel || rel !== "Aujourd'hui");
  $('date-input').value = etat.date;
  $('date-input').max = etat.aujourdhui;
  $('jour-suiv').disabled = etat.date >= etat.aujourdhui;
  $('retour-aujourdhui').hidden = etat.date === etat.aujourdhui;
  for (const b of document.querySelectorAll('.onglet')) {
    const actif = b.dataset.onglet === etat.onglet;
    b.setAttribute('aria-selected', String(actif));
    b.tabIndex = actif ? 0 : -1;
  }
}

function rendre() {
  majEntete();
  majPastilleToDo();
  const contenu = $('contenu');
  contenu.setAttribute('aria-labelledby', 'onglet-' + etat.onglet);
  contenu.replaceChildren(...rendreOnglet(etat.onglet, ctx));
  majLune();
  majVoyants();
}

export async function allerA(date, { onglet } = {}) {
  await viderSaisieEnAttente();
  if (date > etat.aujourdhui) date = etat.aujourdhui;
  etat.date = date;
  if (onglet && etat.onglet === 'perso' && onglet !== 'perso') verrou.verrouiller();
  if (onglet) etat.onglet = onglet;
  etat.fiche = await chargerFiche(date);
  rendre();
}

function changerOnglet(id) {
  if (id === etat.onglet) return;
  viderSaisieEnAttente();
  if (etat.onglet === 'perso') verrou.verrouiller(); // Perso se reverrouille dès qu'on le quitte
  demandeEmpreinte = id === 'perso';
  etat.onglet = id;
  rendre();
  window.scrollTo({ top: 0 });
  meteoAutomatique();
  netatmoAutomatique();
}

function ongletSelonHeure() {
  const h = maintenant().getHours();
  if (h >= 4 && h < 11) return 'matin';
  if (h >= 11 && h < 18) return 'journee';
  return 'soir';
}

/* ---------- En-tête ---------- */

function ouvrirLesReglages() {
  return ouvrirReglages({
    synchroComplete, categories,
    reglagesModifies: () => reglagesModifies(),
    aujourdhui: etat.aujourdhui,
    ouvrirVitrine: afficherVitrine,
    forcerMedaille,
  });
}

const TEXTES_SYNCHRO = {
  inconnu: '…',
  ok: 'Synchro OK',
  encours: 'Synchro…',
  attente: 'En attente',
  horsligne: 'Hors ligne',
  config: 'À configurer',
  jeton: 'Jeton refusé',
  erreur: 'Erreur synchro',
};

function construireEntete() {
  $('btn-reglages').append(icone('reglages'));
  $('jour-prec').append(icone('gauche'));
  $('jour-suiv').append(icone('droite'));

  $('jour-prec').addEventListener('click', () => allerA(decaler(etat.date, -1)));
  $('jour-suiv').addEventListener('click', () => allerA(decaler(etat.date, 1)));
  $('retour-aujourdhui').addEventListener('click', () => allerA(etat.aujourdhui));
  $('date-bouton').addEventListener('click', () => {
    const input = $('date-input');
    try { input.showPicker(); } catch { input.focus(); input.click(); }
  });
  $('date-input').addEventListener('change', (e) => { if (e.target.value) allerA(e.target.value); });

  const nav = $('onglets');
  for (const o of ONGLETS) {
    const b = el('button', {
      type: 'button', role: 'tab', class: 'onglet', id: 'onglet-' + o.id, 'aria-controls': 'contenu',
    }, o.id === 'perso' ? icone('cadenas', 'petite') : null, o.nom, el('span', { class: 'voyant', 'aria-hidden': 'true' }));
    b.dataset.onglet = o.id;
    b.addEventListener('click', () => changerOnglet(o.id));
    nav.append(b);
  }
  nav.addEventListener('keydown', (e) => {
    const i = ONGLETS.findIndex((o) => o.id === etat.onglet);
    let j = null;
    if (e.key === 'ArrowRight') j = (i + 1) % ONGLETS.length;
    if (e.key === 'ArrowLeft') j = (i - 1 + ONGLETS.length) % ONGLETS.length;
    if (j != null) { changerOnglet(ONGLETS[j].id); $('onglet-' + ONGLETS[j].id).focus(); }
  });

  $('btn-todo').append(icone('todo'), el('span', { class: 'pastille-retard', id: 'pastille-todo', hidden: true }));
  $('btn-todo').addEventListener('click', () => ouvrirToDo());

  const reglagesComplets = () => ouvrirLesReglages();
  $('btn-reglages').addEventListener('click', reglagesComplets);
  $('btn-sync').addEventListener('click', reglagesComplets);
  $('btn-historique').append(icone('historique'));
  $('btn-historique').addEventListener('click', async () => {
    await viderSaisieEnAttente();
    ouvrirHistorique({
      aujourdhui: etat.aujourdhui,
      categories: triees().map((p) => p.nom),
      allerA: (date, onglet) => allerA(date, { onglet }),
      ouvrirFavoris: () => ctx.pensee.ouvrirFavoris(),
      ouvrirBilan: () => ouvrirBilan({
        semaine: etat.aujourdhui, aujourdhui: etat.aujourdhui, objectifEau: ctx.objectifEau, hiver: ctx.hiver, reports: ctx.reportsSaisons,
        ouvrirVitrine: afficherVitrine,
      }),
      ouvrirLivre: () => ouvrirLivre({ annee: etat.aujourdhui.slice(0, 4), donnees: donneesCompletes }),
    });
  });

  surEtat((s) => {
    const b = $('btn-sync');
    b.dataset.code = s.code;
    let texte = TEXTES_SYNCHRO[s.code] || s.code;
    if ((s.code === 'attente' || s.code === 'horsligne' || s.code === 'erreur') && s.attente) texte += ` (${s.attente})`;
    b.textContent = texte;
    b.title = s.message || texte;
  });
}

/* ---------- Raccourcis de l'icône de l'app (manifest « shortcuts ») ---------- */

const litres = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const plusUn = (champ) => ctx.modifier(champ, (Number(etat.fiche[champ]) || 0) + 1);

const RACCOURCIS = {
  eau: {
    onglet: 'journee',
    faire: () => ctx.eau.ajouter(500),
    message: () => `+ 500 ml d’eau · ${litres.format((etat.fiche.eau_ml || 0) / 1000)} L aujourd’hui`,
  },
  cafe: {
    onglet: 'journee',
    faire: () => plusUn('cafe'),
    message: () => `+ 1 café · ${etat.fiche.cafe} aujourd’hui`,
  },
  guitare: {
    onglet: 'whatsup',
    faire: () => plusUn('guitare'),
    message: () => `+ 1 session de guitare · ${etat.fiche.guitare} aujourd’hui`,
  },
};

let minuteurMessage = null;
/** Bref message de confirmation en bas de l'écran. */
function afficherMessage(texte) {
  let zone = document.getElementById('message-bref');
  if (!zone) {
    zone = el('div', { id: 'message-bref', class: 'message-bref', role: 'status', 'aria-live': 'polite' });
    document.body.append(zone);
  }
  zone.textContent = texte;
  zone.classList.add('visible');
  clearTimeout(minuteurMessage);
  minuteurMessage = setTimeout(() => zone.classList.remove('visible'), 3000);
}

/** Enregistre l'action d'un raccourci dans la fiche du jour, puis affiche l'onglet concerné. */
async function executerRaccourci(nom) {
  const r = RACCOURCIS[nom];
  if (!r) return;
  await allerA(etat.aujourdhui, { onglet: r.onglet });
  await r.faire();
  clac(); // Chrome peut refuser la vibration tant qu'on n'a pas touché l'écran
  rendre();
  afficherMessage(r.message() + (simulationActive() ? ' (simulation : rien n’est enregistré)' : ''));
}

/* ---------- Synchronisation ---------- */

/* ---------- To Do (version 9 B) ---------- */

/** Pastille rouge du bouton To Do : nombre de tâches en retard. */
async function majPastilleToDo() {
  const p = document.getElementById('pastille-todo');
  if (!p) return;
  const [taches, faites] = await Promise.all([TMDB.tout('taches'), TMDB.tout('tachesFaites')]);
  const n = nombreEnRetard(taches, avecTacheTest(taches, faites, etat.aujourdhui), etat.aujourdhui);
  p.hidden = n === 0;
  p.textContent = String(n);
  $('btn-todo').setAttribute('aria-label', n ? `To Do : ${n} tâche${n > 1 ? 's' : ''} en retard` : 'To Do');
}

function ouvrirToDo() {
  return ouvrirTaches({ aujourdhui: etat.aujourdhui, surChangement: majPastilleToDo, message: afficherMessage });
}

/** Tâches de départ, une seule fois (réglage partagé « tachesDepart ») et seulement si le Sheet a été lu. */
async function tachesDeDepart() {
  if (simulationActive() || reglage('tachesDepart') === true) return;
  if (reglage('url') && !reglage('derniereSynchro')) return; // Sheet pas encore lu : on réessaiera à la prochaine ouverture
  const existantes = new Set((await TMDB.tout('taches')).map((t) => t.id));
  for (const t of TACHES_DEPART) if (!existantes.has(t.id)) await TMDB.ecrireEnregistrement('taches', t);
  await definirReglage('tachesDepart', true);
  synchroniser();
  majPastilleToDo();
}

async function apresSynchro(resultat) {
  majPastilleToDo();
  if (texteEnAttente) return; // ne pas effacer une saisie en cours ; la suite viendra à la prochaine synchro
  if (resultat.reglagesModifies && verifierChangementDeJour()) return;
  let redessiner = false;
  if (resultat.pastillesModifiees) {
    await chargerPastilles();
    redessiner = true;
  }
  if (resultat.datesModifiees.has(etat.date)) {
    etat.fiche = await chargerFiche(etat.date);
    redessiner = true;
  }
  if (resultat.marchesModifiees && etat.onglet === 'journee') redessiner = true;
  if ((resultat.tentationsModifiees || resultat.defisModifies || resultat.boisModifie) && etat.onglet === 'whatsup') redessiner = true;
  if (resultat.penseesModifiees && etat.onglet === 'matin') redessiner = true;
  if (resultat.reglagesModifies) redessiner = true;
  if (redessiner) rendre();
}

export async function synchroComplete() {
  await viderSaisieEnAttente();
  return synchroniser({ tirer: true });
}

/* ---------- Cycle de vie ---------- */

function verifierChangementDeJour() {
  const nouveau = jourCourant(reglage('bascule'));
  if (nouveau === etat.aujourdhui) return false;
  const etaitAujourdhui = etat.date === etat.aujourdhui;
  etat.aujourdhui = nouveau;
  if (etaitAujourdhui) allerA(nouveau); else majEntete();
  return true;
}

export function reglagesModifies() {
  planifierMedailles();
  if (!verifierChangementDeJour()) rendre();
}

function afficherBandeauSimulation() {
  if (!simulationActive()) return;
  const fmt = new Intl.DateTimeFormat('fr-CH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const texte = el('span');
  const maj = () => { texte.textContent = `Simulation : ${fmt.format(maintenant())} · rien n’est enregistré`; };
  maj();
  setInterval(maj, 30000);
  document.body.prepend(el('div', { class: 'bandeau-simulation', role: 'status' }, texte,
    el('button', { type: 'button', class: 'bouton petit', onClick: () => { arreterSimulation(); location.reload(); } }, 'Arrêter')));
}

async function demarrer() {
  // Nettoyage de la base de test de l'étape 1.
  try { indexedDB.deleteDatabase('todays-mood-partage'); } catch { /* sans importance */ }

  await chargerReglages();
  await chargerPastilles();
  construireEntete();
  surDonnees(apresSynchro);
  verrou.surChangement(() => { if (etat.onglet === 'perso') rendre(); });
  surPhotoEnvoyee(async (date, champ, lien) => {
    if (champ.startsWith('tache_')) {
      // Photo de la fiche pratique d'une tâche To Do : le lien Drive va dans la tâche.
      const t = await TMDB.lire('taches', champ.slice(6));
      if (t) await TMDB.ecrireEnregistrement('taches', normaliserTache({ ...t, photo: lien }));
      return;
    }
    await appliquerChamps(date, { [champ]: lien });
    if (date === etat.date && ['matin', 'journee', 'soir'].includes(etat.onglet)) rendre();
  });
  $('version').textContent = VERSION;
  afficherBandeauSimulation();

  etat.aujourdhui = jourCourant(reglage('bascule'));
  await allerA(etat.aujourdhui, { onglet: ongletSelonHeure() });

  const params = new URLSearchParams(location.search);
  const raccourci = params.get('raccourci');
  if (raccourci) {
    history.replaceState(null, '', location.pathname);
    await executerRaccourci(raccourci);
  }
  // Ouverture depuis une notification ntfy (lien « Click ») : directement sur le bon onglet.
  const ongletDemande = params.get('onglet');
  const ouvrirTodo = ongletDemande === 'todo'; // notification To Do : l'écran des tâches, sans pensée à cette ouverture
  if (ouvrirTodo) history.replaceState(null, '', location.pathname);
  if (ongletDemande && ONGLETS.some((o) => o.id === ongletDemande)) {
    history.replaceState(null, '', location.pathname);
    demandeEmpreinte = ongletDemande === 'perso';
    await allerA(etat.aujourdhui, { onglet: ongletDemande });
  }
  // L'adresse de l'app est transmise au Sheet : les notifications s'en servent pour leurs liens.
  const adresse = location.origin + location.pathname.replace(/index\.html$/, '');
  if (!simulationActive() && /^https:/.test(adresse) && reglage('adresseApp') !== adresse) definirReglage('adresseApp', adresse);
  const ouvertParPartage = params.has('partage') || params.has('erreur-partage');
  if (ouvertParPartage) {
    history.replaceState(null, '', location.pathname);
    await traiterPartage({
      id: Number(params.get('partage')),
      erreur: params.get('erreur-partage'),
      jour: () => etat.aujourdhui,
      chargerFiche,
      enregistrer: (date, modifs) => appliquerChamps(date, modifs),
      ouvrirRecit: async () => {
        await allerA(etat.aujourdhui, { onglet: 'soir' });
        document.getElementById('carte-recit')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      },
      ouvrirMyLove: async () => {
        await allerA(etat.aujourdhui, { onglet: 'perso' });
        document.getElementById('carte-mylove')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      },
    });
  }

  // D'abord relire le Sheet (la météo et la pensée du jour y sont peut-être déjà), puis la météo
  // automatique. La pensée n'attend la synchro que 3 s au plus, pour s'afficher dès l'ouverture.
  const premiereSynchro = synchroComplete();
  premiereSynchro.finally(() => { tachesDeDepart(); meteoAutomatique(); netatmoAutomatique(); completerHistorique().then(completerNetatmo); });
  // Ouverture par un partage ou un raccourci : pas de pensée en plein écran (elle viendra à la prochaine ouverture).
  if (ouvrirTodo) Promise.race([premiereSynchro, new Promise((r) => setTimeout(r, 3000))]).then(ouvrirToDo);
  else if (!ouvertParPartage && !raccourci) {
    Promise.race([premiereSynchro, new Promise((r) => setTimeout(r, 3000))]).then(penseeDuJour).then(bilanDuDimanche).then(resultatsDefis).then(verifierMedailles).then(livreDuJour);
  }
  // Voyants et passage de 18 h (ou de l'heure de bascule) pendant que l'app reste ouverte.
  // Le relevé de 8 h (ou 16 h) arrive aussi si l'onglet est déjà ouvert quand l'heure passe.
  setInterval(() => { verifierChangementDeJour(); majVoyants(); meteoAutomatique(); netatmoAutomatique(); }, 60 * 1000);

  // Les copies locales des photos de plus de 60 jours sont effacées (elles restent sur Drive).
  TMDB.purgerPhotos(decaler(etat.aujourdhui, -60)).catch(() => {});

  window.addEventListener('online', () => { meteoTentees.clear(); netatmoEssais.clear(); synchroComplete(); meteoAutomatique(); netatmoAutomatique(); });
  window.addEventListener('offline', () => synchroniser());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      // Arrière-plan : Perso se reverrouille (sauf pendant la demande d'empreinte elle-même).
      if (!verrou.authentificationActive() && verrou.estDeverrouille()) verrou.verrouiller();
      viderSaisieEnAttente().then(() => synchroniser());
    } else {
      const nouveauJour = verifierChangementDeJour();
      meteoTentees.clear();
      synchroComplete().finally(() => { netatmoAutomatique(); completerHistorique().then(completerNetatmo); });
      meteoAutomatique();
      majVoyants();
      if (nouveauJour || reglage('penseeAfficheeLe') !== etat.aujourdhui) penseeDuJour().then(bilanDuDimanche).then(resultatsDefis).then(verifierMedailles).then(livreDuJour);
      else bilanDuDimanche().then(resultatsDefis).then(verifierMedailles).then(livreDuJour);
    }
  });
  window.addEventListener('pagehide', () => { viderSaisieEnAttente(); });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker :', err));
  }
}

demarrer().catch((err) => {
  console.error(err);
  $('contenu').replaceChildren(el('section', { class: 'carte' },
    el('h2', {}, 'Erreur au démarrage'), el('p', { class: 'erreur' }, String(err && err.message || err))));
});
