/**
 * Today's Mood — notifications taquines (version 6), deuxième fichier du projet Apps Script.
 *
 * À coller dans un fichier « Notifications » à côté de Code.gs (voir INSTALLATION.md).
 * Les notifications passent par un bot Telegram : son jeton (TELEGRAM_JETON) et la conversation
 * (TELEGRAM_CHAT) sont rangés dans les Propriétés du script, jamais dans le code. Un déclencheur toutes les 30 minutes lance
 * moteurNotifications(), qui lit le Sheet, Netatmo et Open-Meteo, applique les règles et les garde-fous,
 * envoie au plus quelques messages et les note dans l'onglet « Notifications ».
 *
 * Jamais de contenu de l'onglet Perso dans un message : il passe par les serveurs de Telegram et les messages
 * s'affichent sur l'écran verrouillé. (La règle Love is in the Air regarde seulement si My Love est vide.)
 */

/* =====================================================================
   Réglages par défaut et types
   ===================================================================== */

/** Types de notification, du plus prioritaire au moins prioritaire. */
const NOTIF_PRIORITE = ['love', 'serie', 'defi', 'eau', 'bise', 'becane', 'bois', 'balance', 'taches'];

const NOTIF_DEFAUTS = { calmeDebut: '21:30', calmeFin: '07:00', max: 4 };
const ADRESSE_APP_DEFAUT = 'https://nkuffer-svg.github.io/todays-mood/';

/* =====================================================================
   Fonctions à lancer à la main depuis l'éditeur
   ===================================================================== */

/**
 * À lancer UNE SEULE FOIS, après avoir rangé TELEGRAM_JETON dans les Propriétés du script et envoyé « /start »
 * à ton bot dans Telegram : retrouve la conversation, installe le déclencheur toutes les 30 minutes et envoie
 * un message de bienvenue. Sans danger si on la relance : l'ancien déclencheur est remplacé (jamais doublé).
 */
function installerNotifications() {
  conversationTelegram_(true);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'moteurNotifications') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('moteurNotifications').timeBased().everyMinutes(30).create();
  onglet_(classeur_(), 'Notifications');
  Logger.log('Notifications installées : le moteur tourne toutes les 30 minutes.');
  try {
    envoyerMessage_({ titre: 'Today’s Mood', texte: 'Le garage est branché. Les notifications taquines arrivent ici.', onglet: 'matin' });
    Logger.log('Message de bienvenue envoyé dans Telegram.');
  } catch (e) {
    Logger.log('Installation faite, mais le message de bienvenue n’est pas passé : ' + e.message);
  }
}

/** Envoie un exemple de chaque type (textes réels, conditions ignorées). Pour vérifier les phrases. */
function testerToutesLesNotifications() {
  NOTIF_PRIORITE.forEach(function (type) {
    const r = notifierTest_(type);
    Logger.log(type + ' → ' + r.texte);
    Utilities.sleep(1500);
  });
}

/** Lancé par le déclencheur toutes les 30 minutes. */
function moteurNotifications() {
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(20000)) return;
  try {
    executerMoteur_(new Date());
  } finally {
    verrou.releaseLock();
  }
}

/* =====================================================================
   Envoi par Telegram (bot personnel)
   ===================================================================== */

const jetonTelegram_ = function () {
  const j = String(PropertiesService.getScriptProperties().getProperty('TELEGRAM_JETON') || '').replace(/\s+/g, '');
  if (!j) throw erreur_('Les notifications ne sont pas installées : range le jeton de ton bot dans la propriété TELEGRAM_JETON, puis lance « installerNotifications ».', 'notif_config');
  return j;
};

function appelTelegram_(methode, charge) {
  const options = { method: 'post', contentType: 'application/json', payload: JSON.stringify(charge || {}), muteHttpExceptions: true };
  let rep;
  let json = {};
  for (let essai = 0; essai < 3; essai++) {
    rep = UrlFetchApp.fetch('https://api.telegram.org/bot' + jetonTelegram_() + '/' + methode, options);
    try { json = JSON.parse(rep.getContentText() || '{}'); } catch (e) { json = {}; }
    if (rep.getResponseCode() !== 429) break;
    Utilities.sleep(1000 * Math.min(10, (json.parameters && json.parameters.retry_after) || 3));
  }
  if (!json.ok) {
    const code = rep.getResponseCode();
    let msg = 'Telegram refuse (' + (json.description || 'erreur ' + code) + ').';
    if (code === 401 || code === 404) msg = 'Telegram ne reconnaît pas le jeton du bot : recopie-le depuis BotFather dans la propriété TELEGRAM_JETON.';
    if (code === 403) msg = 'Le bot ne peut pas t’écrire : ouvre-le dans Telegram et touche « Démarrer » (/start).';
    throw erreur_(msg, 'notif');
  }
  return json.result;
}

/**
 * La conversation avec toi (TELEGRAM_CHAT). À l'installation, elle est retrouvée dans les derniers messages
 * reçus par le bot : il faut lui avoir écrit « /start » juste avant.
 */
function conversationTelegram_(chercher) {
  const props = PropertiesService.getScriptProperties();
  let chat = props.getProperty('TELEGRAM_CHAT');
  if (!chat && chercher) {
    const maj = appelTelegram_('getUpdates', { limit: 50 }) || [];
    const privees = maj.map(function (u) { return u.message || u.edited_message; })
      .filter(function (m) { return m && m.chat && m.chat.type === 'private'; });
    if (!privees.length) throw erreur_('Je ne trouve pas ta conversation : dans Telegram, ouvre ton bot, touche « Démarrer » (ou écris /start), puis relance « installerNotifications ».', 'notif_config');
    chat = String(privees[privees.length - 1].chat.id);
    props.setProperty('TELEGRAM_CHAT', chat);
  }
  if (!chat) throw erreur_('Les notifications ne sont pas installées : lance « installerNotifications » dans l’éditeur Apps Script.', 'notif_config');
  return chat;
}

function adresseApp_(reglages) {
  const a = String((reglages && reglages.adresseApp) || ADRESSE_APP_DEFAUT);
  return /^https:\/\//.test(a) ? a.replace(/[?#].*$/, '') : ADRESSE_APP_DEFAUT;
}

const echapperHtml_ = function (t) { return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };

/** Envoie un message : titre en gras, texte, et un bouton qui ouvre Today's Mood sur le bon onglet. */
function envoyerMessage_(m, reglages) {
  const charge = {
    chat_id: conversationTelegram_(false),
    text: '<b>' + echapperHtml_(m.titre) + '</b>\n' + echapperHtml_(m.texte),
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (m.onglet) {
    charge.reply_markup = { inline_keyboard: [[{ text: 'Ouvrir Today’s Mood', url: adresseApp_(reglages) + '?onglet=' + encodeURIComponent(m.onglet) }]] };
  }
  appelTelegram_('sendMessage', charge);
}

/* =====================================================================
   Phrases (au moins 8 par type ; {variables} remplacées par les vrais chiffres)
   ===================================================================== */

const PHRASES = {
  eau: [
    '{bu} L à {heure} ? Même un cactus boit plus que toi.',
    'Le réservoir clignote. Plein d’eau, pilote !',
    '{bu} L au compteur à {heure}. Tu roules sur la réserve, là.',
    'Il manque {manque} L pour tenir le rythme. Le radiateur va bouillir.',
    'Hydratation : panne sèche en vue. {bu} L, sérieux ?',
    'Un verre, deux verres… ah non, toujours {bu} L. Va remplir ta gourde.',
    'Ton foie t’envoie un message : « de l’eau, pas des excuses ». {bu} L à {heure}.',
    'Objectif {objectif} L, et toi tu sirotes {bu} L. Même le chien boit plus.',
    'Pause carburant ! {manque} L de retard sur la feuille de route.',
    'À {heure}, {bu} L. Le Sahara a appelé, il veut sa sécheresse.',
  ],
  defi: [
    '{libelle} : {fait}/{cible}, J−{jours}. Le compteur s’endort, réveille-le.',
    '{fait}/{cible} et plus que {jours} jours. Le défi commence à rire de toi.',
    'Défi du mois : t’es en retard comme un bus de nuit. {fait}/{cible}.',
    '{libelle} — {fait}/{cible}. Mister Discipline cherche son pilote.',
    'J−{jours} et {fait}/{cible}. C’est le moment d’accélérer, pas de rétrograder.',
    'Ton défi fait la gueule : {fait}/{cible}. Il reste {jours} jours pour le dérider.',
    '{fait}/{cible}… Le tableau de bord affiche « retard ». Remonte la pente.',
    'Petit rappel du garage : {libelle}, {fait}/{cible}, J−{jours}. Allez, en piste.',
  ],
  defi_victoire: [
    'Défi bouclé ! {libelle} : {fait}/{cible}. Médaille en approche.',
    'Champion ! {libelle}, c’est dans la boîte.',
    'Mission accomplie : {fait}/{cible}. Le garage applaudit.',
    'Défi tenu ! Tu peux frimer ce soir.',
    '{libelle} : réussi. Mister Discipline, c’est toi.',
    'Drapeau à damier ! Le défi du mois est à toi.',
    'Bravo, pilote : {fait}/{cible}. Le prochain défi a déjà peur.',
    'Défi réussi. Garde ce rythme, la vitrine a encore de la place.',
  ],
  bise: [
    'Bise à {vent} km/h. Rossi, gants et bonnet.',
    'Le Lavaux se fait décoiffer ce matin : {vent} km/h de {dir}.',
    'Bise de {vent} km/h. Ferme bien le blouson, pilote.',
    'Ça souffle du {dir} à {vent} km/h. Écharpe obligatoire.',
    'La bise est de sortie ({vent} km/h). Le lac fait des moutons, toi tu fais pas le malin.',
    '{vent} km/h de bise. Même les vignes se cramponnent.',
    'Alerte décoiffage : bise à {vent} km/h. Laisse tomber le brushing.',
    'Bise du {dir}, {vent} km/h. Le poêle te remerciera ce soir.',
  ],
  becane: [
    'Grand beau, {tmax}°. Fangio, laisse la voiture au garage.',
    '{tmax}° et {soleil} h de soleil annoncés. La bécane piaffe.',
    'Journée de rêve : {tmax}°, pas une goutte. Rossi, en selle !',
    'Si tu prends la voiture aujourd’hui ({tmax}° et grand soleil), la moto ne te le pardonnera pas.',
    '{soleil} h de soleil au programme. Le casque t’attend près de la porte.',
    'Météo parfaite pour la bécane : {tmax}°. Pas d’excuse, pilote.',
    'Les cols t’appellent : {tmax}° et du soleil à revendre.',
    'Aujourd’hui c’est Rossi, pas Fangio. {tmax}° et ciel bleu.',
  ],
  bois: [
    'Plus que {feux} feux en stock. Le poêle commence à s’inquiéter.',
    'Réserve de bois : ≈ {feux} feux. Il est temps d’appeler le bûcheron.',
    '{feux} feux restants. La cheminée regarde le tas de bois d’un air triste.',
    'Alerte stères : ≈ {feux} feux. Commande avant de grelotter.',
    'Le tas de bois fond comme neige au soleil : {feux} feux.',
    '≈ {feux} feux en réserve. L’hiver, lui, n’a pas prévu de s’arrêter.',
    'Bûches en voie de disparition : {feux} feux. Agis, pilote.',
    'Encore {feux} feux et c’est pull-over à la maison. Réapprovisionne !',
  ],
  /* LA BALANCE (version 9) : JAMAIS de chiffre (serveurs de Telegram, écran verrouillé). */
  balance: [
    'Rendez-vous avec la vérité. Monte sur la balance, lâche.',
    'La balance t’attend. Elle a affûté ses commentaires.',
    'Dimanche matin, contrôle technique. La balance a sorti sa blouse.',
    'Moon est monté sur la balance cette semaine. À ton tour, pilote.',
    'La balance s’ennuie sur le carrelage. Va lui faire la conversation.',
    'Pesée hebdomadaire : le verdict ne va pas se donner tout seul.',
    'Tu peux fuir la balance, mais pas éternellement. Allez, hop.',
    'Passage au stand obligatoire : pesée du dimanche, pieds nus.',
    'La balance a préparé une petite phrase pour toi. Va l’écouter.',
    'Ta balance a envoyé un message : « Je t’attends. » Ambiance.',
  ],
  love: [
    'Love is in the Air… et toujours pas un mot ?',
    'Le cœur a un message à dicter.',
    'Petit rappel de Cupidon : la page du jour est encore blanche.',
    'Love is in the Air. L’Enregistreur attend sa dictée.',
    'Il manque quelques mots doux aujourd’hui.',
    'Ton cœur a quelque chose à dire. Trois minutes, pas plus.',
    'Love is in the Air… mais pas encore dans l’app.',
    'Une pensée tendre à noter ? Le carnet t’attend.',
  ],
  serie_guitare: [
    '{n} jours d’affilée et tu lâches ce soir ? Ta gratte chiale dans son étui, feignasse.',
    'Tes doigts redeviennent aussi mous que ta volonté. Bouge-toi le cul et gratte.',
    'Jimi Hendrix se retourne dans sa tombe. 10 minutes, c’est pas la mort.',
    '{n} jours de série et tu vas tout foutre en l’air pour une série Netflix ? Sérieux ?',
    'Ta guitare a appelé, elle demande le divorce. Va la gratter, bordel.',
    'Les cordes rouillent, les cals ramollissent. {n} jours à la poubelle si tu bouges pas ton cul.',
    'Même un débutant de 12 ans t’enterre ce soir. Prends ta gratte, flemmard.',
    'Série de {n} jours en danger. Arrête de glander et fais saigner ces cordes.',
    'Keith Richards jouerait encore à ton âge. Toi, t’as même pas sorti le médiator. Allez, merde !',
    '{n} jours de série, et ce soir tu fais quoi ? Rien ? Grosse feignasse. Gratte !',
  ],
  serie_eau: [
    '{n} jours d’affilée à l’objectif d’eau. Ce soir, tu fais pas la crêpe : bois !',
    'Série eau : {n} jours. Il te manque juste quelques verres pour la garder.',
    'Ta série hydratée de {n} jours tremble. Remplis le verre, pilote.',
    'Après {n} jours parfaits, tu vas pas craquer pour un verre d’eau ?',
    '{n} jours de série. Le réservoir veut finir la journée au plein.',
    'Encore un effort : la série eau ({n} jours) attend son dernier plein.',
    'Ta gourde se sent délaissée ce soir. {n} jours de série en jeu.',
    'Hydraté depuis {n} jours. Ne laisse pas tomber à la dernière ligne droite.',
  ],
  serie_marche: [
    '{n} jours de marche d’affilée. Ce soir, un petit tour du quartier et c’est gagné.',
    'Série marche ({n} jours) en danger. Enfile tes chaussures, le chien sera ravi.',
    'Tes semelles réclament leur dose. {n} jours de série, ne lâche pas.',
    'Même 1 km suffit pour sauver {n} jours de série. Hop, dehors !',
    'La série de {n} jours veut sa promenade du soir.',
    'Pas encore marché aujourd’hui ? {n} jours de série te regardent.',
    'Un tour dans les vignes avant de dormir ? Série de {n} jours en jeu.',
    'Tes jambes ont pris racine. {n} jours de série, bouge !',
  ],
  serie_journal: [
    'Journal rempli {n} jours d’affilée. Ce soir, deux crans de jauge et c’est bouclé.',
    'Ton journal attend son humeur du soir. Série de {n} jours en jeu.',
    '{n} jours de journal fidèle. Ne laisse pas la page du jour à moitié vide.',
    'Petit tour dans l’app ? La série journal ({n} jours) veut sa suite.',
    'Humeur du matin, humeur du soir : il manque un bout. {n} jours de série.',
    'Le carnet de bord t’attend. {n} jours sans faute, continue.',
    'Deux minutes pour l’humeur, et la série de {n} jours tient bon.',
    'Ton journal fait la moue : série de {n} jours, page du jour pas finie.',
  ],
};

/* To Do (version 9 C) : une tâche (phrases propres aux tâches de départ, sinon générales), plusieurs, prévision d'achat. */
const PHRASES_TACHES = {
  taches_jour: [
    '« {nom} » : c’est aujourd’hui. Le garage compte sur toi.',
    '« {nom} » arrive à échéance. Pas de panique, juste un coup de clé.',
    'Rendez-vous du jour : « {nom} ». Le mécano, c’est toi.',
    'L’agenda de la maison a parlé : « {nom} », aujourd’hui.',
    '« {nom} » : la pendule a sonné. Une petite intervention et on n’en parle plus.',
    'Ordre de mission du jour : « {nom} ». Exécution, pilote.',
    'Aujourd’hui au programme : « {nom} ». Le reste peut attendre.',
    '« {nom} » t’attend. Promis, ça prend moins de temps que d’y penser.',
  ],
  taches_retard: [
    '« {nom} » : en retard de {retard}. La maison commence à chuchoter dans ton dos.',
    '« {nom} » attend depuis {retard}. Elle a fini par s’asseoir.',
    '{retard} de retard pour « {nom} ». Même Moon a remarqué.',
    '« {nom} » : {retard} de retard. Les pièces détachées commencent à se syndiquer.',
    'Petit rappel du chef d’atelier : « {nom} », {retard} de retard. Hop hop.',
    '« {nom} » : {retard} que ça traîne. On appelle ça de la patine ?',
    'Le tableau de bord clignote rouge : « {nom} », {retard} de retard.',
    '« {nom} » a {retard} de retard. Elle ne va pas se faire toute seule, hein.',
  ],
  taches_plusieurs: [
    '{n} tâches t’attendent : {liste}. Le garage a besoin de son mécano.',
    'Le tableau To Do clignote : {liste}. Café, gants, et c’est parti.',
    '{n} rappels de la maison : {liste}. Une à la fois, champion.',
    'Embouteillage au stand : {liste}. Il est temps de sortir les outils.',
    'Liste du jour : {liste}. Tu as le droit de commencer par la plus facile.',
    '{n} tâches en file d’attente ({liste}). La maison tient les comptes.',
    'Revue technique : {liste}. Rien de grave, mais rien de fait non plus.',
    'Le chef d’atelier a une liste : {liste}. Devine qui s’y colle.',
  ],
  taches_achat: [
    '« {nom} » : {age} depuis la dernière fois, ça tient en moyenne {duree}. Pense à en racheter.',
    '« {nom} » : {age} au compteur, la moyenne est à {duree}. Le stock suit ?',
    'Prévision d’achat : « {nom} » arrive au bout ({age} sur {duree} en moyenne).',
    '« {nom} » : bientôt la fin ({age}, moyenne {duree}). Un détour par le magasin ?',
    'Le garage anticipe : « {nom} », {age} déjà, environ {duree} d’habitude. Une de réserve ?',
    '« {nom} » fatigue : {age} sur {duree} en moyenne. Prévois la relève.',
    'Petit conseil de mécano : « {nom} », {age} au compteur. Il en faudra bientôt.',
    '« {nom} » : {age}. À {duree} en moyenne, mieux vaut en avoir d’avance.',
  ],
  achat_depart_gaz: [
    'Ta bouteille de gaz a {age}. En moyenne, elle en tient {duree}. Une de réserve à la cave ?',
    'Bouteille de gaz : {age} au compteur, {duree} en moyenne. Le prochain barbecue te remerciera.',
    'Le gaz a {age}. Tu connais la suite : plus de flamme au pire moment. Une de réserve ?',
    'Bouteille de gaz : {age} sur {duree} en moyenne. Avant la panne sèche, la cave.',
  ],
  achat_depart_sel: [
    'Les pastilles de sel ont {age}. En moyenne, elles tiennent {duree}. Il reste un sac à la cave ?',
    'Pastilles de sel : {age}, moyenne {duree}. Le calcaire affûte déjà ses griffes.',
    'Bientôt plus de sel ({age} sur {duree}). Un sac de réserve, pilote ?',
    'Le sel tient environ {duree}, et il a {age}. Le magasin, c’est par là.',
  ],
  tache_depart_douche: [
    'Le filtre de douche a fondé une colonie. Intervention requise.',
    'Le filtre de douche réclame un détartrage. Il commence à parler calcaire.',
    'Le filtre de douche : la douche coule, mais elle soupire. À toi de jouer.',
    'Alerte au filtre de douche : la civilisation du calcaire prospère.',
  ],
  tache_depart_evier: [
    'Le filtre de l’évier de la salle de bain fait de la rétention. Démontage, nettoyage, fierté.',
    'L’évier de la salle de bain : son filtre a des choses à te montrer. Pas jolies.',
    'Le filtre de l’évier a gardé quelques souvenirs. Il est temps de les jeter.',
    'Petit rendez-vous intime avec le filtre de l’évier. Gants conseillés.',
  ],
  tache_depart_sel: [
    'Les pastilles de sel, c’est maintenant. L’adoucisseur a soif.',
    'L’adoucisseur réclame son sel. Sinon le calcaire prend le pouvoir.',
    'Sel dans l’adoucisseur : deux minutes, et la tuyauterie te dit merci.',
    'Pastilles de sel au rapport. L’adoucisseur fait la tête.',
  ],
  tache_depart_gaz: [
    'La bouteille de gaz est à changer. Clé à molette, et que la flamme soit.',
    'Bouteille de gaz : relève de la garde. La vide à la cave, la pleine en piste.',
    'Changement de bouteille de gaz au programme. Le barbecue attend son carburant.',
    'Le gaz, c’est l’heure de la relève. Pas d’étincelle, juste du savoir-faire.',
  ],
  tache_depart_vermifuge: [
    'Le vermifuge de Moon, c’est maintenant. Prépare la friandise de camouflage.',
    'Moon : rendez-vous vermifuge. Il va faire semblant de ne pas comprendre.',
    'Vermifuge pour Moon. Il te fera les yeux doux, ne cède pas.',
    'Opération vermifuge : cible Moon, arme fromage. Bonne chance.',
  ],
  tache_depart_pneus: [
    'Les pneus de la voiture, c’est la saison. Le garage t’attend (le vrai).',
    'Changement de pneus au programme. Fangio approuve.',
    'Pneus de la voiture : c’est le mois. Prends rendez-vous avant tout le monde.',
    'La saison des pneus est ouverte. Fangio a déjà sorti la clé en croix.',
  ],
  tache_depart_moto: [
    'Révision de la moto : c’est le mois. Rossi ne roule pas sur une machine fatiguée.',
    'La bécane réclame sa révision. Avant la saison, pas pendant.',
    'Révision de la moto au programme. Huile neuve, sourire neuf.',
    'La moto veut voir son mécano. Prends rendez-vous, pilote.',
  ],
};
Object.keys(PHRASES_TACHES).forEach(function (k) { PHRASES[k] = PHRASES_TACHES[k]; });

const TITRES = {
  eau: 'Quoi dans le goulot ?', defi: 'Défi du mois', defi_victoire: 'Défi réussi !', bise: 'Bise du matin',
  becane: 'Fangio ou Rossi ?', bois: 'Burn on the fire', love: 'Love is in the Air', balance: 'La balance',
  taches_jour: 'To Do', taches_retard: 'To Do', taches_plusieurs: 'To Do', taches_achat: 'À racheter', achat_depart_gaz: 'À racheter', achat_depart_sel: 'À racheter',
  serie_guitare: 'Tu grattes ou quoi ?', serie_eau: 'Série en danger', serie_marche: 'Série en danger', serie_journal: 'Série en danger',
};
const TAGS = {
  eau: ['droplet'], defi: ['checkered_flag'], defi_victoire: ['trophy'], bise: ['wind_face'], becane: ['motorcycle'],
  bois: ['wood'], love: ['sparkles'], balance: ['scales'], taches: ['clipboard'], serie_guitare: ['guitar'], serie_eau: ['droplet'], serie_marche: ['athletic_shoe'], serie_journal: ['notebook'],
};

['douche', 'evier', 'sel', 'gaz', 'vermifuge', 'pneus', 'moto'].forEach(function (k) { TITRES['tache_depart_' + k] = 'To Do'; });

/** Tire une phrase au hasard, sans répéter les 3 dernières de ce type, et remplace les {variables}. */
function phrase_(famille, vars, memoriser) {
  const liste = PHRASES[famille];
  const props = PropertiesService.getScriptProperties();
  let dernieres = {};
  try { dernieres = JSON.parse(props.getProperty('NOTIF_DERNIERES') || '{}'); } catch (e) { dernieres = {}; }
  const evitees = dernieres[famille] || [];
  let possibles = liste.map(function (p, i) { return i; }).filter(function (i) { return evitees.indexOf(i) < 0; });
  if (!possibles.length) possibles = liste.map(function (p, i) { return i; });
  const i = possibles[Math.floor(Math.random() * possibles.length)];
  if (memoriser) {
    dernieres[famille] = evitees.concat([i]).slice(-3);
    props.setProperty('NOTIF_DERNIERES', JSON.stringify(dernieres));
  }
  return liste[i].replace(/\{(\w+)\}/g, function (_, k) { return vars[k] === undefined || vars[k] === null ? '?' : String(vars[k]); });
}

/* =====================================================================
   Contexte : données du Sheet, journal, heure
   ===================================================================== */

const p2_ = function (n) { return (n < 10 ? '0' : '') + n; };
const decalerJour_ = function (date, n) {
  const d = Utilities.parseDate(date + ' 12:00', FUSEAU, 'yyyy-MM-dd HH:mm');
  return Utilities.formatDate(new Date(d.getTime() + n * 86400000), FUSEAU, 'yyyy-MM-dd');
};
const minutesDeTexte_ = function (hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const premierDefini_ = function (a, b) { return a === null || a === undefined ? b : a; };
const nb_ = function (v) { return v === null || v === undefined || v === '' || !isFinite(Number(v)) ? 0 : Number(v); };
const unDecimal_ = function (v) { return (Math.round(v * 10) / 10).toFixed(1).replace('.', ','); };

function contexteNotif_(maintenant) {
  const ss = classeur_();
  const reglages = lireReglages_(ss);
  const heure = Number(Utilities.formatDate(maintenant, FUSEAU, 'H'));
  const minute = Number(Utilities.formatDate(maintenant, FUSEAU, 'm'));
  const aujourdhuiCalendrier = Utilities.formatDate(maintenant, FUSEAU, 'yyyy-MM-dd');
  const bascule = isFinite(Number(reglages.bascule)) ? Number(reglages.bascule) : 4;
  const jour = heure < bascule ? decalerJour_(aujourdhuiCalendrier, -1) : aujourdhuiCalendrier;
  const fiches = lireFiches_(ss);
  const parDate = {};
  fiches.forEach(function (f) { parDate[f.date] = f; });
  let types = {};
  try { types = typeof reglages.notifTypes === 'string' ? JSON.parse(reglages.notifTypes) : (reglages.notifTypes || {}); } catch (e) { types = {}; }
  return {
    ss: ss, reglages: reglages, maintenant: maintenant, jour: jour, minutes: heure * 60 + minute,
    heureTexte: heure + ' h' + (minute ? ' ' + p2_(minute) : ''),
    fiches: fiches, parDate: parDate, fiche: parDate[jour] || {},
    marches: lireMarches_(ss), journal: lireJournal_(ss),
    actif: function (type) { return types[type] !== false; },
    max: Number(reglages.notifMax) > 0 ? Number(reglages.notifMax) : NOTIF_DEFAUTS.max,
    calmeDebut: premierDefini_(minutesDeTexte_(reglages.notifCalmeDebut), minutesDeTexte_(NOTIF_DEFAUTS.calmeDebut)),
    calmeFin: premierDefini_(minutesDeTexte_(reglages.notifCalmeFin), minutesDeTexte_(NOTIF_DEFAUTS.calmeFin)),
    objectifEau: Number(reglages.objectifEau) > 0 ? Number(reglages.objectifEau) : 2000,
  };
}

/** Heures calmes (par défaut de 21 h 30 à 7 h), y compris à cheval sur minuit. */
function heuresCalmes_(c) {
  const m = c.minutes;
  return c.calmeDebut > c.calmeFin ? (m >= c.calmeDebut || m < c.calmeFin) : (m >= c.calmeDebut && m < c.calmeFin);
}

/** Journal des envois (onglet « Notifications ») : les 300 dernières lignes. */
function lireJournal_(ss) {
  const feuille = onglet_(ss, 'Notifications');
  const tz = ss.getSpreadsheetTimeZone();
  const derniere = feuille.getLastRow();
  if (derniere < 2) return [];
  const debut = Math.max(2, derniere - 299);
  return feuille.getRange(debut, 1, derniere - debut + 1, 4).getValues().map(function (l) {
    return { date: cleTexte_(l[0], tz), heure: String(l[1]), type: String(l[2]), texte: String(l[3]) };
  });
}

function journaliser_(c, type, texte) {
  const feuille = onglet_(c.ss, 'Notifications');
  feuille.appendRow(["'" + c.jour, "'" + Utilities.formatDate(c.maintenant, FUSEAU, 'HH:mm'), "'" + type, "'" + texte]);
  c.journal.push({ date: c.jour, heure: '', type: type, texte: texte });
}

const dejaEnvoye_ = function (c, type, date) {
  return c.journal.some(function (j) { return j.type === type && (!date || j.date === date); });
};
const envoyesAujourdhui_ = function (c) {
  return c.journal.filter(function (j) { return j.date === c.jour && j.type.indexOf('test') !== 0; });
};
/** Créneau prévu : à partir de `debut` (« HH:MM ») et pendant `duree` minutes. */
const dansCreneau_ = function (c, debut, duree) {
  const d = minutesDeTexte_(debut);
  return c.minutes >= d && c.minutes < d + (duree || 120);
};

/* =====================================================================
   Calculs partagés (séries, défi, bois, vent, prévisions)
   ===================================================================== */

/** Séries en cours (jusqu'à la veille si le jour même n'est pas encore validé). */
function seriesNotif_(c) {
  const joursMarche = {};
  c.marches.forEach(function (m) { joursMarche[m.date] = true; });
  const tests = {
    guitare: function (d) { return nb_((c.parDate[d] || {}).guitare) > 0; },
    eau: function (d) { return nb_((c.parDate[d] || {}).eau_ml) >= c.objectifEau; },
    marche: function (d) { return !!joursMarche[d]; },
    journal: function (d) { const f = c.parDate[d] || {}; return f.humeur_matin != null && f.humeur_soir != null; },
  };
  const res = {};
  Object.keys(tests).forEach(function (cle) {
    const valide = tests[cle](c.jour);
    let d = decalerJour_(c.jour, -1);
    let n = 0;
    while (tests[cle](d) && n < 5000) { n++; d = decalerJour_(d, -1); }
    res[cle] = { valide: valide, n: n };
  });
  return res;
}

/** État du défi d'un mois (même logique que js/defis.js). */
function etatDefi_(c, defi, jusqua) {
  const a = Number(defi.mois.slice(0, 4));
  const m = Number(defi.mois.slice(5, 7));
  const nbJours = new Date(a, m, 0).getDate();
  const debut = defi.mois + '-01';
  const fin = defi.mois + '-' + p2_(nbJours);
  const termine = jusqua > fin;
  const borne = termine ? fin : jusqua;
  const tentations = lireLignes_(c.ss, 'tentations');
  const marchesDuJour = function (d) { return c.marches.filter(function (x) { return x.date === d; }); };
  const tentDuJour = function (d) { return tentations.filter(function (x) { return x.date === d; }); };
  const V = {
    guitare: function (f) { return nb_(f.guitare); }, chien_balades: function (f) { return nb_(f.chien_balades); },
    chien_education: function (f) { return nb_(f.chien_education); }, marches: function (f, d) { return marchesDuJour(d).length; },
    km: function (f, d) { return marchesDuJour(d).reduce(function (s, x) { return s + nb_(x.km); }, 0); },
    natation: function (f) { return nb_(f.natation_m) > 0 ? 1 : 0; }, moto: function (f) { return f.deplacement === 'moto' ? 1 : 0; },
    feux_poele: function (f) { return nb_(f.feux_poele); }, barbecues: function (f) { return nb_(f.barbecues); },
    mister_me: function (f, d) { return tentDuJour(d).filter(function (t) { return t.gagnant === 'me'; }).length; },
    revolut: function (f, d) { return tentDuJour(d).reduce(function (s, t) { return s + (t.gagnant === 'me' ? nb_(t.montant_chf) : 0); }, 0); },
    eau: function (f) { return nb_(f.eau_ml) >= c.objectifEau ? 1 : 0; }, marche: function (f, d) { return marchesDuJour(d).length ? 1 : 0; },
    balade: function (f) { return nb_(f.chien_balades) > 0 ? 1 : 0; }, journal: function (f) { return f.humeur_matin != null && f.humeur_soir != null ? 1 : 0; },
    mot: function (f) { return f.mot_du_jour ? 1 : 0; }, alcool: function (f) { return nb_(f.biere) + nb_(f.vin); },
    biere: function (f) { return nb_(f.biere); }, vin: function (f) { return nb_(f.vin); }, cafe: function (f) { return nb_(f.cafe); },
    plaisir: function (f, d) { return tentDuJour(d).filter(function (t) { return t.gagnant === 'plaisir'; }).length; },
    voiture: function (f) { return f.deplacement === 'voiture' ? 1 : 0; },
  };
  const val = V[defi.compteur];
  const jours = [];
  for (let d = debut; d <= borne; d = decalerJour_(d, 1)) jours.push(d);
  const valeur = function (d) { return val ? val(c.parDate[d] || {}, d) : 0; };
  const restants = termine ? 0 : Math.round((Utilities.parseDate(fin, FUSEAU, 'yyyy-MM-dd') - Utilities.parseDate(jusqua, FUSEAU, 'yyyy-MM-dd')) / 86400000) + 1;
  const ecoules = jours.length;
  if (defi.type === 'fois') {
    const cible = nb_(defi.cible) || 1;
    const fait = Math.round(jours.reduce(function (s, d) { return s + valeur(d); }, 0) * 10) / 10;
    return { fait: fait, total: cible, progression: Math.min(1, fait / cible), attendu: ecoules / nbJours, reussi: fait >= cible, rate: termine && fait < cible, restants: restants, termine: termine };
  }
  if (defi.type === 'chaque_jour') {
    const fait = jours.filter(function (d) { return valeur(d) > 0; }).length;
    const rate = jours.some(function (d) { return (termine || d < jusqua) && valeur(d) <= 0; });
    return { fait: fait, total: nbJours, progression: fait / nbJours, attendu: ecoules / nbJours, reussi: termine && !rate, rate: rate, restants: restants, termine: termine };
  }
  const semaine = [];
  for (let d = debut; d <= fin; d = decalerJour_(d, 1)) {
    const j = Utilities.parseDate(d + ' 12:00', FUSEAU, 'yyyy-MM-dd HH:mm').getDay();
    if (j >= 1 && j <= 5) semaine.push(d);
  }
  const passes = semaine.filter(function (d) { return d <= borne; });
  const fait = passes.filter(function (d) { return valeur(d) <= 0; }).length;
  const rate = passes.some(function (d) { return valeur(d) > 0; });
  return { fait: fait, total: semaine.length, progression: fait / semaine.length, attendu: passes.length / semaine.length, reussi: termine && !rate, rate: rate, restants: restants, termine: termine };
}

/** Réserve de bois (même logique que js/poele.js) : { reste, cle } ou null sans livraison. */
function reserveBois_(c) {
  let vides = [];
  try { vides = JSON.parse(String(c.reglages.boisVides || '[]')); } catch (e) { vides = []; }
  vides = vides.filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); }).sort();
  const depuis = vides.length ? vides[vides.length - 1] : null;
  const livraisons = lireLignes_(c.ss, 'bois').filter(function (l) { return !depuis || l.date >= depuis; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  if (!livraisons.length) return null;
  const steres = livraisons.reduce(function (s, l) { return s + nb_(l.steres); }, 0);
  let feux = c.fiches.filter(function (f) { return (!depuis || f.date > depuis) && f.date <= c.jour; }).reduce(function (s, f) { return s + nb_(f.feux_poele); }, 0);
  let reports = [];
  try { reports = JSON.parse(String(c.reglages.reportsSaisons || '[]')); } catch (e) { reports = []; }
  const hiverDebut = String(c.reglages.hiverDebut || '10-01');
  const hiverFin = String(c.reglages.hiverFin || '04-30');
  reports.filter(function (r) { return r.type === 'hiver'; }).forEach(function (r) {
    const an = String(r.saison).split('-');
    const deb = an[0] + '-' + hiverDebut;
    const fin = (an[1] || an[0]) + '-' + hiverFin;
    if ((!depuis || depuis <= deb) && fin >= livraisons[0].date) feux += nb_(r.nombre);
  });
  const fps = Number(c.reglages.feuxParStere) > 0 ? Number(c.reglages.feuxParStere) : 20;
  return { reste: Math.max(0, Math.round(steres * fps - feux)), cle: 'bois ' + (depuis || 'debut') + ' ' + livraisons[livraisons.length - 1].date };
}

const POINTS_ = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const pointCardinal_ = function (deg) { return deg == null ? '' : POINTS_[Math.round((((Number(deg) % 360) + 360) % 360) / 45) % 8]; };

/** Position pour Open-Meteo : le lieu fixe des Réglages, sinon Lavaux. */
function positionNotif_(c) {
  const lat = Number(c.reglages.lieuLat);
  const lon = Number(c.reglages.lieuLon);
  return isFinite(lat) && isFinite(lon) && c.reglages.lieuLat !== '' && c.reglages.lieuLat != null ? { lat: lat, lon: lon } : { lat: 46.49, lon: 6.73 };
}

function openMeteo_(c, params) {
  const pos = positionNotif_(c);
  const q = 'latitude=' + pos.lat + '&longitude=' + pos.lon + '&timezone=Europe%2FZurich&' + params;
  const rep = UrlFetchApp.fetch('https://api.open-meteo.com/v1/forecast?' + q, { muteHttpExceptions: true });
  if (rep.getResponseCode() !== 200) throw erreur_('Open-Meteo ne répond pas.', 'meteo');
  return JSON.parse(rep.getContentText());
}

/** Vent actuel : l'anémomètre Netatmo en priorité, Open-Meteo en secours. */
function ventActuel_(c) {
  if (c._vent) return c._vent;
  try {
    const body = appelNetatmo_('getstationsdata', { get_favorites: 'false' });
    const st = body.devices[0];
    const anemo = (st.modules || []).filter(function (m) { return m.type === 'NAModule2'; })[0];
    if (anemo && anemo.dashboard_data && anemo.dashboard_data.WindStrength != null) {
      c._vent = { vent: Number(anemo.dashboard_data.WindStrength), dir: Number(anemo.dashboard_data.WindAngle), source: 'netatmo' };
      return c._vent;
    }
  } catch (e) { /* Netatmo indisponible ou pas configuré : Open-Meteo */ }
  const j = openMeteo_(c, 'current=wind_speed_10m,wind_direction_10m');
  c._vent = { vent: Math.round(j.current.wind_speed_10m), dir: Math.round(j.current.wind_direction_10m), source: 'open-meteo' };
  return c._vent;
}

function estBiseNotif_(c, v) {
  const s = function (cle, d) { return isFinite(Number(c.reglages[cle])) && c.reglages[cle] !== '' && c.reglages[cle] != null ? Number(c.reglages[cle]) : d; };
  return v && v.vent >= s('biseVitesse', 15) && v.dir >= s('biseDirMin', 20) && v.dir <= s('biseDirMax', 100);
}

/* ---------- To Do (version 9 C) : même calcul que js/taches.js ---------- */

const MOIS_NOTIF_ = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const utcJour_ = function (s) { const p = String(s).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); };
const texteUtc_ = function (ms) { const d = new Date(ms); return d.getUTCFullYear() + '-' + p2_(d.getUTCMonth() + 1) + '-' + p2_(d.getUTCDate()); };
const decalerUtc_ = function (s, n) { return texteUtc_(utcJour_(s) + n * 86400000); };
const ecartJours_ = function (a, b) { return Math.round((utcJour_(b) - utcJour_(a)) / 86400000); };

/** 12 → « 12 jours », 35 → « 5 semaines », 137 → « 4,5 mois ». */
function dureeTexteNotif_(jours) {
  const j = Math.max(0, Math.round(jours));
  if (j < 14) return j + ' jour' + (j > 1 ? 's' : '');
  if (j < 60) { const s = Math.round(j / 7); return s + ' semaine' + (s > 1 ? 's' : ''); }
  const m = Math.round((j / 30.44) * 2) / 2;
  return String(m).replace('.', ',') + ' mois';
}

function tachesNotif_(c) {
  if (!c.taches) {
    c.taches = lireLignes_(c.ss, 'taches').filter(function (t) { return t.actif !== 'non'; });
    c.tachesFaites = lireLignes_(c.ss, 'tachesFaites').filter(function (f) { return f.date && f.tache_id; });
  }
  return { taches: c.taches, faites: c.tachesFaites };
}

/** État d'une tâche un jour donné : { voyant, echeance, debut, jours, jamais, stats }. */
function etatTacheNotif_(t, faites, aujourdhui) {
  const l = faites.filter(function (f) { return f.tache_id === t.id; }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  const faits = l.filter(function (f) { return f.type !== 'report'; });
  const reports = l.filter(function (f) { return f.type === 'report'; });
  const intervalles = [];
  for (let i = 1; i < faits.length; i++) intervalles.push(ecartJours_(faits[i - 1].date, faits[i].date));
  const moyenne = intervalles.length ? intervalles.reduce(function (a, b) { return a + b; }, 0) / intervalles.length : null;
  const derniere = faits.length ? faits[faits.length - 1].date : null;
  const stats = { nombre: faits.length, derniere: derniere, moyenne: moyenne };
  const fixe = t.type_rappel === 'fixe';
  const reelle = !fixe && t.duree_reelle === 'oui' && faits.length >= 3 && moyenne != null;
  const ajouter = function (date, sansReelle) {
    if (reelle && !sansReelle) return decalerUtc_(date, Math.round(moyenne));
    const n = Number(t.intervalle) > 0 ? Number(t.intervalle) : 1;
    if (t.unite === 'semaines') return decalerUtc_(date, 7 * n);
    const p = date.split('-').map(Number);
    const cible = new Date(Date.UTC(p[0], p[1] - 1 + n, 1));
    const dernierJour = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
    return texteUtc_(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth(), Math.min(p[2], dernierJour)));
  };
  let echeance = null;
  let debut = null;
  if (fixe) {
    const mois = String(t.mois_fixes || '').split(',').map(Number).filter(function (m) { return m >= 1 && m <= 12; }).sort(function (a, b) { return a - b; });
    const an = Number(aujourdhui.slice(0, 4));
    const fenetres = [];
    for (let a = an - 1; a <= an + 2; a++) {
      mois.forEach(function (m) {
        fenetres.push({ debut: a + '-' + p2_(m) + '-01', fin: texteUtc_(Date.UTC(a, m, 0)) });
      });
    }
    const f = fenetres.filter(function (w) { return derniere ? decalerUtc_(w.debut, -31) > derniere : w.fin >= aujourdhui; })[0];
    if (f) { echeance = f.fin; debut = f.debut; }
  } else if (derniere) {
    echeance = ajouter(derniere);
    debut = echeance;
  }
  let reporte = false;
  reports.forEach(function (r) {
    if (derniere && r.date <= derniere) return;
    echeance = decalerUtc_(echeance && echeance > r.date ? echeance : r.date, 7);
    if (!debut || debut > echeance) debut = echeance;
    reporte = true;
  });
  if ((!derniere && !fixe && !reporte) || !echeance) return { voyant: 'orange', jamais: true, stats: stats };
  const jours = ecartJours_(aujourdhui, echeance);
  let voyant = 'vert';
  if (jours < 0) voyant = 'rouge';
  else if (fixe && !reporte && aujourdhui >= debut) voyant = 'orange';
  else if (ecartJours_(aujourdhui, fixe && !reporte ? debut : echeance) <= 7) voyant = 'orange';
  return {
    voyant: voyant, echeance: echeance, debut: fixe && !reporte ? debut : echeance, jours: jours, jamais: false, stats: stats,
    dureeRythme: !fixe && derniere ? (moyenne != null ? moyenne : ecartJours_(derniere, ajouter(derniere, true))) : null,
  };
}

/* =====================================================================
   Les règles : chacune renvoie { ok, cle, famille, vars, onglet } (ok = conditions remplies)
   ===================================================================== */

const REGLES = {
  /* EAU : à 11 h, 15 h et 18 h, si l'eau bue est sous 70 % du rythme attendu (objectif réparti de 7 h à 21 h). */
  eau: function (c) {
    const creneau = ['11:00', '15:00', '18:00'].filter(function (h) { return dansCreneau_(c, h, 120); })[0] || '15:00';
    const bu = nb_(c.fiche.eau_ml);
    const fraction = Math.max(0, Math.min(1, (c.minutes - 7 * 60) / (14 * 60)));
    const attendu = c.objectifEau * fraction;
    const cle = 'eau ' + creneau.slice(0, 2) + ' h';
    return {
      ok: dansCreneau_(c, creneau, 120) && !dejaEnvoye_(c, cle, c.jour) && bu < 0.7 * attendu,
      cle: cle, famille: 'eau', onglet: 'journee',
      vars: { bu: unDecimal_(bu / 1000), heure: c.heureTexte, objectif: unDecimal_(c.objectifEau / 1000), manque: unDecimal_(Math.max(0, attendu - bu) / 1000) },
    };
  },

  /* DÉFI : vers 17 h, si la progression a plus de 15 % de retard (au plus une fois tous les 3 jours) ; victoire une fois. */
  defi: function (c) {
    const mois = c.jour.slice(0, 7);
    const defis = lireLignes_(c.ss, 'defis');
    const defi = defis.filter(function (d) { return d.mois === mois; })[0];
    // Victoire : défi « Faire X fois » atteint, ou défi du mois précédent réussi (les autres types se jugent à la fin du mois).
    const precedent = decalerJour_(mois + '-01', -1).slice(0, 7);
    const candidatsVictoire = [defi, defis.filter(function (d) { return d.mois === precedent; })[0]].filter(Boolean);
    for (let i = 0; i < candidatsVictoire.length; i++) {
      const d = candidatsVictoire[i];
      const e = etatDefi_(c, d, c.jour);
      const cleV = 'defi victoire ' + d.mois;
      if (e.reussi && !dejaEnvoye_(c, cleV)) {
        return { ok: dansCreneau_(c, '09:00', 12 * 60), cle: cleV, famille: 'defi_victoire', onglet: 'whatsup', vars: { libelle: d.libelle, fait: e.fait, cible: e.total } };
      }
    }
    if (!defi) return { ok: false, cle: 'defi', famille: 'defi', onglet: 'whatsup', vars: { libelle: 'Guitare : 20 fois', fait: 14, cible: 20, jours: 3 } };
    const e = etatDefi_(c, defi, c.jour);
    const recent = c.journal.some(function (j) { return j.type === 'defi' && j.date > decalerJour_(c.jour, -3); });
    return {
      ok: dansCreneau_(c, '17:00', 180) && !recent && !e.rate && !e.reussi && (e.attendu - e.progression) > 0.15,
      cle: 'defi', famille: 'defi', onglet: 'whatsup',
      vars: { libelle: defi.libelle, fait: e.fait, cible: e.total, jours: e.restants },
    };
  },

  /* BISE DU MATIN : à 7 h, si l'anémomètre (ou Open-Meteo) mesure une bise au-dessus du seuil. */
  bise: function (c) {
    const actif = dansCreneau_(c, '07:00', 120) && !dejaEnvoye_(c, 'bise', c.jour);
    const v = ventActuel_(c);
    return { ok: actif && estBiseNotif_(c, v), cle: 'bise', famille: 'bise', onglet: 'matin', vars: { vent: v.vent, dir: pointCardinal_(v.dir) } };
  },

  /* LA BÉCANE T'ATTEND : à 7 h 30, si la journée s'annonce belle (≥ 15 °C, ≥ 4 h de soleil, pas de pluie). Pas les jours de bise. */
  becane: function (c) {
    const actif = dansCreneau_(c, '07:30', 120) && !dejaEnvoye_(c, 'becane', c.jour);
    const j = openMeteo_(c, 'daily=temperature_2m_max,sunshine_duration,precipitation_sum,precipitation_probability_max&forecast_days=1');
    const tmax = j.daily.temperature_2m_max[0];
    const soleil = (j.daily.sunshine_duration[0] || 0) / 3600;
    const pluie = j.daily.precipitation_sum[0] || 0;
    const proba = (j.daily.precipitation_probability_max || [])[0];
    const belle = tmax >= 15 && soleil >= 4 && pluie < 0.5 && (proba == null || proba < 40);
    const bise = dejaEnvoye_(c, 'bise', c.jour) || (actif && belle && estBiseNotif_(c, ventActuel_(c)));
    return { ok: actif && belle && !bise, cle: 'becane', famille: 'becane', onglet: 'whatsup', vars: { tmax: Math.round(tmax), soleil: Math.round(soleil) } };
  },

  /* RÉSERVE DE BOIS : une seule fois, quand la réserve passe sous 15 feux (de nouveau après une livraison). */
  bois: function (c) {
    const r = reserveBois_(c);
    if (!r) return { ok: false, cle: 'bois', famille: 'bois', onglet: 'whatsup', vars: { feux: 14 } };
    return { ok: r.reste < 15 && !dejaEnvoye_(c, r.cle), cle: r.cle, famille: 'bois', onglet: 'whatsup', vars: { feux: r.reste } };
  },

  /* LA BALANCE (version 9) : le dimanche à 9 h, si aucune pesée aujourd'hui. Jamais de chiffre dans le texte. */
  balance: function (c) {
    const p = c.jour.split('-').map(Number);
    const dimanche = new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay() === 0;
    const pese = c.fiche.poids_kg !== null && c.fiche.poids_kg !== undefined && c.fiche.poids_kg !== '';
    return { ok: dimanche && dansCreneau_(c, '09:00', 120) && !pese && !dejaEnvoye_(c, 'balance', c.jour), cle: 'balance', famille: 'balance', onglet: 'whatsup', vars: {} };
  },

  /* TO DO (version 9 C) : à 9 h, quand une tâche arrive à échéance aujourd'hui, ou en retard (au plus tous les 3 jours),
     sinon une prévision d'achat (une seule fois par tâche et par cycle). */
  taches: function (c) {
    const d = tachesNotif_(c);
    const etats = d.taches.map(function (t) { return { t: t, e: etatTacheNotif_(t, d.faites, c.jour) }; });
    const creneau = dansCreneau_(c, '09:00', 120) && !c.journal.some(function (j) { return j.date === c.jour && j.type.indexOf('taches') === 0; });
    const dues = etats.filter(function (x) { return !x.e.jamais && (x.e.voyant === 'rouge' || x.e.debut === c.jour); })
      .sort(function (a, b) { return a.e.jours - b.e.jours; });
    const nouvelle = dues.some(function (x) { return x.e.debut === c.jour; });
    const recent = c.journal.some(function (j) { return j.type === 'taches' && j.date > decalerJour_(c.jour, -3); });
    if (dues.length && (nouvelle || !recent)) {
      if (dues.length === 1) {
        const x = dues[0];
        const retard = x.e.jours < 0 ? dureeTexteNotif_(-x.e.jours) : null;
        const propre = PHRASES['tache_' + String(x.t.id).replace(/-/g, '_')] ? 'tache_' + String(x.t.id).replace(/-/g, '_') : null;
        return { ok: creneau, cle: 'taches', famille: propre || (retard ? 'taches_retard' : 'taches_jour'), onglet: 'todo', vars: { nom: x.t.nom, retard: retard } };
      }
      const noms = dues.map(function (x) { return '« ' + x.t.nom + ' »'; });
      const liste = noms.length > 3 ? noms.slice(0, 2).join(', ') + ' et ' + (noms.length - 2) + ' autres' : noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1];
      return { ok: creneau, cle: 'taches', famille: 'taches_plusieurs', onglet: 'todo', vars: { n: dues.length, liste: liste } };
    }
    // Prévision d'achat : « tous les… » avec l'option, dès N semaines avant l'échéance.
    const achats = etats.filter(function (x) {
      return x.t.type_rappel !== 'fixe' && Number(x.t.prevenir_semaines) > 0 && !x.e.jamais && x.e.stats.derniere
        && x.e.jours <= Number(x.t.prevenir_semaines) * 7 && !dejaEnvoye_(c, 'taches achat ' + x.t.id + ' ' + x.e.stats.derniere);
    });
    if (achats.length) {
      const x = achats[0];
      const vars = { nom: x.t.nom, age: dureeTexteNotif_(ecartJours_(x.e.stats.derniere, c.jour)), duree: dureeTexteNotif_(x.e.dureeRythme) };
      return { ok: creneau, cle: 'taches achat ' + x.t.id + ' ' + x.e.stats.derniere, famille: PHRASES['achat_' + String(x.t.id).replace(/-/g, '_')] ? 'achat_' + String(x.t.id).replace(/-/g, '_') : 'taches_achat', onglet: 'todo', vars: vars };
    }
    const exemple = etats[0];
    return { ok: false, cle: 'taches', famille: 'taches_retard', onglet: 'todo', vars: { nom: exemple ? exemple.t.nom : 'Nettoyer le filtre de douche', retard: '5 jours' } };
  },

  /* LOVE IS IN THE AIR : à 13 h, si My Love est encore vide aujourd'hui. Texte discret, rien de personnel. */
  love: function (c) {
    const vide = !String(c.fiche.mylove || '').trim();
    return { ok: dansCreneau_(c, '13:00', 120) && !dejaEnvoye_(c, 'love', c.jour) && vide, cle: 'love', famille: 'love', onglet: 'perso', vars: {} };
  },

  /* SÉRIE EN DANGER : à 20 h, la plus longue série (≥ 2 jours) pas encore validée aujourd'hui. Une seule notification. */
  serie: function (c) {
    const s = seriesNotif_(c);
    const ordre = ['guitare', 'eau', 'marche', 'journal'];
    const enDanger = ordre.filter(function (k) { return !s[k].valide && s[k].n >= 2; })
      .sort(function (a, b) { return s[b].n - s[a].n || ordre.indexOf(a) - ordre.indexOf(b); });
    const choix = enDanger[0] || 'guitare';
    const onglets = { guitare: 'whatsup', eau: 'journee', marche: 'journee', journal: 'soir' };
    return {
      ok: dansCreneau_(c, '20:00', 90) && !dejaEnvoye_(c, 'serie', c.jour) && enDanger.length > 0,
      cle: 'serie', famille: 'serie_' + choix, onglet: onglets[choix], vars: { n: s[choix].n || 6 },
    };
  },
};

/** Encore possible aujourd'hui (pour garder une place aux types prioritaires qui arrivent plus tard). */
const ENCORE_POSSIBLE = {
  love: function (c) { return c.minutes < minutesDeTexte_('15:00') && !String(c.fiche.mylove || '').trim() && !dejaEnvoye_(c, 'love', c.jour); },
  serie: function (c) {
    if (c.minutes >= minutesDeTexte_('21:30') || dejaEnvoye_(c, 'serie', c.jour)) return false;
    const s = seriesNotif_(c);
    return Object.keys(s).some(function (k) { return !s[k].valide && s[k].n >= 2; });
  },
};

/* =====================================================================
   Moteur
   ===================================================================== */

function executerMoteur_(maintenant) {
  const c = contexteNotif_(maintenant);
  if (heuresCalmes_(c)) return;
  try { conversationTelegram_(false); jetonTelegram_(); } catch (e) { return; }
  const candidats = [];
  NOTIF_PRIORITE.forEach(function (type) {
    if (!c.actif(type)) return;
    try {
      const r = REGLES[type](c);
      if (r.ok) candidats.push({ type: type, r: r });
    } catch (e) {
      Logger.log('Règle ' + type + ' : ' + e.message);
    }
  });
  let envoyes = envoyesAujourdhui_(c).length;
  candidats.forEach(function (cand) {
    if (envoyes >= c.max) return;
    // Garder une place pour les types plus prioritaires encore possibles plus tard dans la journée.
    const rang = NOTIF_PRIORITE.indexOf(cand.type);
    const reserve = NOTIF_PRIORITE.slice(0, rang).filter(function (t) {
      return c.actif(t) && ENCORE_POSSIBLE[t] && !candidats.some(function (x) { return x.type === t; }) && ENCORE_POSSIBLE[t](c);
    }).length;
    if (envoyes + reserve >= c.max) return;
    const texte = phrase_(cand.r.famille, cand.r.vars, true);
    try {
      envoyerMessage_({ titre: TITRES[cand.r.famille], texte: texte, tags: TAGS[cand.r.famille], onglet: cand.r.onglet }, c.reglages);
    } catch (e) {
      Logger.log('Envoi ' + cand.type + ' : ' + e.message); // pas noté au journal : il sera retenté au prochain passage
      return;
    }
    journaliser_(c, cand.r.cle, texte);
    envoyes++;
  });
}

/** Envoie tout de suite une notification d'un type, avec les vrais chiffres, sans tenir compte des conditions. */
function notifierTest_(type) {
  const c = contexteNotif_(new Date());
  if (type === 'test') {
    const texte = 'Notification de test : le garage te reçoit 5 sur 5.';
    envoyerMessage_({ titre: 'Today’s Mood', texte: texte, tags: ['wrench'], onglet: 'matin' }, c.reglages);
    journaliser_(c, 'test', texte);
    return { texte: texte };
  }
  if (!REGLES[type]) throw erreur_('Type de notification inconnu : ' + type, 'requete');
  const r = REGLES[type](c);
  const texte = phrase_(r.famille, r.vars, false);
  envoyerMessage_({ titre: '[Test] ' + TITRES[r.famille], texte: texte, tags: TAGS[r.famille], onglet: r.onglet }, c.reglages);
  journaliser_(c, 'test ' + type, texte);
  return { texte: texte, conditions: r.ok };
}

/** Action « notifier » de la Web App : { regle: 'test' | 'eau' | … } depuis les Réglages de l'app. */
function notifierDepuisApp_(requete) {
  if (requete.regle === 'simulation') return simulerDimanche_();
  const r = notifierTest_(String(requete.regle || 'test'));
  return { ok: true, texte: r.texte, conditions: r.conditions === undefined ? null : r.conditions };
}

/** État des notifications pour l'app (jamais le jeton ni l'identifiant de la conversation). */
function etatNotifications_() {
  const props = PropertiesService.getScriptProperties();
  const installe = !!(props.getProperty('TELEGRAM_JETON') && props.getProperty('TELEGRAM_CHAT'));
  const declencheur = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'moteurNotifications'; });
  return { installe: installe, declencheur: declencheur, canal: 'Telegram' };
}

/**
 * Outils de test (version 9 C) : fait tourner le moteur comme si on était dimanche (aujourd'hui si c'est dimanche,
 * sinon le prochain) à 9 h 15. Chaque règle dont les conditions seraient remplies envoie un message « [Simulation] »,
 * dans l'ordre de priorité et dans la limite du maximum par jour. Rien n'est noté comme un vrai envoi.
 */
function simulerDimanche_() {
  const maintenant = new Date();
  const jourSemaine = Number(Utilities.formatDate(maintenant, FUSEAU, 'u')) % 7; // 0 = dimanche
  const date = decalerJour_(Utilities.formatDate(maintenant, FUSEAU, 'yyyy-MM-dd'), jourSemaine === 0 ? 0 : 7 - jourSemaine);
  const quand = Utilities.parseDate(date + ' 09:15', FUSEAU, 'yyyy-MM-dd HH:mm');
  const c = contexteNotif_(quand);
  c.journal = c.journal.filter(function (j) { return j.date !== c.jour; }); // comme si rien n'était encore parti ce jour-là
  const reel = { ss: c.ss, maintenant: maintenant, jour: Utilities.formatDate(maintenant, FUSEAU, 'yyyy-MM-dd'), journal: [] };
  const envoyes = [];
  NOTIF_PRIORITE.forEach(function (type) {
    if (envoyes.length >= c.max || !c.actif(type) || type === 'bise' || type === 'becane') return; // pas de météo future
    let r;
    try { r = REGLES[type](c); } catch (e) { Logger.log('Simulation ' + type + ' : ' + e.message); return; }
    if (!r.ok) return;
    const texte = phrase_(r.famille, r.vars, false);
    envoyerMessage_({ titre: '[Simulation] ' + TITRES[r.famille], texte: texte, onglet: r.onglet }, c.reglages);
    journaliser_(reel, 'test simulation ' + type, texte);
    envoyes.push(TITRES[r.famille] + ' : ' + texte);
  });
  return {
    ok: true,
    texte: envoyes.length ? envoyes.join(' · ') : 'Rien ne partirait le ' + date + ' à 9 h 15.',
    conditions: null, simulation: date, nombre: envoyes.length,
  };
}
