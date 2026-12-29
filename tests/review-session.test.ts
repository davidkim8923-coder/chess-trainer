import { expect, test } from 'vitest';
import { FakeEngine, fenAfter, line } from './fake-engine';
import { ReviewSession, type ReviewView } from '../src/review/session';
import type { GameRecord } from '../src/progress/games';
import type { Eval } from '../src/core/types';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const mv = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4) });
const cp = (value: number, move: string): Eval => ({ score: { kind: 'cp', value }, move });
// 1. e4 (good) e5 (good) 2. Ba6 (blunder) bxa6 (good) 3. a3 (mistake) Nf6 (good)
const MOVES = 'e2e4 e7e5 f1a6 b7a6 a2a3 g8f6';
const EVALS = [cp(30, 'e2e4'), cp(-30, 'e7e5'), cp(30, 'g1f3'), cp(400, 'b7a6'), cp(-400, 'd2d4'), cp(600, 'd7d5'), cp(-600, 'd2d4')];

function open(over: Partial<GameRecord> = {}, engine = new FakeEngine()) {
  const saved: GameRecord[] = [];
  const views: ReviewView[] = [];
  const record: GameRecord = { id: 'g', endedAt: 1, userColor: 'w', level: 1, result: 'loss', reason: 'resign', startFen: START, moves: MOVES.split(' '), evals: EVALS, ...over };
  const r = new ReviewSession({
    record, onChange: (v) => views.push(v), onFilled: (g) => saved.push(g),
    analyze: async (pos) => (await engine.analyze(pos, { depth: 12 }, { limit: false }))[0] ?? null,
  });
  return { r, engine, saved, views };
}

test('opens at the start; steps stay inside the game', () => {
  const { r } = open();
  expect(r.view()).toMatchObject({ index: 0, total: 6, mistakes: 1, blunders: 1, step: null });
  expect(r.view().board).toMatchObject({ fen: START, userColor: 'w', lastMove: null });
  r.go(-1); expect(r.view().index).toBe(0);
  r.go(1);
  expect(r.view().board).toMatchObject({ fen: fenAfter('e2e4'), lastMove: { from: 'e2', to: 'e4' } });
  expect(r.view().board.dests.size).toBe(0);
  r.go(99); expect(r.view().index).toBe(6);
});
test('next mistake visits only my mistakes and says when none is left', () => {
  const { r } = open();
  r.nextMistake(); expect(r.view().index).toBe(3);
  expect(r.view().hasNextMistake).toBe(true);
  r.nextMistake(); expect(r.view().index).toBe(5);
  expect(r.view().hasNextMistake).toBe(false);
  r.nextMistake(); expect(r.view().index).toBe(5);
});
test('the answer shows an arrow on the position before the move', () => {
  const { r } = open();
  r.nextMistake(); r.showAnswer();
  expect(r.view().board).toMatchObject({ fen: fenAfter('e2e4 e7e5'), hint: { arrow: { from: 'g1', to: 'f3' } } });
  expect(r.view().answer).toMatch(/^추천 수: Nf3 — /);
  r.go(4);
  expect(r.view().answer).toBeNull();
  expect(r.view().board.hint).toBeNull();
});
test('retry: only for my own moves that were not good', () => {
  const { r } = open();
  r.go(1); expect(r.view().canRetry).toBe(false);
  r.go(2); expect(r.view().canRetry).toBe(false);
  r.go(3); expect(r.view().canRetry).toBe(true);
  r.startRetry();
  expect(r.view().board.fen).toBe(fenAfter('e2e4 e7e5'));
  expect(r.view().board.phase).toBe('user-turn');
  expect(r.view().board.dests.get('g1')).toContain('f3');
});
test('retry: the recommended move is right without asking the engine', async () => {
  const { r, engine } = open();
  r.go(3); r.startRetry();
  await r.tryMove(mv('g1f3'));
  expect(r.view().retry).toMatchObject({ state: 'right' });
  expect(engine.calls).toHaveLength(0);
});
test('retry: another good move is right too, a bad one is not', async () => {
  const { r, engine } = open();
  engine.respond(fenAfter('e2e4 e7e5 b1c3'), [line('g8f6', -10)]);
  engine.respond(fenAfter('e2e4 e7e5 d1h5'), [line('b8c6', 250)]);
  r.go(3); r.startRetry();
  await r.tryMove(mv('d1h5'));
  expect(r.view().retry).toMatchObject({ state: 'wrong', grade: 'mistake' });
  expect(r.view().board.fen).toBe(fenAfter('e2e4 e7e5 d1h5'));
  r.startRetry();
  await r.tryMove(mv('b1c3'));
  expect(r.view().retry).toMatchObject({ state: 'right' });
  expect(r.view().retry!.text).toContain('추천 수');
});
test('retry: the move played in the game is wrong again, without the engine', async () => {
  const { r, engine } = open();
  r.go(3); r.startRetry();
  await r.tryMove(mv('f1a6'));
  expect(r.view().retry).toMatchObject({ state: 'wrong', grade: 'blunder' });
  expect(engine.calls).toHaveLength(0);
});
test('retry: moving on while the engine thinks drops the late answer', async () => {
  const { r, engine } = open();
  engine.holdWhen(() => true);
  r.go(3); r.startRetry();
  const p = r.tryMove(mv('b1c3'));
  await new Promise((x) => setTimeout(x, 0));
  expect(r.view().retry?.state).toBe('checking');
  r.go(5);
  engine.release(); await p;
  expect(r.view()).toMatchObject({ index: 5, retry: null });
});
test('retry: an engine failure is reported and can be left', async () => {
  const { r, engine } = open();
  engine.failWith = new Error('x');
  r.go(3); r.startRetry();
  await r.tryMove(mv('b1c3'));
  expect(r.view().retry).toMatchObject({ state: 'failed' });
  r.go(1); expect(r.view().index).toBe(1);
});
test('missing evaluations are filled in and saved', async () => {
  const { r, saved, engine } = open({ evals: [...EVALS.slice(0, 5), null, null] });
  expect(r.view().steps.map((s) => s.grade)).toEqual(['good', 'good', 'blunder', 'good', null, null]);
  engine.respond(fenAfter('e2e4 e7e5 f1a6 b7a6 a2a3'), [line('d7d5', 600)]);
  engine.respond(fenAfter(MOVES), [line('d2d4', -600)]);
  await r.fill();
  expect(r.view().steps.map((s) => s.grade)).toEqual(['good', 'good', 'blunder', 'good', 'mistake', 'good']);
  expect(saved.at(-1)!.evals.every(Boolean)).toBe(true);
});
test('a closed review stops filling and stays quiet', async () => {
  const { r, saved, views, engine } = open({ evals: Array(7).fill(null) });
  engine.holdWhen(() => true);
  const p = r.fill();
  await new Promise((x) => setTimeout(x, 0));
  const n = views.length;
  r.close(); engine.release(); await p;
  expect(engine.calls).toHaveLength(1);
  expect(views).toHaveLength(n);
  expect(saved).toHaveLength(0);
});
test('a failed fill keeps the rest usable', async () => {
  const { r, engine } = open({ evals: Array(7).fill(null) });
  engine.failWith = new Error('x');
  await r.fill();
  expect(r.view().fillFailed).toBe(true);
  r.go(1); expect(r.view().step?.san).toBe('e4');
});
test('ask AI: my move asks about the position before it, a computer move about the one after', () => {
  const { r } = open();
  r.go(3);
  expect(r.askAiText()).toContain(`- 현재 판(FEN): ${fenAfter('e2e4 e7e5')}`);
  expect(r.askAiText()).toContain('- 수순(PGN): 1. e4 e5\n');
  expect(r.askAiText()).toContain('- 여기서 내가 둔 수: Ba6 (큰 실수');
  expect(r.askAiText()).toContain('- 엔진 추천 수: Nf3 (평가 +0.30, 내 기준)');
  r.go(4);
  expect(r.askAiText()).toContain(`- 현재 판(FEN): ${fenAfter('e2e4 e7e5 f1a6 b7a6')}`);
  expect(r.askAiText()).toContain('- 컴퓨터가 방금 둔 수: bxa6 (좋은 수)');
  expect(r.askAiText()).toContain('- 엔진 추천 수: d4 (평가 -4.00, 내 기준)');
  r.go(0);
  expect(r.askAiText()).not.toContain('둔 수:');
});

// The start position comes back after every four knight moves; the third time is a draw.
const SHUFFLE = 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1'.split(' ');
test('missing evaluations and tries are looked at with the moves that led there', async () => {
  const moves = [...SHUFFLE, 'e7e5'];
  const evals = [...moves.map(() => cp(0, 'a2a3')), null].map((e, i) => (e && i % 2 ? cp(0, 'a7a6') : e));
  evals[6] = cp(500, 'e2e4');
  evals[7] = cp(0, 'f6g8');
  const { r, engine } = open({ moves, evals });
  await r.fill();
  expect(engine.calls.at(-1)!.pos).toEqual({ startFen: START, moves });
  r.go(7);
  expect(r.view().step?.text).toBe('상대가 같은 모양을 3번째로 만들어 무승부로 끝낼 수 있어요');
  r.startRetry();
  await r.tryMove(mv('d2d4'));
  expect(engine.calls.at(-1)!.pos).toEqual({ startFen: START, moves: [...SHUFFLE.slice(0, 6), 'd2d4'] });
});
test('a try that repeats the position a third time counts as a draw', async () => {
  const moves = [...SHUFFLE, 'f6g8'].slice(0, 7).concat('a7a6');
  const evals = moves.map((_, i) => (i % 2 ? cp(-500, i === 7 ? 'a7a6' : 'b7b6') : cp(500, 'e2e4')));
  // Black's move 8 was bad; trying f6g8 instead makes the third repetition.
  evals[7] = cp(500, 'b7b6');
  const { r, engine } = open({ userColor: 'b', moves, evals: [...evals, cp(500, 'e2e4')] });
  r.go(8); r.startRetry();
  const before = engine.calls.length;
  await r.tryMove(mv('f6g8'));
  expect(engine.calls.length).toBe(before);
  expect(r.view().retry?.state).toBe('wrong');
});
