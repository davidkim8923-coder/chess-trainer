import { Chess } from 'chess.js';
import { allowsMate, explainMistake, gradeMove } from '../coach/feedback';
import { buildHint, uciToMove } from '../coach/hints';
import { userCp } from '../core/score';
import type { Color, Eval, Grade, Position } from '../core/types';
import type { GameRecord } from '../progress/games';

export interface ReviewStep {
  san: string; uci: string; moveNumber: number; color: Color; byUser: boolean;
  fenBefore: string; fenAfter: string;
  /** null while an evaluation is missing. */
  grade: Grade | null; text: string;
  best: Eval | null; bestSan: string; bestReason: string; isBest: boolean;
}

/** The evaluation of a finished position, which an engine has no move for; null when play can go on. */
export function terminalEval(fen: string): Eval | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { score: { kind: 'mate', value: 0 }, move: '' };
  if (c.isStalemate() || c.isInsufficientMaterial() || c.isDrawByFiftyMoves()) return { score: { kind: 'cp', value: 0 }, move: '' };
  return null;
}

/** The final position's evaluation, when the way the game ended already settles it. */
export function finalEval(r: GameRecord, fen: string): Eval | null {
  return r.reason === 'threefold' ? { score: { kind: 'cp', value: 0 }, move: '' } : terminalEval(fen);
}

export function gradeStep(a: { fenBefore: string; fenAfter: string; line?: Position; mover: Color; before: Eval; after: Eval; byComputer: boolean }): { grade: Grade; text: string } {
  const other: Color = a.mover === 'w' ? 'b' : 'w';
  const grade = gradeMove(userCp(a.before.score, a.mover, a.mover), userCp(a.after.score, other, a.mover), allowsMate(a.before.score, a.after.score));
  if (grade !== 'mistake' && grade !== 'blunder') return { grade, text: '' };
  // No best reply and no mate: the move ended the game in a draw.
  if (!a.after.move && a.after.score.kind === 'cp') return { grade, text: '유리하던 판이 무승부로 끝났어요' };
  return { grade, text: explainMistake({ ...a, user: a.mover }) };
}

/** Replays a saved game and grades every move of both sides with the saved evaluations. */
export function buildReview(r: GameRecord): ReviewStep[] {
  const chess = new Chess(r.startFen);
  return r.moves.map((uci, i) => {
    const fenBefore = chess.fen();
    const color = chess.turn();
    const moveNumber = chess.moveNumber();
    const san = chess.move(uciToMove(uci)).san;
    const fenAfter = chess.fen();
    const byUser = color === r.userColor;
    const best = r.evals[i] ?? null;
    const after = r.evals[i + 1] ?? (i === r.moves.length - 1 ? finalEval(r, fenAfter) : null);
    const graded = best && after ? gradeStep({ fenBefore, fenAfter, line: { startFen: r.startFen, moves: r.moves.slice(0, i + 1) }, mover: color, before: best, after, byComputer: !byUser }) : { grade: null, text: '' };
    return {
      san, uci, moveNumber, color, byUser, fenBefore, fenAfter, ...graded, best, isBest: best?.move === uci,
      bestSan: best ? new Chess(fenBefore).move(uciToMove(best.move)).san : '',
      bestReason: best ? buildHint(fenBefore, best, color).reason : '',
    };
  });
}
