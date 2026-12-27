// Pure part of the worker loader, kept free of bundler-only imports so a test can run it against
// the installed stockfish glue: if an upgrade moves the patch anchor, `npm test` fails.
const ANCHOR = '.instantiateWasm=function(e,r){';
const REPLACEMENT =
  '.instantiateWasm=function(e,r){return WebAssembly.instantiate(self.__sfWasm,e).then(function(x){r(x.instance,x.module);return x.instance.exports})};i.__fetchingInstantiate=function(e,r){';

export function buildWorkerSource(source: string, base64: string): string {
  if (source.split(ANCHOR).length !== 2) throw new Error('stockfish worker glue changed: patch anchor not found');
  const prelude = `self.__sfWasm=Uint8Array.from(atob(${JSON.stringify(base64)}),function(c){return c.charCodeAt(0)});\n`;
  return prelude + source.replace(ANCHOR, REPLACEMENT);
}
