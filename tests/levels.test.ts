import { expect, test } from 'vitest';
import type { EngineLine } from '../src/core/types';
import { LEVELS, computerAnalyzeOptions, levelLabel, nextLevel, pickComputerMove, strengthFor } from '../src/strength/levels';

const line = (move: string, cp: number, multipv = 1): EngineLine => ({ multipv, depth: 8, score: { kind: 'cp', value: cp }, move, pv: [move] });
const seq = (...xs: number[]) => () => xs.shift()!;
const legal = ['a2a3', 'b2b3', 'c2c3', 'd2d4', 'e2e4'];

test('level table has 10 levels with spec elos', () => {
  expect(LEVELS.map((l) => l.elo)).toEqual([400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200]);
  expect(LEVELS.map((l) => l.mode)).toEqual(['weak', 'weak', 'weak', 'weak', 'weak', 'engine', 'engine', 'engine', 'engine', 'engine']);
});

test('nextLevel', () => {
  expect(nextLevel(3, 'win', false)).toBe(4);
  expect(nextLevel(3, 'win', true)).toBe(3);
  expect(nextLevel(3, 'loss', true)).toBe(2);
  expect(nextLevel(3, 'draw', false)).toBe(3);
  expect(nextLevel(10, 'win', false)).toBe(10);
  expect(nextLevel(1, 'loss', false)).toBe(1);
});

test('labels', () => {
  expect(levelLabel(3)).toBe('약 Elo 800');
  expect(levelLabel(6)).toBe('Elo 1400');
  expect(levelLabel(10)).toBe('Elo 2200');
});

test('strength and analyze options', () => {
  expect(strengthFor(7)).toEqual({ limit: true, elo: 1600 });
  expect(strengthFor(5)).toEqual({ limit: false });
  expect(computerAnalyzeOptions(2)).toEqual({ depth: 8, multipv: 8 });
  expect(computerAnalyzeOptions(9)).toEqual({ movetime: 700, multipv: 1 });
});

test('engine mode always plays the first line', () => {
  expect(pickComputerMove([line('e2e4', 30)], legal, 8, () => 0)).toBe('e2e4');
});

test('weak mode random branch picks a legal move by rng', () => {
  expect(pickComputerMove([line('e2e4', 30)], legal, 1, seq(0.1, 0.5))).toBe(legal[Math.floor(0.5 * legal.length)]);
});

test('weak mode softmax picks by cumulative weight', () => {
  const lines = [line('e2e4', 50, 1), line('d2d4', 40, 2), line('a2a3', -300, 3)];
  expect(pickComputerMove(lines, legal, 5, seq(0.99, 0.0))).toBe('e2e4');
  expect(pickComputerMove(lines, legal, 5, seq(0.99, 0.999999))).toBe('a2a3');
});

test('weak mode with mate lines does not produce NaN weights', () => {
  const lines = [line('e2e4', 0, 1), { ...line('d2d4', 0, 2), score: { kind: 'mate', value: 2 } as const }];
  expect(pickComputerMove(lines, legal, 5, seq(0.99, 0.0))).toBe('d2d4');
});
