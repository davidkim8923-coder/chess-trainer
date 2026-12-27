import { Chess } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Key } from 'chessground/types';
import type { MoveInput } from '../core/types';
import type { BoardView } from '../review/session';
import { pickerStillValid } from './promotion';

const PROMO: { role: NonNullable<MoveInput['promotion']>; label: string; glyph: { w: string; b: string } }[] = [
  { role: 'q', label: '퀸', glyph: { w: '♕', b: '♛' } },
  { role: 'r', label: '룩', glyph: { w: '♖', b: '♜' } },
  { role: 'b', label: '비숍', glyph: { w: '♗', b: '♝' } },
  { role: 'n', label: '나이트', glyph: { w: '♘', b: '♞' } },
];

export function mountBoard(el: HTMLElement, onMove: (m: MoveInput) => void): { render(v: BoardView): void } {
  let view: BoardView | null = null;
  let picker: { box: HTMLElement; fen: string } | null = null;
  const closePicker = () => { picker?.box.remove(); picker = null; };
  const wrap = document.createElement('div');
  wrap.className = 'board-wrap';
  const boardEl = document.createElement('div');
  boardEl.className = 'board';
  wrap.appendChild(boardEl);
  el.appendChild(wrap);

  const cg: Api = Chessground(boardEl, {
    coordinates: true,
    animation: { enabled: true, duration: 200 },
    premovable: { enabled: false },
    movable: { free: false, showDests: true, events: { after: (orig, dest) => handleMove(orig, dest) } },
  });

  function handleMove(from: Key, to: Key) {
    if (!view) return;
    const needsPromo = new Chess(view.fen).moves({ square: from as never, verbose: true }).some((m) => m.to === to && m.promotion);
    if (needsPromo) {
      const fen = view.fen;
      askPromotion(view.userColor, fen).then((promotion) => {
        if (!promotion) { if (view) render(view); return; }
        if (view && pickerStillValid(fen, view)) onMove({ from, to, promotion });
      });
    }
    else onMove({ from, to });
  }

  function askPromotion(color: 'w' | 'b', fen: string): Promise<MoveInput['promotion'] | null> {
    closePicker();
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.className = 'promo';
      box.innerHTML = '<p>어떤 기물로 바꿀까요?</p>';
      const row = document.createElement('div');
      for (const p of PROMO) {
        const b = document.createElement('button');
        b.innerHTML = `<span class="glyph">${p.glyph[color]}</span>${p.label}`;
        b.onclick = () => { closePicker(); resolve(p.role); };
        row.appendChild(b);
      }
      const cancel = document.createElement('button');
      cancel.className = 'ghost cancel';
      cancel.textContent = '취소';
      cancel.onclick = () => { closePicker(); resolve(null); };
      box.append(row, cancel);
      wrap.appendChild(box);
      picker = { box, fen };
    });
  }

  function render(v: BoardView) {
      view = v;
      if (picker && !pickerStillValid(picker.fen, v)) closePicker();
      if (picker) return; // keep the moved pawn where it is while the user chooses
      const color = v.userColor === 'w' ? 'white' : 'black';
      const turn = v.fen.split(' ')[1] === 'w' ? 'white' : 'black';
      const custom = new Map<Key, string>();
      for (const sq of v.ruleIntro?.squares ?? []) custom.set(sq as Key, 'rule-square');
      if (v.hint?.highlight) custom.set(v.hint.highlight as Key, 'hint-square');
      cg.set({
        fen: v.fen.split(' ')[0],
        orientation: color,
        turnColor: turn,
        check: v.inCheck ? turn : false,
        lastMove: v.lastMove ? [v.lastMove.from as Key, v.lastMove.to as Key] : undefined,
        highlight: { lastMove: true, check: true, custom },
        movable: { color: v.phase === 'user-turn' ? color : undefined, dests: v.dests as Map<Key, Key[]> },
      });
      cg.setAutoShapes(v.hint?.arrow ? [{ orig: v.hint.arrow.from as Key, dest: v.hint.arrow.to as Key, brush: 'green' }] : []);
  }

  return { render };
}
