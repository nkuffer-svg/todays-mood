/* Molette de sélection (façon réveil) : liste verticale qui se cale sur une valeur.
   Le cran choisi est au centre, dans un bandeau laiton. Un appui sur une valeur la centre. */
import { el, clac } from './ui.js';

const H = 44; // hauteur d'une ligne (cible tactile ≥ 44 px)

/**
 * @param {object} o
 * @param {Array} o.valeurs              valeurs possibles, dans l'ordre (null = « non saisi »)
 * @param {*} o.valeur                   valeur de départ
 * @param {string} o.etiquette           nom lu par le lecteur d'écran
 * @param {(v:*)=>string} o.format       texte affiché pour une valeur
 * @param {(v:*)=>void} o.onChange       appelé quand la molette s'arrête sur une nouvelle valeur
 * @returns {{ noeud: HTMLElement, regler: (v:*)=>void, valeur: ()=>* }}
 */
export function molette({ valeurs, valeur, etiquette, format, onChange }) {
  let index = Math.max(0, valeurs.indexOf(valeur ?? null));
  const items = valeurs.map((v, i) => {
    const item = el('div', { class: 'molette-item', 'aria-hidden': 'true' }, format(v));
    item.addEventListener('click', () => aller(i));
    return item;
  });
  const liste = el('div', {
    class: 'molette-liste', role: 'spinbutton', tabindex: '0', 'aria-label': etiquette,
  }, ...items);
  const noeud = el('div', { class: 'molette' }, liste);

  function marquer(i) {
    items.forEach((it, k) => it.classList.toggle('choisi', k === i));
    liste.setAttribute('aria-valuetext', format(valeurs[i]));
  }
  // Seul un geste de l'utilisateur (doigt, souris, clavier) peut changer la valeur enregistrée.
  // Les défilements qui viennent du navigateur ou du code (calage à l'affichage, regler) ne
  // doivent JAMAIS déclencher onChange : sinon, à l'ouverture de l'onglet, la molette pouvait
  // prendre sa position de départ (en haut) pour un choix et effacer la valeur enregistrée.
  let geste = false;
  let doigtPose = false;
  const poser = () => { geste = true; doigtPose = true; };
  const lever = () => { doigtPose = false; };
  for (const type of ['pointerdown', 'touchstart']) liste.addEventListener(type, poser, { passive: true });
  for (const type of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) liste.addEventListener(type, lever, { passive: true });
  liste.addEventListener('wheel', () => { geste = true; }, { passive: true });

  function aller(i, lisse = true) {
    geste = true;
    const j = Math.max(0, Math.min(valeurs.length - 1, i));
    liste.scrollTo({ top: j * H, behavior: lisse ? 'smooth' : 'auto' });
    if (!lisse) arreter();
  }
  function arreter() {
    const i = Math.max(0, Math.min(valeurs.length - 1, Math.round(liste.scrollTop / H)));
    if (!geste) {
      // Défilement qui ne vient pas de l'utilisateur : on remet la molette sur la valeur enregistrée.
      if (i !== index) positionner();
      marquer(index);
      return;
    }
    if (!doigtPose) geste = false; // le geste se termine quand le doigt est levé et la molette arrêtée
    marquer(i);
    if (i === index) return;
    index = i;
    clac();
    onChange(valeurs[i]);
  }

  let minuteur = null;
  liste.addEventListener('scroll', () => {
    marquer(Math.round(liste.scrollTop / H));
    clearTimeout(minuteur);
    minuteur = setTimeout(arreter, 140); // fin du défilement (secours si « scrollend » n'existe pas)
  }, { passive: true });
  liste.addEventListener('scrollend', () => { clearTimeout(minuteur); arreter(); });
  liste.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); aller(index - 1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); aller(index + 1); }
  });

  /** Place la molette sur la valeur enregistrée (sans rien enregistrer). */
  function positionner() {
    liste.scrollTop = index * H;
  }

  marquer(index);
  // La position ne peut être réglée qu'une fois la molette dans la page et mesurée :
  // on la (re)place à l'affichage et à chaque changement de taille, tant qu'aucun geste n'est en cours.
  requestAnimationFrame(positionner);
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (!geste) positionner(); }).observe(liste);

  return {
    noeud,
    valeur: () => valeurs[index],
    regler(v) {
      const i = valeurs.indexOf(v ?? null);
      if (i < 0 || i === index) return;
      index = i;
      marquer(i);
      positionner();
    },
  };
}
