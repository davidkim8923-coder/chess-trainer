import { Chess } from 'chess.js';
import { expect, test } from 'vitest';
import type { EngineLine, Score } from '../src/core/types';
import { userCp } from '../src/core/score';
import { GRADE_LABEL, allowsMate, explainMistake, gradeMove } from '../src/coach/feedback';

const L = (move: string, score: Score = { kind: 'cp', value: 0 }): EngineLine => ({ multipv: 1, depth: 12, score, move, pv: [move] });
const mate = (value: number): Score => ({ kind: 'mate', value });

test('grade thresholds', () => {
  expect(gradeMove(100, 80, false)).toBe('good');
  expect(gradeMove(100, 0, false)).toBe('inaccuracy');
  expect(gradeMove(100, -100, false)).toBe('mistake');
  expect(gradeMove(100, -250, false)).toBe('blunder');
  expect(gradeMove(0, 0, true)).toBe('blunder');
});
test('labels', () => {
  expect(GRADE_LABEL).toEqual({ good: '좋은 수', inaccuracy: '부정확', mistake: '실수', blunder: '큰 실수' });
});
test('still mating is good', () => {
  expect(gradeMove(userCp(mate(3), 'w', 'w'), userCp(mate(-2), 'b', 'w'), false)).toBe('good');
});
test('already lost position is not a blunder', () => {
  const before = mate(-2), after = mate(1);
  expect(allowsMate(before, after)).toBe(false);
  expect(gradeMove(userCp(before, 'w', 'w'), userCp(after, 'b', 'w'), allowsMate(before, after))).toBe('good');
});
test('allowing mate from an ok position', () => {
  expect(allowsMate({ kind: 'cp', value: 20 }, mate(2))).toBe(true);
  expect(allowsMate({ kind: 'cp', value: 20 }, { kind: 'cp', value: 900 })).toBe(false);
});

test('reason: allows mate', () => {
  expect(explainMistake({ fenBefore: 'x', fenAfter: 'x', user: 'w', before: L('e2e4'), after: L('d8h4', mate(1)) })).toBe('상대에게 체크메이트를 허용해요');
});
test('reason: missed mate', () => {
  expect(explainMistake({ fenBefore: 'x', fenAfter: 'x', user: 'w', before: L('d1h5', mate(2)), after: L('e7e6', { kind: 'cp', value: -300 }) })).toBe('체크메이트할 기회를 놓쳤어요');
});
test('reason: piece left en prise', () => {
  expect(explainMistake({
    fenBefore: '4k3/8/8/4p3/8/7N/8/4K3 w - - 0 1', fenAfter: '4k3/8/8/4p3/5N2/8/8/4K3 b - - 1 1',
    user: 'w', before: L('h3g5'), after: L('e5f4', { kind: 'cp', value: 300 }),
  })).toBe('이 수로 나이트가 공짜로 잡혀요');
});
test('reason: fallback', () => {
  expect(explainMistake({ fenBefore: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', fenAfter: 'rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq - 0 1', user: 'w', before: L('e2e4'), after: L('e7e5', { kind: 'cp', value: 200 }) })).toBe('상대의 가장 좋은 응수: e5');
});

test('reason: piece that was already attacked is left to be taken', () => {
  // White bishop c4 is attacked by the d5 pawn; castling ignores it and d5xc4 wins it.
  expect(explainMistake({
    fenBefore: 'rnb1kbnr/ppp1qppp/8/3pp3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4',
    fenAfter: 'rnb1kbnr/ppp1qppp/8/3pp3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 1 4',
    user: 'w', before: L('c4d5'), after: L('d5c4', { kind: 'cp', value: 250 }),
  })).toBe('노려지던 비숍이 그대로 잡혀요');
});
test('reason: a defended piece lost to a cheaper one is not called free', () => {
  expect(explainMistake({
    fenBefore: '4k3/8/4p3/8/8/4P3/8/3QK3 w - - 0 1', fenAfter: '4k3/8/4p3/3Q4/4P3/8/8/4K3 b - - 1 1',
    user: 'w', before: L('d1d2'), after: L('e6d5', { kind: 'cp', value: 700 }),
  })).toBe('이 수로 퀸이 더 값싼 기물에게 잡혀요');
});
test('reason: an even trade on a hanging square makes no claim about losing it', () => {
  // The knight on d5 is attacked by a pawn and a knight; the engine takes with the knight.
  expect(explainMistake({
    fenBefore: '4k3/8/4pn2/8/4P3/2N5/8/4K3 w - - 0 1', fenAfter: '4k3/8/4pn2/3N4/4P3/8/8/4K3 b - - 1 1',
    user: 'w', before: L('e1e2'), after: L('f6d5', { kind: 'cp', value: 200 }),
  })).toBe('상대의 가장 좋은 응수: Nxd5 — 내 나이트를 잡아요');
});

// --- reasons beyond the next capture ---
const cp = (value: number): Score => ({ kind: 'cp', value });
const reason = (fenBefore: string, played: string, before: string, after: string, extra: { byComputer?: boolean } = {}) => {
  const c = new Chess(fenBefore);
  const user = c.turn();
  c.move({ from: played.slice(0, 2), to: played.slice(2, 4) });
  return explainMistake({ fenBefore, fenAfter: c.fen(), user, before: { move: before, score: cp(100) }, after: { move: after, score: cp(300) }, ...extra });
};
const FORK = '4k3/8/8/8/1n6/8/P6P/R3K3 w - - 0 1';

test('reason: the reply attacks two pieces at once', () => {
  expect(reason(FORK, 'h2h3', 'e1d2', 'b4c2')).toBe('상대가 Nc2로 킹과 룩을 동시에 노려요');
  expect(reason(FORK, 'h2h3', 'e1d2', 'b4c2', { byComputer: true })).toBe('내가 컴퓨터의 킹과 룩을 동시에 노릴 수 있어요');
});
test('reason: the reply takes something', () => {
  // An even trade: said as a fact, without calling the pawn lost.
  const fen = '4k3/8/2p5/3p4/4P3/3P4/8/4K3 w - - 0 1';
  expect(reason(fen, 'e1e2', 'e4d5', 'd5e4')).toBe('상대의 가장 좋은 응수: dxe4 — 내 폰을 잡아요');
  expect(reason(fen, 'e1e2', 'e4d5', 'd5e4', { byComputer: true })).toBe('내가 컴퓨터의 폰을 잡을 수 있어요');
});
test('reason: missed a free piece', () => {
  expect(reason('4k3/8/8/3r4/8/8/8/3QK3 w - - 0 1', 'd1c1', 'd1d5', 'e8e7')).toBe('공짜로 잡을 수 있던 룩을 놓쳤어요');
});
test('reason: taking the same piece another way is not missing it', () => {
  expect(reason('4k3/8/8/3r4/8/5B2/8/3QK3 w - - 0 1', 'f3d5', 'd1d5', 'e8e7')).not.toContain('놓쳤어요');
});
test('reason: missed a fork', () => {
  expect(reason('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1e2', 'b5c7', 'a8a5')).toBe('두 기물을 동시에 노릴 기회를 놓쳤어요');
});
test('reason: castling is given up', () => {
  expect(reason('4k3/7p/8/8/8/8/P7/4K2R w K - 0 1', 'e1e2', 'e1g1', 'h7h6')).toBe('이 수로 캐슬링을 할 수 없게 돼요. 상대의 가장 좋은 응수: h6');
  expect(reason('4k3/7p/8/8/8/8/P7/4K2R w K - 0 1', 'e1g1', 'a2a3', 'h7h6')).not.toContain('캐슬링을 할 수 없게');
});
test('reason: the reply is shown with what it does', () => {
  expect(reason('4k3/8/8/8/8/8/3P3r/R3K3 w - - 0 1', 'd2d3', 'e1d1', 'h2h1')).toBe('상대의 가장 좋은 응수: Rh1+ — 체크예요');
  // The bishop now eyes the undefended knight on b2.
  expect(reason('4kb2/8/8/8/8/8/1N5P/4K3 w - - 0 1', 'h2h3', 'b2c4', 'f8g7')).toBe('상대의 가장 좋은 응수: Bg7 — 내 나이트를 노려요');
});
test('reason: a computer move never gives away my best reply', () => {
  expect(reason('4kb2/8/8/8/8/8/1N5P/4K3 w - - 0 1', 'h2h3', 'b2c4', 'f8g7', { byComputer: true })).toBe('더 좋은 수가 있었어요');
});
test('reason: a quiet reply, and no reply at all', () => {
  const a = { fenBefore: FORK, fenAfter: '4k3/8/8/8/1n6/7P/P7/R3K3 b - - 0 1', user: 'w' as const, before: { score: cp(0), move: 'e1d2' } };
  expect(explainMistake({ ...a, after: { score: cp(300), move: 'b4d5' } })).toBe('상대의 가장 좋은 응수: Nd5');
  expect(explainMistake({ ...a, after: { score: cp(300), move: '' } })).toBe('더 좋은 수가 있었어요');
});
