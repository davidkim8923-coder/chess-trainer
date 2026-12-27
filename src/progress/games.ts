import { Chess } from 'chess.js';
import type { Color, EndReason, Eval, GameResult } from '../core/types';

export const GAMES_KEY = 'chess-trainer:games:v1';
export const MAX_GAMES = 10;

/** A finished game. `evals[i]` is the position before move i; the last one is the final position. */
export interface GameRecord {
  id: string; endedAt: number; userColor: Color; level: number; result: GameResult; reason: EndReason;
  startFen: string; moves: string[]; evals: (Eval | null)[];
}

const REASONS: EndReason[] = ['checkmate', 'stalemate', 'threefold', 'fifty-move', 'insufficient', 'resign'];
const RESULTS: GameResult[] = ['win', 'loss', 'draw'];
const toInput = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** FEN of the start position and after every move. Throws on an illegal move. */
export function positions(startFen: string, moves: string[]): string[] {
  const c = new Chess(startFen);
  return [c.fen(), ...moves.map((m) => { c.move(toInput(m)); return c.fen(); })];
}

function cleanEval(raw: unknown, fen: string): Eval | null {
  const e = raw as Eval | null;
  const k = e?.score?.kind;
  if (!e || (k !== 'cp' && k !== 'mate') || !Number.isFinite(e.score.value) || typeof e.move !== 'string') return null;
  try { new Chess(fen).move(toInput(e.move)); } catch { return null; }
  return { score: { kind: k, value: e.score.value }, move: e.move };
}

/** Saved data may be broken: an unusable game is dropped, an unusable evaluation becomes unknown. */
function clean(raw: unknown): GameRecord | null {
  const r = raw as GameRecord | null;
  if (!r || typeof r.id !== 'string' || !Number.isFinite(r.endedAt) || !Number.isInteger(r.level) || r.level < 1 || r.level > 10) return null;
  if ((r.userColor !== 'w' && r.userColor !== 'b') || !RESULTS.includes(r.result) || !REASONS.includes(r.reason)) return null;
  if (typeof r.startFen !== 'string' || !Array.isArray(r.moves) || !r.moves.length || !r.moves.every((m) => typeof m === 'string')) return null;
  let fens: string[];
  try { fens = positions(r.startFen, r.moves); } catch { return null; }
  const evals = Array.isArray(r.evals) ? r.evals : [];
  return {
    id: r.id, endedAt: r.endedAt, userColor: r.userColor, level: r.level, result: r.result, reason: r.reason,
    startFen: r.startFen, moves: r.moves, evals: fens.map((fen, i) => cleanEval(evals[i], fen)),
  };
}

/** Newest first. */
export function loadGames(s: Pick<Storage, 'getItem'>): GameRecord[] {
  let raw: unknown;
  try { raw = JSON.parse(s.getItem(GAMES_KEY) ?? '[]'); } catch { return []; }
  return Array.isArray(raw) ? raw.map(clean).filter((g) => g !== null).slice(0, MAX_GAMES) : [];
}

const write = (s: Pick<Storage, 'setItem'>, games: GameRecord[]) => {
  try { s.setItem(GAMES_KEY, JSON.stringify(games.slice(0, MAX_GAMES))); } catch { /* storage full or blocked: the game just isn't kept */ }
};

/** Adds a game, or updates it in place when it is already saved. */
export function saveGame(s: Pick<Storage, 'getItem' | 'setItem'>, g: GameRecord): void {
  const games = loadGames(s);
  const at = games.findIndex((x) => x.id === g.id);
  if (at >= 0) games[at] = g; else games.unshift(g);
  write(s, games);
}

export function removeGame(s: Pick<Storage, 'getItem' | 'setItem'>, id: string): void {
  write(s, loadGames(s).filter((g) => g.id !== id));
}
