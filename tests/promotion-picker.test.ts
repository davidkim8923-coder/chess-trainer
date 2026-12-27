import { expect, test } from 'vitest';
import { pickerStillValid } from '../src/ui/promotion';

test('picker stays only while the same position is waiting for my move', () => {
  expect(pickerStillValid('F1', { fen: 'F1', phase: 'user-turn' })).toBe(true);
  expect(pickerStillValid('F1', { fen: 'F2', phase: 'user-turn' })).toBe(false);
  expect(pickerStillValid('F1', { fen: 'F1', phase: 'game-over' })).toBe(false);
});
