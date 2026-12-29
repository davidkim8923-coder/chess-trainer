import type { AnalyzeOptions, Engine, EngineLine, Position, StrengthSetting } from '../core/types';
import { parseBestMove, parseInfoLine } from './uci';

export type UciPort = {
  postMessage(cmd: string): void;
  addEventListener(type: 'message' | 'error' | 'messageerror', l: (e: { data?: unknown }) => void): void;
};

export interface UciEngineOptions { initTimeoutMs?: number; analyzeTimeoutMs?: number }

/** Talks UCI to a worker-like port. Requests run one at a time, in call order. */
export class UciEngine implements Engine {
  private waiter: ((line: string) => void) | null = null;
  private failWaiter: ((err: Error) => void) | null = null;
  private dead: Error | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private initTimeoutMs: number;
  private analyzeTimeoutMs: number;

  constructor(private port: UciPort, opts: UciEngineOptions = {}) {
    this.initTimeoutMs = opts.initTimeoutMs ?? 20_000;
    this.analyzeTimeoutMs = opts.analyzeTimeoutMs ?? 30_000;
    port.addEventListener('message', (e) => this.waiter?.(String(e.data)));
    const die = () => this.kill(new Error('engine worker failed'));
    port.addEventListener('error', die);
    port.addEventListener('messageerror', die);
  }

  /** Marks the engine unusable: the pending request and every later one reject. */
  private kill(err: Error): void {
    this.dead ??= err;
    this.failWaiter?.(err);
  }

  private until(cmds: string[], done: (line: string) => boolean, timeoutMs: number, onLine?: (line: string) => void): Promise<string> {
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.kill(new Error('engine timeout')), timeoutMs);
      const finish = () => { clearTimeout(timer); this.waiter = null; this.failWaiter = null; };
      this.failWaiter = (err) => { finish(); reject(err); };
      this.waiter = (line) => {
        onLine?.(line);
        if (done(line)) { finish(); resolve(line); }
      };
      for (const c of cmds) this.port.postMessage(c);
    });
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  init(): Promise<void> {
    return this.enqueue(async () => {
      await this.until(['uci'], (l) => l === 'uciok', this.initTimeoutMs);
      await this.until(['isready'], (l) => l === 'readyok', this.initTimeoutMs);
    });
  }

  newGame(): Promise<void> {
    return this.enqueue(async () => {
      await this.until(['ucinewgame', 'isready'], (l) => l === 'readyok', this.initTimeoutMs);
    });
  }

  analyze(pos: Position, opts: AnalyzeOptions, strength: StrengthSetting): Promise<EngineLine[]> {
    return this.enqueue(async () => {
      const cmds = strength.limit
        ? ['setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${strength.elo}`]
        : ['setoption name UCI_LimitStrength value false'];
      cmds.push(`setoption name MultiPV value ${opts.multipv ?? 1}`, `position fen ${pos.startFen}${pos.moves.length ? ` moves ${pos.moves.join(' ')}` : ''}`);
      cmds.push(opts.movetime != null ? `go movetime ${opts.movetime}` : `go depth ${opts.depth ?? 10}`);
      const latest = new Map<number, EngineLine>();
      const last = await this.until(cmds, (l) => l.startsWith('bestmove'), this.analyzeTimeoutMs, (l) => {
        const info = parseInfoLine(l);
        if (info) latest.set(info.multipv, info);
      });
      const lines = [...latest.values()].sort((a, b) => a.multipv - b.multipv);
      const best = parseBestMove(last);
      if (lines.length === 0 && best) return [{ multipv: 1, depth: 0, score: { kind: 'cp', value: 0 }, move: best, pv: [best] }];
      return lines;
    });
  }
}
