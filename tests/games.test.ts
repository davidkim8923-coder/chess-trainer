import { expect, test } from 'vitest';
import { GAMES_KEY, MAX_GAMES, loadGames, removeGame, saveGame, type GameRecord } from '../src/progress/games';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const rec = (id: string, over: Partial<GameRecord> = {}): GameRecord => ({
  id, endedAt: 1, userColor: 'w', level: 3, result: 'loss', reason: 'resign', startFen: START, moves: ['e2e4', 'e7e5'],
  evals: [{ score: { kind: 'cp', value: 20 }, move: 'e2e4' }, { score: { kind: 'mate', value: -2 }, move: 'e7e5' }, null], ...over,
});

test('saves and loads, newest first', () => {
  const s = mem();
  saveGame(s, rec('a')); saveGame(s, rec('b'));
  expect(loadGames(s)).toEqual([rec('b'), rec('a')]);
});
test('keeps the latest games only', () => {
  const s = mem();
  for (let i = 0; i < MAX_GAMES + 2; i++) saveGame(s, rec(`g${i}`));
  expect(MAX_GAMES).toBe(10);
  expect(loadGames(s).map((g) => g.id)).toEqual(['g11', 'g10', 'g9', 'g8', 'g7', 'g6', 'g5', 'g4', 'g3', 'g2']);
});
test('saving the same game again updates it in place', () => {
  const s = mem();
  saveGame(s, rec('a')); saveGame(s, rec('b')); saveGame(s, rec('a', { level: 5 }));
  expect(loadGames(s).map((g) => [g.id, g.level])).toEqual([['b', 3], ['a', 5]]);
});
test('removes a game', () => {
  const s = mem();
  saveGame(s, rec('a')); saveGame(s, rec('b')); removeGame(s, 'b');
  expect(loadGames(s).map((g) => g.id)).toEqual(['a']);
});
test('broken data: bad games are dropped, bad evaluations become unknown', () => {
  const s = mem();
  s.setItem(GAMES_KEY, '{oops'); expect(loadGames(s)).toEqual([]);
  s.setItem(GAMES_KEY, JSON.stringify([
    null, { id: 'x' }, rec('illegal', { moves: ['e2e5'] }), rec('fen', { startFen: 'nope' }),
    { ...rec('ok'), evals: [{ score: { kind: 'cp', value: 1 }, move: 'a1a8' }, 'junk'] },
  ]));
  expect(loadGames(s)).toEqual([rec('ok', { evals: [null, null, null] })]);
});
test('a full or blocked storage does not throw', () => {
  expect(() => saveGame({ getItem: () => null, setItem: () => { throw new Error('full'); } }, rec('a'))).not.toThrow();
});
