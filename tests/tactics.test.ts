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
test('a pinned piece does not defend', () => {
  // The e6 pawn is pinned to its king by the e1 rook, so Rxd5 is free.
  expect(hangingPieces('4k3/8/4p3/3n4/8/8/8/K2RR3 w - - 0 1', 'b')).toContain('d5');
});
test('a pinned piece does not attack', () => {
  expect(hangingPieces('4k3/8/4p3/3N4/2P5/8/8/K3R3 w - - 0 1', 'w')).toEqual([]);
});
test('a pinned piece still takes along the pin, and once the pinning piece is the one that takes', () => {
  // The e6 rook can take the rook that pins it.
  expect(hangingPieces('4k3/8/4r3/8/8/8/8/K3R3 b - - 0 1', 'w')).toEqual(['e1']);
  // The queen pins e6 but leaves the file when it takes on d5, so exd5 is possible.
  expect(hangingPieces('4k3/8/4p3/3n4/4Q3/8/8/K7 w - - 0 1', 'b')).not.toContain('d5');
});
test('a king defends only if it could take back', () => {
  expect(hangingPieces('8/8/3k4/3n4/8/8/8/K2R4 w - - 0 1', 'b')).toEqual([]);
  expect(hangingPieces('8/8/3k4/3n4/8/1B6/8/K2R4 w - - 0 1', 'b')).toEqual(['d5']);
});
test('fork: a pinned defender does not count, nor does an attack by a pinned piece', () => {
  // Nc4 attacks the bishop on d6, whose only defender, the c7 pawn, is pinned by the h7 rook.
  expect(forkTargets('8/1kp4R/3b4/8/8/N7/8/K7 w - - 0 1', 'a3c4')).toEqual(['d6']);
  // On e4 the rook looks at both knights, but the e8 rook pins it: only that rook can be taken.
  expect(forkTargets('4r2k/8/8/8/n6n/3P4/4R3/4K3 w - - 0 1', 'e2e4')).toEqual(['e8']);
});
test('nothing takes back while the capture gives a discovered check', () => {
  // gxf5 opens the g-file on the king, so the e6 pawn has no time for exf5.
  expect(hangingPieces('8/6k1/4p3/5p2/6P1/8/6Q1/K7 w - - 0 1', 'b')).toEqual(['f5']);
});
