import { useEffect, useRef } from 'react';
import {
  buildEditableContent,
  readRichRuns,
  toggleInline,
} from '@/lib/rich-edit';
import type { IRun, Rgb255 } from '@/lib/pdf-types';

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
  initialRuns?: IRun[][] | null;
  onCommit: (runs: IRun[][], text: string) => Promise<void>;
  onCancel: () => void;
}

const INSERT_FG: Rgb255 = [24, 24, 28];

/**
 * 新增文字框：在页面上点哪儿就在哪儿落笔，Enter 换行，点空白处（失焦）完成，Esc 取消。
 * 与原文段落不同，这里不限制行数，文字会像 Word 一样向下自然铺开；同样支持选中文字调格式。
 */
export default function InsertEditor({
  x,
  baseline,
  size,
  width,
  pageHeight,
  scale,
  initialText,
  initialRuns,
  onCommit,
  onCancel,
}: InsertEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef({ text: initialText, runs: initialRuns ?? null });
  const doneRef = useRef(false);

  const fontSize = size * scale;
  const lineHeight = size * 1.55 * scale;
  const top = (pageHeight - (baseline + size * 0.93)) * scale;
  const left = x * scale;
  const boxWidth = Math.max(width * scale, fontSize * 4);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const init = initialRef.current;
    buildEditableContent(el, init.runs, init.text, scale, size, INSERT_FG);
    el.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // 忽略
    }
    // 初始化只做一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = async (commit: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (!commit) {
      onCancel();
      return;
    }
    const el = ref.current;
    const read = el
      ? readRichRuns(el, scale, size, INSERT_FG)
      : { runs: [], text: initialRef.current.text };
    try {
      await onCommit(read.runs, read.text);
    } finally {
      doneRef.current = false;
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && !event.altKey && (key === 'b' || key === 'i' || key === 'u')) {
      event.preventDefault();
      toggleInline(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
      return;
    }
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
    const clean = raw.replace(/\r/g, '').replace(/\u00A0/g, ' ');
    if (clean) document.execCommand('insertText', false, clean);
  };

  return (
    <div className="pointer-events-none absolute z-50 select-none" style={{ left, top }}>
      <span className="mb-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-900/90 px-2.5 py-1 text-[10px] font-medium leading-none tracking-wide text-white shadow-[0_2px_8px_rgba(15,23,42,0.18)] backdrop-blur-sm">
        <span className="size-1.5 rounded-full bg-primary" />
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
        data-editor-root="true"
        data-editor-scale={scale}
        data-editor-default-size={size}
        onBlur={() => {
          void finish(true);
        }}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onDrop={(event) => event.preventDefault()}
        className="pointer-events-auto cursor-text rounded-md outline-none ring-2 ring-primary/45 shadow-[0_0_0_1px_rgba(255,255,255,0.85),0_8px_24px_-10px_rgba(15,23,42,0.25)]"
        style={{
          width: boxWidth,
          minHeight: lineHeight,
          backgroundColor: 'rgba(255, 255, 255, 0.97)',
          color: `rgb(${INSERT_FG[0]}, ${INSERT_FG[1]}, ${INSERT_FG[2]})`,
          fontSize,
          lineHeight: `${lineHeight}px`,
          fontFamily: "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif",
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          wordBreak: 'break-word',
          caretColor: 'var(--primary)',
          padding: 0,
        }}
      />
    </div>
  );
}
