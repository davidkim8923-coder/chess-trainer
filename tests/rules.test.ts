import { expect, test } from 'vitest';
import { Chess } from 'chess.js';
import { GameSession } from '../src/core/game';
import { RULE_TEXTS, availableRules, ruleEventsForMove } from '../src/coach/rules';

const legal = (fen: string) => new Chess(fen).moves({ verbose: true });

test('castling available', () => {
  const r = availableRules(legal('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'));
  const c = r.find((x) => x.key === 'castling')!;
  expect(c.squares).toEqual(expect.arrayContaining(['g1', 'c1']));
});
test('en passant available', () => {
  expect(availableRules(legal('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'))).toContainEqual({ key: 'en-passant', squares: ['d6'] });
});
test('promotion available', () => {
  expect(availableRules(legal('8/P7/8/8/8/8/8/k6K w - - 0 1')).map((r) => r.key)).toContain('promotion');
});
test('nothing special at start', () => {
  expect(availableRules(legal('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'))).toEqual([]);
});

test('checkmate event', () => {
  const g = new GameSession('w');
  ['f2f3', 'e7e5', 'g2g4'].forEach((m) => g.play(m));
  const m = g.play('d8h4')!;
  expect(ruleEventsForMove(m, g.status())).toEqual(['checkmate']);
});
test('castling event', () => {
  const g = new GameSession('w', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const m = g.play('e1g1')!;
  expect(ruleEventsForMove(m, g.status())).toEqual(['castling']);
});
test('check and en passant events', () => {
  const g = new GameSession('w', '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  expect(ruleEventsForMove(g.play('e5d6')!, g.status())).toEqual(['en-passant']);
  const g2 = new GameSession('w', '4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
  expect(ruleEventsForMove(g2.play('a1a8')!, g2.status())).toEqual(['check']);
});
test('stalemate event', () => {
  const g = new GameSession('w', '7k/8/4Q3/6K1/8/8/8/8 w - - 0 1');
  expect(ruleEventsForMove(g.play('e6f7')!, g.status())).toEqual(['stalemate']);
});

test('every rule has korean text', () => {
  const keys = ['castling', 'en-passant', 'promotion', 'check', 'checkmate', 'stalemate', 'threefold', 'fifty-move', 'insufficient'];
  expect(Object.keys(RULE_TEXTS).sort()).toEqual([...keys].sort());
  for (const k of keys) {
    const t = RULE_TEXTS[k as keyof typeof RULE_TEXTS];
    expect(t.title.length).toBeGreaterThan(0);
    expect(t.body.length).toBeGreaterThan(0);
  }
});
