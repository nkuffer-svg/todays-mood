/* Réglages de la version 4 B : objectif de cagnotte (Who's the Boss ?) et défi du mois. */
import { el, carte, segments } from './ui.js';
import { reglage, definirReglage } from './reglages.js';
import { planifier } from './sync.js';
import { decaler, simulationActive } from './jour.js';
import { CATALOGUE, TYPES, libelleParDefaut } from './defis.js';
import { nomMois } from './carte-defi.js';
import { chf } from './boss.js';

const lireNombre = (t) => {
  const s = String(t ?? '').trim().replace(/[’'\s]/g, '').replace(',', '.');
  return s === '' ? null : Number(s);
};

/* ---------- Cagnotte ---------- */

export function carteCagnotte({ reglagesModifies, aujourdhui }) {
  const nom = el('input', { id: 'cagnotte-nom', class: 'champ', type: 'text', maxlength: '40', placeholder: 'Ex. Nouvelle selle', value: reglage('cagnotteNom') || '' });
  const montant = el('input', {
    id: 'cagnotte-montant', class: 'champ', type: 'text', inputmode: 'decimal', placeholder: 'Ex. 1200',
    value: reglage('cagnotteMontant') != null && reglage('cagnotteMontant') !== '' ? String(reglage('cagnotteMontant')) : '',
  });
  const debut = el('input', { id: 'cagnotte-debut', class: 'champ', type: 'date', max: aujourdhui, value: reglage('cagnotteDebut') || '' });
  const alerte = el('p', { class: 'avertissement', hidden: true }, 'Montant invalide (ex. 1200 ou 850.50).');
  const etat = el('p', { class: 'discret' });

  const majEtat = () => {
    const m = Number(reglage('cagnotteMontant'));
    etat.textContent = m > 0
      ? `Objectif : ${chf(m)}${reglage('cagnotteNom') ? ` pour « ${reglage('cagnotteNom')} »` : ''}. Le réservoir compte les Go to Revolut depuis la date de début.`
      : 'Aucun objectif pour l’instant.';
  };

  async function enregistrer() {
    const m = lireNombre(montant.value);
    const ok = m === null || (Number.isFinite(m) && m > 0);
    alerte.hidden = ok;
    if (!ok) return;
    await definirReglage('cagnotteNom', nom.value.trim() || null);
    await definirReglage('cagnotteMontant', m === null ? null : Math.round(m * 100) / 100);
    // Un nouvel objectif commence aujourd'hui (modifiable).
    if (m !== null && !debut.value) debut.value = aujourdhui;
    await definirReglage('cagnotteDebut', debut.value || null);
    majEtat();
    reglagesModifies();
  }
  for (const c of [nom, montant, debut]) c.addEventListener('change', enregistrer);

  const nouveau = el('button', {
    type: 'button', class: 'bouton petit discret', onClick: async () => {
      if (reglage('cagnotteMontant') && !confirm('Remplacer l’objectif actuel par un nouveau, qui repart de zéro aujourd’hui ?')) return;
      nom.value = '';
      montant.value = '';
      debut.value = aujourdhui;
      await enregistrer();
      nom.focus();
    },
  }, 'Nouvel objectif');
  majEtat();
  return carte('Cagnotte (Who’s the Boss ?)',
    etat,
    el('label', { class: 'sous-titre-champ', for: 'cagnotte-nom' }, 'Nom de l’objectif'), nom,
    el('div', { class: 'deux-colonnes' },
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'cagnotte-montant' }, 'Montant (CHF)'), montant),
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'cagnotte-debut' }, 'Depuis le'), debut)),
    alerte,
    el('div', { class: 'rangee-boutons' }, nouveau));
}

/* ---------- Défi du mois ---------- */

export function carteDefi({ reglagesModifies, aujourdhui }) {
  const moisActuel = aujourdhui.slice(0, 7);
  const moisSuivant = decaler(`${moisActuel}-28`, 7).slice(0, 7);
  let mois = moisActuel;
  const zone = el('div');
  const message = el('p', { class: 'resultat-test', role: 'status' });

  async function dessiner() {
    const existant = await TMDB.lire('defis', mois);
    let type = existant?.type || 'fois';
    let libelleTouche = !!existant;

    const choixCompteur = el('select', { id: 'defi-compteur', class: 'champ' });
    const cible = el('input', { id: 'defi-cible', class: 'champ', type: 'text', inputmode: 'decimal', value: existant?.cible != null ? String(existant.cible) : '20' });
    const zoneCible = el('div', {}, el('label', { class: 'sous-titre-champ', for: 'defi-cible' }, 'Combien de fois ?'), cible);
    const libelle = el('input', { id: 'defi-libelle', class: 'champ', type: 'text', maxlength: '60', value: existant?.libelle || '' });
    libelle.addEventListener('input', () => { libelleTouche = libelle.value.trim() !== ''; });

    const proposer = () => {
      if (!libelleTouche) libelle.value = libelleParDefaut({ type, compteur: choixCompteur.value, cible: lireNombre(cible.value) || 0 });
    };
    const remplirCompteurs = (garder) => {
      choixCompteur.replaceChildren(...Object.entries(CATALOGUE[type]).map(([cle, c]) => el('option', { value: cle }, c.nom)));
      if (garder && CATALOGUE[type][garder]) choixCompteur.value = garder;
      zoneCible.hidden = type !== 'fois';
      zoneCible.querySelector('label').textContent = choixCompteur.value === 'revolut' ? 'Montant à atteindre (CHF)' : choixCompteur.value === 'km' ? 'Combien de kilomètres ?' : 'Combien de fois ?';
      proposer();
    };
    choixCompteur.addEventListener('change', () => remplirCompteurs(choixCompteur.value));
    cible.addEventListener('input', proposer);

    const choixType = segments({
      etiquette: 'Type de défi', obligatoire: true, valeur: type, options: TYPES,
      onChange: (v) => { type = v; remplirCompteurs(); },
    });
    remplirCompteurs(existant?.compteur);

    const enregistrer = el('button', {
      type: 'button', class: 'bouton', onClick: async () => {
        const c = type === 'fois' ? lireNombre(cible.value) : null;
        if (type === 'fois' && !(c > 0)) { message.className = 'resultat-test erreur'; message.textContent = 'Indique un nombre plus grand que 0.'; return; }
        if (simulationActive()) { message.className = 'resultat-test erreur'; message.textContent = 'Simulation en cours : rien n’est enregistré.'; return; }
        proposer();
        await TMDB.ecrireEnregistrement('defis', {
          mois, type, compteur: choixCompteur.value, cible: c, libelle: libelle.value.trim() || libelleParDefaut({ type, compteur: choixCompteur.value, cible: c }), resultat: null,
        });
        planifier();
        message.className = 'resultat-test succes';
        message.textContent = `Défi de ${nomMois(mois)} enregistré.`;
        reglagesModifies();
        dessiner();
      },
    }, existant ? 'Modifier le défi' : 'Enregistrer le défi');
    const supprimer = existant ? el('button', {
      type: 'button', class: 'bouton discret', onClick: async () => {
        if (!confirm(`Supprimer le défi de ${nomMois(mois)} ?`)) return;
        if (simulationActive()) return;
        await TMDB.supprimerEnregistrement('defis', mois);
        planifier();
        message.className = 'resultat-test';
        message.textContent = 'Défi supprimé.';
        reglagesModifies();
        dessiner();
      },
    }, 'Supprimer') : null;

    zone.replaceChildren(
      el('p', { class: 'discret' }, existant
        ? `Défi de ${nomMois(mois)} : « ${existant.libelle} ».`
        : `Pas encore de défi pour ${nomMois(mois)}.`),
      el('p', { class: 'sous-titre-champ' }, 'Type'), choixType,
      el('label', { class: 'sous-titre-champ', for: 'defi-compteur' }, type === 'chaque_jour' ? 'Condition' : 'Compteur'), choixCompteur,
      zoneCible,
      el('label', { class: 'sous-titre-champ', for: 'defi-libelle' }, 'Libellé'), libelle,
      el('p', { class: 'discret' }, 'Le défi compte pour tout le mois, du 1er au dernier jour. « Jamais en semaine » : du lundi au vendredi.'),
      el('div', { class: 'rangee-boutons' }, enregistrer, supprimer));
  }

  const choixMois = segments({
    etiquette: 'Mois du défi', obligatoire: true, valeur: mois,
    options: [{ valeur: moisActuel, libelle: nomMois(moisActuel).split(' ')[0] }, { valeur: moisSuivant, libelle: nomMois(moisSuivant).split(' ')[0] }],
    onChange: (v) => { mois = v; message.textContent = ''; dessiner(); },
  });
  dessiner();
  return carte('Défi du mois', el('p', { class: 'sous-titre-champ' }, 'Mois'), choixMois, zone, message);
}

/* ---------- La maison et Netatmo (version 5 A) ---------- */

export function carteNetatmo({ reglagesModifies, aujourdhui, appeler }) {
  const champ = (id, cle, defaut, min, max, pas = '1') => {
    const c = el('input', { id, class: 'champ', type: 'number', inputmode: 'decimal', min: String(min), max: String(max), step: pas, value: String(reglage(cle) ?? defaut) });
    c.addEventListener('change', async () => {
      const v = Number(String(c.value).replace(',', '.'));
      if (!Number.isFinite(v) || v < min || v > max) { c.value = String(reglage(cle) ?? defaut); return; }
      await definirReglage(cle, v);
      reglagesModifies();
    });
    return c;
  };
  const co2 = champ('reglage-co2', 'co2Max', 1200, 400, 5000, '50');
  const hum = champ('reglage-hum', 'humMin', 35, 10, 80);
  const fps = champ('reglage-fps', 'feuxParStere', 20, 1, 200, '0.1');
  const resultat = el('p', { class: 'resultat-test', role: 'status' });
  const NOMS = { interieur: 'module intérieur', vent: 'anémomètre', exterieur: 'module extérieur', pluie: 'pluviomètre' };
  const modules = reglage('netatmoModules');
  const etat = el('p', { class: 'discret' }, modules
    ? `Modules détectés : ${Object.keys(modules).map((k) => NOMS[k] || k).join(', ')}.`
    : 'Pas encore de contact avec ta station Netatmo.');
  const tester = el('button', {
    type: 'button', class: 'bouton', onClick: async () => {
      tester.disabled = true;
      resultat.className = 'resultat-test';
      resultat.textContent = 'Lecture de la station…';
      try {
        const rep = await appeler('netatmo', { dates: [aujourdhui] }, { delai: 60000 });
        if (rep.modules) await definirReglage('netatmoModules', rep.modules);
        const liste = Object.entries(rep.modules || {}).map(([k, m]) => `${NOMS[k] || k} (depuis le ${m.installe})`).join(', ');
        const r = rep.releves?.[aujourdhui] || {};
        const t = r.maison20_temp ?? r.maison7_temp;
        resultat.className = 'resultat-test succes';
        resultat.textContent = `Connexion réussie à « ${rep.station} » : ${liste}.` + (t != null ? ` Intérieur : ${String(t).replace('.', ',')}°.` : '');
        etat.textContent = `Modules détectés : ${Object.keys(rep.modules || {}).map((k) => NOMS[k] || k).join(', ')}.`;
      } catch (err) {
        resultat.className = 'resultat-test erreur';
        resultat.textContent = err.message;
      } finally {
        tester.disabled = false;
      }
    },
  }, 'Tester Netatmo');
  return carte('La maison et Netatmo',
    etat,
    el('div', { class: 'rangee-boutons' }, tester),
    resultat,
    el('p', { class: 'discret' }, 'Les clés Netatmo restent dans les Propriétés du script Apps Script (voir le guide d’installation), jamais dans l’app.'),
    el('div', { class: 'deux-colonnes' },
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'reglage-co2' }, 'CO2 élevé dès (ppm)'), co2),
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'reglage-hum' }, 'Air sec sous (%)'), hum)),
    el('label', { class: 'sous-titre-champ', for: 'reglage-fps' }, 'Feux par stère de bois'),
    fps,
    el('p', { class: 'discret' }, 'S’affine tout seul quand tu signales « Stock vide » dans La réserve de bois.'));
}

/* ---------- Notifications Telegram (version 6) ---------- */

/** Types de notification, dans l'ordre de priorité (le même que dans Notifications.gs). */
export const TYPES_NOTIF = [
  { id: 'love', nom: 'Love is in the Air', quand: '13 h, si My Love est vide (texte discret)' },
  { id: 'serie', nom: 'Série en danger', quand: '20 h, la plus longue série pas encore validée' },
  { id: 'defi', nom: 'Défi du mois', quand: 'vers 17 h si retard, et la victoire' },
  { id: 'eau', nom: 'Eau', quand: '11 h, 15 h et 18 h si tu bois trop peu' },
  { id: 'bise', nom: 'Bise du matin', quand: '7 h, s’il y a de la bise' },
  { id: 'becane', nom: 'La bécane t’attend', quand: '7 h 30 si la journée s’annonce belle' },
  { id: 'bois', nom: 'Réserve de bois', quand: 'une fois, sous 15 feux' },
  { id: 'balance', nom: 'La balance', quand: 'dimanche 9 h, si pas de pesée (jamais de chiffre)' },
  { id: 'taches', nom: 'To Do', quand: '9 h, tâche à faire ou en retard, prévision d’achat' },
];

export function carteNotifications({ reglagesModifies, appeler }) {
  let types = {};
  try { types = JSON.parse(reglage('notifTypes') || '{}'); } catch { types = {}; }
  const resultat = el('p', { class: 'resultat-test', role: 'status' });
  const etat = el('p', { class: 'discret' }, 'Touche « Envoyer une notification de test » pour vérifier la connexion avec Telegram.');
  appeler('ping').then((rep) => {
    const n = rep.notifications;
    if (!n) { etat.textContent = 'Le script Apps Script n’est pas à jour (ajoute le fichier Notifications.gs, voir le guide).'; return; }
    etat.textContent = !n.installe
      ? 'Pas encore installées : crée ton bot Telegram et lance « installerNotifications » (voir le guide).'
      : `Installées (${n.canal}) · moteur ${n.declencheur ? 'actif toutes les 30 min' : 'arrêté (relance « installerNotifications »)'}.`;
  }).catch(() => {});

  async function envoyer(regle, bouton) {
    bouton.disabled = true;
    resultat.className = 'resultat-test';
    resultat.textContent = 'Envoi…';
    try {
      const rep = await appeler('notifier', { regle }, { delai: 60000 });
      resultat.className = 'resultat-test succes';
      resultat.textContent = `Envoyée : « ${rep.texte} »` + (rep.conditions === false ? ' (conditions pas remplies en ce moment : message de test seulement)' : '');
    } catch (err) {
      resultat.className = 'resultat-test erreur';
      resultat.textContent = err.message;
    } finally {
      bouton.disabled = false;
    }
  }

  const lignes = TYPES_NOTIF.map((t) => {
    const caseType = el('input', { type: 'checkbox', id: 'notif-' + t.id, checked: types[t.id] !== false });
    caseType.addEventListener('change', async () => {
      types = { ...types, [t.id]: caseType.checked };
      await definirReglage('notifTypes', JSON.stringify(types));
      reglagesModifies();
    });
    const essai = el('button', { type: 'button', class: 'bouton petit discret' }, 'Essayer');
    essai.addEventListener('click', () => envoyer(t.id, essai));
    return el('div', { class: 'ligne-notif' },
      el('label', { class: 'case' }, caseType, el('span', {}, el('strong', {}, t.nom), el('small', {}, t.quand))),
      essai);
  });

  const heure = (id, cle, defaut) => {
    const c = el('input', { id, class: 'champ', type: 'time', value: reglage(cle) || defaut });
    c.addEventListener('change', async () => { if (c.value) { await definirReglage(cle, c.value); reglagesModifies(); } });
    return c;
  };
  const max = el('select', { id: 'notif-max', class: 'champ' }, ...[1, 2, 3, 4, 5, 6, 8].map((n) => el('option', { value: String(n) }, `${n} par jour`)));
  max.value = String(Number(reglage('notifMax')) || 4);
  max.addEventListener('change', async () => { await definirReglage('notifMax', Number(max.value)); reglagesModifies(); });

  const test = el('button', { type: 'button', class: 'bouton' }, 'Envoyer une notification de test');
  test.addEventListener('click', () => envoyer('test', test));
  // Outils de test (version 9 C) : le moteur comme si on était dimanche à 9 h 15 (balance, To Do…).
  const dimanche = el('button', { type: 'button', class: 'bouton discret' }, 'Simuler un dimanche à 9 h');
  dimanche.addEventListener('click', async () => {
    dimanche.disabled = true;
    resultat.className = 'resultat-test';
    resultat.textContent = 'Simulation…';
    try {
      const rep = await appeler('notifier', { regle: 'simulation' }, { delai: 90000 });
      resultat.className = 'resultat-test succes';
      resultat.textContent = rep.nombre ? `Dimanche ${rep.simulation} à 9 h 15, partirait : ${rep.texte}` : rep.texte;
    } catch (err) {
      resultat.className = 'resultat-test erreur';
      resultat.textContent = err.message;
    } finally {
      dimanche.disabled = false;
    }
  });

  return carte('Notifications',
    el('p', { class: 'discret' }, 'Envoyées par le script Google toutes les 30 minutes à ton bot Telegram (voir le guide d’installation). Jamais de contenu de l’onglet Perso. « Essayer » envoie tout de suite un exemple avec tes vrais chiffres, sans tenir compte de l’heure ni des conditions.'),
    etat,
    el('div', { class: 'rangee-boutons' }, test, dimanche),
    el('p', { class: 'discret' }, '« Simuler un dimanche à 9 h » fait tourner les règles comme si on était dimanche (aujourd’hui ou le prochain) à 9 h 15 et envoie, marqué « [Simulation] », ce qui partirait vraiment (la balance, To Do…).'),
    resultat,
    el('p', { class: 'sous-titre-champ' }, 'Types (par ordre de priorité)'),
    ...lignes,
    el('p', { class: 'sous-titre-champ' }, 'Heures calmes'),
    el('div', { class: 'deux-colonnes' },
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'notif-calme-debut' }, 'De'), heure('notif-calme-debut', 'notifCalmeDebut', '21:30')),
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'notif-calme-fin' }, 'À'), heure('notif-calme-fin', 'notifCalmeFin', '07:00'))),
    el('label', { class: 'sous-titre-champ', for: 'notif-max' }, 'Au maximum'),
    max,
    el('p', { class: 'discret' }, 'Si la limite est atteinte, les types les plus prioritaires passent d’abord (une place leur est gardée tant qu’ils sont encore possibles dans la journée).'));
}
