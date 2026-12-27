import type { Controller, ControllerView } from '../app/controller';
import { h, mountCopy } from './dom';

const CHECKLIST = ['1. 상대 수의 노림수는?', '2. 공짜로 잡힐 기물은?', '3. 체크·잡기·위협은?', '4. 안 쓰는 기물 키우기'];

export function mountPanel(el: HTMLElement, c: Controller, onReview: () => void): { render(v: ControllerView): void } {
  const status = h('div', 'status');
  const checklist = h('section', 'checklist');
  checklist.appendChild(h('h2', '', '생각 순서'));
  const ol = h('ul');
  for (const item of CHECKLIST) ol.appendChild(h('li', '', item));
  checklist.appendChild(ol);

  const message = h('section', 'message');
  const buttons = h('div', 'buttons');
  const hintBtn = h('button', 'primary', '힌트');
  const undoBtn = h('button', '', '한 수 무르기');
  const goBtn = h('button', '', '그냥 진행');
  const askBtn = h('button', 'ghost', 'AI에게 물어보기');
  const reviewBtn = h('button', 'primary', '복기하기');
  hintBtn.onclick = () => void c.hint();
  undoBtn.onclick = () => c.undo();
  goBtn.onclick = () => void c.continueAfterMistake();
  askBtn.onclick = async () => copy(await c.askAiText());
  reviewBtn.onclick = onReview;
  buttons.append(reviewBtn, hintBtn, undoBtn, goBtn, askBtn);
  el.append(status, checklist, message, buttons);
  const copy = mountCopy(el);

  return {
    render(v) {
      const myTurn = v.phase === 'user-turn';
      status.textContent = v.engineError ? '체스 엔진이 켜지지 않았어요' : {
        loading: '체스 엔진을 준비하는 중…',
        'user-turn': '내 차례예요',
        'checking-move': '수를 살펴보는 중…',
        'awaiting-decision': '방금 수를 다시 생각해 볼까요?',
        'computer-thinking': '컴퓨터가 생각하는 중…',
        'game-over': '게임이 끝났어요',
      }[v.phase];
      status.dataset.phase = v.phase;
      checklist.classList.toggle('dim', !myTurn);

      message.replaceChildren();
      if (v.feedback) {
        const f = h('div', `feedback grade-${v.feedback.grade}`);
        f.appendChild(h('strong', '', (v.feedback.grade === 'blunder' || v.feedback.grade === 'mistake' ? '⚠ ' : '') + v.feedback.label));
        if (v.feedback.text) f.appendChild(h('p', '', v.feedback.text));
        message.appendChild(f);
      }
      if (v.hint) {
        const hb = h('div', 'hint');
        hb.appendChild(h('span', 'hint-stage', `힌트 ${v.hint.stage}/3`));
        hb.appendChild(h('p', '', v.hint.text));
        message.appendChild(hb);
      }

      reviewBtn.hidden = !v.reviewId;
      hintBtn.hidden = v.phase === 'game-over';
      hintBtn.disabled = !myTurn || v.hint?.stage === 3;
      hintBtn.textContent = v.hint ? (v.hint.stage < 3 ? '힌트 더 보기' : '힌트 끝') : '힌트';
      undoBtn.disabled = !v.canUndo;
      goBtn.hidden = v.phase !== 'awaiting-decision';
      askBtn.disabled = v.phase === 'loading' || v.phase === 'checking-move' || v.phase === 'computer-thinking';
    },
  };
}
