import { Chess } from 'chess.js';
import { captureKind, forkTargets, hangingPieces } from '../core/tactics';
import type { Color, Eval, Hint, HintCategory, MoveInput } from '../core/types';

const REASON: Record<HintCategory, string> = {
  mate: '이 수로 메이트를 향해 가요',
  'save-piece': '노려지는 기물을 지켜요',
  'win-material': '상대 기물을 공짜로 잡아요',
  'win-trade': '내 기물보다 더 값진 기물을 잡아요',
  fork: '두 기물을 동시에 노려요',
  develop: '기물을 전투에 참여시켜요',
  general: '엔진이 가장 좋다고 보는 수예요',
};
const DIRECTION: Record<Exclude<HintCategory, 'mate'>, string> = {
  'save-piece': '상대가 내 기물을 노리고 있어요',
  'win-material': '공짜로 잡을 수 있는 기물이 있어요',
  'win-trade': '더 값진 기물을 잡을 기회가 있어요',
  fork: '한 기물로 두 개를 동시에 노릴 수 있어요',
  develop: '아직 안 움직인 기물을 키워보세요',
  general: '특별한 전술은 없어요. 기물을 더 좋은 칸으로 옮겨보세요',
};

export function uciToMove(uci: string): MoveInput {
  const m: MoveInput = { from: uci.slice(0, 2), to: uci.slice(2, 4) };
  if (uci.length > 4) m.promotion = uci[4] as MoveInput['promotion'];
  return m;
}

function classify(fen: string, best: Eval, user: Color): HintCategory {
  if (best.score.kind === 'mate' && best.score.value > 0) return 'mate';
  const chess = new Chess(fen);
  const mv = uciToMove(best.move);
  const mine = hangingPieces(fen, user);
  const played = chess.move(mv);
  if (mine.length) {
    const stillHanging = hangingPieces(chess.fen(), user);
    if (mine.some((sq) => sq === mv.from || !stillHanging.includes(sq))) return 'save-piece';
  }
  const opp: Color = user === 'w' ? 'b' : 'w';
  if (played.captured && hangingPieces(fen, opp).includes(mv.to)) {
    const kind = captureKind(fen, best.move);
    if (kind === 'free') return 'win-material';
    if (kind === 'cheaper') return 'win-trade';
  }
  if (forkTargets(fen, best.move).length >= 2) return 'fork';
  const backRank = user === 'w' ? '1' : '8';
  if (new Chess(fen).moveNumber() <= 12 && (played.piece === 'n' || played.piece === 'b') && mv.from[1] === backRank) return 'develop';
  return 'general';
}

/** Turns the engine's best move into a three-stage hint. Only says what the board facts support. */
export function buildHint(fen: string, best: Eval, user: Color): Hint {
  const category = classify(fen, best, user);
  const move = uciToMove(best.move);
  const direction = category === 'mate'
    ? (best.score.value === 1 ? '체크메이트할 수 있어요!' : `${best.score.value}수 안에 메이트가 있어요`)
    : DIRECTION[category];
  return { category, direction, pieceSquare: move.from, move, reason: REASON[category] };
}
