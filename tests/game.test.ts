import { expect, test } from 'vitest';
import { GameSession } from '../src/core/game';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const playAll = (g: GameSession, moves: string) => moves.split(' ').forEach((m) => expect(g.play(m)).not.toBeNull());

test('promotes when promotion piece given', () => {
  const g = new GameSession('w', '8/P7/8/8/8/8/8/k6K w - - 0 1');
  expect(g.needsPromotion('a7', 'a8')).toBe(true);
  expect(g.needsPromotion('h1', 'h2')).toBe(false);
  expect(g.play({ from: 'a7', to: 'a8', promotion: 'q' })).not.toBeNull();
  expect(g.fen().startsWith('Q7/8/8/8/8/8/8/k6K b - - 0 1')).toBe(true);
});

test('uci promotion string works', () => {
  const g = new GameSession('w', '8/P7/8/8/8/8/8/k6K w - - 0 1');
  expect(g.play('a7a8n')!.promotion).toBe('n');
});

test('illegal move returns null', () => {
  const g = new GameSession('w');
  expect(g.play('e2e5')).toBeNull();
  expect(g.play({ from: 'e2', to: 'e5' })).toBeNull();
  expect(g.fen()).toBe(START);
});

test('undoToMyTurn after computer reply', () => {
  const g = new GameSession('w');
  playAll(g, 'e2e4 e7e5');
  expect(g.undoToMyTurn()).toBe(true);
  expect(g.fen()).toBe(START);
  expect(g.usedUndo).toBe(true);
});

test('undoToMyTurn before computer reply', () => {
  const g = new GameSession('w');
  playAll(g, 'e2e4');
  expect(g.undoToMyTurn()).toBe(true);
  expect(g.fen()).toBe(START);
});

test('undoToMyTurn with no user move does nothing', () => {
  const g = new GameSession('b');
  playAll(g, 'e2e4');
  expect(g.undoToMyTurn()).toBe(false);
  expect(g.pgn()).toContain('e4');
  expect(g.turn()).toBe('b');
  expect(g.usedUndo).toBe(false);
});

test('undoToMyTurn as black keeps the computer first move', () => {
  const g = new GameSession('b');
  playAll(g, 'e2e4 e7e5 g1f3');
  expect(g.undoToMyTurn()).toBe(true);
  expect(g.turn()).toBe('b');
  expect(g.lastMove()!.san).toBe('e4');
});

test('dests lists legal targets per square', () => {
  const g = new GameSession('w');
  expect(g.dests().get('g1')!.sort()).toEqual(['f3', 'h3']);
});

test('checkmate', () => {
  const g = new GameSession('w');
  playAll(g, 'f2f3 e7e5 g2g4 d8h4');
  expect(g.status()).toEqual({ over: true, reason: 'checkmate', winner: 'b' });
});

test('stalemate', () => {
  expect(new GameSession('w', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status()).toEqual({ over: true, reason: 'stalemate', winner: null });
});

test('insufficient material', () => {
  expect(new GameSession('w', '8/8/8/8/8/8/8/k6K w - - 0 1').status()).toEqual({ over: true, reason: 'insufficient', winner: null });
});

test('threefold repetition', () => {
  const g = new GameSession('w');
  playAll(g, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  expect(g.status()).toEqual({ over: true, reason: 'threefold', winner: null });
});

test('fifty-move rule', () => {
  const g = new GameSession('w', 'k7/8/8/8/8/8/8/K6R w - - 99 60');
  playAll(g, 'h1h2');
  expect(g.status()).toEqual({ over: true, reason: 'fifty-move', winner: null });
});

test('game in progress', () => {
  expect(new GameSession('w').status()).toEqual({ over: false });
});

test('resign', () => {
  const g = new GameSession('w');
  g.resign();
  expect(g.status()).toEqual({ over: true, reason: 'resign', winner: 'b' });
  expect(g.play('e2e4')).toBeNull();
});

test('moveNumber', () => {
  const g = new GameSession('w');
  playAll(g, 'e2e4 e7e5');
  expect(g.moveNumber()).toBe(2);
});

test('pgn has only the moves, no headers or result marker', () => {
  const g = new GameSession('w');
  playAll(g, 'e2e4 e7e5');
  expect(g.pgn()).toBe('1. e4 e5');
  expect(new GameSession('w').pgn()).toBe('');
});
