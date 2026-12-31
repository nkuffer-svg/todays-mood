/* Types de repas (version 9, partie A). Avant la version 9, repas_type valait « carnivore » ou « vegetarien » :
   ces anciennes fiches ne sont jamais modifiées et comptent comme carnivores. */
export const TYPES_REPAS = [
  { valeur: 'poulet', libelle: 'Poulet', icone: 'pilon' },
  { valeur: 'porc', libelle: 'Porc', icone: 'cochon' },
  { valeur: 'boeuf', libelle: 'Bœuf', icone: 'boeuf' },
  { valeur: 'poisson', libelle: 'Poisson', icone: 'poisson' },
  { valeur: 'vegetarien', libelle: 'Vég', icone: 'feuille' },
];

const CARNIVORES = new Set(['poulet', 'porc', 'boeuf', 'poisson', 'carnivore']);
export const estCarnivore = (v) => CARNIVORES.has(v);

/** Décompte des repas : { carnivore, vegetarien, parType: { poulet, porc, boeuf, poisson, vegetarien, carnivore } }. */
export function compterRepas(fiches) {
  const parType = { poulet: 0, porc: 0, boeuf: 0, poisson: 0, vegetarien: 0, carnivore: 0 };
  for (const f of fiches) if (f.repas_type in parType) parType[f.repas_type]++;
  return {
    carnivore: parType.poulet + parType.porc + parType.boeuf + parType.poisson + parType.carnivore,
    vegetarien: parType.vegetarien,
    parType,
  };
}
