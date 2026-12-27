import type { Progress, RuleKey } from '../core/types';

export const STORAGE_KEY = 'chess-trainer:v1';
export const DEFAULT_PROGRESS: Progress = { level: 1, seenRules: [], feedbackOn: true };
const RULE_KEYS: RuleKey[] = ['castling', 'en-passant', 'promotion', 'check', 'checkmate', 'stalemate', 'threefold', 'fifty-move', 'insufficient'];

export function loadProgress(s: Pick<Storage, 'getItem'>): Progress {
  let raw: unknown;
  try { raw = JSON.parse(s.getItem(STORAGE_KEY) ?? 'null'); } catch { raw = null; }
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PROGRESS, seenRules: [] };
  const r = raw as Record<string, unknown>;
  const level = typeof r.level === 'number' && Number.isFinite(r.level) ? Math.max(1, Math.min(10, Math.round(r.level))) : DEFAULT_PROGRESS.level;
  const seenRules = Array.isArray(r.seenRules) ? r.seenRules.filter((k): k is RuleKey => RULE_KEYS.includes(k as RuleKey)) : [];
  const feedbackOn = typeof r.feedbackOn === 'boolean' ? r.feedbackOn : DEFAULT_PROGRESS.feedbackOn;
  return { level, seenRules, feedbackOn };
}

export function saveProgress(s: Pick<Storage, 'setItem'>, p: Progress): void {
  try { s.setItem(STORAGE_KEY, JSON.stringify(p)); } catch { /* storage full or blocked: progress just isn't kept */ }
}
