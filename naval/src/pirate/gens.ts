// Aventure : ceux qui parlent. Portraits dessinés par rivalui.ts, comme ceux des amiraux.
import { CACHALOT } from './chasse';
import { type Face, type Mood, WHO } from './rival';
export type Mate = 'nine' | 'barnabe' | 'josse' | 'malo' | 'mere' | 'griffon' | 'morgue' | 'pecheur';
export const GENS: Record<Mate, Face> = {
  nine: { name: 'Nine Courte-Paille, votre second', look: ['#7c2a1c', '#2b1710', '#c98d63'], hat: 'bandana' },
  barnabe: { name: 'Barnabé Clou, charpentier', look: ['#5a4a2c', '#8d8a80', '#e0aa82'], hat: 'rien' },
  josse: { name: 'Josse le Sourd, tavernier', look: ['#e6dcc4', '#5b3a20', '#e9b793'], hat: 'rien' },
  malo: { name: 'Malo Trois-Voiles, capitaine', look: ['#24413a', '#1c1512', '#8a5a3a'], hat: 'plume' },
  mere: { ...CACHALOT, name: 'La Mère Cachalot, cheffe des Harponneurs' },
  griffon: { name: 'Monsieur Griffonnard, percepteur', look: ['#3b3b46', '#e9e4d6', '#f2d4bf'], hat: 'tricorne' },
  morgue: WHO[0],
  pecheur: { name: 'Un pêcheur', look: ['#3f6f8c', '#6b4a2c', '#d39a72'], hat: 'bandana' },
};
/** Une réplique : qui, quoi, de quelle humeur. */
export type Line = [Mate, string, Mood?];
