import { useEffect, useRef } from 'react';
import { baselineFromLineTop, blockBoxPx, fontFamilyFor } from '@/lib/line-geometry';
import { placeCaretInEditor } from '@/lib/caret';
import { normalizeParagraphText } from '@/lib/paragraph-layout';
import { buildEditableContent, readRichRuns, toggleInline } from '@/lib/rich-edit';
import type { ITextBlock, IRun, Rgb255 } from '@/lib/pdf-types';

interface BlockEditorProps {
  block: ITextBlock;
  /** 之前改过并带格式的内容；没改过则为保留源 PDF 字体 / 字号 / 字色的富文本 */
  initialRuns: IRun[][] | null;
  initialText: string;
  initialPoint: { x: number; y: number } | null;
  /** 触发进入编辑的点击次数：单击定位光标，双击选词，三击选整段 */
  clickCount: number;
  scale: number;
  bg: Rgb255;
  fg: Rgb255;
  /** 源段落主字体栈（initialRuns 为空时的回退） */
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  onCommit: (runs: IRun[][], text: string) => Promise<void>;
  onCancel: () => void;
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
  fontFamily,
  bold,
  italic,
  onCommit,
  onCancel,
}: BlockEditorProps) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef({ runs: initialRuns, text: initialText, point: initialPoint, count: clickCount });
  const doneRef = useRef(false);

  const box = blockBoxPx(block, scale);
  const fontSize = block.size * scale;
  const lineHeight = block.leading * scale;
  const editingWidth = Math.max(box.width + 1, fontSize * 2);

  // 默认样式沿用源文件首段文字的字体 / 字重 / 斜体，未单独套 span 的输入文字自然保持同样外观
  const firstRun = initialRuns?.flat().find((run) => run.text.trim().length > 0);
  const defaultFontFamily =
    firstRun?.fontFamily?.trim() || fontFamily || fontFamilyFor(block.baseKind);
  const defaultBold = firstRun ? Boolean(firstRun.bold) : Boolean(bold);
  const defaultItalic = firstRun ? Boolean(firstRun.italic) : Boolean(italic);
  const defaults = {
    size: block.size,
    color: fg,
    fontFamily: defaultFontFamily,
    bold: defaultBold,
    italic: defaultItalic,
  };

  // 原文首行基线距文本块顶 0.93em；按原字体的真实 ascent / descent 算出首行基线位置并平移对齐
  const baselineFromTop = baselineFromLineTop(defaultFontFamily, fontSize, lineHeight);
  const desiredBaseline = 0.93 * block.size * scale;
  const baselineShift = desiredBaseline - baselineFromTop;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const init = initialRef.current;
    buildEditableContent(el, init.runs, init.text, scale, {
      size: block.size,
      color: fg,
      fontFamily: defaultFontFamily,
      bold: defaultBold,
      italic: defaultItalic,
    });
    el.focus({ preventScroll: true });
    placeCaretInEditor(el, init.point, init.count);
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
    const read = el
      ? readRichRuns(el, scale, defaults)
      : { runs: [], text: initialRef.current.text };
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
