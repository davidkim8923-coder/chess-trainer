import { expect, test } from 'vitest';
import { DEFAULT_PROGRESS, STORAGE_KEY, loadProgress, saveProgress } from '../src/progress/storage';

const mem = (v: string | null = null) => {
  const m = new Map<string, string>();
  if (v != null) m.set(STORAGE_KEY, v);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, x: string) => void m.set(k, x), m };
};

test('key and defaults', () => {
  expect(STORAGE_KEY).toBe('chess-trainer:v1');
  expect(DEFAULT_PROGRESS).toEqual({ level: 1, seenRules: [], feedbackOn: true });
  expect(loadProgress(mem())).toEqual(DEFAULT_PROGRESS);
});
test('corrupt json falls back to defaults', () => {
  expect(loadProgress(mem('{oops'))).toEqual(DEFAULT_PROGRESS);
  expect(loadProgress(mem('null'))).toEqual(DEFAULT_PROGRESS);
});
test('level is clamped and other fields defaulted', () => {
  expect(loadProgress(mem('{"level":42}'))).toEqual({ level: 10, seenRules: [], feedbackOn: true });
  expect(loadProgress(mem('{"level":0}')).level).toBe(1);
  expect(loadProgress(mem('{"level":"x"}')).level).toBe(1);
});
test('unknown rule keys are dropped', () => {
  expect(loadProgress(mem('{"seenRules":["castling","nope",3]}')).seenRules).toEqual(['castling']);
});
test('round trip', () => {
  const s = mem();
  saveProgress(s, { level: 4, seenRules: ['check'], feedbackOn: false });
  expect(loadProgress(s)).toEqual({ level: 4, seenRules: ['check'], feedbackOn: false });
});
test('storage that throws on read does not crash', () => {
  expect(loadProgress({ getItem: () => { throw new Error('blocked'); } })).toEqual(DEFAULT_PROGRESS);
});
