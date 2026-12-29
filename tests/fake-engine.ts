import { Chess } from 'chess.js';
import type { AnalyzeOptions, Engine, EngineLine, Position, StrengthSetting } from '../src/core/types';

export const key = (fen: string) => fen.split(' ').slice(0, 2).join(' ');
export const line = (move: string, cp = 0, multipv = 1): EngineLine => ({ multipv, depth: 12, score: { kind: 'cp', value: cp }, move, pv: [move] });
export const fenAfter = (uciMoves: string, start?: string) => {
  const c = start ? new Chess(start) : new Chess();
  for (const m of uciMoves.split(' ').filter(Boolean)) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  return c.fen();
};

type Call = { fen: string; pos: Position; opts: AnalyzeOptions; strength: StrengthSetting };

/** Answers analyze() from registered positions; unregistered positions get their first legal move at 0 cp. */
export class FakeEngine implements Engine {
  calls: Call[] = [];
  newGames = 0;
  private answers = new Map<string, EngineLine[]>();
  private holdPred: ((c: Call) => boolean) | null = null;
  private held: (() => void) | null = null;
  failWith: Error | null = null;

  respond(fen: string, lines: EngineLine[]) { this.answers.set(key(fen), lines); return this; }
  holdWhen(pred: (c: Call) => boolean) { this.holdPred = pred; }
  get isHolding() { return this.held !== null; }
  release() { const h = this.held; this.held = null; this.holdPred = null; h?.(); }

  async init() { if (this.failWith) throw this.failWith; }

  async newGame() { this.newGames++; }

  async analyze(pos: Position, opts: AnalyzeOptions, strength: StrengthSetting): Promise<EngineLine[]> {
    const fen = fenAfter(pos.moves.join(' '), pos.startFen);
    const call = { fen, pos, opts, strength };
    this.calls.push(call);
    if (this.failWith) throw this.failWith;
    if (this.holdPred?.(call)) await new Promise<void>((r) => { this.held = r; });
    const known = this.answers.get(key(fen));
    if (known) return known;
    const m = new Chess(fen).moves({ verbose: true })[0];
    return m ? [line(m.from + m.to + (m.promotion ?? ''))] : [];
  }
}
