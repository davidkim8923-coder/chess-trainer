import { expect, test } from 'vitest';
import { fenAfter } from './fake-engine';
import { buildReview, terminalEval } from '../src/review/review';
import type { GameRecord } from '../src/progress/games';
import type { Eval } from '../src/core/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const cp = (value: number, move: string): Eval => ({ score: { kind: 'cp', value }, move });
const rec = (moves: string, evals: (Eval | null)[], over: Partial<GameRecord> = {}): GameRecord => ({
  id: 'g', endedAt: 1, userColor: 'w', level: 1, result: 'loss', reason: 'resign', startFen: START, moves: moves.split(' '), evals, ...over,
});

test('steps carry position, move text and grades for both sides', () => {
  const steps = buildReview(rec('e2e4 f7f6 d2d4', [cp(30, 'e2e4'), cp(-20, 'e7e5'), cp(200, 'd2d4'), cp(-200, 'e7e6')]));
  expect(steps.map((s) => [s.san, s.moveNumber, s.color, s.byUser, s.grade])).toEqual([
    ['e4', 1, 'w', true, 'good'], ['f6', 1, 'b', false, 'mistake'], ['d4', 2, 'w', true, 'good'],
  ]);
  expect(steps[1].fenBefore).toBe(fenAfter('e2e4'));
  expect(steps[1].fenAfter).toBe(fenAfter('e2e4 f7f6'));
  expect(steps[1].bestSan).toBe('e5');
  expect(steps[0].isBest).toBe(true);
  expect(steps[1].isBest).toBe(false);
});
test('a move without both evaluations has no grade', () => {
  const steps = buildReview(rec('e2e4 e7e5', [cp(30, 'e2e4'), null, cp(20, 'g1f3')]));
  expect(steps.map((s) => s.grade)).toEqual([null, null]);
});
test('checkmate on the board: the mating move is good, the move before it a blunder', () => {
  const steps = buildReview(rec('f2f3 e7e5 g2g4 d8h4', [cp(20, 'e2e4'), cp(80, 'e7e5'), cp(-80, 'd2d4'), { score: { kind: 'mate', value: 1 }, move: 'd8h4' }, null], { reason: 'checkmate' }));
  expect(steps[2]).toMatchObject({ grade: 'blunder', text: '상대에게 체크메이트를 허용해요' });
  expect(steps[3]).toMatchObject({ grade: 'good', byUser: false });
});
test('the computer is not called "opponent" of itself', () => {
  const steps = buildReview(rec('f2f3 e7e5 g2g4 d8h4', [cp(20, 'e2e4'), cp(80, 'e7e5'), cp(-80, 'd2d4'), { score: { kind: 'mate', value: 1 }, move: 'd8h4' }, null], { userColor: 'b' }));
  expect(steps[2]).toMatchObject({ byUser: false, text: '나에게 체크메이트를 허용해요' });
  const hang = buildReview(rec('d2d4 d8g5', [cp(20, 'd2d4'), cp(-20, 'd7d5'), cp(900, 'c1g5')], { startFen: 'rnbqkbnr/pppp1ppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' }));
  expect(hang[1]).toMatchObject({ grade: 'blunder', text: '이 수로 컴퓨터의 퀸이 공짜로 잡혀요' });
});
test('giving away a won game by stalemate is a blunder with its own reason', () => {
  const steps = buildReview(rec('e6f7', [cp(900, 'e6e7'), null], { startFen: '7k/8/4Q3/6K1/8/8/8/8 w - - 0 1', reason: 'stalemate', result: 'draw' }));
  expect(steps[0]).toMatchObject({ grade: 'blunder', text: '유리하던 판이 무승부로 끝났어요' });
});
test('terminalEval', () => {
  expect(terminalEval(START)).toBeNull();
  expect(terminalEval(fenAfter('f2f3 e7e5 g2g4 d8h4'))?.score).toEqual({ kind: 'mate', value: 0 });
  expect(terminalEval('7k/5Q2/8/6K1/8/8/8/8 b - - 1 1')?.score).toEqual({ kind: 'cp', value: 0 });
});
test('a draw by repetition counts as finished although the position itself is not', () => {
  const back = 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8';
  const steps = buildReview(rec(back, [...back.split(' ').slice(0, 7).map((m) => cp(0, m)), cp(400, 'e7e5'), null], { reason: 'threefold', result: 'draw' }));
  expect(steps[7].grade).toBe('blunder');
});
