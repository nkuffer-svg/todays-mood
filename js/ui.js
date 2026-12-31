/* Petits outils pour construire l'interface sans framework. */
import { reglage } from './reglages.js';

/** Petit « clac » de vibration (≈ 10 ms) sur un compteur ou un cran de jauge, sauf si désactivé. */
export function clac() {
  if (reglage('vibration') === false) return;
  // Chrome refuse la vibration tant qu'on n'a pas touché l'écran (ex. ouverture par un raccourci).
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { navigator.vibrate?.(10); } catch { /* pas de vibreur : sans importance */ }
}

/* Filet de sécurité (version 9) : jamais « null », « undefined » ni « NaN » à l'écran.
   Les méthodes natives replaceChildren / append / prepend écrivent en toutes lettres un null qu'on leur passe
   (ex. une ligne absente dans une liste de contenus) : on les enveloppe pour ignorer null, undefined et false,
   et afficher « — » à la place d'un nombre non fini. */
const propre = (liste) => liste.flat(Infinity)
  .filter((e) => e != null && e !== false)
  .map((e) => (typeof e === 'number' && !Number.isFinite(e) ? '—' : e));
for (const proto of [Element.prototype, DocumentFragment.prototype]) {
  for (const nom of ['replaceChildren', 'append', 'prepend']) {
    const natif = proto[nom];
    if (!natif || natif.tmPropre) continue;
    const enveloppe = function (...enfants) { return natif.apply(this, propre(enfants)); };
    enveloppe.tmPropre = true;
    proto[nom] = enveloppe;
  }
}

function ajouter(parent, enfants) {
  for (const e of propre(enfants)) parent.append(e instanceof Node ? e : String(e));
}

/** el('button', { class: 'x', onClick: fn, 'aria-pressed': 'true' }, 'Texte', autreNoeud) */
export function el(tag, props = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') n.value = v;
    else if (v === true) n.setAttribute(k, '');
    else n.setAttribute(k, v);
  }
  ajouter(n, enfants);
  return n;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...enfants) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  ajouter(n, enfants);
  return n;
}

/* Icônes au trait (24 × 24), couleur = currentColor. */
const TRACES = {
  reglages: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  etoile: '<path class="remplissable" d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>',
  piment: '<path class="remplissable" d="M16.5 7.5c-1.7 0-2.8 1.6-3.6 3.5-1 2.3-2.6 4.4-6.2 5.4-1.6.5-1.4 2.6.3 2.6 6.1 0 11-4.2 11-9.4 0-1.1-.5-2.1-1.5-2.1z"/><path d="M16.5 7.5c.2-1.8 1.2-3 3-3.5"/>',
  cadenas: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  moins: '<path d="M6 12h12"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
  gauche: '<path d="M14.5 6l-6 6 6 6"/>',
  droite: '<path d="M9.5 6l6 6-6 6"/>',
  fermer: '<path d="M6 6l12 12M18 6L6 18"/>',
  calendrier: '<rect x="4" y="5.5" width="16" height="14" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  'peu-nuageux': '<path d="M8 3.5v1.2M3.6 5.6l.9.9M2.5 10h1.2M5 13a3.6 3.6 0 1 1 6.3-4.6"/><path d="M9.5 20h8a3.6 3.6 0 0 0 .5-7.15 4.9 4.9 0 0 0-9.3-.9A4 4 0 0 0 9.5 20z"/>',
  nuage: '<path d="M7 18.5h10a4.2 4.2 0 0 0 .6-8.35 5.6 5.6 0 0 0-10.6-1A4.7 4.7 0 0 0 7 18.5z"/>',
  pluie: '<path d="M7 14.5h10a4.2 4.2 0 0 0 .6-8.35 5.6 5.6 0 0 0-10.6-1A4.7 4.7 0 0 0 7 14.5z"/><path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  neige: '<path d="M7 14.5h10a4.2 4.2 0 0 0 .6-8.35 5.6 5.6 0 0 0-10.6-1A4.7 4.7 0 0 0 7 14.5z"/><path d="M8 18v.1M12 17.5v.1M16 18v.1M10 21v.1M14 21v.1" stroke-width="2.6"/>',
  brouillard: '<path d="M7 13h10a4 4 0 0 0 .6-7.95 5.4 5.4 0 0 0-10.2-1A4.5 4.5 0 0 0 7 13z"/><path d="M4 16.5h16M6 20h12"/>',
  orage: '<path d="M7 14.5h10a4.2 4.2 0 0 0 .6-8.35 5.6 5.6 0 0 0-10.6-1A4.7 4.7 0 0 0 7 14.5z"/><path d="M12.8 15.5l-2.6 3.6h3.2l-2.2 3.4"/>',
  coucher: '<path d="M2.5 18.5h19M5.5 21.5h13"/><path d="M6.5 18.5a5.5 5.5 0 0 1 11 0"/><path d="M12 3v6.5M9.3 7l2.7 2.7L14.7 7"/><path d="M3.8 13.2l1.4.8M20.2 13.2l-1.4.8"/>',
  appareil: '<path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v11H4z"/><circle cx="12" cy="13.5" r="3.6"/>',
  galerie: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 3.5 3 3-2.5 4.5 4"/>',
  corbeille: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  actualiser: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v3.8h-3.8"/>',
  vent: '<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 13h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 17h7"/>',
  tendances: '<path d="M4 19.5h16"/><path d="M5 15.5l4.5-5 3.5 3 6-7"/><path d="M15.5 6.5H19V10"/>',
  historique: '<path d="M4.2 13.5A8 8 0 1 0 6 6.3"/><path d="M4 3.8v4.4h4.4"/><path d="M12 8v4.2l2.8 1.8"/>',
  haut: '<path d="M6 15l6-6 6 6"/>',
  bas: '<path d="M6 9l6 6 6-6"/>',
  telecharger: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
  partager: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
  oeil: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  pilon: '<ellipse cx="15" cy="9" rx="5.6" ry="4.6" transform="rotate(-45 15 9)"/><path d="M11.3 12.7l-4.6 4.6"/><circle cx="5.4" cy="16.9" r="1.5"/><circle cx="7.1" cy="18.6" r="1.5"/>',
  cochon: '<ellipse cx="11" cy="13" rx="7.5" ry="5"/><path d="M18.5 11.6h2.2v2.8h-2.2"/><path d="M7.4 8.6 6.4 5.4l3.6 2"/><path d="M7 17.6V20M15 17.6V20"/><circle cx="14.8" cy="11.2" r=".6" fill="currentColor"/><path d="M3.6 12.2c-1.2.1-1.6 1-1 1.8"/>',
  boeuf: '<path d="M7 9c0 6.2 2 11 5 11s5-4.8 5-11"/><path d="M7 9C4 9 2.5 7 3 4.5c1 2 2.5 2.6 4 2.6M17 9c3 0 4.5-2 4-4.5-1 2-2.5 2.6-4 2.6"/><path d="M7 7.6c1.6-1.6 8.4-1.6 10 0"/><path d="M9.2 16.4c1.6 1 4 1 5.6 0"/><circle cx="9.6" cy="12" r=".6" fill="currentColor"/><circle cx="14.4" cy="12" r=".6" fill="currentColor"/>',
  poisson: '<path d="M3 12c3-5 9-6.4 14-3l4-3v12l-4-3c-5 3.4-11 2-14-3z"/><circle cx="7.6" cy="11" r=".8" fill="currentColor"/><path d="M11 9.4c.8 1.6.8 3.6 0 5.2"/>',
  balance: '<rect x="3.5" y="4" width="17" height="16" rx="4"/><path d="M8 9.6a4.6 4.6 0 0 1 8 0"/><path d="M12 10.6l1.6-2.4"/>',
  todo: '<rect x="5" y="4" width="14" height="17" rx="2"/><rect x="9" y="2.5" width="6" height="3.2" rx="1"/><path d="M8.6 13.2l2.4 2.4 4.6-5"/>',
  douche: '<path d="M5 21V8a4 4 0 0 1 4-4h1.5a4 4 0 0 1 4 4"/><path d="M10.5 8h8l-1.6 3h-4.8z"/><path d="M12.5 14v1.6M15 14v1.6M17.5 14v1.6M13.6 17.6v1.6M16.4 17.6v1.6"/>',
  robinet: '<path d="M4 10.5h7a3.5 3.5 0 0 1 3.5 3.5v.5"/><path d="M8 10.5V7.5M5.8 7.5h4.4"/><path d="M14.5 17.4v1.4"/><path d="M3 21h18"/>',
  sel: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  gaz: '<path d="M9.5 2.8h5v2.4h-5z"/><path d="M8 9a4 4 0 0 1 8 0v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z"/><path d="M8 12.5h8"/><path d="M10 5.2v1.4M14 5.2v1.4"/>',
  pilule: '<rect x="3.2" y="8.6" width="17.6" height="6.8" rx="3.4" transform="rotate(-35 12 12)"/><path d="M9.9 9l4.2 6"/>',
  pneu: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="3.6"/><path d="M12 3.4v5M12 15.6v5M3.4 12h5M15.6 12h5"/>',
  outil: '<path d="M14.7 6.3a4 4 0 0 0-5.3 5.3L3.7 17.3a1.4 1.4 0 0 0 2 2l5.7-5.7a4 4 0 0 0 5.3-5.3l-2.4 2.4-2-.4-.4-2z"/>',
  feuille: '<path d="M5 19c0-8.2 5.2-13.3 14-14-.7 8.8-5.8 14-14 14z"/><path d="M5 19l8.5-8.5"/>',
  mediator: '<path d="M12 21c-3.6-3-7-7.9-7-11.8C5 6 8.3 4 12 4s7 2 7 5.2C19 13.1 15.6 18 12 21z"/>',
  flamme: '<path d="M12 21c-3.6 0-6-2.4-6-5.6 0-3.2 2.4-5 3.4-7.9.6 1.6 1.6 2.4 2.6 2.7.2-3.8 1.4-5.8 3.4-7.2-.2 3 1.5 4.6 2.5 6.4.8 1.3 1.1 2.7 1.1 4.2 0 4.3-3 7.4-7 7.4z"/><path d="M12 21c-1.6 0-2.7-1.1-2.7-2.6 0-1.6 1.3-2.4 2-3.9.9 1.4 3.4 2.3 3.4 4.1 0 1.4-1.1 2.4-2.7 2.4z"/>',
  gril: '<path d="M4 10.5h16a8 8 0 0 1-16 0z"/><path d="M8.5 17.5l-2 3.5M15.5 17.5l2 3.5M12 18.5v2.5"/><path d="M8 7.5c0-1.2 1-1.3 1-2.5M12 7.5c0-1.2 1-1.3 1-2.5M16 7.5c0-1.2 1-1.3 1-2.5"/>',
  casque: '<path d="M3.5 15.5A8.5 8.5 0 0 1 20.5 14v3a2 2 0 0 1-2 2H9l-5.5-2.2z"/><path d="M12.5 10.5h7.6v3.7h-7.6a1.85 1.85 0 0 1 0-3.7z"/>',
  volant: '<circle cx="12" cy="12" r="8.8"/><circle cx="12" cy="12" r="2.4"/><path d="M3.4 11h6.3M14.3 11h6.3M12 14.4v6.4"/>',
  botte: '<path d="M8 3.5h5v9.2l5.6 2.2a2.4 2.4 0 0 1 1.4 2.2V19H6.5L8 12.5z"/><path d="M6.5 19v1.5H20V19M13 8h-3"/>',
  goutte: '<path d="M12 3.2c-2.9 3.6-6 7.4-6 10.9a6 6 0 0 0 12 0c0-3.5-3.1-7.3-6-10.9z"/><path d="M9 14.6a3 3 0 0 0 2.6 2.8"/>',
  livre: '<path d="M4.5 5.5c2.6-.9 5.2-.6 7.5 1v13c-2.3-1.6-4.9-1.9-7.5-1z"/><path d="M19.5 5.5c-2.6-.9-5.2-.6-7.5 1v13c2.3-1.6 4.9-1.9 7.5-1z"/>',
  trophee: '<path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 6H4.5a3 3 0 0 0 3 4M16.5 6h3a3 3 0 0 1-3 4"/><path d="M12 13.5V17M8.5 20h7M9.5 17h5v3h-5z"/>',
  tirelire: '<path d="M5 11.5c0-3 3-5.5 7-5.5 3.2 0 5.3 1.4 6.3 3.3l1.7-.3v3.5l-1.6.6c-.5 1.4-1.5 2.4-2.9 3.1V19h-2.2v-2.1h-3.4V19H7.8v-2.6C6 15.4 5 13.6 5 11.5z"/><path d="M10 8.2h3.5"/><circle cx="16" cy="10.6" r=".6"/>',
  toque: '<path d="M7 14.5c-2.2-.5-3.5-2.2-3.2-4.1.3-2 2.4-3.3 4.5-2.7.6-2 2.3-3.2 3.7-3.2s3.1 1.2 3.7 3.2c2.1-.6 4.2.7 4.5 2.7.3 1.9-1 3.6-3.2 4.1V19H7z"/><path d="M7 16.5h10"/>',
  reveil: '<circle cx="12" cy="13" r="7"/><path d="M12 9v4l2.5 2M5 4.5L3 6.5M19 4.5l2 2M8 20l-1.5 1.5M16 20l1.5 1.5"/>',
  couronne: '<path d="M4 17.5L3 7.5l5 4 4-6.5 4 6.5 5-4-1 10z"/><path d="M4 20h16"/>',
  croissant: '<path d="M15.5 3.8A8.5 8.5 0 1 0 20.2 15 7 7 0 0 1 15.5 3.8z"/>',
  secret: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.3 2.4c-.6.3-.9.8-.9 1.4v.6M12 16.6v.1"/>',
  maison: '<path d="M3.5 11.2L12 4l8.5 7.2"/><path d="M5.8 9.6V20h12.4V9.6"/><path d="M10 20v-5.2h4V20"/><path d="M15.6 6.8V4.6h1.8v3.7"/>',
  buche: '<ellipse cx="6.5" cy="12" rx="3" ry="4.5"/><ellipse cx="6.5" cy="12" rx="1.2" ry="1.9"/><path d="M6.5 7.5h11a3 4.5 0 0 1 0 9h-11"/><path d="M11 10.2h4.5M12.5 13.8h4"/>',
  patte: '<ellipse cx="12" cy="16.2" rx="4.4" ry="3.6"/><ellipse cx="6" cy="10.8" rx="1.7" ry="2.2" transform="rotate(-20 6 10.8)"/><ellipse cx="9.8" cy="6.6" rx="1.8" ry="2.4"/><ellipse cx="14.2" cy="6.6" rx="1.8" ry="2.4"/><ellipse cx="18" cy="10.8" rx="1.7" ry="2.2" transform="rotate(20 18 10.8)"/>',
  ecran: '<rect x="7" y="2.8" width="10" height="18.4" rx="2"/><path d="M10.5 5.6h3M11.2 18.2h1.6"/>',
  empreinte: '<path d="M7.5 9.5a4.5 4.5 0 0 1 9 0c0 3-.5 5.5-1.5 7.5"/><path d="M12 9.5c0 3.5-.6 6.6-2.2 9"/><path d="M5 13c.3-1 .5-2.2.5-3.5a6.5 6.5 0 0 1 13 0c0 1.5-.1 3-.4 4.5"/><path d="M9.5 9.8c0 2.6-.5 5-1.6 7"/>',
};

export function icone(nom, classe = '') {
  const s = svg('svg', {
    viewBox: '0 0 24 24', width: '24', height: '24', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    'aria-hidden': 'true', class: ('icone ' + classe).trim(),
  });
  s.innerHTML = TRACES[nom];
  return s;
}

/** Rangée de pastilles à choix unique. Un nouvel appui sur la pastille active la désélectionne. */
export function choixPastilles({ options, valeur, onChange, etiquette, extra }) {
  const groupe = el('div', { class: 'pastilles', role: 'group', 'aria-label': etiquette });
  let actuelle = valeur ?? null;
  const boutons = options.map((opt) => {
    const b = el('button', {
      type: 'button', class: 'pastille', 'aria-pressed': String(opt === actuelle),
      onClick: () => {
        actuelle = actuelle === opt ? null : opt;
        for (const x of boutons) x.setAttribute('aria-pressed', String(x.dataset.valeur === actuelle));
        onChange(actuelle);
      },
    }, opt);
    b.dataset.valeur = opt;
    return b;
  });
  groupe.append(...boutons);
  if (extra) groupe.append(extra);
  return groupe;
}

/** Sélecteur segmenté en pilule (valeurs numériques). Un nouvel appui désélectionne. */
export function segments({ options, valeur, onChange, etiquette, obligatoire = false }) {
  const groupe = el('div', { class: 'segments', role: 'group', 'aria-label': etiquette });
  let actuelle = valeur ?? null;
  const boutons = options.map((opt) => el('button', {
    type: 'button', class: 'segment', 'aria-pressed': String(opt.valeur === actuelle),
    onClick: () => {
      if (obligatoire && actuelle === opt.valeur) return;
      actuelle = actuelle === opt.valeur ? null : opt.valeur;
      boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i].valeur === actuelle)));
      onChange(actuelle);
    },
  }, opt.libelle));
  groupe.append(...boutons);
  return groupe;
}

/** Bouton bascule à icône (Favori, Piment). */
export function bascule({ nomIcone, libelle, actif, onChange }) {
  let etat = !!actif;
  const b = el('button', {
    type: 'button', class: 'bascule', 'aria-pressed': String(etat), 'aria-label': libelle, title: libelle,
    onClick: () => { etat = !etat; b.setAttribute('aria-pressed', String(etat)); onChange(etat); },
  }, icone(nomIcone), el('span', {}, libelle));
  return b;
}

/** Zone de texte qui s'agrandit avec son contenu. */
export function texteExtensible(props) {
  const t = el('textarea', props);
  const ajuster = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  t.addEventListener('input', ajuster);
  requestAnimationFrame(ajuster);
  return t;
}

export function carte(titre, ...contenu) {
  return el('section', { class: 'carte' }, titre ? el('h2', {}, titre) : null, ...contenu);
}
