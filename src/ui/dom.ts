export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/** Copies text for the Claude side panel; if the browser refuses, shows it for copying by hand. */
export function mountCopy(el: HTMLElement): (text: string) => Promise<void> {
  const toast = h('div', 'toast');
  const copyBox = h('textarea', 'copybox');
  copyBox.readOnly = true;
  copyBox.hidden = true;
  el.append(toast, copyBox);
  return async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      copyBox.hidden = true;
      toast.textContent = '복사했어요. Claude 옆창에 붙여넣으세요';
    } catch {
      copyBox.hidden = false;
      copyBox.value = text;
      copyBox.select();
      toast.textContent = '자동 복사가 막혔어요. 아래 글을 선택해 직접 복사해 주세요';
    }
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  };
}
