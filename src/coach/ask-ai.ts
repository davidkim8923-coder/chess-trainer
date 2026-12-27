import type { Color } from '../core/types';

/** Text the user pastes into the Claude side panel. Lines with no value are left out. */
export function buildAskAiText(a: { user: Color; fen: string; pgn: string; bestSan?: string; bestCp?: number; lastFeedback?: string; review?: { played?: string } }): string {
  const lines = [
    a.review ? '체스를 배우는 중이에요. 끝난 판을 복기하고 있어요.' : '체스를 배우는 중이에요.',
    `- 내 색: ${a.user === 'w' ? '백' : '흑'}`,
    `- 현재 판(FEN): ${a.fen}`,
  ];
  if (a.pgn) lines.push(`- 수순(PGN): ${a.pgn}`);
  if (a.bestSan) {
    const ev = a.bestCp == null ? '' : ` (평가 ${a.bestCp >= 0 ? '+' : '-'}${(Math.abs(a.bestCp) / 100).toFixed(2)}, 내 기준)`;
    lines.push(`- 엔진 추천 수: ${a.bestSan}${ev}`);
  }
  if (a.lastFeedback) lines.push(`- 마지막 피드백: ${a.lastFeedback}`);
  if (a.review?.played) lines.push(`- ${a.review.played}`);
  lines.push('지금 이 판에서 무엇을 생각해야 하는지, 그리고 추천 수가 왜 좋은지 설명해 주세요.');
  return lines.join('\n');
}
