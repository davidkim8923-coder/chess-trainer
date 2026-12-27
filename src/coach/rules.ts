import type { Move } from 'chess.js';
import type { GameStatus } from '../core/game';
import type { RuleKey, Square } from '../core/types';

export const RULE_TEXTS: Record<RuleKey, { title: string; body: string }> = {
  castling: {
    title: '캐슬링',
    body: '킹을 룩 쪽으로 두 칸 옮기고, 룩을 킹 너머로 넘겨 놓는 특별한 수예요. 킹과 그 룩이 한 번도 움직이지 않았고, 사이에 기물이 없고, 킹이 체크 중이거나 지나가는 칸이 공격받지 않아야 해요. 킹을 안전한 곳에 숨기면서 룩을 싸움에 내보낼 수 있어요.',
  },
  'en-passant': {
    title: '앙파상',
    body: '상대 폰이 처음 두 칸 전진해서 내 폰 바로 옆에 섰을 때, 바로 다음 수에만 그 폰이 지나간 칸으로 대각선 이동하며 잡을 수 있어요. 한 수라도 미루면 이 기회는 사라져요.',
  },
  promotion: {
    title: '프로모션(승급)',
    body: '폰이 반대편 끝 줄에 닿으면 퀸, 룩, 비숍, 나이트 중 하나로 바뀌어요. 대부분은 가장 강한 퀸을 골라요.',
  },
  check: {
    title: '체크',
    body: '킹이 공격받고 있는 상태예요. 체크를 받으면 다음 수에 반드시 킹을 피하거나, 막거나, 공격하는 기물을 잡아야 해요.',
  },
  checkmate: {
    title: '체크메이트',
    body: '체크를 어떤 수로도 피할 수 없는 상태예요. 체크메이트를 당하면 그 판은 져요.',
  },
  stalemate: {
    title: '스테일메이트',
    body: '둘 차례인데 체크는 아니지만 둘 수 있는 수가 하나도 없는 상태예요. 이 경우 무승부가 돼요. 이기고 있을 때는 상대에게 둘 곳을 남겨 줘야 해요.',
  },
  threefold: {
    title: '3회 반복',
    body: '같은 배치가 같은 차례로 세 번 나오면 무승부가 돼요.',
  },
  'fifty-move': {
    title: '50수 규칙',
    body: '양쪽이 50수 동안 폰을 움직이지도, 기물을 잡지도 않으면 무승부가 돼요.',
  },
  insufficient: {
    title: '기물 부족',
    body: '남은 기물로는 어느 쪽도 체크메이트를 만들 수 없으면(예: 킹만 남음) 무승부가 돼요.',
  },
};

/** Rules a move just showed: special moves by flag, check/mate by notation, draws by game status. */
export function ruleEventsForMove(move: Move, status: GameStatus): RuleKey[] {
  const out: RuleKey[] = [];
  if (move.flags.includes('k') || move.flags.includes('q')) out.push('castling');
  if (move.flags.includes('e')) out.push('en-passant');
  if (move.flags.includes('p')) out.push('promotion');
  if (move.san.endsWith('#')) out.push('checkmate');
  else if (move.san.endsWith('+')) out.push('check');
  if (status.over && (status.reason === 'stalemate' || status.reason === 'threefold' || status.reason === 'fifty-move' || status.reason === 'insufficient')) out.push(status.reason);
  return out;
}

/** Special moves the side to move can make right now, with their target squares. */
export function availableRules(legal: Move[]): { key: RuleKey; squares: Square[] }[] {
  const found = new Map<RuleKey, Set<Square>>();
  const add = (k: RuleKey, sq: Square) => { if (!found.has(k)) found.set(k, new Set()); found.get(k)!.add(sq); };
  for (const m of legal) {
    if (m.flags.includes('k') || m.flags.includes('q')) add('castling', m.to);
    if (m.flags.includes('e')) add('en-passant', m.to);
    if (m.flags.includes('p')) add('promotion', m.to);
  }
  return [...found].map(([key, s]) => ({ key, squares: [...s] }));
}
