import { expect, test } from 'vitest';
import { forkTargets, pieceNamesAsObject, hangingPieces, pieceNameWithSubject, pieceValue } from '../src/core/tactics';

test('piece values', () => {
  expect(['p', 'n', 'b', 'r', 'q', 'k'].map((t) => pieceValue(t as never))).toEqual([1, 3, 3, 5, 9, 0]);
});

test('undefended attacked piece is hanging', () => {
  expect(hangingPieces('4k3/8/8/3n4/8/8/8/3QK3 w - - 0 1', 'b')).toEqual(['d5']);
});

test('hanging is computed for the side not to move too', () => {
  expect(hangingPieces('4k3/8/8/3n4/8/8/8/3QK3 b - - 0 1', 'b')).toEqual(['d5']);
});

test('defended piece attacked only by a more valuable piece is not hanging', () => {
  expect(hangingPieces('4k3/8/4p3/3n4/8/8/8/3QK3 w - - 0 1', 'b')).toEqual([]);
});

test('defended piece attacked by a cheaper piece is hanging', () => {
  expect(hangingPieces('4k3/8/4p3/3q4/4P3/8/8/4K3 w - - 0 1', 'b')).toEqual(['d5']);
});

test('king is never listed', () => {
  expect(hangingPieces('4k3/8/8/8/8/8/8/4RK2 b - - 0 1', 'b')).toEqual([]);
});

test('knight fork on king and rook', () => {
  expect(forkTargets('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7').sort()).toEqual(['a8', 'e8']);
});

test('quiet move is not a fork', () => {
  expect(forkTargets('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1e2').length).toBeLessThan(2);
});

test('fork square that loses the forking piece cheaply is not a fork', () => {
  // c7 is covered by the black bishop on d8, so the knight just hangs.
  expect(forkTargets('r2bk3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')).toEqual([]);
});

test('korean piece names with subject particle', () => {
  expect(['p', 'n', 'b', 'r', 'q', 'k'].map((t) => pieceNameWithSubject(t as never))).toEqual(['폰이', '나이트가', '비숍이', '룩이', '퀸이', '킹이']);
});

test('piece names as an object: most valuable first, equal ones counted', () => {
  expect(pieceNamesAsObject(['n'])).toBe('나이트를');
  expect(pieceNamesAsObject(['p', 'n', 'k'])).toBe('킹과 나이트와 폰을');
  expect(pieceNamesAsObject(['p', 'p'])).toBe('폰 둘을');
  expect(pieceNamesAsObject(['n', 'n', 'p'])).toBe('나이트 둘과 폰을');
});
