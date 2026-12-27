import { expect, test } from 'vitest';
import { clampCp, scoreToCp, userCp } from '../src/core/score';

test('mate converts to large cp', () => {
  expect(scoreToCp({ kind: 'mate', value: 3 })).toBe(9970);
  expect(scoreToCp({ kind: 'mate', value: -2 })).toBe(-9980);
  expect(scoreToCp({ kind: 'cp', value: 42 })).toBe(42);
});
test('clamp', () => { expect(clampCp(5000)).toBe(1000); expect(clampCp(-5000)).toBe(-1000); expect(clampCp(12)).toBe(12); });
test('user perspective', () => {
  expect(userCp({ kind: 'mate', value: -2 }, 'b', 'w')).toBe(1000);
  expect(userCp({ kind: 'cp', value: 35 }, 'b', 'w')).toBe(-35);
  expect(userCp({ kind: 'cp', value: 35 }, 'w', 'w')).toBe(35);
});
