import { clampCp, scoreToCp } from '../core/score';
import type { AnalyzeOptions, EngineLine, GameResult, StrengthSetting } from '../core/types';

export interface LevelConfig { level: number; elo: number; mode: 'weak' | 'engine'; randomMoveChance: number; temperature: number }

/** Levels 1–5 are a weakening layer on top of full-strength analysis; their Elo is an estimate. 6–10 use Stockfish's own UCI_Elo. */
export const LEVELS: LevelConfig[] = [
  { level: 1, elo: 400, mode: 'weak', randomMoveChance: 0.45, temperature: 600 },
  { level: 2, elo: 600, mode: 'weak', randomMoveChance: 0.30, temperature: 300 },
  { level: 3, elo: 800, mode: 'weak', randomMoveChance: 0.18, temperature: 180 },
  { level: 4, elo: 1000, mode: 'weak', randomMoveChance: 0.10, temperature: 110 },
  { level: 5, elo: 1200, mode: 'weak', randomMoveChance: 0.07, temperature: 85 },
  ...[1400, 1600, 1800, 2000, 2200].map((elo, i): LevelConfig => ({ level: 6 + i, elo, mode: 'engine', randomMoveChance: 0, temperature: 0 })),
];

const cfg = (level: number): LevelConfig => LEVELS[Math.max(1, Math.min(10, level)) - 1];

export function levelLabel(level: number): string {
  const c = cfg(level);
  return c.mode === 'weak' ? `약 Elo ${c.elo}` : `Elo ${c.elo}`;
}

export function strengthFor(level: number): StrengthSetting {
  const c = cfg(level);
  return c.mode === 'weak' ? { limit: false } : { limit: true, elo: c.elo };
}

export function computerAnalyzeOptions(level: number): AnalyzeOptions {
  return cfg(level).mode === 'weak' ? { depth: 8, multipv: 8 } : { movetime: 700, multipv: 1 };
}

export function pickComputerMove(lines: EngineLine[], legalUci: string[], level: number, rng: () => number): string {
  const c = cfg(level);
  if (c.mode === 'engine' || lines.length === 0) return lines[0]?.move ?? legalUci[0];
  if (rng() < c.randomMoveChance) return legalUci[Math.min(legalUci.length - 1, Math.floor(rng() * legalUci.length))];
  const scored = lines.map((l) => ({ move: l.move, cp: clampCp(scoreToCp(l.score)) })).sort((a, b) => b.cp - a.cp);
  const weights = scored.map((s) => Math.exp((s.cp - scored[0].cp) / c.temperature));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < scored.length; i++) {
    r -= weights[i];
    if (r < 0) return scored[i].move;
  }
  return scored[scored.length - 1].move;
}

export function nextLevel(level: number, result: GameResult, usedUndo: boolean): number {
  if (result === 'win' && !usedUndo) return Math.min(10, level + 1);
  if (result === 'loss') return Math.max(1, level - 1);
  return level;
}
