import { expect, test } from 'vitest';
import { parseBestMove, parseInfoLine } from '../src/engine/uci';

test('parses cp info line', () => {
  expect(parseInfoLine('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 pv e7e5 g1f3')).toEqual(
    { multipv: 2, depth: 12, score: { kind: 'cp', value: -35 }, move: 'e7e5', pv: ['e7e5', 'g1f3'] });
});
test('parses mate info line', () => {
  expect(parseInfoLine('info depth 5 multipv 1 score mate -2 pv d8h4')!.score).toEqual({ kind: 'mate', value: -2 });
});
test('defaults multipv to 1 when absent', () => {
  expect(parseInfoLine('info depth 3 score cp 10 pv e2e4')!.multipv).toBe(1);
});
test('ignores lowerbound/upperbound and lines without pv', () => {
  expect(parseInfoLine('info depth 10 multipv 1 score cp 20 lowerbound pv e2e4')).toBeNull();
  expect(parseInfoLine('info depth 10 currmove e2e4 currmovenumber 1')).toBeNull();
});
test('parses bestmove', () => {
  expect(parseBestMove('bestmove a7a8q ponder b1a1')).toBe('a7a8q');
  expect(parseBestMove('bestmove (none)')).toBeNull();
  expect(parseBestMove('info depth 1')).toBeNull();
});
