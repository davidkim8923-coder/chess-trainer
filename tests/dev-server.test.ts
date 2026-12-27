import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createServer } from 'vite';

// `npm run dev` once handed the engine script to the page as a pre-bundled library instead of text,
// so the engine never started there although the built file worked.
test('the dev server does not pre-bundle the engine script', async () => {
  const cacheDir = mkdtempSync(join(tmpdir(), 'chess-vite-'));
  const server = await createServer({ cacheDir, logLevel: 'silent', server: { middlewareMode: true, ws: false } });
  try {
    const out = await server.transformRequest('/src/engine/worker.ts');
    expect(out?.code).toContain('stockfish');
    expect(out?.code).not.toContain('__vite__cjsImport');
  } finally {
    await server.close();
    rmSync(cacheDir, { recursive: true, force: true });
  }
}, 20_000);
