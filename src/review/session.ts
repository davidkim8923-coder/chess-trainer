import { Chess } from 'chess.js';
import type { ControllerView } from '../app/controller';
import { buildAskAiText } from '../coach/ask-ai';
import { GRADE_LABEL } from '../coach/feedback';
import { uciToMove } from '../coach/hints';
import { moveText, replay } from '../core/game';
import { userCp } from '../core/score';
import type { Eval, Grade, MoveInput, Position } from '../core/types';
import type { GameRecord } from '../progress/games';
import { buildReview, finalEval, gradeStep, terminalEval, type ReviewStep } from './review';

/** The part of the view that the board needs. */
export type BoardView = Pick<ControllerView, 'phase' | 'fen' | 'userColor' | 'dests' | 'lastMove' | 'inCheck' | 'hint' | 'ruleIntro'>;

export interface RetryView { state: 'trying' | 'checking' | 'right' | 'wrong' | 'failed'; grade: Grade | null; text: string }
export interface ReviewView {
  record: GameRecord; steps: ReviewStep[];
  /** Number of moves played on the board: 0 is the start, `total` the end. */
  index: number; total: number; step: ReviewStep | null;
  mistakes: number; blunders: number; hasNextMistake: boolean; canRetry: boolean;
  answer: string | null; retry: RetryView | null; filling: boolean; fillFailed: boolean;
  board: BoardView;
}

type Deps = {
  record: GameRecord;
  analyze: (pos: Position) => Promise<Eval | null>;
  onChange: (v: ReviewView) => void;
  /** Called with the completed record after a missing evaluation was worked out. */
  onFilled: (g: GameRecord) => void;
};

const isMistake = (s: ReviewStep) => s.byUser && (s.grade === 'mistake' || s.grade === 'blunder');

/** Steps through a finished game. Any move of the user between positions drops a pending try. */
export class ReviewSession {
  private record: GameRecord;
  private steps: ReviewStep[];
  private index = 0;
  private answerShown = false;
  private retry: (RetryView & { fen: string; move: MoveInput | null }) | null = null;
  private filling = false;
  private fillFailed = false;
  private closed = false;

  constructor(private d: Deps) {
    this.record = d.record;
    this.steps = buildReview(d.record);
  }

  view(): ReviewView {
    const step = this.steps[this.index - 1] ?? null;
    const mine = this.steps.filter(isMistake);
    const r = this.retry;
    // The answer and a try are about the position before the move.
    const fen = r ? r.fen : !step ? this.record.startFen : this.answerShown ? step.fenBefore : step.fenAfter;
    const chess = new Chess(fen);
    const shown = r ? r.move : step && !this.answerShown ? uciToMove(step.uci) : null;
    const dests: BoardView['dests'] = new Map();
    if (r?.state === 'trying') for (const m of chess.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
    const answer = this.answerShown && step?.best
      ? step.byUser ? `추천 수: ${step.bestSan} — ${step.bestReason}` : `컴퓨터에게 더 좋았던 수: ${step.bestSan}`
      : null;
    return {
      record: this.record, steps: this.steps, index: this.index, total: this.steps.length, step,
      mistakes: mine.filter((s) => s.grade === 'mistake').length, blunders: mine.filter((s) => s.grade === 'blunder').length,
      hasNextMistake: this.steps.slice(this.index).some(isMistake),
      canRetry: !!step?.best && step.byUser && !step.isBest && step.grade !== null && step.grade !== 'good',
      answer, retry: r && { state: r.state, grade: r.grade, text: r.text }, filling: this.filling, fillFailed: this.fillFailed,
      board: {
        phase: r?.state === 'trying' ? 'user-turn' : 'game-over', fen, userColor: this.record.userColor, dests,
        lastMove: shown ? { from: shown.from, to: shown.to } : null, inCheck: chess.inCheck(), ruleIntro: null,
        hint: answer && step?.best ? { stage: 3, text: '', arrow: { from: step.best.move.slice(0, 2), to: step.best.move.slice(2, 4) } } : null,
      },
    };
  }

  go(index: number): void {
    this.index = Math.max(0, Math.min(this.steps.length, index));
    this.answerShown = false;
    this.retry = null;
    this.emit();
  }

  nextMistake(): void {
    const next = this.steps.findIndex((s, i) => i >= this.index && isMistake(s));
    if (next >= 0) this.go(next + 1);
  }

  showAnswer(): void {
    if (!this.steps[this.index - 1]?.best) return;
    this.retry = null;
    this.answerShown = true;
    this.emit();
  }

  startRetry(): void {
    if (!this.view().canRetry) return;
    this.answerShown = false;
    this.retry = { state: 'trying', grade: null, text: '', fen: this.steps[this.index - 1].fenBefore, move: null };
    this.emit();
  }

  async tryMove(m: MoveInput): Promise<void> {
    if (this.retry?.state !== 'trying') return;
    const step = this.steps[this.index - 1];
    const chess = replay(this.at(this.index - 1));
    let uci: string;
    try { const p = chess.move(m); uci = p.from + p.to + (p.promotion ?? ''); } catch { return this.emit(); }
    const fenAfter = chess.fen();
    const settle = (state: RetryView['state'], grade: Grade | null, text: string) => {
      this.retry = { state, grade, text, fen: fenAfter, move: m };
      this.emit();
    };
    if (uci === step.best!.move) return settle('right', 'good', `추천 수와 똑같아요. ${step.bestReason}`);
    if (uci === step.uci) return settle('wrong', step.grade, step.text || '게임에서 뒀던 수예요');
    settle('checking', null, '');
    const mine = this.retry;
    const before = this.at(this.index - 1);
    const line = { ...before, moves: [...before.moves, uci] };
    let after: Eval | null;
    const draw: Eval | null = chess.isThreefoldRepetition() ? { score: { kind: 'cp', value: 0 }, move: '' } : null;
    try { after = draw ?? terminalEval(fenAfter) ?? await this.d.analyze(line); } catch { after = null; }
    if (this.closed || this.retry !== mine) return;
    if (!after) return settle('failed', null, '');
    const { grade, text } = gradeStep({ fenBefore: step.fenBefore, fenAfter, line, mover: step.color, before: step.best!, after, byComputer: false });
    if (grade === 'good') settle('right', grade, '추천 수와는 다르지만 충분히 좋은 수예요');
    else settle('wrong', grade, text);
  }

  /** Works out evaluations the game ended too early to have. */
  async fill(): Promise<void> {
    const fens = [this.record.startFen, ...this.steps.map((s) => s.fenAfter)];
    // A finished final position is graded from the rules and stays without an engine evaluation.
    const missing = fens.flatMap((fen, i) => this.record.evals[i] || (i === fens.length - 1 && finalEval(this.record, fen)) ? [] : [i]);
    if (!missing.length) return;
    this.filling = true;
    this.emit();
    for (const i of missing) {
      let found: Eval | null;
      try { found = await this.d.analyze(this.at(i)); } catch { this.fillFailed = true; break; }
      if (this.closed) return;
      if (!found) continue;
      this.record = { ...this.record, evals: this.record.evals.map((e, k) => (k === i ? { score: found.score, move: found.move } : e)) };
      this.steps = buildReview(this.record);
      this.d.onFilled(this.record);
      this.emit();
    }
    this.filling = false;
    this.emit();
  }

  askAiText(): string {
    const step = this.steps[this.index - 1] ?? null;
    // My move: what should I have thought of before it? A computer move: what now?
    const played = step?.byUser ? this.index - 1 : this.index;
    const chess = new Chess(this.record.startFen);
    for (const s of this.steps.slice(0, played)) chess.move(uciToMove(s.uci));
    const user = this.record.userColor;
    const best = chess.turn() === user ? this.record.evals[played] : null;
    const label = step?.grade ? ` (${GRADE_LABEL[step.grade]}${step.text ? `: ${step.text}` : ''})` : '';
    return buildAskAiText({
      user, fen: chess.fen(), pgn: moveText(chess),
      bestSan: best ? new Chess(chess.fen()).move(uciToMove(best.move)).san : undefined,
      bestCp: best ? userCp(best.score, user, user) : undefined,
      review: { played: step ? `${step.byUser ? '여기서 내가 둔 수' : '컴퓨터가 방금 둔 수'}: ${step.san}${label}` : undefined },
    });
  }

  /** The game after its first `n` moves. */
  private at(n: number): Position { return { startFen: this.record.startFen, moves: this.record.moves.slice(0, n) }; }

  close(): void { this.closed = true; }
  private emit(): void { if (!this.closed) this.d.onChange(this.view()); }
}
