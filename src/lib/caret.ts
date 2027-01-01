/** 按点击坐标在 contentEditable 里定位光标；双击选词、三击选整段，定位失败时落到末尾 */
export function placeCaretInEditor(
  el: HTMLElement,
  point: { x: number; y: number } | null,
  clickCount: number,
): void {
  const selection = window.getSelection();
  if (!selection) return;

  let placed = false;
  if (point) {
    const doc = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
      caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    };
    const tryCaret = (x: number, y: number): Range | null => {
      if (typeof doc.caretRangeFromPoint === 'function') {
        return doc.caretRangeFromPoint(x, y);
      }
      if (typeof doc.caretPositionFromPoint === 'function') {
        const pos = doc.caretPositionFromPoint(x, y);
        if (pos && el.contains(pos.offsetNode)) {
          const r = document.createRange();
          r.setStart(pos.offsetNode, pos.offset);
          r.collapse(true);
          return r;
        }
      }
      return null;
    };
    let range = tryCaret(point.x, point.y);
    if (!range || !el.contains(range.startContainer)) {
      // 点在行边缘或滚动瞬间可能差几个像素：把坐标夹进编辑框内部再试一次
      const rect = el.getBoundingClientRect();
      const cx = Math.min(Math.max(point.x, rect.left + 1), rect.right - 1);
      const cy = Math.min(Math.max(point.y, rect.top + 2), rect.bottom - 2);
      range = tryCaret(cx, cy);
    }
    if (range && el.contains(range.startContainer)) {
      selection.removeAllRanges();
      selection.addRange(range);
      placed = true;
    }
  }
  if (!placed) {
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  // 双击选词、三击选整段
  const sel = selection as Selection & {
    modify?: (alter: string, direction: string, granularity: string) => void;
  };
  if (clickCount >= 3) {
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  } else if (clickCount === 2 && typeof sel.modify === 'function') {
    try {
      sel.modify('move', 'backward', 'word');
      sel.modify('extend', 'forward', 'word');
    } catch {
      // 个别浏览器不支持 modify，保持单击定位的光标即可
    }
  }
}
