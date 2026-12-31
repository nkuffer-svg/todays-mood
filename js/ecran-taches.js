/* Écran To Do (version 9, partie B) : liste triée par urgence, fiche d'une tâche, formulaire, statistiques.
   Un seul écran, dont le contenu change (liste → fiche → modification), avec un bouton « Retour ». */
import { el, icone, segments, clac } from './ui.js';
import { ouvrirEcran } from './ecran.js';
import { depuisTexte, simulationActive } from './jour.js';
import {
  normaliserTache, tachesTriees, etatTache, statsTache, historique, rythmeTexte, dureeTexte, previsionsAchat,
  statistiquesToDo, dureeReelleDisponible, moisFixes, nouvelId, MOIS, ICONES_TACHES, avecTacheTest, tacheEnRetardTest,
} from './taches.js';
import { blocPhoto } from './carte-photo.js';
import { enregistrerPhotoTache, supprimerPhotoTache, photoTacheAffichable } from './photos.js';

const fmtDate = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtCourt = new Intl.DateTimeFormat('fr-CH', { day: 'numeric', month: 'short', year: 'numeric' });
const jour = (d) => fmtDate.format(depuisTexte(d));
const jourCourt = (d) => fmtCourt.format(depuisTexte(d));
const MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const NOMS_VOYANT = { rouge: 'En retard', orange: 'Bientôt', vert: 'À jour' };

const voyant = (couleur) => el('span', { class: `voyant-tache ${couleur}`, role: 'img', 'aria-label': NOMS_VOYANT[couleur] });

/**
 * @param {object} o
 * @param {string} o.aujourdhui
 * @param {() => void} o.surChangement   après chaque modification (pastille du bouton)
 * @param {(t: string) => void} o.message message bref en bas de l'écran
 */
export async function ouvrirTaches({ aujourdhui, surChangement, message }) {
  const { corps } = ouvrirEcran({ titre: 'To Do', classe: 'ecran-taches' });
  let taches = [];
  let faites = [];
  let vue = { nom: 'liste' };

  async function charger() {
    [taches, faites] = await Promise.all([TMDB.tout('taches'), TMDB.tout('tachesFaites')]);
    taches = taches.map(normaliserTache);
    faites = avecTacheTest(taches, faites, aujourdhui);
  }

  /** Écritures (jamais en simulation). */
  const enSimulation = () => {
    if (!simulationActive()) return false;
    message('Simulation : rien n’est enregistré');
    return true;
  };
  async function ecrireTache(t) {
    if (enSimulation()) return false;
    await TMDB.ecrireEnregistrement('taches', normaliserTache(t));
    surChangement();
    return true;
  }
  async function ajouterFait(tache, date, type = 'fait') {
    if (enSimulation()) return false;
    if (tache.id === tacheEnRetardTest()) { message('Tâche en retard pour le test : rien n’est enregistré'); return false; }
    clac();
    await TMDB.ecrireEnregistrement('tachesFaites', { id: nouvelId('f'), tache_id: tache.id, date, type });
    surChangement();
    return true;
  }

  async function afficher(nouvelle) {
    if (nouvelle) vue = nouvelle;
    await charger();
    const contenu = vue.nom === 'fiche' ? vueFiche(vue.id)
      : vue.nom === 'modifier' ? vueFormulaire(vue.id)
        : vue.nom === 'stats' ? vueStats()
          : vueListe();
    corps.replaceChildren(contenu);
    corps.scrollTop = 0;
  }

  const retour = (texte = 'Toutes les tâches', cible = { nom: 'liste' }) => el('button', {
    type: 'button', class: 'bouton petit discret retour-taches', onClick: () => afficher(cible),
  }, icone('gauche'), texte);

  /* ---------- La liste ---------- */

  function ligneTache({ tache, etat }) {
    const s = etat.stats;
    const meta = [s.derniere ? `Dernière fois : ${jourCourt(s.derniere)}` : 'Jamais noté', rythmeTexte(tache, s)].join(' · ');
    const fait = (etat.voyant === 'rouge' || etat.voyant === 'orange') && tache.actif !== 'non'
      ? el('button', {
        type: 'button', class: 'bouton petit bouton-fait', 'aria-label': `Fait : ${tache.nom}`,
        onClick: async (e) => {
          e.stopPropagation();
          if (await ajouterFait(tache, aujourdhui)) { message(`${tache.nom} : noté !`); afficher(); }
        },
      }, 'Fait !')
      : null;
    return el('li', { class: `ligne-tache ${etat.voyant}${tache.actif === 'non' ? ' masquee' : ''}` },
      el('button', { type: 'button', class: 'ligne-tache-corps', onClick: () => afficher({ nom: 'fiche', id: tache.id }) },
        voyant(tache.actif === 'non' ? 'eteint' : etat.voyant),
        el('span', { class: 'icone-tache' }, icone(tache.icone)),
        el('span', { class: 'ligne-tache-textes' },
          el('span', { class: 'nom-tache' }, tache.nom),
          el('span', { class: `echeance-tache ${etat.voyant}` }, tache.actif === 'non' ? 'Masquée' : etat.texte),
          el('span', { class: 'meta-tache' }, meta))),
      fait);
  }

  function vueListe() {
    const triees = tachesTriees(taches, faites, aujourdhui);
    const actives = triees.filter((x) => x.tache.actif !== 'non');
    const masquees = triees.filter((x) => x.tache.actif === 'non');
    const previsions = previsionsAchat(taches, faites, aujourdhui);
    const enRetard = actives.filter((x) => x.etat.voyant === 'rouge').length;
    const test = taches.find((t) => t.id === tacheEnRetardTest());
    return el('div', { class: 'vue-taches' },
      test ? el('p', { class: 'bandeau-test-taches', role: 'note' }, `Test : « ${test.nom} » est mise en retard pour la session (rien n’est enregistré pour elle).`) : null,
      ...previsions.map((p) => el('div', { class: 'prevision-achat', role: 'note' },
        el('span', { class: 'icone-tache' }, icone(p.tache.icone)),
        el('p', {}, el('strong', {}, 'Prévision d’achat'), p.texte))),
      el('p', { class: 'resume-taches' }, actives.length
        ? (enRetard ? `${enRetard} tâche${enRetard > 1 ? 's' : ''} en retard` : 'Tout est à jour, ou presque.')
        : 'Aucune tâche active.'),
      actives.length ? el('ul', { class: 'liste-taches' }, ...actives.map(ligneTache)) : null,
      masquees.length ? el('details', { class: 'taches-masquees' },
        el('summary', {}, `Tâches masquées (${masquees.length})`),
        el('ul', { class: 'liste-taches' }, ...masquees.map(ligneTache))) : null,
      el('div', { class: 'rangee-boutons centre' },
        el('button', { type: 'button', class: 'bouton', onClick: () => afficher({ nom: 'modifier', id: null }) }, icone('plus'), 'Nouvelle tâche'),
        el('button', { type: 'button', class: 'bouton discret', onClick: () => afficher({ nom: 'stats' }) }, icone('tendances'), 'Statistiques To Do')));
  }

  /* ---------- La fiche d'une tâche ---------- */

  function vueFiche(id) {
    const tache = taches.find((t) => t.id === id);
    if (!tache) return el('div', {}, retour(), el('p', { class: 'discret' }, 'Cette tâche n’existe plus.'));
    const etat = etatTache(tache, faites, aujourdhui);
    const s = etat.stats;
    const { faits, reports } = historique(tache, faites);

    // « Fait ! » avec une date modifiable (aujourd'hui par défaut).
    const zoneFait = el('div', { class: 'zone-fait', hidden: true });
    const champDate = el('input', { type: 'date', class: 'champ', value: aujourdhui, max: aujourdhui, 'aria-label': 'Date de la réalisation' });
    zoneFait.append(
      el('label', { class: 'sous-titre-champ' }, 'Fait le'),
      champDate,
      el('div', { class: 'rangee-boutons' },
        el('button', {
          type: 'button', class: 'bouton', onClick: async () => {
            const d = champDate.value;
            if (!d || d > aujourdhui) { message('Choisis une date passée ou aujourd’hui'); return; }
            if (await ajouterFait(tache, d)) { message('Noté !'); afficher(); }
          },
        }, 'Enregistrer'),
        el('button', { type: 'button', class: 'bouton discret', onClick: () => { zoneFait.hidden = true; } }, 'Annuler')));

    const boutons = el('div', { class: 'rangee-boutons boutons-fiche-tache' },
      el('button', { type: 'button', class: 'bouton', onClick: () => { zoneFait.hidden = false; champDate.focus(); } }, 'Fait !'),
      el('button', {
        type: 'button', class: 'bouton discret', onClick: async () => {
          if (await ajouterFait(tache, aujourdhui, 'report')) { message('Reporté d’une semaine'); afficher(); }
        },
      }, 'Plus tard'),
      el('button', { type: 'button', class: 'bouton discret', onClick: () => afficher({ nom: 'modifier', id: tache.id }) }, 'Modifier'));

    // Statistiques et historique.
    const ligne = (libelle, valeur) => el('li', {}, el('span', {}, libelle), el('strong', {}, valeur));
    const stats = el('ul', { class: 'bilan-moyennes stats-tache' },
      ligne('Nombre de fois', String(s.nombre)),
      ligne('Durée moyenne réelle', s.moyenne == null ? '—' : dureeTexte(s.moyenne)),
      ligne('Plus courte', s.plusCourte == null ? '—' : dureeTexte(s.plusCourte)),
      ligne('Plus longue', s.plusLongue == null ? '—' : dureeTexte(s.plusLongue)));
    const dates = [...faits, ...reports].sort((a, b) => (a.date < b.date ? 1 : -1));
    const histo = dates.length
      ? el('ul', { class: 'historique-tache' }, ...dates.map((f) => el('li', {},
        el('span', {}, jour(f.date)),
        f.type === 'report' ? el('small', {}, 'reporté d’une semaine') : f.id === 'test-retard' ? el('small', {}, 'date de test') : null,
        f.id === 'test-retard' ? null : el('button', {
          type: 'button', class: 'bouton-icone petit', 'aria-label': `Effacer le ${jour(f.date)}`,
          onClick: async () => {
            if (!confirm(`Effacer la date du ${jour(f.date)} ?`) || enSimulation()) return;
            await TMDB.supprimerEnregistrement('tachesFaites', f.id);
            surChangement();
            afficher();
          },
        }, icone('corbeille')))))
      : el('p', { class: 'discret' }, 'Aucune date notée pour l’instant.');

    // Fiche pratique : note libre et photo.
    const note = el('textarea', { class: 'champ note-tache', rows: '4', placeholder: 'Référence du filtre, magasin, astuce…', 'aria-label': 'Note' });
    note.value = tache.note || '';
    note.addEventListener('change', async () => {
      if (await ecrireTache({ ...tache, note: note.value.trim() || null })) message('Note enregistrée');
    });
    const ctxPhoto = {
      fiche: { photo: tache.photo },
      photo: {
        ajouter: async (_, fichier) => {
          if (enSimulation()) throw new Error('simulation en cours');
          await enregistrerPhotoTache(tache.id, aujourdhui, fichier, tache.photo);
          surChangement();
        },
        supprimer: async () => {
          if (enSimulation()) return;
          await supprimerPhotoTache(tache.id, tache.photo);
          await ecrireTache({ ...tache, photo: null });
          ctxPhoto.fiche.photo = null;
        },
        affichable: () => photoTacheAffichable(tache.id, ctxPhoto.fiche.photo),
      },
    };

    return el('div', { class: 'vue-fiche-tache' },
      retour(),
      el('div', { class: 'tete-tache' },
        el('span', { class: 'icone-tache grande' }, icone(tache.icone)),
        el('div', {},
          el('h3', { class: 'nom-tache grand' }, tache.nom),
          el('p', { class: 'etat-tache' }, voyant(tache.actif === 'non' ? 'eteint' : etat.voyant),
            el('span', { class: `echeance-tache ${etat.voyant}` }, tache.actif === 'non' ? 'Tâche masquée' : etat.texte),
            etat.echeance && etat.voyant !== 'rouge' ? el('small', {}, ` (${jour(etat.echeance)})`) : null),
          el('p', { class: 'meta-tache' }, rythmeTexte(tache, s)),
          el('p', { class: 'meta-tache' }, s.derniere ? `Dernière fois : ${jour(s.derniere)}` : 'Jamais noté : touche « Fait ! » et choisis la date de la dernière fois.'))),
      boutons,
      zoneFait,
      el('h3', { class: 'intertitre-tache' }, 'Statistiques'),
      stats,
      el('h3', { class: 'intertitre-tache' }, 'Historique'),
      histo,
      el('h3', { class: 'intertitre-tache' }, 'Fiche pratique'),
      note,
      blocPhoto(ctxPhoto, 'photo', `Photo : ${tache.nom}`));
  }

  /* ---------- Nouvelle tâche ou modification ---------- */

  function vueFormulaire(id) {
    const existante = id ? taches.find((t) => t.id === id) : null;
    const t = existante ? { ...existante } : normaliserTache({ id: nouvelId('t'), nom: '', icone: 'outil', type_rappel: 'tous', intervalle: 1, unite: 'mois', actif: 'oui', ordre: taches.length + 1 });
    const s = statsTache(t, faites);
    const alerte = el('p', { class: 'avertissement', hidden: true });

    const champNom = el('input', { type: 'text', class: 'champ', maxlength: '80', value: existante ? t.nom : '', placeholder: 'ex. Détartrer la machine à café', 'aria-label': 'Nom de la tâche' });

    const icones = el('div', { class: 'pastilles choix-icones', role: 'group', 'aria-label': 'Icône' });
    const dessinerIcones = () => icones.replaceChildren(...ICONES_TACHES.map((nom) => el('button', {
      type: 'button', class: 'pastille pastille-icone', 'aria-pressed': String(t.icone === nom), 'aria-label': nom,
      onClick: () => { t.icone = nom; dessinerIcones(); },
    }, icone(nom))));
    dessinerIcones();

    const zoneTous = el('div');
    const zoneFixe = el('div');
    const champIntervalle = el('input', { type: 'number', class: 'champ champ-court', min: '1', max: '120', inputmode: 'numeric', value: String(t.intervalle || 1), 'aria-label': 'Intervalle' });
    const choixUnite = segments({
      etiquette: 'Unité', obligatoire: true, valeur: t.unite,
      options: [{ valeur: 'semaines', libelle: 'semaines' }, { valeur: 'mois', libelle: 'mois' }],
      onChange: (v) => { t.unite = v; },
    });
    const dispo = dureeReelleDisponible(s);
    const caseDuree = el('input', { type: 'checkbox', checked: t.duree_reelle === 'oui', disabled: !dispo });
    caseDuree.addEventListener('change', () => { t.duree_reelle = caseDuree.checked ? 'oui' : null; });
    const casePrevenir = el('input', { type: 'checkbox', checked: !!t.prevenir_semaines });
    const champPrevenir = el('input', { type: 'number', class: 'champ champ-court', min: '1', max: '26', inputmode: 'numeric', value: String(t.prevenir_semaines || 2), 'aria-label': 'Semaines avant' });
    zoneTous.append(
      el('div', { class: 'ligne-intervalle' }, el('span', {}, 'Tous les'), champIntervalle, choixUnite),
      el('label', { class: 'case' }, caseDuree, el('span', {}, 'Utiliser plutôt la durée réelle moyenne',
        dispo ? el('small', {}, ` (${dureeTexte(s.moyenne)})`) : el('small', {}, ' (possible après 3 réalisations)'))),
      el('label', { class: 'case' }, casePrevenir, el('span', {}, 'Me prévenir pour en racheter')),
      el('div', { class: 'ligne-intervalle' }, champPrevenir, el('span', {}, 'semaine(s) avant')));

    const moisChoisis = new Set(moisFixes(t));
    zoneFixe.append(el('div', { class: 'pastilles choix-mois', role: 'group', 'aria-label': 'Mois' }, ...MOIS.map((m, i) => {
      const b = el('button', { type: 'button', class: 'pastille', 'aria-pressed': String(moisChoisis.has(i + 1)) }, MOIS_COURTS[i]);
      b.setAttribute('aria-label', m);
      b.addEventListener('click', () => {
        if (moisChoisis.has(i + 1)) moisChoisis.delete(i + 1); else moisChoisis.add(i + 1);
        b.setAttribute('aria-pressed', String(moisChoisis.has(i + 1)));
      });
      return b;
    })));

    const montrerType = () => { zoneTous.hidden = t.type_rappel !== 'tous'; zoneFixe.hidden = t.type_rappel !== 'fixe'; };
    const choixType = segments({
      etiquette: 'Type de rappel', obligatoire: true, valeur: t.type_rappel,
      options: [{ valeur: 'tous', libelle: 'Tous les…' }, { valeur: 'fixe', libelle: 'Date fixe dans l’année' }],
      onChange: (v) => { t.type_rappel = v; montrerType(); },
    });
    montrerType();

    async function enregistrer() {
      const nom = champNom.value.trim();
      const erreur = (texte) => { alerte.textContent = texte; alerte.hidden = false; };
      if (!nom) return erreur('Donne un nom à la tâche.');
      t.nom = nom;
      if (t.type_rappel === 'tous') {
        const n = Number(champIntervalle.value);
        if (!Number.isInteger(n) || n < 1 || n > 120) return erreur('Intervalle invalide (un nombre entier, au moins 1).');
        t.intervalle = n;
        if (casePrevenir.checked) {
          const p = Number(champPrevenir.value);
          if (!Number.isInteger(p) || p < 1 || p > 26) return erreur('Prévenir : entre 1 et 26 semaines avant.');
          t.prevenir_semaines = p;
        } else t.prevenir_semaines = null;
      } else {
        if (!moisChoisis.size) return erreur('Choisis au moins un mois.');
        t.mois_fixes = [...moisChoisis].sort((a, b) => a - b).join(',');
      }
      if (await ecrireTache(t)) { message(existante ? 'Tâche modifiée' : 'Tâche ajoutée'); afficher({ nom: 'fiche', id: t.id }); }
    }

    const actions = existante ? el('div', { class: 'rangee-boutons actions-tache' },
      el('button', {
        type: 'button', class: 'bouton discret', onClick: async () => {
          if (await ecrireTache({ ...existante, actif: existante.actif === 'non' ? 'oui' : 'non' })) {
            message(existante.actif === 'non' ? 'Tâche réactivée' : 'Tâche masquée');
            afficher({ nom: 'liste' });
          }
        },
      }, existante.actif === 'non' ? 'Réactiver' : 'Masquer'),
      el('button', {
        type: 'button', class: 'bouton discret danger', onClick: async () => {
          if (!confirm(`Supprimer « ${existante.nom} » et tout son historique ?`) || enSimulation()) return;
          for (const f of faites.filter((x) => x.tache_id === existante.id && x.id !== 'test-retard')) await TMDB.supprimerEnregistrement('tachesFaites', f.id);
          if (existante.photo) await supprimerPhotoTache(existante.id, existante.photo).catch(() => {});
          await TMDB.supprimerEnregistrement('taches', existante.id);
          surChangement();
          message('Tâche supprimée');
          afficher({ nom: 'liste' });
        },
      }, icone('corbeille'), 'Supprimer')) : null;

    return el('div', { class: 'vue-formulaire-tache' },
      existante ? retour(existante.nom, { nom: 'fiche', id: existante.id }) : retour(),
      el('h3', { class: 'intertitre-tache' }, existante ? 'Modifier la tâche' : 'Nouvelle tâche'),
      el('label', { class: 'sous-titre-champ' }, 'Nom'), champNom,
      el('p', { class: 'sous-titre-champ' }, 'Icône'), icones,
      el('p', { class: 'sous-titre-champ' }, 'Rappel'), choixType,
      zoneTous, zoneFixe,
      alerte,
      el('div', { class: 'rangee-boutons' },
        el('button', { type: 'button', class: 'bouton', onClick: enregistrer }, 'Enregistrer'),
        el('button', { type: 'button', class: 'bouton discret', onClick: () => afficher(existante ? { nom: 'fiche', id: existante.id } : { nom: 'liste' }) }, 'Annuler')),
      actions);
  }

  /* ---------- Statistiques To Do ---------- */

  function vueStats() {
    const lignes = statistiquesToDo(taches, faites, aujourdhui);
    return el('div', { class: 'vue-stats-taches' },
      retour(),
      el('h3', { class: 'intertitre-tache' }, 'Statistiques To Do'),
      lignes.length ? el('table', { class: 'tableau-stats-taches' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Tâche'), el('th', {}, `En ${aujourdhui.slice(0, 4)}`), el('th', {}, 'Total'), el('th', {}, 'Durée moy.'))),
        el('tbody', {}, ...lignes.map((l) => el('tr', { class: l.tache.actif === 'non' ? 'masquee' : '' },
          el('td', {}, el('button', { type: 'button', class: 'lien-tache', onClick: () => afficher({ nom: 'fiche', id: l.tache.id }) }, icone(l.tache.icone, 'petite'), l.tache.nom)),
          el('td', {}, String(l.annee)),
          el('td', {}, String(l.total)),
          el('td', {}, l.moyenne == null ? '—' : dureeTexte(l.moyenne))))))
        : el('p', { class: 'discret' }, 'Aucune tâche.'));
  }

  await afficher();
  return { rafraichir: () => afficher() };
}
