import { expect, test } from 'vitest';
import { Chess } from 'chess.js';
import { Controller, type ControllerView } from '../src/app/controller';
import { FakeEngine, fenAfter, line } from './fake-engine';
import { STORAGE_KEY } from '../src/progress/storage';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const mv = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4) });
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup(saved?: object) {
  const engine = new FakeEngine();
  const m = new Map<string, string>();
  if (saved) m.set(STORAGE_KEY, JSON.stringify(saved));
  const storage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  const views: ControllerView[] = [];
  const c = new Controller({ engine, storage, onChange: (v) => views.push(v), rng: () => 0.99, sleep: async () => {} });
  const saved_ = () => JSON.parse(m.get(STORAGE_KEY) ?? '{}');
  return { engine, c, views, saved: saved_ };
}

test('new game as white waits for the user', async () => {
  const { c } = setup();
  await c.newGame('w');
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().fen).toBe(START);
  expect(c.view().canUndo).toBe(false);
});

test('new game as black lets the computer move first', async () => {
  const { c, engine } = setup();
  engine.respond(START, [line('e2e4')]);
  await c.newGame('b');
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().fen.split(' ')[1]).toBe('b');
  expect(c.view().lastMove).toEqual({ from: 'e2', to: 'e4' });
});

test('good move: feedback and computer reply', async () => {
  const { c } = setup();
  await c.newGame('w');
  await c.userMove(mv('e2e4'));
  expect(c.view().feedback?.grade).toBe('good');
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().fen.split(' ')[1]).toBe('w');
});

test('blunder waits for a decision, then continue plays the reply', async () => {
  const { c, engine } = setup();
  engine.respond(START, [line('e2e4', 50)]);
  const after = fenAfter('f2f3');
  engine.respond(after, [line('e7e5', 400)]);
  await c.newGame('w');
  const before = engine.calls.length;
  await c.userMove(mv('f2f3'));
  expect(c.view().phase).toBe('awaiting-decision');
  expect(c.view().feedback).toMatchObject({ grade: 'blunder', label: '큰 실수' });
  expect(engine.calls.slice(before).every((x) => x.opts.depth === 12)).toBe(true);
  await c.continueAfterMistake();
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().lastMove).toEqual({ from: 'e7', to: 'e5' });
});

test('undo during decision returns to my turn; a later win with undo keeps the level', async () => {
  const { c, engine, saved } = setup();
  engine.respond(START, [line('f2f3')]);
  engine.respond(fenAfter('f2f3 a7a6'), [line('e2e4', 400)]);
  engine.respond(fenAfter('f2f3 e7e5'), [line('g2g4')]);
  await c.newGame('b');
  await c.userMove(mv('a7a6'));
  expect(c.view().phase).toBe('awaiting-decision');
  c.undo();
  await tick();
  expect(c.view().fen).toBe(fenAfter('f2f3'));
  expect(c.view().phase).toBe('user-turn');
  await c.userMove(mv('e7e5'));
  await c.userMove(mv('d8h4'));
  expect(c.view().summary).toMatchObject({ result: 'win', levelBefore: 1, levelAfter: 1 });
  expect(saved().level).toBe(1);
});

test('ignores stale engine result after undo', async () => {
  const { c, engine } = setup();
  await c.newGame('w');
  engine.holdWhen((x) => x.opts.multipv === 8);
  const p = c.userMove(mv('e2e4'));
  while (!engine.isHolding) await tick();
  expect(c.view().phase).toBe('computer-thinking');
  c.undo();
  await tick();
  engine.release();
  await p;
  await tick();
  expect(c.view().fen).toBe(START);
  expect(c.view().phase).toBe('user-turn');
});

test('user move that ends game goes to game-over', async () => {
  const { c, engine, saved } = setup();
  engine.respond(START, [line('f2f3')]);
  engine.respond(fenAfter('f2f3 e7e5'), [line('g2g4')]);
  await c.newGame('b');
  await c.userMove(mv('e7e5'));
  const before = engine.calls.length;
  await c.userMove(mv('d8h4'));
  expect(c.view().phase).toBe('game-over');
  expect(c.view().summary).toMatchObject({ result: 'win', reason: 'checkmate', levelBefore: 1, levelAfter: 2 });
  expect(engine.calls.length).toBe(before);
  expect(saved().level).toBe(2);
});

test('feedback off: no waiting and no feedback', async () => {
  const { c, engine } = setup({ feedbackOn: false });
  engine.respond(START, [line('e2e4', 50)]);
  engine.respond(fenAfter('f2f3'), [line('e7e5', 400)]);
  await c.newGame('w');
  await c.userMove(mv('f2f3'));
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().feedback).toBeNull();
});

test('hint stages and count', async () => {
  const { c, engine } = setup();
  engine.respond(START, [line('g1f3', 30)]);
  await c.newGame('w');
  const stages: unknown[] = [];
  for (let i = 0; i < 4; i++) { await c.hint(); stages.push(c.view().hint?.stage); }
  expect(stages).toEqual([1, 2, 3, 3]);
  expect(c.view().hint).toMatchObject({ highlight: 'g1', arrow: { from: 'g1', to: 'f3' } });
  c.resign();
  expect(c.view().summary?.hintsUsed).toBe(1);
});

test('hint is cleared after a move', async () => {
  const { c } = setup();
  await c.newGame('w');
  await c.hint();
  await c.userMove(mv('e2e4'));
  expect(c.view().hint).toBeNull();
});

test('first castling shows the rule once', async () => {
  const { c, engine } = setup();
  const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1';
  engine.respond(fen, [line('e8g8')]);
  await c.newGame('w', fen);
  expect(c.view().ruleIntro).toEqual({ key: 'castling', squares: ['e8', 'g8'] });
  c.dismissRuleIntro();
  expect(c.view().ruleIntro).toBeNull();
  await c.userMove(mv('e1g1'));
  expect(c.view().ruleIntro).toBeNull();
});

test('castling available to the user is announced', async () => {
  const { c } = setup();
  await c.newGame('w', 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1');
  expect(c.view().ruleIntro?.key).toBe('castling');
  expect(c.view().ruleIntro?.squares).toEqual(expect.arrayContaining(['g1', 'c1']));
});

test('resign lowers the level', async () => {
  const { c, saved } = setup({ level: 3 });
  await c.newGame('w');
  c.resign();
  expect(c.view().summary).toMatchObject({ result: 'loss', reason: 'resign', levelBefore: 3, levelAfter: 2 });
  expect(saved().level).toBe(2);
});

test('engine strength per level: computer limited, user analysis unlimited', async () => {
  const { c, engine } = setup({ level: 7 });
  await c.newGame('b');
  expect(engine.calls[0]).toMatchObject({ opts: { movetime: 700, multipv: 1 }, strength: { limit: true, elo: 1600 } });
  expect(engine.calls[1]).toMatchObject({ opts: { depth: 12, multipv: 1 }, strength: { limit: false } });
  expect(c.view().levelLabel).toBe('Elo 1600');
});

test('engine failure shows a korean error', async () => {
  const { c, engine } = setup();
  engine.failWith = new Error('boom');
  await c.init();
  expect(c.view().engineError).toBe('체스 엔진을 불러오지 못했어요. 페이지를 새로고침해 주세요.');
});

test('ask-ai text includes the engine suggestion', async () => {
  const { c, engine } = setup();
  engine.respond(START, [line('g1f3', 35)]);
  await c.newGame('w');
  const t = await c.askAiText();
  expect(t).toContain('- 엔진 추천 수: Nf3 (평가 +0.35, 내 기준)');
});

test('setLevel applies next game and is saved', async () => {
  const { c, saved } = setup();
  await c.newGame('w');
  c.setLevel(4);
  expect(saved().level).toBe(4);
  expect(c.view().level).toBe(1);
  await c.newGame('w');
  expect(c.view().level).toBe(4);
});

test('before the first game starts the board is locked', async () => {
  const { c } = setup();
  expect(c.view().phase).toBe('loading');
  expect(c.view().dests.size).toBe(0);
  await c.userMove(mv('e2e4'));
  expect(c.view().fen).toBe(START);
  expect(c.view().canUndo).toBe(false);
});

test('ask-ai text drops the suggestion if the position changed while waiting', async () => {
  const { c, engine } = setup();
  engine.respond(START, [line('g1f3', 35)]);
  engine.holdWhen((x) => x.opts.depth === 12 && x.fen === START);
  const g = c.newGame('w');
  await g;
  const t = c.askAiText();
  while (!engine.isHolding) await tick();
  c.resign();
  await c.newGame('b');
  engine.release();
  const text = await t;
  expect(text).not.toContain('엔진 추천 수');
  expect(text).toContain('- 내 색: 백');
  expect(text).toContain(START);
});

test('undo after a checkmate loss takes the move back and restores the level', async () => {
  const { c, engine, saved } = setup({ level: 3 });
  engine.respond(fenAfter('f2f3'), [line('e7e5')]);
  engine.respond(fenAfter('f2f3 e7e5 g2g4'), [line('d8h4')]);
  await c.newGame('w');
  await c.userMove(mv('f2f3'));
  await c.userMove(mv('g2g4'));
  await c.continueAfterMistake(); // g4 allows mate, so the computer waits first
  expect(c.view().summary).toMatchObject({ result: 'loss', levelAfter: 2 });
  expect(c.view().canUndo).toBe(true);
  c.undo();
  await tick();
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().summary).toBeNull();
  expect(c.view().fen).toBe(fenAfter('f2f3 e7e5'));
  expect(saved().level).toBe(3);
});

test('engine creation failure shows the korean error', async () => {
  const engine = new FakeEngine();
  const c = new Controller({ engine: () => { throw new Error('no worker'); }, storage: { getItem: () => null, setItem: () => {} }, onChange: () => {} });
  await c.init();
  expect(c.view().engineError).toBe('체스 엔진을 불러오지 못했어요. 페이지를 새로고침해 주세요.');
  void engine;
});

test('gameRequested is set as soon as a new game is asked for', async () => {
  const { c } = setup();
  expect(c.gameRequested).toBe(false);
  const p = c.newGame('b');
  expect(c.gameRequested).toBe(true);
  await p;
});

const MATE_IN_1 = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1';

test('a level picked during the game is kept when the game ends', async () => {
  const { c, saved } = setup();
  await c.newGame('w', MATE_IN_1);
  c.setLevel(6);
  await c.userMove(mv('a1a8'));
  expect(c.view().summary).toMatchObject({ result: 'win', levelBefore: 1, levelAfter: 6, levelChosen: true });
  expect(saved().level).toBe(6);
  c.undo();
  expect(c.view().nextLevel).toBe(6);
});

test('picking the current level again goes back to automatic adjustment', async () => {
  const { c } = setup();
  await c.newGame('w', MATE_IN_1);
  c.setLevel(6);
  c.setLevel(1);
  await c.userMove(mv('a1a8'));
  expect(c.view().summary).toMatchObject({ levelAfter: 2, levelChosen: false });
});

test('a level picked in one game does not stop adjustment in the next', async () => {
  const { c } = setup();
  await c.newGame('w', MATE_IN_1);
  c.setLevel(6);
  await c.newGame('w', MATE_IN_1);
  await c.userMove(mv('a1a8'));
  expect(c.view().summary).toMatchObject({ levelBefore: 6, levelAfter: 7 });
});

const CASTLE_THEN_EP = '4k3/3p4/8/4P3/8/8/P7/4K2R w K - 0 1';

test('en passant is explained even while another rule card is open', async () => {
  const { c, engine } = setup();
  const g = new Chess(CASTLE_THEN_EP);
  g.move('a3');
  engine.respond(g.fen(), [line('d7d5')]);
  await c.newGame('w', CASTLE_THEN_EP);
  expect(c.view().ruleIntro?.key).toBe('castling');
  await c.userMove(mv('a2a3'));
  expect(c.view().ruleIntro).toEqual({ key: 'en-passant', squares: ['d6'] });
  c.dismissRuleIntro();
  expect(c.view().ruleIntro).toEqual({ key: 'castling', squares: ['g1'] });
  c.dismissRuleIntro();
  expect(c.view().ruleIntro).toBeNull();
});

test('a card for a special move goes away when the move is no longer possible', async () => {
  const { c, engine, saved } = setup();
  const g = new Chess(CASTLE_THEN_EP);
  g.move('Kf1');
  engine.respond(g.fen(), [line('d7d6')]);
  await c.newGame('w', CASTLE_THEN_EP);
  await c.userMove(mv('e1f1'));
  expect(c.view().phase).toBe('user-turn');
  expect(c.view().ruleIntro).toBeNull();
  expect(saved().seenRules ?? []).not.toContain('castling');
});

test('an unread card about a past move stays but no longer marks the board', async () => {
  const { c, engine } = setup();
  const start = '4k3/3p4/8/8/8/8/P7/4K2R w - - 0 1';
  const g = new Chess(start);
  g.move('Rh8+');
  engine.respond(g.fen(), [line('e8e7')]);
  await c.newGame('w', start);
  await c.userMove(mv('h1h8'));
  expect(c.view().ruleIntro).toEqual({ key: 'check', squares: ['h1', 'h8'] });
  await c.userMove(mv('a2a3'));
  expect(c.view().ruleIntro).toEqual({ key: 'check', squares: [] });
});

// --- saved games for review ---
const games = (views: { store: Map<string, string> }) => JSON.parse(views.store.get('chess-trainer:games:v1') ?? '[]');
function setupGames() {
  const engine = new FakeEngine();
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const c = new Controller({ engine, storage, onChange: () => {}, rng: () => 0.99, sleep: async () => {} });
  return { engine, store, c };
}
const foolsMate = async (s: ReturnType<typeof setupGames>) => {
  s.engine.respond(START, [line('f2f3')]);
  s.engine.respond(fenAfter('f2f3 e7e5'), [line('g2g4')]);
  await s.c.newGame('b');
  await s.c.userMove(mv('e7e5'));
  await s.c.userMove(mv('d8h4'));
};

test('a finished game is saved with its moves and evaluations', async () => {
  const s = setupGames();
  await foolsMate(s);
  const [g] = games(s);
  expect(g).toMatchObject({ userColor: 'b', level: 1, result: 'win', reason: 'checkmate', startFen: START, moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'] });
  expect(g.evals).toHaveLength(5);
  expect(g.evals[2]).toMatchObject({ move: 'g2g4' });
  expect(s.c.view().reviewId).toBe(g.id);
});
test('taking back the end of a game removes its record', async () => {
  const s = setupGames();
  await foolsMate(s);
  s.c.undo();
  expect(games(s)).toEqual([]);
  expect(s.c.view().reviewId).toBeNull();
});
test('taken-back moves are not in the record; a new game clears the review id', async () => {
  const s = setupGames();
  await s.c.newGame('w');
  await s.c.userMove(mv('e2e4'));
  s.c.undo();
  await s.c.userMove(mv('d2d4'));
  s.c.resign();
  expect(games(s)[0].moves[0]).toBe('d2d4');
  expect(games(s)[0].evals).toHaveLength(games(s)[0].moves.length + 1);
  await s.c.newGame('w');
  expect(s.c.view().reviewId).toBeNull();
});
test('a game without a move by the user is not saved', async () => {
  const s = setupGames();
  await s.c.newGame('b');
  s.c.resign();
  expect(games(s)).toEqual([]);
  expect(s.c.view().reviewId).toBeNull();
});
test('no review is offered when the browser refuses to save the game', async () => {
  const c = new Controller({ engine: new FakeEngine(), storage: { getItem: () => null, setItem: () => { throw new Error('blocked'); } }, onChange: () => {}, rng: () => 0.99, sleep: async () => {} });
  await c.newGame('w');
  await c.userMove(mv('e2e4'));
  c.resign();
  expect(c.view().phase).toBe('game-over');
  expect(c.view().reviewId).toBeNull();
});

test('the engine always gets the moves of the game, and is cleared for a new one', async () => {
  const { c, engine } = setup();
  await c.newGame('w');
  expect(engine.newGames).toBe(1);
  await c.userMove(mv('g1f3'));
  expect(engine.calls.map((x) => x.pos.moves.length)).toEqual([0, 1, 1, 2]);
  expect(engine.calls.every((x) => x.pos.startFen === START)).toBe(true);
  await c.newGame('w');
  expect(engine.newGames).toBe(2);
});
test('letting the computer repeat a third time in a won game is a mistake with its reason', async () => {
  const { c, engine } = setup();
  engine.respond(fenAfter('g1f3'), [line('g8f6')]);
  engine.respond(fenAfter('g1f3 g8f6'), [line('e2e4')]);
  engine.respond(fenAfter('g1f3 g8f6 f3g1'), [line('f6g8')]);
  await c.newGame('w');
  for (const m of ['g1f3', 'f3g1', 'g1f3']) await c.userMove(mv(m));
  engine.respond(fenAfter('g1f3 g8f6'), [line('e2e4', 500)]);
  (c as unknown as { enterUserTurn(): void }).enterUserTurn();
  await c.userMove(mv('f3g1'));
  expect(c.view().phase).toBe('awaiting-decision');
  expect(c.view().feedback?.text).toBe('상대가 같은 모양을 3번째로 만들어 무승부로 끝낼 수 있어요');
});
