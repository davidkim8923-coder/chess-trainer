import { Chess, type Move } from 'chess.js';
import type { Color, EndReason, MoveInput, Position, Square } from './types';

/** The board after the moves of `pos`, with its history. Throws on an illegal move. */
export function replay(pos: Position): Chess {
  const c = new Chess(pos.startFen);
  for (const m of pos.moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  return c;
}

export type GameStatus = { over: false } | { over: true; reason: EndReason; winner: Color | null };

/** Move text only: no tag pairs, no result marker. */
export function moveText(chess: Chess): string {
  return chess.pgn().replace(/^\[[^\]]*\]\s*$/gm, '').replace(/\s*(\*|1-0|0-1|1\/2-1\/2)\s*$/, '').trim();
}

/** One game against the computer, from the user's side. Wraps chess.js. */
export class GameSession {
  readonly userColor: Color;
  usedUndo = false;
  readonly startFen: string;
  private chess: Chess;
  private resigned = false;

  constructor(userColor: Color, fen?: string) {
    this.userColor = userColor;
    this.chess = fen ? new Chess(fen) : new Chess();
    this.startFen = this.chess.fen();
  }

  fen(): string { return this.chess.fen(); }
  pgn(): string { return moveText(this.chess); }
  /** The moves on the board now, as UCI; taken-back moves are not in it. */
  moves(): string[] { return this.chess.history({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')); }
  position(): Position { return { startFen: this.startFen, moves: this.moves() }; }
  turn(): Color { return this.chess.turn(); }
  moveNumber(): number { return this.chess.moveNumber(); }
  inCheck(): boolean { return this.chess.inCheck(); }
  legalMoves(): Move[] { return this.status().over ? [] : this.chess.moves({ verbose: true }); }

  dests(): Map<Square, Square[]> {
    const d = new Map<Square, Square[]>();
    for (const m of this.legalMoves()) d.set(m.from, [...(d.get(m.from) ?? []), m.to]);
    return d;
  }

  needsPromotion(from: Square, to: Square): boolean {
    return this.legalMoves().some((m) => m.from === from && m.to === to && m.promotion);
  }

  play(m: MoveInput | string): Move | null {
    if (this.status().over) return null;
    const input = typeof m === 'string'
      ? { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m.length > 4 ? m[4] : undefined }
      : m;
    try {
      return this.chess.move(input);
    } catch {
      return null;
    }
  }

  /** True once the user has made at least one move that can be taken back. */
  canUndo(): boolean {
    return this.chess.history({ verbose: true }).some((m) => m.color === this.userColor);
  }

  /** Takes back moves until it is the user's turn again, before their last move. */
  undoToMyTurn(): boolean {
    if (!this.canUndo()) return false;
    for (;;) {
      const undone = this.chess.undo();
      if (!undone || undone.color === this.userColor) break;
    }
    this.resigned = false;
    this.usedUndo = true;
    return true;
  }

  lastMove(): Move | null {
    const h = this.chess.history({ verbose: true });
    return h.length ? h[h.length - 1] : null;
  }

  status(): GameStatus {
    const c = this.chess;
    const other = (x: Color): Color => (x === 'w' ? 'b' : 'w');
    if (this.resigned) return { over: true, reason: 'resign', winner: other(this.userColor) };
    if (c.isCheckmate()) return { over: true, reason: 'checkmate', winner: other(c.turn()) };
    if (c.isStalemate()) return { over: true, reason: 'stalemate', winner: null };
    if (c.isInsufficientMaterial()) return { over: true, reason: 'insufficient', winner: null };
    if (c.isThreefoldRepetition()) return { over: true, reason: 'threefold', winner: null };
    if (c.isDrawByFiftyMoves()) return { over: true, reason: 'fifty-move', winner: null };
    return { over: false };
  }

  resign(): void { this.resigned = true; }
}
