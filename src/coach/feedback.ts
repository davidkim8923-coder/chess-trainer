import { Chess } from 'chess.js';
import { captureKind, forkTargets, hangingPieces, pieceNameWithSubject, pieceNamesAsObject } from '../core/tactics';
import { replay } from '../core/game';
import { uciToMove } from './hints';
import type { Color, Eval, Grade, Position, Score } from '../core/types';

export const GRADE_LABEL: Record<Grade, string> = { good: '좋은 수', inaccuracy: '부정확', mistake: '실수', blunder: '큰 실수' };

const isMate = (s: Score, sign: 1 | -1) => s.kind === 'mate' && Math.sign(s.value) === sign;

/** before: score with the user to move; after: score with the opponent to move. True if the move turned a not-already-lost position into a forced mate for the opponent. */
export function allowsMate(before: Score, after: Score): boolean {
  return !isMate(before, -1) && isMate(after, 1);
}

/** Centipawns from the user's view, clamped. `allowsMate` comes from {@link allowsMate}. */
export function gradeMove(beforeCp: number, afterCp: number, mateAllowed: boolean): Grade {
  if (mateAllowed) return 'blunder';
  const loss = beforeCp - afterCp;
  if (loss < 50) return 'good';
  if (loss < 150) return 'inaccuracy';
  if (loss < 300) return 'mistake';
  return 'blunder';
}

/** `line`: the game up to and including the move. */
type Mistake = { fenBefore: string; fenAfter: string; line?: Position; user: Color; before: Eval; after: Eval; byComputer?: boolean };

/**
 * Why a move was a mistake, most concrete reason first. `user` is the side that moved. With `byComputer` the text
 * speaks about the computer's move to the user, and never names the user's best reply: that is theirs to find.
 */
export function explainMistake(a: Mistake): string {
  if (repeats(a)) return `${a.byComputer ? '내' : '상대'}가 같은 모양을 3번째로 만들어 무승부로 끝낼 수 있어요`;
  if (allowsMate(a.before.score, a.after.score)) return `${a.byComputer ? '나' : '상대'}에게 체크메이트를 허용해요`;
  if (isMate(a.before.score, 1) && !isMate(a.after.score, -1)) return '체크메이트할 기회를 놓쳤어요';
  const was = hangingPieces(a.fenBefore, a.user);
  const target = a.after.move.slice(2, 4);
  const hangingNow = hangingPieces(a.fenAfter, a.user);
  if (hangingNow.includes(target)) {
    const name = (a.byComputer ? '컴퓨터의 ' : '') + pieceNameWithSubject(new Chess(a.fenAfter).get(target as never)!.type);
    if (was.includes(target)) return `노려지던 ${name} 그대로 잡혀요`;
    const kind = captureKind(a.fenAfter, a.after.move);
    if (kind === 'free') return `이 수로 ${name} 공짜로 잡혀요`;
    if (kind === 'cheaper') return `이 수로 ${name} 더 값싼 기물에게 잡혀요`;
  }
  return forked(a) ?? missed(a) ?? positional(a);
}

/** The best reply brings the same position about for the third time. */
function repeats(a: Mistake): boolean {
  if (!a.line || !a.after.move) return false;
  try { return replay({ ...a.line, moves: [...a.line.moves, a.after.move] }).isThreefoldRepetition(); } catch { return false; }
}

// Every reason below is a fact about the board after the engine's best move. What happens several moves later
// was tried too ("you lose a pawn in a few moves"), but a deeper search contradicted about a quarter of those.

/** The reply attacks two pieces at once. */
function forked(a: Mistake): string | null {
  const reply = sanOf(a.fenAfter, a.after.move);
  if (!reply) return null;
  const targets = forkTargets(a.fenAfter, a.after.move);
  if (targets.length < 2) return null;
  const chess = new Chess(a.fenAfter);
  const names = pieceNamesAsObject(targets.map((sq) => chess.get(sq as never)!.type));
  return a.byComputer ? `내가 컴퓨터의 ${names} 동시에 노릴 수 있어요` : `상대가 ${withRo(reply)} ${names} 동시에 노려요`;
}

/** What the best move would have gained. */
function missed(a: Mistake): string | null {
  const target = a.before.move.slice(2, 4);
  const victim = new Chess(a.fenBefore).get(target as never);
  const stillThere = new Chess(a.fenAfter).get(target as never)?.color === victim?.color;
  if (victim && stillThere) {
    const kind = captureKind(a.fenBefore, a.before.move);
    if (kind === 'free') return `공짜로 잡을 수 있던 ${pieceNamesAsObject([victim.type])} 놓쳤어요`;
    if (kind === 'cheaper') return `더 값진 ${pieceNamesAsObject([victim.type])} 잡을 기회를 놓쳤어요`;
  }
  return forkTargets(a.fenBefore, a.before.move).length >= 2 ? '두 기물을 동시에 노릴 기회를 놓쳤어요' : null;
}

/** Nothing clearer found: show the reply and what it does. */
function positional(a: Mistake): string {
  const castling = lostCastling(a) ? '이 수로 캐슬링을 할 수 없게 돼요' : '';
  const reply = sanOf(a.fenAfter, a.after.move);
  if (!reply) return castling || '더 좋은 수가 있었어요';
  const chess = new Chess(a.fenAfter);
  const { captured } = chess.move(uciToMove(a.after.move));
  if (a.byComputer) return castling || (captured ? `내가 컴퓨터의 ${pieceNamesAsObject([captured])} 잡을 수 있어요` : '더 좋은 수가 있었어요');
  const was = hangingPieces(a.fenAfter, a.user);
  const attacked = hangingPieces(chess.fen(), a.user).filter((sq) => !was.includes(sq));
  const effect = captured ? ` — 내 ${pieceNamesAsObject([captured])} 잡아요`
    : attacked.length ? ` — 내 ${pieceNamesAsObject(attacked.map((sq) => chess.get(sq as never)!.type))} 노려요`
    : chess.inCheck() ? ' — 체크예요' : '';
  return `${castling ? `${castling}. ` : ''}상대의 가장 좋은 응수: ${reply}${effect}`;
}

function lostCastling(a: Mistake): boolean {
  const rights = (fen: string) => (fen.split(' ')[2] ?? '').replace(a.user === 'w' ? /[^KQ]/g : /[^kq]/g, '');
  if (!rights(a.fenBefore) || rights(a.fenAfter)) return false;
  // Castling itself uses the right up: the king is then two files away from where it stood.
  const kingFile = new Chess(a.fenAfter).findPiece({ type: 'k', color: a.user })[0][0];
  return kingFile !== 'g' && kingFile !== 'c';
}

function sanOf(fen: string, uci: string): string {
  try { return new Chess(fen).move(uciToMove(uci)).san; } catch { return ''; }
}

/** "Ra3으로", "Nc2로": the particle follows how the last digit or letter is read aloud. Check marks are left out. */
function withRo(san: string): string {
  const s = san.replace(/[+#]/g, '');
  return s + (/[36QO]$/.test(s) ? '으로' : '로');
}
