import { useEffect, useRef } from 'react';
import { blockBoxPx, fontFamilyFor } from '@/lib/line-geometry';
import { hasCjkText } from '@/lib/pdf-fonts';
import { normalizeParagraphText } from '@/lib/paragraph-layout';
import type { ITextBlock, Rgb255 } from '@/lib/pdf-types';

interface BlockEditorProps {
  block: ITextBlock;
  initialText: string;
  initialPoint: { x: number; y: number } | null;
  scale: number;
  bg: Rgb255;
  fg: Rgb255;
  onCommit: (text: string) => Promise<void>;
  onCancel: () => void;
}

/**
 * 读取编辑框里的文字：只认用户敲出来的换行（Shift+Enter 产生的 <br>），
 * 不能用 innerText——它会把自动换行也算成换行，导致英文单词被拦腰截断。
 */
function readEditableText(el: HTMLElement): string {
  let out = '';
  const walk = (node: Node) => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out += (child.nodeValue ?? '').replace(/\u00A0/g, ' ');
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if ((child as HTMLElement).tagName === 'BR') {
          out += '\n';
        } else {
          walk(child);
        }
      }
    });
  };
  walk(el);
  return out;
}

/** 直接压在原文上的可编辑段落：光标定位到点击处，打字即改，失焦或 Enter 提交，Esc 放弃 */
export default function BlockEditor({
  block,
  initialText,
  initialPoint,
  scale,
  bg,
  fg,
  onCommit,
  onCancel,
}: BlockEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef({ text: initialText, point: initialPoint });
  const doneRef = useRef(false);

  const box = blockBoxPx(block, scale);
  const fontSize = block.size * scale;
  const lineHeight = block.leading * scale;
  const editingWidth = Math.max(box.width, Math.min(fontSize * 8, 220));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { text, point } = initialRef.current;
    el.textContent = text;
    el.focus({ preventScroll: true });

    let placed = false;
    if (point) {
      const doc = document as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
      };
      const range =
        typeof doc.caretRangeFromPoint === 'function'
          ? doc.caretRangeFromPoint(point.x, point.y)
          : null;
      if (range && el.contains(range.startContainer)) {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        placed = true;
      }
    }
    if (!placed) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }, []);

  const finish = async (commit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (!commit) {
      onCancel();
      return;
    }
    const el = ref.current;
    const value = el ? normalizeParagraphText(readEditableText(el)) : initialRef.current.text;
    try {
      await onCommit(value);
    } finally {
      doneRef.current = false;
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const raw = event.clipboardData.getData('text/plain') ?? '';
    const clean = normalizeParagraphText(raw).replace(/\n+/g, ' ');
    if (clean) document.execCommand('insertText', false, clean);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void finish(false);
    }
  };

  const kind = hasCjkText(initialText) ? 'embed' : block.baseKind;

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      role="textbox"
      aria-multiline="true"
      aria-label="编辑段落文字"
      onBlur={() => {
        void finish(true);
      }}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      onDrop={(event) => event.preventDefault()}
      className="absolute z-30 cursor-text rounded-[2px] outline-none ring-2 ring-primary/70"
      style={{
        left: box.left,
        bottom: box.bottom,
        width: editingWidth,
        minHeight: box.height,
        backgroundColor: `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`,
        color: `rgb(${fg[0]}, ${fg[1]}, ${fg[2]})`,
        fontSize,
        lineHeight: `${lineHeight}px`,
        fontFamily: fontFamilyFor(kind),
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        wordBreak: 'break-word',
        caretColor: 'var(--primary)',
      }}
    />
  );
}
