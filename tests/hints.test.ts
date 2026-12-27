import { expect, test } from 'vitest';
import type { EngineLine, Score } from '../src/core/types';
import { buildHint } from '../src/coach/hints';

const L = (move: string, score: Score = { kind: 'cp', value: 0 }): EngineLine => ({ multipv: 1, depth: 12, score, move, pv: [move] });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FOOL = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';

test('mate in one', () => {
  expect(buildHint(FOOL, L('d8h4', { kind: 'mate', value: 1 }), 'b')).toEqual({
    category: 'mate', direction: '체크메이트할 수 있어요!', pieceSquare: 'd8', move: { from: 'd8', to: 'h4' }, reason: '이 수로 메이트를 향해 가요',
  });
});
test('mate in n', () => {
  expect(buildHint(FOOL, L('d8h4', { kind: 'mate', value: 3 }), 'b').direction).toBe('3수 안에 메이트가 있어요');
});
test('save a hanging piece', () => {
  const h = buildHint('4k3/8/8/3n4/8/8/8/3QK3 b - - 0 1', L('d5b4'), 'b');
  expect([h.category, h.direction, h.pieceSquare, h.reason]).toEqual(['save-piece', '상대가 내 기물을 노리고 있어요', 'd5', '노려지는 기물을 지켜요']);
});
test('win a free piece', () => {
  const h = buildHint('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', L('d1d5'), 'w');
  expect([h.category, h.direction, h.reason]).toEqual(['win-material', '공짜로 잡을 수 있는 기물이 있어요', '상대 기물을 공짜로 잡아요']);
});
test('fork', () => {
  const h = buildHint('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', L('b5c7'), 'w');
  expect([h.category, h.direction, h.reason]).toEqual(['fork', '한 기물로 두 개를 동시에 노릴 수 있어요', '두 기물을 동시에 노려요']);
});
test('develop in the opening', () => {
  const h = buildHint(START, L('g1f3'), 'w');
  expect([h.category, h.direction, h.reason]).toEqual(['develop', '아직 안 움직인 기물을 키워보세요', '기물을 전투에 참여시켜요']);
});
test('general fallback', () => {
  const h = buildHint('4k3/8/8/8/8/8/8/R3K3 w - - 0 30', L('a1a7'), 'w');
  expect([h.category, h.direction, h.reason]).toEqual(['general', '특별한 전술은 없어요. 기물을 더 좋은 칸으로 옮겨보세요', '엔진이 가장 좋다고 보는 수예요']);
});
test('promotion move keeps the piece', () => {
  expect(buildHint('8/P7/8/8/8/8/8/k6K w - - 0 1', L('a7a8q'), 'w').move).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
});
test('a capture that can be answered by a recapture is not called free', () => {
  // exd5 takes the queen, exd5 takes the pawn back: a good trade, not a free piece.
  const h = buildHint('4k3/8/4p3/3q4/4P3/5K2/8/8 w - - 0 1', L('e4d5'), 'w');
  expect([h.category, h.direction, h.reason]).toEqual(['win-trade', '더 값진 기물을 잡을 기회가 있어요', '내 기물보다 더 값진 기물을 잡아요']);
});
test('a recapturable capture with a piece that is not cheaper makes no material claim', () => {
  // The d5 knight hangs to the e4 pawn, but the engine line takes it with the rook.
  expect(buildHint('4k3/8/4p3/3n4/4P3/8/8/3RK3 w - - 0 30', L('d1d5'), 'w').category).toBe('general');
});
test('a piece whose only defender is pinned is free', () => {
  // The d7 bishop is pinned to the king by the rook, so it cannot take back on c6.
  expect(buildHint('3k4/3b4/2n5/1P6/8/8/8/3RK3 w - - 0 30', L('b5c6'), 'w').category).toBe('win-material');
});
