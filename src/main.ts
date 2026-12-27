import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import './ui/styles.css';
import { Controller, type ControllerView } from './app/controller';
import { UciEngine } from './engine/uci-engine';
import { createStockfishWorker } from './engine/worker';
import { loadGames, saveGame, type GameRecord } from './progress/games';
import { ReviewSession, type ReviewView } from './review/session';
import { levelLabel } from './strength/levels';
import { mountBoard } from './ui/board';
import { mountDialogs, openNewGame, openPastGames, openRulesMenu } from './ui/dialogs';
import { mountPanel } from './ui/panel';
import { mountReviewPanel } from './ui/review-panel';

const app = document.getElementById('app')!;
app.innerHTML = `
  <header class="topbar">
    <h1>체스 트레이너</h1>
    <div class="controls">
      <button id="new" class="primary">새 게임</button>
      <label class="level">강도 <select id="level"></select><span id="level-note"></span></label>
      <label class="toggle"><input type="checkbox" id="feedback" /> 수 평가</label>
      <button id="past" class="ghost">지난 판</button>
      <button id="rules" class="ghost">규칙 설명</button>
      <button id="resign" class="ghost">기권</button>
    </div>
  </header>
  <main class="layout">
    <div id="board-area"></div>
    <aside id="panel" class="panel"></aside>
    <aside id="review" class="panel" hidden></aside>
  </main>
  <div id="engine-error" class="engine-error" hidden></div>
`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const levelSel = $<HTMLSelectElement>('level');
for (let l = 1; l <= 10; l++) levelSel.add(new Option(`${l}단계 · ${levelLabel(l)}`, String(l)));

let renderers: { render(v: ControllerView): void }[] = [];
const controller = new Controller({
  engine: () => new UciEngine(createStockfishWorker()),
  storage: localStorage,
  onChange: (v) => render(v),
});

/** While a review is open it owns the board and the side panel; the game goes on underneath. */
let review: ReviewSession | null = null;
const board = mountBoard($('board-area'), (m) => void (review ? review.tryMove(m) : controller.userMove(m)));
const reviewPanel = mountReviewPanel($('review'), closeReview);

function openReview(record: GameRecord) {
  review?.close();
  const onChange = (v: ReviewView) => { board.render(v.board); reviewPanel.render(r, v); };
  const r = new ReviewSession({
    record, onChange, analyze: (fen) => controller.analyzePosition(fen),
    // Only refresh a game that is still kept: it may have been taken back or pushed out meanwhile.
    onFilled: (g) => { if (loadGames(localStorage).some((x) => x.id === g.id)) saveGame(localStorage, g); },
  });
  review = r;
  showPanels();
  onChange(r.view());
  void r.fill();
  render(controller.view());
}
function closeReview() {
  review?.close();
  review = null;
  showPanels();
  render(controller.view());
}
function showPanels() {
  $('panel').hidden = !!review;
  $('review').hidden = !review;
}
function reviewLastGame() {
  const g = loadGames(localStorage).find((x) => x.id === controller.view().reviewId);
  if (g) openReview(g);
}

renderers = [board, mountPanel($('panel'), controller, reviewLastGame), mountDialogs($('panel'), controller, reviewLastGame)];

function render(v: ControllerView) {
  if (!review) for (const r of renderers) r.render(v);
  levelSel.value = String(v.nextLevel);
  $('level-note').textContent = v.nextLevel !== v.level && v.phase !== 'game-over' ? ' (다음 판부터)' : '';
  $<HTMLInputElement>('feedback').checked = v.feedbackOn;
  $<HTMLButtonElement>('resign').disabled = !!review || v.phase === 'game-over' || v.phase === 'loading';
  const err = $('engine-error');
  err.hidden = !v.engineError;
  err.textContent = v.engineError ?? '';
}

$('new').onclick = () => openNewGame({ newGame: (color) => { closeReview(); return controller.newGame(color); } });
$('past').onclick = () => openPastGames(loadGames(localStorage), openReview);
$('rules').onclick = () => openRulesMenu();
$('resign').onclick = () => { if (confirm('기권할까요? 진 판으로 기록돼요.')) controller.resign(); };
levelSel.onchange = () => controller.setLevel(Number(levelSel.value));
$<HTMLInputElement>('feedback').onchange = (e) => controller.setFeedbackOn((e.target as HTMLInputElement).checked);

render(controller.view());
// Start a game as white once the engine is up, unless the user already chose one from 새 게임.
controller.init().then(() => { if (!controller.view().engineError && !controller.gameRequested) void controller.newGame('w'); });
