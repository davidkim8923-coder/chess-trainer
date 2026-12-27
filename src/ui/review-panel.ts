import { GRADE_LABEL } from '../coach/feedback';
import type { Grade } from '../core/types';
import type { ReviewSession, ReviewView } from '../review/session';
import { h, mountCopy } from './dom';

const MARK: Record<Grade, string> = { good: '', inaccuracy: '△', mistake: '⚠', blunder: '✖' };

/** The side panel while a finished game is being reviewed. */
export function mountReviewPanel(el: HTMLElement, onClose: () => void): { render(r: ReviewSession, v: ReviewView): void } {
  let r: ReviewSession | null = null;
  let v: ReviewView | null = null;
  const button = (text: string, fn: (r: ReviewSession, v: ReviewView) => void, cls = '') => {
    const b = h('button', cls, text);
    b.onclick = () => { if (r && v) fn(r, v); };
    return b;
  };
  const title = h('div', 'status');
  const message = h('section', 'message');
  const first = button('⏮', (r) => r.go(0)), prev = button('◀', (r, v) => r.go(v.index - 1));
  const next = button('▶', (r, v) => r.go(v.index + 1)), last = button('⏭', (r, v) => r.go(v.total));
  for (const [b, name] of [[first, '처음으로'], [prev, '이전 수'], [next, '다음 수'], [last, '끝으로']] as const) { b.title = name; b.setAttribute('aria-label', name); }
  const nextMistake = button('', (r) => r.nextMistake(), 'primary');
  const nav = h('div', 'buttons review-nav');
  nav.append(first, prev, next, last, nextMistake);
  const retry = button('', (r) => r.startRetry(), 'primary');
  const answer = button('', (r) => r.showAnswer());
  const back = button('게임에서 둔 수 보기', (r, v) => r.go(v.index));
  const actions = h('div', 'buttons');
  actions.append(retry, answer, back);
  const list = h('div', 'move-list');
  const legend = h('p', 'legend', '△ 부정확 · ⚠ 실수 · ✖ 큰 실수');
  const foot = h('div', 'buttons');
  const ask = button('AI에게 물어보기', (r) => void copy(r.askAiText()), 'ghost');
  const close = h('button', 'ghost', '복기 끝내기');
  close.onclick = onClose;
  foot.append(ask, close);
  // What changes height from move to move goes below the arrows and the list, so they stay under the pointer.
  el.append(title, nav, list, legend, message, actions, foot);
  const copy = mountCopy(el);

  document.addEventListener('keydown', (e) => {
    if (!r || !v || el.hidden || document.querySelector('.overlay') || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.target as HTMLElement).closest?.('input, select, textarea')) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    r.go(v.index + (e.key === 'ArrowLeft' ? -1 : 1));
  });

  function card(cls: string, head: string, text: string) {
    const c = h('div', cls);
    c.appendChild(h('strong', '', head));
    if (text) c.appendChild(h('p', '', text));
    message.appendChild(c);
  }

  function renderMessage(v: ReviewView) {
    message.replaceChildren();
    const s = v.step;
    if (v.retry) {
      const { state, grade, text } = v.retry;
      if (state === 'trying') card('hint', '더 좋은 수를 찾아 판에서 직접 둬 보세요', '');
      if (state === 'checking') card('hint', '수를 살펴보는 중…', '');
      if (state === 'right') card('feedback', '정답이에요!', text);
      if (state === 'wrong') card(`feedback grade-${grade}`, `아직 아니에요: ${GRADE_LABEL[grade!]}`, text);
      if (state === 'failed') card('feedback grade-mistake', '이 수를 평가하지 못했어요', '페이지를 새로고침한 뒤 [지난 판]에서 다시 열어 주세요.');
      return;
    }
    if (!s) {
      const n = v.mistakes + v.blunders;
      card('hint', n ? `내 실수 ${v.mistakes}번 · 큰 실수 ${v.blunders}번` : '내 실수가 없어요', n ? '[다음 실수로]를 누르거나 ▶로 한 수씩 넘겨 보세요. 키보드 ← →도 돼요.' : '▶나 키보드 ← →로 한 수씩 넘겨 보세요.');
    } else if (s.grade) {
      const bad = s.grade === 'mistake' || s.grade === 'blunder';
      card(s.byUser ? `feedback grade-${s.grade}` : 'feedback by-computer', `${bad ? '⚠ ' : ''}${s.byUser ? '' : '컴퓨터의 '}${GRADE_LABEL[s.grade]}`, s.text);
    } else {
      card('feedback by-computer', v.filling ? '평가하는 중…' : '이 수는 평가가 없어요', '');
    }
    if (v.answer) card('hint', v.answer, '');
    if (v.fillFailed) card('feedback grade-mistake', '일부 수를 평가하지 못했어요', '');
  }

  function renderList(v: ReviewView) {
    const scroll = list.scrollTop;
    list.replaceChildren();
    let row: HTMLElement | null = null;
    let current: HTMLElement | null = null;
    v.steps.forEach((s, i) => {
      if (!row || s.color === 'w') {
        row = h('div', 'move-row');
        row.appendChild(h('span', 'move-no', `${s.moveNumber}.`));
        if (s.color === 'b') row.appendChild(h('span', 'move-gap', '…'));
        list.appendChild(row);
      }
      const b = h('button', `move${s.byUser ? ' mine' : ''}${s.grade ? ` grade-${s.grade}` : ''}`, `${s.san} ${s.grade ? MARK[s.grade] : ''}`.trim());
      b.title = `${s.byUser ? '내 수' : '컴퓨터의 수'}${s.grade ? `: ${GRADE_LABEL[s.grade]}` : ''}`;
      b.onclick = () => r?.go(i + 1);
      if (i + 1 === v.index) { b.classList.add('current'); b.setAttribute('aria-current', 'true'); current = b; }
      row.appendChild(b);
    });
    // Keep the current move visible by scrolling the list only, not the page.
    const c = current as HTMLElement | null;
    list.scrollTop = scroll;
    if (!c) list.scrollTop = 0;
    else if (c.offsetTop < list.scrollTop) list.scrollTop = c.offsetTop;
    else if (c.offsetTop + c.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = c.offsetTop + c.offsetHeight - list.clientHeight;
  }

  return {
    render(session, view) {
      r = session; v = view;
      const s = view.step;
      title.textContent = s ? `${s.moveNumber}수 · ${s.byUser ? '내 수' : '컴퓨터의 수'} ${s.san}` : '복기 · 시작 위치';
      renderMessage(view);
      renderList(view);
      first.disabled = prev.disabled = view.index === 0;
      next.disabled = last.disabled = view.index === view.total;
      nextMistake.disabled = !view.hasNextMistake;
      nextMistake.textContent = view.hasNextMistake ? '다음 실수로' : '남은 실수 없음';
      const trying = view.retry?.state;
      retry.hidden = !view.canRetry || trying === 'trying' || trying === 'checking' || trying === 'right';
      retry.textContent = trying ? '다시 해 보기' : '다시 둬 보기';
      answer.hidden = !s?.best || s.isBest || !!view.answer || trying === 'checking';
      answer.textContent = s?.byUser ? '정답 보기' : '더 좋은 수 보기';
      back.hidden = !trying && !view.answer;
    },
  };
}
