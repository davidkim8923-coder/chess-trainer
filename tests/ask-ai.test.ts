import { expect, test } from 'vitest';
import { buildAskAiText } from '../src/coach/ask-ai';

const F = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

test('full text', () => {
  expect(buildAskAiText({ user: 'w', fen: F, pgn: '1. e4', bestSan: 'Nf3', bestCp: 35, lastFeedback: '좋은 수' })).toBe(
    '체스를 배우는 중이에요.\n' +
    '- 내 색: 백\n' +
    `- 현재 판(FEN): ${F}\n` +
    '- 수순(PGN): 1. e4\n' +
    '- 엔진 추천 수: Nf3 (평가 +0.35, 내 기준)\n' +
    '- 마지막 피드백: 좋은 수\n' +
    '지금 이 판에서 무엇을 생각해야 하는지, 그리고 추천 수가 왜 좋은지 설명해 주세요.');
});
test('missing lines are omitted, negative eval formatted', () => {
  const t = buildAskAiText({ user: 'b', fen: F, pgn: '', bestSan: 'e5', bestCp: -120 });
  expect(t).toContain('- 내 색: 흑');
  expect(t).toContain('(평가 -1.20, 내 기준)');
  expect(t).not.toContain('마지막 피드백');
  expect(t).not.toContain('수순(PGN)');
});
