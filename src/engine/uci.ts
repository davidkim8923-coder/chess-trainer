import type { EngineLine } from '../core/types';

/** Parses a UCI `info` line carrying a principal variation. Bound (non-exact) scores are skipped. */
export function parseInfoLine(line: string): EngineLine | null {
  const t = line.trim().split(/\s+/);
  if (t[0] !== 'info') return null;
  let depth = 0, multipv = 1;
  let score: EngineLine['score'] | null = null;
  let pv: string[] = [];
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case 'depth': depth = Number(t[++i]); break;
      case 'multipv': multipv = Number(t[++i]); break;
      case 'score': {
        const kind = t[++i], value = Number(t[++i]);
        if (kind === 'cp' || kind === 'mate') score = { kind, value };
        break;
      }
      case 'lowerbound': case 'upperbound': return null;
      case 'pv': pv = t.slice(i + 1); i = t.length; break;
    }
  }
  if (!score || pv.length === 0) return null;
  return { multipv, depth, score, move: pv[0], pv };
}

export function parseBestMove(line: string): string | null {
  const m = /^bestmove\s+(\S+)/.exec(line.trim());
  return m && m[1] !== '(none)' ? m[1] : null;
}
