import { useEffect, useRef } from 'react';
import { normalizeParagraphText } from '@/lib/paragraph-layout';

interface InsertEditorProps {
  /** 左边缘（pt） */
  x: number;
  /** 首行基线（pt，自页面底部起） */
  baseline: number;
  /** 字号（pt） */
  size: number;
  /** 折行宽度（pt） */
  width: number;
  /** 页面高度（pt） */
  pageHeight: number;
  scale: number;
  initialText: string;
  onCommit: (text: string) => Promise<void>;
  onCancel: () => void;
}

/** 读取编辑框文字：只认手动换行产生的 <br> / 换行符，不把自动折行算成换行 */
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

/**
 * 新增文字框：在页面上点哪儿就在哪儿落笔，Enter 换行，点空白处（失焦）完成，Esc 取消。
 * 与原文段落不同，这里不限制行数，文字会像 Word 一样向下自然铺开。
 */
export default function InsertEditor({
  x,
  baseline,
  size,
  width,
  pageHeight,
  scale,
  initialText,
  onCommit,
  onCancel,
}: InsertEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initialText);
  const doneRef = useRef(false);

  const fontSize = size * scale;
  const lineHeight = size * 1.55 * scale;
  const top = (pageHeight - (baseline + size * 0.93)) * scale;
  const left = x * scale;
  const boxWidth = Math.max(width * scale, fontSize * 4);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.textContent = initialRef.current;
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, []);

  const finish = async (commit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (!commit) {
      onCancel();
      return;
    }
    const el = ref.current;
    let value = el ? readEditableText(el) : initialRef.current;
    // 保留换行，只规整每行内的空白
    value = normalizeParagraphText(value);
    try {
      await onCommit(value);
    } finally {
      doneRef.current = false;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      document.execCommand('insertLineBreak');
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void finish(false);
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const raw = event.clipboardData.getData('text/plain') ?? '';
    const clean = normalizeParagraphText(raw);
    if (clean) document.execCommand('insertText', false, clean);
  };

  return (
    <div
      className="pointer-events-none absolute z-50 select-none"
      style={{ left, top }}
    >
      <span className="mb-1 inline-block whitespace-nowrap rounded-[2px] bg-primary px-1.5 py-0.5 text-[10px] font-medium leading-none tracking-wide text-primary-foreground shadow-sm">
        新增文字 · Enter 换行 · 点空白处完成 · Esc 取消
      </span>
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        role="textbox"
        aria-multiline="true"
        aria-label="新增文字"
        onBlur={() => {
          void finish(true);
        }}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onDrop={(event) => event.preventDefault()}
        className="pointer-events-auto cursor-text rounded-[2px] outline-none ring-2 ring-primary/70"
        style={{
          width: boxWidth,
          minHeight: lineHeight,
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          color: 'rgb(24, 24, 28)',
          fontSize,
          lineHeight: `${lineHeight}px`,
          fontFamily:
            "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif",
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          caretColor: 'var(--primary)',
        }}
      />
    </div>
  );
}
