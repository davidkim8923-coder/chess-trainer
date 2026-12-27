import type { Controller, ControllerView } from '../app/controller';
import { RULE_TEXTS } from '../coach/rules';
import type { EndReason, GameResult, RuleKey } from '../core/types';
import type { GameRecord } from '../progress/games';
import { levelLabel } from '../strength/levels';

const REASON: Record<EndReason, string> = {
  checkmate: '체크메이트', stalemate: '스테일메이트(둘 곳 없음)', threefold: '3회 반복', 'fifty-move': '50수 규칙', insufficient: '기물 부족', resign: '기권',
};

const RESULT: Record<GameResult, string> = { win: '이겼어요', loss: '졌어요', draw: '비겼어요' };

function modal(title: string, body: HTMLElement, actions: [string, () => void, string?][]): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const card = document.createElement('div');
  card.className = 'modal';
  const h = document.createElement('h2');
  h.textContent = title;
  const row = document.createElement('div');
  row.className = 'buttons';
  for (const [label, fn, cls] of actions) {
    const b = document.createElement('button');
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = () => { overlay.remove(); fn(); };
    row.appendChild(b);
  }
  card.append(h, body, row);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  return overlay;
}

const p = (text: string, cls?: string) => { const e = document.createElement('p'); e.textContent = text; if (cls) e.className = cls; return e; };

export function openNewGame(c: Pick<Controller, 'newGame'>): void {
  const body = document.createElement('div');
  body.appendChild(p('어느 색으로 둘까요? 백이 먼저 둬요.'));
  modal('새 게임', body, [['백으로', () => void c.newGame('w'), 'primary'], ['흑으로', () => void c.newGame('b')], ['취소', () => {}, 'ghost']]);
}

export function openPastGames(games: GameRecord[], open: (g: GameRecord) => void): void {
  const body = document.createElement('div');
  body.className = 'past-games';
  if (!games.length) body.appendChild(p('아직 저장된 판이 없어요. 판이 끝나면 최근 10판까지 여기에 남아요.'));
  const overlay = modal('지난 판', body, [['닫기', () => {}, 'ghost']]);
  for (const g of games) {
    const b = document.createElement('button');
    const when = new Date(g.endedAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const head = document.createElement('strong');
    head.textContent = `${RESULT[g.result]} · ${REASON[g.reason]}`;
    b.append(head, p(`${when} · ${g.userColor === 'w' ? '백' : '흑'} · ${levelLabel(g.level)} · ${Math.ceil(g.moves.length / 2)}수`, 'muted'));
    b.onclick = () => { overlay.remove(); open(g); };
    body.appendChild(b);
  }
}

export function openRulesMenu(): void {
  const body = document.createElement('div');
  body.className = 'rules-list';
  for (const key of Object.keys(RULE_TEXTS) as RuleKey[]) {
    const d = document.createElement('details');
    const s = document.createElement('summary');
    s.textContent = RULE_TEXTS[key].title;
    d.append(s, p(RULE_TEXTS[key].body));
    body.appendChild(d);
  }
  modal('규칙 설명', body, [['닫기', () => {}, 'primary']]);
}

/** Rule intro lives in the panel (not a modal) so the highlighted squares on the board stay visible. */
export function mountDialogs(panelEl: HTMLElement, c: Controller, onReview: () => void): { render(v: ControllerView): void } {
  const intro = document.createElement('section');
  intro.className = 'rule-intro';
  panelEl.prepend(intro);
  let shownSummary: object | null = null;

  return {
    render(v) {
      intro.replaceChildren();
      intro.hidden = !v.ruleIntro;
      if (v.ruleIntro) {
        const t = RULE_TEXTS[v.ruleIntro.key];
        const tag = p('새 규칙', 'tag');
        const h = document.createElement('h3');
        h.textContent = t.title;
        const ok = document.createElement('button');
        ok.className = 'primary';
        ok.textContent = '알겠어요';
        ok.onclick = () => c.dismissRuleIntro();
        intro.append(tag, h, p(t.body), ok);
      }

      if (v.summary && v.summary !== shownSummary) {
        shownSummary = v.summary;
        const s = v.summary;
        const body = document.createElement('div');
        body.className = 'summary';
        body.appendChild(p(`끝난 이유: ${REASON[s.reason]}`));
        body.appendChild(p(`실수 ${s.mistakes}번 · 큰 실수 ${s.blunders}번 · 힌트 ${s.hintsUsed}번`));
        body.appendChild(p(`다음 판 강도: ${levelLabel(s.levelAfter)}`, 'strong'));
        if (s.levelChosen) body.appendChild(p('직접 고른 강도예요', 'muted'));
        else if (s.result === 'win' && s.levelAfter === s.levelBefore && s.levelBefore < 10) body.appendChild(p('무르기를 써서 강도는 그대로예요', 'muted'));
        const title = RESULT[s.result] + (s.result === 'win' ? '! 🎉' : '');
        const actions: [string, () => void, string?][] = [['새 게임', () => openNewGame(c), 'primary'], ['판 보기', () => {}, 'ghost']];
        if (v.reviewId) actions.splice(1, 0, ['복기하기', onReview]);
        modal(title, body, actions);
      }
    },
  };
}
