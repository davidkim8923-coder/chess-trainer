export type Color = 'w' | 'b';
export type Square = string; // 'e4'
export interface MoveInput { from: Square; to: Square; promotion?: 'q' | 'r' | 'b' | 'n' }
/** As UCI reports it: from the point of view of the side to move. */
export type Score = { kind: 'cp'; value: number } | { kind: 'mate'; value: number };
export interface EngineLine { multipv: number; depth: number; score: Score; move: string /* uci 'e2e4','a7a8q' */; pv: string[] }
/** What a position is worth and the best move in it; all that a saved game keeps of an engine line. */
export type Eval = Pick<EngineLine, 'score' | 'move'>;
export type StrengthSetting = { limit: false } | { limit: true; elo: number };
export interface AnalyzeOptions { depth?: number; movetime?: number; multipv?: number }
/** A position together with how it came about: repetitions cannot be told from a FEN alone. */
export interface Position { startFen: string; moves: string[] }
export interface Engine {
  init(): Promise<void>;
  /** Makes the engine forget what it worked out in earlier games. */
  newGame(): Promise<void>;
  /** Lines sorted by multipv. */
  analyze(pos: Position, opts: AnalyzeOptions, strength: StrengthSetting): Promise<EngineLine[]>;
}
export type Grade = 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export type HintCategory = 'mate' | 'save-piece' | 'win-material' | 'win-trade' | 'fork' | 'develop' | 'general';
export interface Hint { category: HintCategory; direction: string; pieceSquare: Square; move: MoveInput; reason: string }
export type EndReason = 'checkmate' | 'stalemate' | 'threefold' | 'fifty-move' | 'insufficient' | 'resign';
export type GameResult = 'win' | 'loss' | 'draw';
export type RuleKey = 'castling' | 'en-passant' | 'promotion' | 'check' | 'checkmate' | 'stalemate' | 'threefold' | 'fifty-move' | 'insufficient';
export interface Progress { level: number; seenRules: RuleKey[]; feedbackOn: boolean }
