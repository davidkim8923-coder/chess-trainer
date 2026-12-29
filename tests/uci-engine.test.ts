import { expect, test } from 'vitest';
import { UciEngine } from '../src/engine/uci-engine';

type Listener = (e: { data: unknown }) => void;

/** Scripted stand-in for the stockfish worker: records commands, answers `go` with canned output. */
class FakeWorker {
  sent: string[] = [];
  private listeners: Listener[] = [];
  private errorListeners: (() => void)[] = [];
  goReplies: string[][] = [];
  autoReply = true;
  pendingGo: string[] | null = null;
  addEventListener(type: string, l: Listener) { if (type === 'error' || type === 'messageerror') this.errorListeners.push(l as never); else this.listeners.push(l); }
  emitError() { for (const l of this.errorListeners) l(); }
  emit(line: string) { for (const l of this.listeners) l({ data: line }); }
  postMessage(cmd: string) {
    this.sent.push(cmd);
    if (cmd === 'uci') queueMicrotask(() => { this.emit('id name Fake'); this.emit('uciok'); });
    if (cmd === 'isready') queueMicrotask(() => this.emit('readyok'));
    if (cmd.startsWith('go')) {
      const reply = this.goReplies.shift() ?? ['bestmove e2e4'];
      if (this.autoReply) queueMicrotask(() => reply.forEach((l) => this.emit(l)));
      else this.pendingGo = reply;
    }
  }
  flushGo() { const r = this.pendingGo!; this.pendingGo = null; r.forEach((l) => this.emit(l)); }
}

const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AT = { startFen: FEN, moves: [] };

test('init waits for uciok and readyok', async () => {
  const w = new FakeWorker();
  await new UciEngine(w).init();
  expect(w.sent).toEqual(['uci', 'isready']);
});

test('analyze sends strength, multipv, position and go in order and returns deepest lines', async () => {
  const w = new FakeWorker();
  w.goReplies.push([
    'info depth 1 multipv 1 score cp 10 pv d2d4',
    'info depth 1 multipv 2 score cp 5 pv e2e4',
    'info depth 12 multipv 2 score cp 20 pv e2e4 e7e5',
    'info depth 12 multipv 1 score cp 30 pv d2d4 d7d5',
    'bestmove d2d4',
  ]);
  const e = new UciEngine(w);
  await e.init();
  w.sent = [];
  const lines = await e.analyze(AT, { depth: 12, multipv: 2 }, { limit: true, elo: 1600 });
  expect(w.sent).toEqual([
    'setoption name UCI_LimitStrength value true',
    'setoption name UCI_Elo value 1600',
    'setoption name MultiPV value 2',
    `position fen ${FEN}`,
    'go depth 12',
  ]);
  expect(lines.map((l) => [l.multipv, l.move, l.depth])).toEqual([[1, 'd2d4', 12], [2, 'e2e4', 12]]);
});

test('unlimited strength turns limit off and defaults multipv to 1; movetime is passed', async () => {
  const w = new FakeWorker();
  const e = new UciEngine(w);
  await e.init();
  w.sent = [];
  await e.analyze(AT, { movetime: 700 }, { limit: false });
  expect(w.sent).toEqual([
    'setoption name UCI_LimitStrength value false',
    'setoption name MultiPV value 1',
    `position fen ${FEN}`,
    'go movetime 700',
  ]);
});

test('concurrent analyze calls are serialized', async () => {
  const w = new FakeWorker();
  const e = new UciEngine(w);
  await e.init();
  w.autoReply = false;
  w.sent = [];
  const a = e.analyze(AT, { depth: 5 }, { limit: false });
  const b = e.analyze(AT, { depth: 6 }, { limit: false });
  await Promise.resolve(); await Promise.resolve();
  expect(w.sent.filter((c) => c.startsWith('go'))).toEqual(['go depth 5']);
  w.flushGo();
  await a;
  await new Promise((r) => setTimeout(r, 0));
  expect(w.sent.filter((c) => c.startsWith('go'))).toEqual(['go depth 5', 'go depth 6']);
  w.flushGo();
  await b;
});

test('when engine reports no lines, falls back to bestmove as a single line', async () => {
  const w = new FakeWorker();
  w.goReplies.push(['bestmove g1f3']);
  const e = new UciEngine(w);
  await e.init();
  const lines = await e.analyze(AT, { depth: 1 }, { limit: false });
  expect(lines).toEqual([{ multipv: 1, depth: 0, score: { kind: 'cp', value: 0 }, move: 'g1f3', pv: ['g1f3'] }]);
});

test('a worker error rejects the pending request and later ones fail fast', async () => {
  const w = new FakeWorker();
  const e = new UciEngine(w);
  await e.init();
  w.autoReply = false;
  const a = e.analyze(AT, { depth: 5 }, { limit: false });
  await Promise.resolve();
  w.emitError();
  await expect(a).rejects.toThrow();
  await expect(e.analyze(AT, { depth: 5 }, { limit: false })).rejects.toThrow();
});

test('a request that never answers times out', async () => {
  const w = new FakeWorker();
  const e = new UciEngine(w, { initTimeoutMs: 50, analyzeTimeoutMs: 50 });
  await e.init();
  w.autoReply = false;
  await expect(e.analyze(AT, { depth: 5 }, { limit: false })).rejects.toThrow(/timeout/);
});

test('the moves so far are sent along, so the engine can see repetitions', async () => {
  const w = new FakeWorker();
  const e = new UciEngine(w);
  await e.init();
  await e.analyze({ startFen: FEN, moves: ['g1f3', 'g8f6'] }, { depth: 5 }, { limit: false });
  expect(w.sent).toContain(`position fen ${FEN} moves g1f3 g8f6`);
});
test('newGame clears the engine and waits its turn', async () => {
  const w = new FakeWorker();
  const e = new UciEngine(w);
  await e.init();
  w.sent = []; w.autoReply = false;
  const a = e.analyze(AT, { depth: 5 }, { limit: false });
  const n = e.newGame();
  await new Promise((r) => setTimeout(r, 0));
  expect(w.sent).not.toContain('ucinewgame');
  w.flushGo();
  await a; await n;
  expect(w.sent.slice(-2)).toEqual(['ucinewgame', 'isready']);
});
