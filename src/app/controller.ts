import { Chess, type Move } from 'chess.js';
import { GameSession } from '../core/game';
import { userCp } from '../core/score';
import type { Color, Engine, EngineLine, EndReason, Eval, GameResult, Grade, Hint, MoveInput, Position, Progress, RuleKey, Square } from '../core/types';
import { buildAskAiText } from '../coach/ask-ai';
import { GRADE_LABEL, allowsMate, explainMistake, gradeMove } from '../coach/feedback';
import { buildHint, uciToMove } from '../coach/hints';
import { availableRules, ruleEventsForMove } from '../coach/rules';
import { loadGames, positions, removeGame, saveGame } from '../progress/games';
import { loadProgress, saveProgress } from '../progress/storage';
import { computerAnalyzeOptions, levelLabel, nextLevel, pickComputerMove, strengthFor } from '../strength/levels';

export type Phase = 'loading' | 'user-turn' | 'checking-move' | 'awaiting-decision' | 'computer-thinking' | 'game-over';
export interface GameSummary { result: GameResult; reason: EndReason; mistakes: number; blunders: number; hintsUsed: number; levelBefore: number; levelAfter: number; levelChosen: boolean }
export interface ControllerView {
  phase: Phase; fen: string; userColor: Color; level: number; levelLabel: string; feedbackOn: boolean; nextLevel: number;
  dests: Map<Square, Square[]>; lastMove: { from: Square; to: Square } | null; inCheck: boolean;
  feedback: { grade: Grade; label: string; text: string } | null;
  hint: { stage: 1 | 2 | 3; text: string; highlight?: Square; arrow?: { from: Square; to: Square } } | null;
  ruleIntro: { key: RuleKey; squares: Square[] } | null;
  summary: GameSummary | null; reviewId: string | null; canUndo: boolean; engineError: string | null;
}

type Deps = {
  /** An engine, or a factory that is called in init() so a failure to create the worker is reported too. */
  engine: Engine | (() => Engine);
  storage: Pick<Storage, 'getItem' | 'setItem'>;
  onChange: (v: ControllerView) => void;
  rng?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

const ENGINE_ERROR = '체스 엔진을 불러오지 못했어요. 페이지를 새로고침해 주세요.';
const USER_ANALYSIS = { depth: 12, multipv: 1 } as const;
const MIN_THINK_MS = 500;

/** The turn state machine. Every position change bumps `token`; async results for an older token are dropped. */
export class Controller {
  private progress: Progress;
  private session = new GameSession('w');
  private phase: Phase = 'loading';
  private engine: Engine | null;
  private ready: Promise<boolean>;
  private markReady: (ok: boolean) => void = () => {};
  private token = 0;
  private gameLevel: number;
  /** Level the user picked during this game for the next one; it wins over the automatic adjustment. */
  private chosenLevel: number | null = null;
  private analysis: Promise<EngineLine | null> = Promise.resolve(null);
  private feedback: ControllerView['feedback'] = null;
  private hintData: { hint: Hint; stage: 1 | 2 | 3 } | null = null;
  private hintedHere = false;
  private counts = { mistakes: 0, blunders: 0, hintsUsed: 0 };
  /** Unread rule cards; the first is shown. `available` ones are about a move the user can make right now. */
  private intros: { key: RuleKey; squares: Square[]; available: boolean }[] = [];
  private summary: GameSummary | null = null;
  /** Full-strength evaluations of this game's positions by FEN, kept for the review. */
  private evals = new Map<string, Eval>();
  /** The saved record of this game, once it is over. */
  private reviewId: string | null = null;
  private engineError: string | null = null;
  private rng: () => number;
  private sleep: (ms: number) => Promise<void>;

  constructor(private d: Deps) {
    this.progress = loadProgress(d.storage);
    this.engine = typeof d.engine === 'function' ? null : d.engine;
    this.ready = this.engine ? Promise.resolve(true) : new Promise((r) => { this.markReady = r; });
    this.gameLevel = this.progress.level;
    this.rng = d.rng ?? Math.random;
    this.sleep = d.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async init(): Promise<void> {
    try {
      this.engine ??= (this.d.engine as () => Engine)();
      await this.engine.init();
      this.markReady(true);
    } catch {
      this.engine = null;
      this.markReady(false);
      this.fail();
    }
  }

  /** True once newGame() has been called, even if it is still waiting for the engine. */
  get gameRequested(): boolean { return this.token > 0; }

  view(): ControllerView {
    const s = this.session;
    const last = s.lastMove();
    const h = this.hintData;
    let hint: ControllerView['hint'] = null;
    if (h) {
      hint = { stage: h.stage, text: h.hint.direction };
      if (h.stage >= 2) hint.highlight = h.hint.pieceSquare;
      if (h.stage === 3) {
        hint.arrow = { from: h.hint.move.from, to: h.hint.move.to };
        hint.text = `추천 수: ${this.san(h.hint.move)} — ${h.hint.reason}`;
      }
    }
    return {
      phase: this.phase, fen: s.fen(), userColor: s.userColor, level: this.gameLevel, levelLabel: levelLabel(this.gameLevel),
      feedbackOn: this.progress.feedbackOn, nextLevel: this.progress.level,
      dests: this.phase === 'user-turn' ? s.dests() : new Map(),
      lastMove: last ? { from: last.from, to: last.to } : null, inCheck: s.inCheck(),
      feedback: this.feedback, hint, ruleIntro: this.intros[0] ? { key: this.intros[0].key, squares: this.intros[0].squares } : null, summary: this.summary, reviewId: this.reviewId,
      canUndo: this.undoAllowed(), engineError: this.engineError,
    };
  }

  async newGame(userColor: Color, fen?: string): Promise<void> {
    const t = ++this.token;
    if (!(await this.ready) || t !== this.token) return;
    this.token++;
    this.session = new GameSession(userColor, fen);
    this.gameLevel = this.progress.level;
    this.chosenLevel = null;
    this.counts = { mistakes: 0, blunders: 0, hintsUsed: 0 };
    this.feedback = null; this.summary = null; this.intros = []; this.evals = new Map(); this.reviewId = null;
    this.eng().newGame().catch(() => this.fail());
    if (this.session.turn() === userColor) this.enterUserTurn();
    else await this.computerTurn();
  }

  async userMove(m: MoveInput): Promise<void> {
    if (this.phase !== 'user-turn') return;
    const fenBefore = this.session.fen();
    const beforeAnalysis = this.analysis;
    const move = this.session.play(m);
    if (!move) return this.emit();
    const t = ++this.token;
    this.feedback = null; this.hintData = null;
    this.clearRuleSquares();
    this.noteMoveRules(move);
    if (this.session.status().over) return this.finishGame();
    this.phase = 'checking-move';
    this.emit();
    const fenAfter = this.session.fen(), line = this.session.position();
    let before: EngineLine | null, after: EngineLine | null;
    try {
      [before, after] = await Promise.all([beforeAnalysis, this.evaluate()]);
    } catch { return this.fail(); }
    if (t !== this.token) return;
    let grade: Grade = 'good';
    if (before && after) {
      const user = this.session.userColor;
      grade = gradeMove(userCp(before.score, user, user), userCp(after.score, user === 'w' ? 'b' : 'w', user), allowsMate(before.score, after.score));
      if (grade === 'mistake') this.counts.mistakes++;
      if (grade === 'blunder') this.counts.blunders++;
      if (this.progress.feedbackOn) {
        const text = grade === 'mistake' || grade === 'blunder' ? explainMistake({ fenBefore, fenAfter, line, user, before, after }) : '';
        this.feedback = { grade, label: GRADE_LABEL[grade], text };
      }
    }
    if (this.progress.feedbackOn && (grade === 'mistake' || grade === 'blunder')) {
      this.phase = 'awaiting-decision';
      return this.emit();
    }
    await this.computerTurn();
  }

  async continueAfterMistake(): Promise<void> {
    if (this.phase === 'awaiting-decision') await this.computerTurn();
  }

  undo(): void {
    if (!this.undoAllowed() || !this.session.undoToMyTurn()) return;
    this.token++;
    this.feedback = null;
    this.clearRuleSquares();
    if (this.phase === 'game-over') {
      // Taking back the losing (or winning) move un-ends the game: the level goes back to what it was.
      this.progress.level = this.chosenLevel ?? this.gameLevel;
      this.save();
      this.summary = null;
      if (this.reviewId) removeGame(this.d.storage, this.reviewId);
      this.reviewId = null;
    }
    this.enterUserTurn();
  }

  private undoAllowed(): boolean {
    if (this.phase === 'loading') return false;
    if (this.phase === 'game-over' && this.summary?.reason === 'resign') return false;
    return this.session.canUndo();
  }

  async hint(): Promise<void> {
    if (this.phase !== 'user-turn') return;
    if (this.hintData) {
      this.hintData.stage = Math.min(3, this.hintData.stage + 1) as 1 | 2 | 3;
      return this.emit();
    }
    const t = this.token;
    let best: EngineLine | null;
    try { best = await this.analysis; } catch { return this.fail(); }
    if (t !== this.token || !best || this.phase !== 'user-turn') return;
    this.hintData = { hint: buildHint(this.session.fen(), best, this.session.userColor), stage: 1 };
    if (!this.hintedHere) { this.hintedHere = true; this.counts.hintsUsed++; }
    this.emit();
  }

  /** Looks at any position without touching the game, for the review. */
  async analyzePosition(pos: Position): Promise<Eval | null> {
    await this.ready;
    return (await this.eng().analyze(pos, USER_ANALYSIS, { limit: false }))[0] ?? null;
  }

  resign(): void {
    if (this.phase === 'game-over' || this.phase === 'loading') return;
    this.token++;
    this.session.resign();
    this.finishGame();
  }

  dismissRuleIntro(): void {
    const shown = this.intros.shift();
    if (!shown) return;
    if (!this.progress.seenRules.includes(shown.key)) this.progress.seenRules.push(shown.key);
    this.save();
    this.emit();
  }

  setLevel(level: number): void {
    this.progress.level = Math.max(1, Math.min(10, level));
    // Picking the current level again means "never mind": back to automatic adjustment.
    this.chosenLevel = this.progress.level === this.gameLevel ? null : this.progress.level;
    this.save();
    this.emit();
  }
  setFeedbackOn(on: boolean): void { this.progress.feedbackOn = on; this.save(); this.emit(); }

  async askAiText(): Promise<string> {
    // Snapshot first: the analysis may resolve after the position has changed.
    const t = this.token, s = this.session;
    const snap = { user: s.userColor, fen: s.fen(), pgn: s.pgn(), turn: s.turn(), fb: this.feedback };
    let best: EngineLine | null = null;
    if (this.phase === 'user-turn') { try { best = await this.analysis; } catch { best = null; } }
    if (t !== this.token) best = null;
    const fb = snap.fb;
    return buildAskAiText({
      user: snap.user, fen: snap.fen, pgn: snap.pgn,
      bestSan: best ? sanIn(snap.fen, uciToMove(best.move)) : undefined,
      bestCp: best ? userCp(best.score, snap.turn, snap.user) : undefined,
      lastFeedback: fb ? (fb.text ? `${fb.label}: ${fb.text}` : fb.label) : undefined,
    });
  }

  // --- internals ---

  private enterUserTurn(): void {
    this.phase = 'user-turn';
    this.hintData = null;
    this.hintedHere = false;
    this.analysis = this.evaluate();
    this.analysis.catch(() => this.fail());
    // Cards about a move that is no longer possible go away; they come back the next time it is.
    this.intros = this.intros.filter((i) => !i.available);
    for (const r of availableRules(this.session.legalMoves())) this.offerRule(r.key, r.squares, true);
    this.emit();
  }

  private async computerTurn(): Promise<void> {
    this.phase = 'computer-thinking';
    this.hintData = null;
    this.emit();
    const t = this.token;
    const level = this.gameLevel;
    let lines: EngineLine[];
    try {
      [lines] = await Promise.all([
        this.eng().analyze(this.session.position(), computerAnalyzeOptions(level), strengthFor(level)),
        this.sleep(MIN_THINK_MS),
      ]);
    } catch { return this.fail(); }
    if (t !== this.token) return;
    const legal = this.session.legalMoves().map((m) => m.from + m.to + (m.promotion ?? ''));
    const move = this.session.play(pickComputerMove(lines, legal, level, this.rng)) ?? this.session.play(legal[0]);
    this.token++;
    if (move) this.noteMoveRules(move);
    if (this.session.status().over) return this.finishGame();
    this.enterUserTurn();
  }

  private finishGame(): void {
    const st = this.session.status();
    if (!st.over) return;
    const result: GameResult = st.winner === null ? 'draw' : st.winner === this.session.userColor ? 'win' : 'loss';
    const levelChosen = this.chosenLevel !== null;
    const levelAfter = this.chosenLevel ?? nextLevel(this.gameLevel, result, this.session.usedUndo);
    this.intros = this.intros.filter((i) => !i.available);
    this.progress.level = levelAfter;
    this.save();
    this.summary = { result, reason: st.reason, ...this.counts, levelBefore: this.gameLevel, levelAfter, levelChosen };
    this.saveForReview(result, st.reason);
    this.phase = 'game-over';
    this.hintData = null;
    this.emit();
  }

  private saveForReview(result: GameResult, reason: EndReason): void {
    const s = this.session;
    if (!s.canUndo()) return; // no move of the user's to learn from
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const evals = positions(s.startFen, s.moves()).map((fen) => this.evals.get(fen) ?? null);
    saveGame(this.d.storage, { id, endedAt: Date.now(), userColor: s.userColor, level: this.gameLevel, result, reason, startFen: s.startFen, moves: s.moves(), evals });
    if (loadGames(this.d.storage).some((g) => g.id === id)) this.reviewId = id;
  }

  private noteMoveRules(move: Move): void {
    for (const key of ruleEventsForMove(move, this.session.status())) this.offerRule(key, [move.from, move.to], false);
  }

  private offerRule(key: RuleKey, squares: Square[], available: boolean): void {
    if (this.progress.seenRules.includes(key)) return;
    // A card about a move just played already covers the rule; do not replace it with "you can do this too".
    if (available && this.intros.some((i) => i.key === key && i.squares.length > 0)) return;
    this.intros = this.intros.filter((i) => i.key !== key);
    const intro = { key, squares, available };
    // En passant is possible for one move only, so its card goes in front of the others.
    if (available && key === 'en-passant') this.intros.unshift(intro);
    else this.intros.push(intro);
  }

  /** Marks on the board belong to the position they were made for. */
  private clearRuleSquares(): void { this.intros = this.intros.map((i) => ({ ...i, squares: [] })); }

  private san(m: MoveInput): string { return sanIn(this.session.fen(), m); }

  /** Full-strength look at the current position, the same one that move grades and the review use. */
  private async evaluate(): Promise<EngineLine | null> {
    const evals = this.evals, fen = this.session.fen();
    const line = (await this.eng().analyze(this.session.position(), USER_ANALYSIS, { limit: false }))[0] ?? null;
    if (line) evals.set(fen, { score: line.score, move: line.move });
    return line;
  }

  private eng(): Engine {
    if (!this.engine) throw new Error('engine not ready');
    return this.engine;
  }

  private fail(): void { this.engineError = ENGINE_ERROR; this.emit(); }
  private save(): void { saveProgress(this.d.storage, this.progress); }
  private emit(): void { this.d.onChange(this.view()); }
}

function sanIn(fen: string, m: MoveInput): string {
  try { return new Chess(fen).move(m).san; } catch { return m.from + m.to; }
}
