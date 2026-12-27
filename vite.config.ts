import { defineConfig, type Plugin } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const sfbin = fileURLToPath(new URL('./node_modules/stockfish/bin', import.meta.url));

// Exposes the engine script (as text) and its wasm (as base64) as string modules, so both can live
// inside the single HTML file. A plain `?raw` import of the script works in a build, but the dev
// server pre-bundles it as a library and the page then gets a module instead of the text.
function stockfishFiles(): Plugin {
  const modules: Record<string, () => string> = {
    'virtual:stockfish-script': () => readFileSync(`${sfbin}/stockfish-19-lite-single.js`, 'utf8'),
    'virtual:stockfish-wasm': () => readFileSync(`${sfbin}/stockfish-19-lite-single.wasm`).toString('base64'),
  };
  return {
    name: 'stockfish-files',
    resolveId: (s) => (s in modules ? '\0' + s : null),
    load(s) {
      const read = s.startsWith('\0') ? modules[s.slice(1)] : undefined;
      return read ? `export default ${JSON.stringify(read())};` : null;
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [stockfishFiles(), viteSingleFile()],
  build: { assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 10_000 },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
