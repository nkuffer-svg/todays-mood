/* La balance (version 9, partie A) : pèse-personne vintage, verdict taquin, mini-courbe des 12 dernières semaines.
   Le poids (poids_kg) est discret : il n'apparaît ni dans les notifications (jamais de chiffre), ni dans le bilan
   du dimanche, ni dans le livre de bord, sauf si l'option « balancePartage » est activée dans les Réglages. */
import { el, svg, carte, clac, icone } from './ui.js';
import { reglage, definirReglage } from './reglages.js';
import { lundiDe, decaler, depuisTexte } from './jour.js';

const kg1 = new Intl.NumberFormat('fr-CH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const arrondi = (v) => Math.round(v * 10) / 10;

/** Plage du cadran et objectif (réglables). */
export function reglagesBalance() {
  let min = num(reglage('balanceMin'));
  let max = num(reglage('balanceMax'));
  if (min == null || max == null || max - min < 10) { min = 60; max = 100; }
  const objectif = num(reglage('balanceObjectif'));
  return { min, max, objectif: objectif > 0 ? objectif : null, partage: reglage('balancePartage') === true || reglage('balancePartage') === 'oui' };
}

/** Pesées triées par date : [{ date, kg }]. */
export function pesees(fiches) {
  return fiches.map((f) => ({ date: f.date, kg: num(f.poids_kg) })).filter((p) => p.kg != null && p.kg > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/* ---------- Les phrases (au moins 10 par cas). Moon est le chien. ---------- */

export const PHRASES_BALANCE = {
  prise: [
    'La balance demande une augmentation de salaire.',
    'Bravo, niveau « pneu de secours » débloqué.',
    'Même le poêle n’a pas autant de réserves pour l’hiver.',
    'Moon te regarde. En silence. Avec jugement.',
    'La suspension s’affaisse, pilote. Il va falloir regonfler… dans l’autre sens.',
    'Rossi vient de te retirer de la liste des pilotes. Catégorie poids lourds, désormais.',
    'L’aiguille a pris de l’élan. Toi aussi, visiblement.',
    'Le tablier de la moto vient de porter plainte.',
    'C’est pas toi qui as grossi, c’est la balance qui s’est mise à mentir. Mais elle ment rarement.',
    'Moon voudrait savoir s’il reste quelque chose dans sa gamelle.',
    'Plein d’essence fait, et même un peu plus. Le réservoir déborde.',
    'Ta combi de moto a demandé un délai de réflexion.',
  ],
  perte: [
    'Fangio en personne te salue.',
    'Tu fonds comme neige au soleil du Lavaux.',
    'À ce rythme, Rossi va devoir te prêter sa combi.',
    'L’aiguille recule ! La balance n’en croit pas ses ressorts.',
    'Poids plume, moteur de course. Le garage applaudit debout.',
    'Moon cherche son maître : il en manque un petit bout.',
    'Gain de puissance massique ! Les ingénieurs sont en larmes.',
    'Allégé comme une moto de course. Plus qu’à enlever le klaxon.',
    'La balance vient de t’écrire un poème. Il parle de légèreté.',
    'Champagne ! Enfin, de l’eau gazeuse. Faut pas tout gâcher.',
    'Les ressorts de la balance respirent enfin. Merci pour eux.',
    'Le paddock murmure ton nom. En chuchotant, pour ne pas t’alourdir.',
  ],
  stable: [
    'Pile poil la même chose. La balance s’ennuie.',
    'Régime de croisière. Ni tête-à-queue, ni coup de frein.',
    'Stable comme un vieux bicylindre. Rien à signaler au stand.',
    'La balance hausse les épaules. Elle s’attendait à plus de spectacle.',
    'Même aiguille, même pilote. Le suspense est insoutenable.',
    'Moon est déçu : pas de drame cette semaine.',
    'Ligne droite. Le moteur ronronne, la balance bâille.',
    'Le chrono n’a pas bougé d’un dixième. Fangio approuve la constance.',
    'Rien ne bouge. Même le poêle est plus agité que ta balance.',
    'Équilibre parfait. Les accords toltèques seraient fiers.',
  ],
  // Garde-fou : plus d'1 kg perdu par semaine, trois semaines de suite. On ne félicite pas la vitesse.
  doucement: [
    'Doucement, pilote. Trois semaines à fond de train : lève un peu le pied.',
    'Doucement, pilote. Même Fangio freinait avant les virages.',
    'Doucement, pilote. Un moteur qu’on pousse trop fort finit par chauffer : mange, dors, respire.',
    'Doucement, pilote. Le but, c’est d’arriver, pas de battre le record du tour.',
    'Doucement, pilote. Ralentis la cadence, ton corps a besoin d’essence.',
    'Doucement, pilote. Mieux vaut une longue course régulière qu’un sprint qui casse la mécanique.',
    'Doucement, pilote. Moon te propose une balade tranquille et un bon repas.',
    'Doucement, pilote. Trop vite, trop longtemps : c’est le moment de souffler.',
  ],
};

/** Petit hachage pour une phrase stable dans la journée (au premier affichage). */
const hachage = (t) => [...t].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/**
 * Verdict d'une pesée : écart avec la tendance (moyenne des 3 dernières pesées avant ce jour).
 * @returns {{ cas: 'premiere'|'prise'|'perte'|'stable', ecart: number|null, tendance: number|null, doucement: boolean }}
 */
export function verdict(listePesees, date, kg) {
  const avant = listePesees.filter((p) => p.date < date).slice(-3);
  if (!avant.length) return { cas: 'premiere', ecart: null, tendance: null, doucement: false };
  const tendance = avant.reduce((s, p) => s + p.kg, 0) / avant.length;
  const ecart = arrondi(kg - tendance);
  const cas = Math.abs(ecart) <= 0.2 ? 'stable' : ecart > 0 ? 'prise' : 'perte';
  return { cas, ecart, tendance: arrondi(tendance), doucement: cas === 'perte' && perteTropRapide(listePesees, date, kg) };
}

/** Garde-fou : trois écarts successifs entre pesées, ramenés à la semaine, tous au-delà de −1 kg. */
export function perteTropRapide(listePesees, date, kg) {
  const serie = [...listePesees.filter((p) => p.date < date), { date, kg }].slice(-4);
  if (serie.length < 4) return false;
  for (let i = 1; i < 4; i++) {
    const jours = Math.round((depuisTexte(serie[i].date) - depuisTexte(serie[i - 1].date)) / 86400000);
    // Un écart plus court qu'une semaine compte comme une semaine (évite qu'une seule pesée rapprochée affole le calcul).
    const parSemaine = (serie[i].kg - serie[i - 1].kg) / (Math.max(7, jours) / 7);
    if (!(parSemaine < -1)) return false;
  }
  return true;
}

function choisirPhrase(v, graine) {
  const liste = PHRASES_BALANCE[v.doucement ? 'doucement' : v.cas];
  if (!liste) return '';
  const i = graine == null ? Math.floor(Math.random() * liste.length) : graine % liste.length;
  return liste[i];
}

/* ---------- Le cadran ---------- */

const CX = 150;
const CY = 112;
const pt = (r, deg) => {
  const a = (deg - 90) * Math.PI / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
};

function dessinerCadran(min, max) {
  const angle = (v) => -120 + 240 * (Math.min(max, Math.max(min, v)) - min) / (max - min);
  const s = svg('svg', { viewBox: '0 0 300 236', class: 'balance-cadran', role: 'img', 'aria-label': 'Cadran de la balance' });
  // Boîtier sombre arrondi, petits patins en bas.
  s.append(
    svg('rect', { x: 6, y: 6, width: 288, height: 224, rx: 46, fill: '#1C1612', stroke: '#5A4A38', 'stroke-width': 2 }),
    svg('rect', { x: 16, y: 16, width: 268, height: 204, rx: 38, fill: 'none', stroke: '#3A3026', 'stroke-width': 1 }),
  );
  for (let i = 0; i < 9; i++) s.append(svg('line', { x1: 96 + i * 13.5, y1: 214, x2: 96 + i * 13.5, y2: 222, stroke: '#3A3026', 'stroke-width': 3, 'stroke-linecap': 'round' }));
  // Cadran crème cerclé de laiton.
  s.append(
    svg('circle', { cx: CX, cy: CY, r: 92, fill: '#8C6B34' }),
    svg('circle', { cx: CX, cy: CY, r: 88, fill: '#C9A15B' }),
    svg('circle', { cx: CX, cy: CY, r: 82, fill: '#EFE6D2' }),
  );
  const pasLibelle = max - min <= 60 ? 10 : 20;
  for (let v = Math.ceil(min); v <= max; v++) {
    const a = angle(v);
    const majeure = v % pasLibelle === 0 || v === min || v === max;
    const moyenne = v % 5 === 0;
    const long = majeure ? 13 : moyenne ? 9 : 5;
    const [x1, y1] = pt(79, a);
    const [x2, y2] = pt(79 - long, a);
    s.append(svg('line', { x1, y1, x2, y2, stroke: '#2A2118', 'stroke-width': majeure ? 2.6 : moyenne ? 1.6 : 0.9, 'stroke-linecap': 'round' }));
    if (v % pasLibelle === 0) {
      const [x, y] = pt(56, a);
      s.append(svg('text', { x, y: y + 1, class: 'balance-chiffre' }, String(v)));
    }
  }
  s.append(
    svg('text', { x: CX, y: CY + 50, class: 'balance-marque' }, 'TODAY’S MOOD · KG'),
  );
  const aiguille = svg('g', { class: 'balance-aiguille' },
    svg('path', { d: `M ${CX - 4} ${CY + 16} L ${CX - 1} ${CY - 76} L ${CX + 1} ${CY - 76} L ${CX + 4} ${CY + 16} Z`, fill: '#B23A2A' }));
  s.append(aiguille, svg('circle', { cx: CX, cy: CY, r: 9, fill: '#2A2118', stroke: '#C9A15B', 'stroke-width': 2.5 }));
  return { s, aiguille, angle };
}

/* ---------- Mini-courbe des 12 dernières semaines ---------- */

export function miniCourbe(listePesees, date, objectif) {
  const lundiFin = lundiDe(date);
  const semaines = [];
  for (let i = 11; i >= 0; i--) {
    const debut = decaler(lundiFin, -7 * i);
    const fin = decaler(debut, 6);
    const p = listePesees.filter((x) => x.date >= debut && x.date <= fin && x.date <= date).pop();
    semaines.push(p || null);
  }
  const valeurs = semaines.filter(Boolean);
  if (!valeurs.length) return el('p', { class: 'discret' }, 'Pas encore de pesée ces 12 dernières semaines.');
  const tous = valeurs.map((p) => p.kg).concat(objectif ? [objectif] : []);
  let bas = Math.min(...tous) - 0.5;
  let haut = Math.max(...tous) + 0.5;
  if (haut - bas < 2) { const m = (haut + bas) / 2; bas = m - 1; haut = m + 1; }
  const L = 300; const H = 120; const g = 34; const d = 10; const t = 10; const b = 24;
  const x = (i) => g + i * ((L - g - d) / 11);
  const y = (v) => t + (haut - v) / (haut - bas) * (H - t - b);
  const s = svg('svg', { viewBox: `0 0 ${L} ${H}`, class: 'balance-courbe', role: 'img', 'aria-label': 'Courbe du poids sur 12 semaines' });
  s.append(
    svg('line', { x1: g, y1: H - b, x2: L - d, y2: H - b, stroke: '#3A3026', 'stroke-width': 1 }),
    svg('text', { x: g - 6, y: y(haut - 0.5) + 4, class: 'courbe-etiquette', 'text-anchor': 'end' }, kg1.format(haut - 0.5)),
    svg('text', { x: g - 6, y: y(bas + 0.5) + 4, class: 'courbe-etiquette', 'text-anchor': 'end' }, kg1.format(bas + 0.5)),
    svg('text', { x: g, y: H - 6, class: 'courbe-etiquette', 'text-anchor': 'start' }, 'il y a 12 sem.'),
    svg('text', { x: L - d, y: H - 6, class: 'courbe-etiquette', 'text-anchor': 'end' }, 'cette sem.'),
  );
  if (objectif) {
    s.append(
      svg('line', { x1: g, y1: y(objectif), x2: L - d, y2: y(objectif), stroke: '#6FB08A', 'stroke-width': 1.4, 'stroke-dasharray': '5 4' }),
      svg('text', { x: L - d, y: y(objectif) - 4, class: 'courbe-etiquette objectif', 'text-anchor': 'end' }, `objectif ${kg1.format(objectif)}`),
    );
  }
  const points = semaines.map((p, i) => (p ? [x(i), y(p.kg)] : null)).filter(Boolean);
  if (points.length > 1) s.append(svg('polyline', { points: points.map((p) => p.join(',')).join(' '), fill: 'none', stroke: '#C9A15B', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  semaines.forEach((p, i) => { if (p) s.append(svg('circle', { cx: x(i), cy: y(p.kg), r: 2.8, fill: '#C9A15B' })); });
  const derniere = semaines.map((p, i) => [p, i]).filter(([p]) => p).pop();
  s.append(svg('circle', { cx: x(derniere[1]), cy: y(derniere[0].kg), r: 5, fill: '#B23A2A', stroke: '#EFE6D2', 'stroke-width': 1.5 }));
  return s;
}

/* ---------- La carte ---------- */

export function carteBalance(ctx) {
  const noeud = carte('La balance');
  const { min, max, objectif } = reglagesBalance();
  const { s, aiguille, angle } = dessinerCadran(min, max);
  const zoneValeur = el('div', { class: 'jauge-texte' });
  const moins = el('button', { type: 'button', class: 'bouton-rond', 'aria-label': 'Moins 100 grammes' }, icone('moins'));
  const plus = el('button', { type: 'button', class: 'bouton-rond', 'aria-label': 'Plus 100 grammes' }, icone('plus'));
  const zoneVerdict = el('div');
  const zoneCourbe = el('div', { class: 'balance-zone-courbe' });
  const zoneObjectif = el('p', { class: 'discret balance-objectif' });
  const effacer = el('button', { type: 'button', class: 'bouton petit discret' }, 'Effacer la pesée');
  let liste = [];
  let phraseDuJour = null; // { kg, texte } : la phrase reste la même tant que la valeur ne change pas
  let edition = false;

  const kgDuJour = () => num(ctx.fiche.poids_kg);

  async function charger() {
    const fiches = (await ctx.fiches()).filter((f) => f.date !== ctx.fiche.date).concat([ctx.fiche]);
    liste = pesees(fiches);
    dessiner();
  }

  function derniereAvant() {
    const p = liste.filter((x) => x.date < ctx.fiche.date).pop();
    return p ? p.kg : null;
  }

  async function enregistrer(v, { aleatoire = true } = {}) {
    const kg = v == null ? null : Math.round(v * 10) / 10;
    ctx.fiche.poids_kg = kg; // affichage immédiat, même si l'enregistrement prend un instant
    liste = liste.filter((p) => p.date !== ctx.fiche.date);
    if (kg != null) liste = pesees(liste.map((p) => ({ date: p.date, poids_kg: p.kg })).concat([{ date: ctx.fiche.date, poids_kg: kg }]));
    if (kg != null && aleatoire) {
      phraseDuJour = { kg, texte: choisirPhrase(verdict(liste, ctx.fiche.date, kg), null) };
    }
    dessiner();
    await ctx.modifier('poids_kg', kg);
  }

  function ajuster(delta) {
    clac();
    const actuel = kgDuJour();
    const depart = actuel ?? derniereAvant() ?? Math.round((min + max) / 2);
    enregistrer(Math.min(max + 50, Math.max(20, depart + delta)));
  }
  moins.addEventListener('click', () => ajuster(-0.1));
  plus.addEventListener('click', () => ajuster(0.1));
  effacer.addEventListener('click', () => { phraseDuJour = null; enregistrer(null); });

  function formulaire() {
    const kg = kgDuJour();
    const champ = el('input', {
      type: 'text', inputmode: 'decimal', class: 'champ balance-champ', 'aria-label': 'Poids en kilos',
      value: kg == null ? '' : kg1.format(kg), placeholder: derniereAvant() != null ? kg1.format(derniereAvant()) : 'ex. 78,4',
    });
    const alerte = el('p', { class: 'avertissement', hidden: true }, 'Poids invalide (ex. 78,4).');
    const form = el('form', { class: 'form-balance' },
      el('div', { class: 'ligne-champ' }, champ, el('span', { class: 'unite-champ' }, 'kg')),
      alerte,
      el('div', { class: 'rangee-boutons' },
        el('button', { type: 'submit', class: 'bouton petit' }, 'Enregistrer'),
        el('button', { type: 'button', class: 'bouton petit discret', onClick: () => { edition = false; dessiner(); } }, 'Annuler')));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const t = champ.value.trim().replace(',', '.');
      if (t === '') { edition = false; phraseDuJour = null; enregistrer(null); return; }
      const v = Number(t);
      if (!Number.isFinite(v) || v < 20 || v > 300) { alerte.hidden = false; return; }
      edition = false;
      enregistrer(v);
    });
    requestAnimationFrame(() => { champ.focus(); champ.select(); });
    return form;
  }

  function dessiner() {
    const kg = kgDuJour();
    aiguille.style.transform = `rotate(${kg == null ? -120 : angle(kg)}deg)`;
    s.classList.toggle('vide', kg == null);
    if (edition) {
      zoneValeur.replaceChildren(formulaire());
    } else {
      zoneValeur.replaceChildren(
        el('button', { type: 'button', class: 'balance-valeur', 'aria-label': kg == null ? 'Saisir le poids' : `Poids ${kg1.format(kg)} kilos. Toucher pour corriger.`, onClick: () => { edition = true; dessiner(); } },
          kg == null ? '—' : kg1.format(kg), el('span', { class: 'unite' }, ' kg')),
        el('p', { class: 'jauge-detail' }, kg == null ? 'Touche le chiffre, ou utilise − et +' : 'Touche le chiffre pour corriger'));
    }
    effacer.hidden = kg == null;

    // Le verdict.
    if (kg == null) {
      zoneVerdict.replaceChildren();
    } else {
      const v = verdict(liste, ctx.fiche.date, kg);
      if (!phraseDuJour || phraseDuJour.kg !== kg) phraseDuJour = { kg, texte: choisirPhrase(v, hachage(ctx.fiche.date + kg)) };
      const classe = v.cas === 'prise' ? 'monte' : v.cas === 'perte' ? 'baisse' : 'stable';
      const ecartTexte = v.cas === 'premiere'
        ? 'Première pesée : le point de départ est posé.'
        : v.cas === 'stable'
          ? (v.ecart === 0 ? 'Stable' : `Stable (${v.ecart > 0 ? '+' : '−'}${kg1.format(Math.abs(v.ecart))} kg)`)
          : `${v.ecart > 0 ? '+' : '−'}${kg1.format(Math.abs(v.ecart))} kg`;
      zoneVerdict.replaceChildren(el('div', { class: `balance-verdict ${classe}${v.doucement ? ' doucement' : ''}`, role: 'status' },
        el('p', { class: 'balance-ecart' }, ecartTexte),
        v.tendance != null ? el('p', { class: 'balance-tendance' }, `par rapport à ta tendance (${kg1.format(v.tendance)} kg, moyenne des dernières pesées)`) : null,
        v.cas === 'premiere' ? null : el('p', { class: 'balance-phrase' }, phraseDuJour.texte)));
    }

    // Objectif et courbe.
    const dernier = kg ?? (liste.filter((p) => p.date <= ctx.fiche.date).pop()?.kg ?? null);
    if (objectif && dernier != null) {
      const reste = arrondi(dernier - objectif);
      zoneObjectif.textContent = reste <= 0 ? `Objectif ${kg1.format(objectif)} kg : atteint !` : `Objectif ${kg1.format(objectif)} kg : encore ${kg1.format(reste)} kg`;
      zoneObjectif.hidden = false;
    } else {
      zoneObjectif.hidden = true;
    }
    zoneCourbe.replaceChildren(el('p', { class: 'sous-titre-champ' }, '12 dernières semaines'), miniCourbe(liste, ctx.fiche.date, objectif));
  }

  noeud.classList.add('carte-balance');
  noeud.append(
    el('div', { class: 'balance-boitier' }, s),
    el('div', { class: 'jauge-commandes' }, moins, zoneValeur, plus),
    zoneVerdict,
    zoneObjectif,
    zoneCourbe,
    el('div', { class: 'rangee-boutons' }, effacer),
  );
  dessiner();
  charger();
  return noeud;
}

/* ---------- Réglages ---------- */

export function carteReglagesBalance({ reglagesModifies }) {
  const champNombre = (id, cle, defaut) => {
    const c = el('input', { id, class: 'champ', type: 'text', inputmode: 'decimal', value: reglage(cle) == null ? (defaut == null ? '' : String(defaut)) : String(reglage(cle)).replace('.', ',') });
    return c;
  };
  const cMin = champNombre('reglage-balance-min', 'balanceMin', 60);
  const cMax = champNombre('reglage-balance-max', 'balanceMax', 100);
  const cObj = champNombre('reglage-balance-objectif', 'balanceObjectif', null);
  const alerte = el('p', { class: 'avertissement', hidden: true });
  const lire = (c) => { const t = c.value.trim().replace(',', '.'); return t === '' ? null : Number(t); };
  const valider = async () => {
    const a = lire(cMin); const b = lire(cMax); const o = lire(cObj);
    if (a == null || b == null || !Number.isFinite(a) || !Number.isFinite(b) || a < 20 || b > 300 || b - a < 10) {
      alerte.textContent = 'Plage du cadran invalide : au moins 10 kg d’écart (par exemple de 60 à 100).';
      alerte.hidden = false;
      return;
    }
    if (o != null && (!Number.isFinite(o) || o < 20 || o > 300)) {
      alerte.textContent = 'Objectif invalide (ex. 78,5), ou laisse vide.';
      alerte.hidden = false;
      return;
    }
    alerte.hidden = true;
    if (num(reglage('balanceMin')) !== a) await definirReglage('balanceMin', a);
    if (num(reglage('balanceMax')) !== b) await definirReglage('balanceMax', b);
    if ((num(reglage('balanceObjectif')) ?? null) !== (o == null ? null : arrondi(o))) await definirReglage('balanceObjectif', o == null ? null : arrondi(o));
    reglagesModifies();
  };
  [cMin, cMax, cObj].forEach((c) => c.addEventListener('change', valider));
  const casePartage = el('input', { type: 'checkbox', id: 'reglage-balance-partage', checked: reglagesBalance().partage });
  casePartage.addEventListener('change', async () => { await definirReglage('balancePartage', casePartage.checked); reglagesModifies(); });
  return carte('La balance',
    el('div', { class: 'deux-colonnes' },
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'reglage-balance-min' }, 'Cadran de (kg)'), cMin),
      el('div', {}, el('label', { class: 'sous-titre-champ', for: 'reglage-balance-max' }, 'à (kg)'), cMax)),
    el('label', { class: 'sous-titre-champ', for: 'reglage-balance-objectif' }, 'Objectif (facultatif, kg)'),
    cObj,
    alerte,
    el('label', { class: 'case' }, casePartage, el('span', {}, 'Montrer le poids dans le bilan et le livre de bord')),
    el('p', { class: 'discret' }, 'Les notifications Telegram ne donnent jamais aucun chiffre, même avec cette option.'));
}
