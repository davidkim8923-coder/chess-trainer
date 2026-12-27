import type { Color, Score } from './types';

export function scoreToCp(s: Score): number {
  if (s.kind === 'cp') return s.value;
  return s.value > 0 ? 10000 - 10 * s.value : -10000 - 10 * s.value;
}

export const clampCp = (cp: number): number => Math.max(-1000, Math.min(1000, cp));

/** Engine score (side-to-move view) as clamped centipawns from the user's view. */
export function userCp(s: Score, sideToMove: Color, user: Color): number {
  const cp = clampCp(scoreToCp(s));
  return sideToMove === user ? cp : -cp;
}
