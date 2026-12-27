import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { buildWorkerSource } from '../src/engine/worker-source';

test('the installed stockfish glue still has the patch anchor', () => {
  const glue = readFileSync('node_modules/stockfish/bin/stockfish-19-lite-single.js', 'utf8');
  const src = buildWorkerSource(glue, 'AA==');
  expect(src).toContain('WebAssembly.instantiate(self.__sfWasm');
  expect(src.startsWith('self.__sfWasm=')).toBe(true);
});

test('a glue without the anchor is rejected', () => {
  expect(() => buildWorkerSource('postMessage(1)', 'AA==')).toThrow(/anchor/);
});
