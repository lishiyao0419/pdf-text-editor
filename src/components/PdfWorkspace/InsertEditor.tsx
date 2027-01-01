import { useEffect, useRef } from 'react';
import { buildEditableContent, readRichRuns, toggleInline } from '@/lib/rich-edit';
import { placeCaretInEditor } from '@/lib/caret';
import { baselineFromLineTop } from '@/lib/line-geometry';
import { canvasFontFamily } from '@/lib/text-font';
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
  initialPoint?: { x: number; y: number } | null;
  clickCount?: number;
  /** 源文档字体栈 / 字色 / 底色：让新增文字看起来就是原文档的一部分 */
  fontFamily?: string;
  color?: Rgb255;
  background?: Rgb255;
  onCommit: (runs: IRun[][], text: string) => Promise<void>;
  onCancel: () => void;
}

const INSERT_FG: Rgb255 = [24, 24, 28];
const INSERT_BG: Rgb255 = [255, 255, 255];

/**
 * 新增文字框：在页面上点哪儿就在哪儿落笔，Enter 换行，点空白处（失焦）完成，Esc 取消。
 * 字体、字色优先沿用就近段落的源样式；不限制行数，文字会像 Word 一样向下自然铺开。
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
  initialPoint,
  clickCount,
  fontFamily,
  color,
  background,
  onCommit,
  onCancel,
}: InsertEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef({
    text: initialText,
    runs: initialRuns ?? null,
    point: initialPoint ?? null,
    count: clickCount ?? 0,
  });
  const doneRef = useRef(false);

  const firstRun = initialRuns?.flat().find((run) => run.text.trim().length > 0);
  const defaultColor: Rgb255 = color ?? INSERT_FG;
  const defaultBg: Rgb255 = background ?? INSERT_BG;
  const defaultFontFamily =
    firstRun?.fontFamily?.trim() || fontFamily?.trim() || canvasFontFamily('sans');
  const defaultBold = firstRun ? Boolean(firstRun.bold) : false;
  const defaultItalic = firstRun ? Boolean(firstRun.italic) : false;
  const defaults = {
    size,
    color: defaultColor,
    fontFamily: defaultFontFamily,
    bold: defaultBold,
    italic: defaultItalic,
  };

  const fontSize = size * scale;
  const lineHeight = size * 1.55 * scale;
  const top = (pageHeight - baseline) * scale - baselineFromLineTop(defaultFontFamily, fontSize, lineHeight);
  const left = x * scale;
  const boxWidth = Math.max(width * scale, fontSize * 4);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const init = initialRef.current;
    buildEditableContent(el, init.runs, init.text, scale, {
      size,
      color: defaultColor,
      fontFamily: defaultFontFamily,
      bold: defaultBold,
      italic: defaultItalic,
    });
    el.focus({ preventScroll: true });
    placeCaretInEditor(el, init.point, init.count);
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
      ? readRichRuns(el, scale, defaults)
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
      <span className="absolute bottom-full left-0 mb-1.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-900/90 px-2.5 py-1 text-[10px] font-medium leading-none tracking-wide text-white shadow-[0_2px_8px_rgba(15,23,42,0.18)] backdrop-blur-sm">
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
        className="pointer-events-auto cursor-text rounded-[3px] outline-none ring-2 ring-primary/45 shadow-[0_0_0_1px_rgba(255,255,255,0.85),0_8px_24px_-10px_rgba(15,23,42,0.25)]"
        style={{
          width: boxWidth,
          minHeight: lineHeight,
          backgroundColor: `rgb(${defaultBg[0]}, ${defaultBg[1]}, ${defaultBg[2]})`,
          color: `rgb(${defaultColor[0]}, ${defaultColor[1]}, ${defaultColor[2]})`,
          fontSize,
          fontWeight: defaultBold ? 700 : 400,
          fontStyle: defaultItalic ? 'italic' : 'normal',
          lineHeight: `${lineHeight}px`,
          fontFamily: defaultFontFamily,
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
