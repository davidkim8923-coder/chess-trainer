import { Chess, type PieceSymbol, type Square as CjsSquare } from 'chess.js';
import type { Color, Square } from './types';

const VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NAMES: Record<PieceSymbol, string> = { p: '폰이', n: '나이트가', b: '비숍이', r: '룩이', q: '퀸이', k: '킹이' };

const NOUNS: Record<PieceSymbol, string> = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
/** "킹과 룩을", "폰 둘을": most valuable first, equal pieces counted. */
export function pieceNamesAsObject(types: PieceSymbol[]): string {
  const rank = (t: PieceSymbol) => (t === 'k' ? 100 : VALUES[t]);
  const names = [...new Set(types)].sort((a, b) => rank(b) - rank(a)).map((t) => {
    const n = types.filter((x) => x === t).length;
    return n === 1 ? NOUNS[t] : `${NOUNS[t]} ${['둘', '셋', '넷'][n - 2] ?? '여럿'}`;
  });
  // The particle follows the last letter: a consonant, or a vowel as in 나이트.
  const open = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 === 0;
  return names.map((w, i) => w + (i < names.length - 1 ? (open(w) ? '와' : '과') : open(w) ? '를' : '을')).join(' ');
}

export const pieceValue = (t: PieceSymbol): number => VALUES[t];
export const pieceNameWithSubject = (t: PieceSymbol): string => NAMES[t];
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

const kingOf = (chess: Chess, c: Color) => chess.findPiece({ type: 'k', color: c })[0];

/**
 * The board after the piece on `from` takes on `to`, whoever's turn it is; null if that exposes its own king.
 * A check that is already there only rules the capture out if it is made at once (`now`).
 */
function take(chess: Chess, from: CjsSquare, to: CjsSquare, now = false): Chess | null {
  const piece = chess.get(from)!;
  const after = new Chess(chess.fen(), { skipValidation: true });
  after.remove(from);
  after.remove(to);
  after.put(piece, to);
  const king = kingOf(after, piece.color);
  if (!king) return after;
  const checkers = after.attackers(king, other(piece.color));
  const before = now || piece.type === 'k' ? [] : chess.attackers(king, other(piece.color));
  return checkers.some((sq) => !before.includes(sq)) ? null : after;
}

const canTakeBack = (after: Chess, sq: CjsSquare, c: Color) => after.attackers(sq, c).some((d) => take(after, d, sq, true));

function isHanging(chess: Chess, sq: CjsSquare): boolean {
  const piece = chess.get(sq);
  if (!piece || piece.type === 'k') return false;
  return chess.attackers(sq, other(piece.color)).some((a) => {
    const after = take(chess, a, sq);
    return after && ((VALUES[chess.get(a)!.type] || 100) < VALUES[piece.type] || !canTakeBack(after, sq, piece.color));
  });
}

/** Non-king pieces of `color` that the opponent attacks and that are undefended or attacked by a cheaper piece. Pinned pieces neither attack nor defend. */
export function hangingPieces(fen: string, color: Color): Square[] {
  const chess = new Chess(fen);
  const out: Square[] = [];
  for (const row of chess.board()) for (const p of row) {
    if (p && p.color === color && isHanging(chess, p.square)) out.push(p.square);
  }
  return out;
}

/** After `move` (uci), enemy squares the moved piece attacks that are worth attacking: the king, a more valuable piece, or an undefended one. Empty if the moved piece itself hangs. */
export function forkTargets(fen: string, move: string): Square[] {
  const chess = new Chess(fen);
  let m;
  try { m = chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }); } catch { return []; }
  if (isHanging(chess, m.to)) return [];
  const mover = chess.get(m.to)!;
  const targets: Square[] = [];
  for (const row of chess.board()) for (const p of row) {
    if (!p || p.color === mover.color) continue;
    if (!chess.attackers(p.square, mover.color).includes(m.to)) continue;
    if (p.type === 'k') { targets.push(p.square); continue; }
    const after = take(chess, m.to, p.square);
    if (after && (VALUES[p.type] > VALUES[mover.type] || !canTakeBack(after, p.square, p.color))) targets.push(p.square);
  }
  return targets;
}

/**
 * What a capture (uci) costs the side making it. 'free': nothing can take back on that square.
 * 'cheaper': it can be taken back, but the captured piece was worth more. 'even': any other capture.
 */
export function captureKind(fen: string, move: string): 'free' | 'cheaper' | 'even' | null {
  const chess = new Chess(fen);
  let m;
  try { m = chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }); } catch { return null; }
  if (!m.captured) return null;
  if (!chess.moves({ verbose: true }).some((r) => r.to === m.to)) return 'free';
  return VALUES[m.captured] > VALUES[m.promotion ?? m.piece] ? 'cheaper' : 'even';
}
