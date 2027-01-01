import { useEffect, useRef } from 'react';
import { blockBoxPx, fontFamilyFor } from '@/lib/line-geometry';
import { normalizeParagraphText } from '@/lib/paragraph-layout';
import { buildEditableContent, readRichRuns, toggleInline } from '@/lib/rich-edit';
import type { ITextBlock, IRun, Rgb255 } from '@/lib/pdf-types';

interface BlockEditorProps {
  block: ITextBlock;
  /** 之前改过并带格式的内容；没改过则为 null，直接用原文 */
  initialRuns: IRun[][] | null;
  initialText: string;
  initialPoint: { x: number; y: number } | null;
  /** 触发进入编辑的点击次数：单击定位光标，双击选词，三击选整段 */
  clickCount: number;
  scale: number;
  bg: Rgb255;
  fg: Rgb255;
  onCommit: (runs: IRun[][], text: string) => Promise<void>;
  onCancel: () => void;
}

/** 按点击坐标定位光标（或按点击次数扩展成选词 / 选段） */
function placeCaret(el: HTMLElement, point: { x: number; y: number } | null, clickCount: number) {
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

/** 取字体在画布里的 ascent / descent（px），用来把编辑文字的首行基线和原文基线对齐 */
function measureFontVD(fontFamily: string, fontSize: number): { ascent: number; descent: number } {
  try {
    const ctx = document.createElement('canvas').getContext('2d');
    if (ctx) {
      ctx.font = `${fontSize}px ${fontFamily}`;
      const m = ctx.measureText('国Ag');
      const a = m.fontBoundingBoxAscent;
      const d = m.fontBoundingBoxDescent;
      if (Number.isFinite(a) && Number.isFinite(d) && a > 0) return { ascent: a, descent: d };
    }
  } catch {
    // 忽略：退回近似度量
  }
  return { ascent: fontSize * 0.9, descent: fontSize * 0.24 };
}

/**
 * 原位编辑段落：点哪儿的字就落在哪儿，和页面原文浑然一体（没有外框）；
 * 直接拖选 / 双击选词 / 三击选段，输入、删除、改字、调格式都在原位置完成。
 * Enter 或点到别处提交，Esc 放弃，Shift+Enter 手动换行。
 */
export default function BlockEditor({
  block,
  initialRuns,
  initialText,
  initialPoint,
  clickCount,
  scale,
  bg,
  fg,
  onCommit,
  onCancel,
}: BlockEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef({ runs: initialRuns, text: initialText, point: initialPoint, count: clickCount });
  const doneRef = useRef(false);

  const box = blockBoxPx(block, scale);
  const fontSize = block.size * scale;
  const lineHeight = block.leading * scale;
  // 编辑时用系统里的近似字体，字宽和 PDF 嵌入字体略有出入，留一点余量免得还没改就先挤出一行
  const editingWidth = Math.max(box.width * 1.05, Math.min(fontSize * 8, 220));
  const fontFamily = fontFamilyFor(block.baseKind);
  // 原文首行基线距文本块顶 0.93em；按字体度量算出编辑框内首行基线位置，并平移对齐
  const vd = measureFontVD(fontFamily, fontSize);
  const baselineFromTop = (lineHeight - (vd.ascent + vd.descent)) / 2 + vd.ascent;
  const desiredBaseline = 0.93 * block.size * scale;
  const baselineShift = desiredBaseline - baselineFromTop;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const init = initialRef.current;
    buildEditableContent(el, init.runs, init.text, scale, block.size, fg);
    el.focus({ preventScroll: true });
    placeCaret(el, init.point, init.count);
    try {
      document.execCommand('styleWithCSS', false, 'true');
    } catch {
      // 忽略：不支持时用标签样式，读取时一样能解析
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
    const read = el ? readRichRuns(el, scale, block.size, fg) : { runs: [], text: initialRef.current.text };
    try {
      await onCommit(read.runs, read.text);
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
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && !event.altKey && (key === 'b' || key === 'i' || key === 'u')) {
      event.preventDefault();
      toggleInline(key === 'b' ? 'bold' : key === 'i' ? 'italic' : 'underline');
      return;
    }
    if (event.key === 'Enter' && event.shiftKey) {
      event.preventDefault();
      document.execCommand('insertLineBreak');
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      void finish(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      void finish(false);
    }
  };

  return (
    <div
      className="absolute z-30 flow-root cursor-text rounded-none"
      style={{
        left: box.left,
        bottom: box.bottom,
        width: editingWidth,
        minHeight: box.height,
        backgroundColor: `rgb(${bg[0]}, ${bg[1]}, ${bg[2]})`,
      }}
    >
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        spellCheck={false}
        role="textbox"
        aria-multiline="true"
        aria-label="编辑段落文字"
        data-editor-root="true"
        data-editor-scale={scale}
        data-editor-default-size={block.size}
        onBlur={() => {
          void finish(true);
        }}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onDrop={(event) => event.preventDefault()}
        className="cursor-text outline-none"
        style={{
          width: '100%',
          marginTop: baselineShift,
          color: `rgb(${fg[0]}, ${fg[1]}, ${fg[2]})`,
          fontSize,
          lineHeight: `${lineHeight}px`,
          fontFamily,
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
