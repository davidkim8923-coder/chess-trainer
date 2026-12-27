// Engine build: stockfish 19 "lite single-threaded" WASM (node_modules/stockfish/bin/stockfish-19-lite-single.*).
// The page must work when opened from file://. There Chrome refuses worker scripts by URL, and a
// worker cannot fetch() blob: URLs either (origin "null"). So the engine script runs as a Blob URL
// worker, the wasm bytes are embedded in that worker's source, and the glue's own
// `instantiateWasm` hook (which would fetch the .wasm with a progress meter) is replaced with one
// that instantiates the embedded bytes directly.
import engineSource from 'virtual:stockfish-script';
import wasmBase64 from 'virtual:stockfish-wasm';

import { buildWorkerSource } from './worker-source';

let scriptUrl: string | null = null;

export function createStockfishWorker(): Worker {
  scriptUrl ??= URL.createObjectURL(new Blob([buildWorkerSource(engineSource, wasmBase64)], { type: 'text/javascript' }));
  return new Worker(scriptUrl);
}
