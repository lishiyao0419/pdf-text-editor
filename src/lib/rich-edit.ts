import type { IRun, Rgb255 } from './pdf-types';

// EXPORTS: FORMAT_COLORS, FONT_SIZE_STEPS, rgbToHex, buildEditableContent, readRichRuns, activeEditor, toggleInline, applyForeColor, applyFontSize, queryActiveFormat

/** 格式工具条上的字色 */
export const FORMAT_COLORS: { name: string; rgb: Rgb255 }[] = [
  { name: '墨黑', rgb: [24, 24, 28] },
  { name: '朱红', rgb: [179, 38, 30] },
  { name: '靛蓝', rgb: [28, 78, 166] },
  { name: '松绿', rgb: [22, 128, 88] },
  { name: '赭石', rgb: [166, 94, 20] },
  { name: '中灰', rgb: [107, 114, 128] },
];

/** 字号档位（pt）：A− / A+ 在档位间上下移动 */
export const FONT_SIZE_STEPS = [9, 10.5, 12, 14, 15, 16, 18, 22, 26, 36];

export function rgbToHex(rgb: Rgb255): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

function rgbToCss(rgb: Rgb255 | null | undefined, fallback: Rgb255): string {
  const c = rgb ?? fallback;
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function parseCssColor(value: string): Rgb255 | null {
  const m = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
  if (!m) return null;
  return [Math.round(Number(m[1])), Math.round(Number(m[2])), Math.round(Number(m[3]))];
}

function sameColor(a: Rgb255 | null, b: Rgb255): boolean {
  return !!a && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function sameFamily(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (v: string | null | undefined) =>
    (v ?? '').toLowerCase().replace(/["']/g, '').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ',').trim();
  return norm(a) === norm(b);
}

export interface IEditableDefaults {
  /** 默认字号（pt） */
  size: number;
  /** 默认字色 */
  color: Rgb255;
  /** 默认字体栈（保留源 PDF 字体） */
  fontFamily?: string | null;
  bold?: boolean;
  italic?: boolean;
}

/**
 * 把富文本内容（或纯文本）写进 contentEditable：
 * 只给与默认样式不同的部分套 span，这样刚点进来时和页面原文看起来一模一样。
 */
export function buildEditableContent(
  el: HTMLElement,
  runs: IRun[][] | null | undefined,
  plainText: string,
  scale: number,
  defaults: IEditableDefaults,
): void {
  el.textContent = '';
  if (!runs || runs.length === 0) {
    if (plainText) el.appendChild(document.createTextNode(plainText));
    return;
  }
  const defaultBold = Boolean(defaults.bold);
  const defaultItalic = Boolean(defaults.italic);
  const defaultFamily = defaults.fontFamily?.trim() || '';
  runs.forEach((para, paraIndex) => {
    if (paraIndex > 0) el.appendChild(document.createTextNode('\n'));
    for (const run of para) {
      if (!run.text) continue;
      const bold = run.bold ?? defaultBold;
      const italic = run.italic ?? defaultItalic;
      const underline = Boolean(run.underline);
      const size = run.size && run.size > 1 ? run.size : defaults.size;
      const color = run.color ?? defaults.color;
      const family = run.fontFamily?.trim() || defaultFamily;
      const needsSpan =
        bold !== defaultBold ||
        italic !== defaultItalic ||
        underline ||
        !sameColor(color, defaults.color) ||
        Math.abs(size - defaults.size) > 0.02 ||
        (!!family && !sameFamily(family, defaultFamily));
      if (!needsSpan) {
        el.appendChild(document.createTextNode(run.text));
        continue;
      }
      const span = document.createElement('span');
      if (bold !== defaultBold) span.style.fontWeight = bold ? '700' : '400';
      if (italic !== defaultItalic) span.style.fontStyle = italic ? 'italic' : 'normal';
      if (underline) span.style.textDecorationLine = 'underline';
      if (!sameColor(color, defaults.color)) span.style.color = rgbToCss(color, defaults.color);
      if (Math.abs(size - defaults.size) > 0.02) span.style.fontSize = `${size * scale}px`;
      if (family && !sameFamily(family, defaultFamily)) span.style.fontFamily = family;
      span.textContent = run.text;
      el.appendChild(span);
    }
  });
}

export interface IReadRunsResult {
  runs: IRun[][];
  text: string;
}

/**
 * 从正在编辑的 contentEditable 里读出富文本：遍历文本节点，用计算样式还原粗体 / 斜体 / 下划线 / 颜色 / 字号；
 * <br>、换行符以及块级子元素都算手动换行。必须在元素还挂在文档里时调用（要读计算样式）。
 */
export function readRichRuns(
  el: HTMLElement,
  scale: number,
  defaults: IEditableDefaults,
): IReadRunsResult {
  const paragraphs: IRun[][] = [[]];

  const styleOf = (node: Element): Omit<IRun, 'text'> => {
    const cs = window.getComputedStyle(node);
    const weight = cs.fontWeight === 'bold' ? 700 : parseInt(cs.fontWeight, 10) || 400;
    const fontSizePx = parseFloat(cs.fontSize) || defaults.size * scale;
    const sizePt = Math.round((fontSizePx / scale) * 100) / 100;
    const parsedColor = parseCssColor(cs.color) ?? defaults.color;
    // text-decoration 不继承：浏览器套了多层 span 时，下划线可能挂在祖先节点上，要一路往上找
    let underline = false;
    let cur: Element | null = node;
    while (cur && cur !== el.parentElement) {
      if (window.getComputedStyle(cur).textDecorationLine.includes('underline')) {
        underline = true;
        break;
      }
      cur = cur.parentElement;
    }
    return {
      bold: weight >= 600,
      italic: cs.fontStyle === 'italic' || cs.fontStyle.startsWith('oblique'),
      underline,
      // 写出绝对样式，避免和默认样式比较时丢失源字体的细微差异
      color: parsedColor,
      size: sizePt,
      fontFamily: cs.fontFamily?.trim() || defaults.fontFamily || null,
    };
  };

  const pushText = (raw: string, style: Omit<IRun, 'text'>) => {
    const parts = raw.split('\n');
    parts.forEach((part, index) => {
      if (index > 0) paragraphs.push([]);
      if (part) paragraphs[paragraphs.length - 1].push({ text: part, ...style });
    });
  };

  const walk = (parent: Node) => {
    parent.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const raw = (child.nodeValue ?? '').replace(/\u00A0/g, ' ');
        if (!raw) return;
        const parentEl = child.parentElement ?? el;
        pushText(raw, styleOf(parentEl));
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const element = child as HTMLElement;
      const tag = element.tagName;
      if (tag === 'BR') {
        paragraphs.push([]);
        return;
      }
      if (tag === 'DIV' || tag === 'P') {
        if (paragraphs[paragraphs.length - 1].length > 0) paragraphs.push([]);
      }
      walk(element);
    });
  };
  walk(el);

  const runs = paragraphs.filter((para) => para.some((run) => run.text.length > 0));
  const text = runs
    .map((para) => para.map((run) => run.text).join(''))
    .join('\n')
    .trim();
  return { runs, text };
}

/** 当前真正处于输入状态的编辑框（焦点在 contentEditable 里才算） */
export function activeEditor(): HTMLElement | null {
  const el = document.activeElement as HTMLElement | null;
  if (!el || !el.isContentEditable || !el.hasAttribute('data-editor-root')) return null;
  return el;
}

function ensureEditorSelection(): boolean {
  const ed = activeEditor();
  if (!ed) return false;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  return ed.contains(sel.getRangeAt(0).commonAncestorContainer);
}

/** 加粗 / 斜体 / 下划线：对选中的文字生效，没选中则对接下来输入的字生效 */
export function toggleInline(cmd: 'bold' | 'italic' | 'underline'): void {
  if (!ensureEditorSelection()) return;
  document.execCommand('styleWithCSS', false, 'true');
  document.execCommand(cmd);
}

/** 改字色：对选中的文字生效，没选中则对接下来输入的字生效 */
export function applyForeColor(hex: string): void {
  if (!ensureEditorSelection()) return;
  document.execCommand('styleWithCSS', false, 'true');
  document.execCommand('foreColor', false, hex);
}

/**
 * 改字号（pt）：选中了就改选中文字的每一截；光标收起时在光标处放一个带字号的零宽占位，
 * 之后敲的字就落在这个字号里（提交时零宽字符会被清掉）。
 */
/** 记下选区在编辑框纯文本里的起止位置（替换 DOM 节点后好还原选区） */
function readSelectionOffsets(ed: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!ed.contains(range.commonAncestorContainer)) return null;
  const startRange = document.createRange();
  startRange.selectNodeContents(ed);
  startRange.setEnd(range.startContainer, range.startOffset);
  const endRange = document.createRange();
  endRange.selectNodeContents(ed);
  endRange.setEnd(range.endContainer, range.endOffset);
  return { start: startRange.toString().length, end: endRange.toString().length };
}

function restoreSelectionOffsets(ed: HTMLElement, offsets: { start: number; end: number }): void {
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  let consumed = 0;
  let startSet = false;
  const walker = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (!startSet && offsets.start <= consumed + len) {
      range.setStart(node, Math.max(offsets.start - consumed, 0));
      startSet = true;
    }
    if (startSet && offsets.end <= consumed + len) {
      range.setEnd(node, Math.max(offsets.end - consumed, 0));
      break;
    }
    consumed += len;
    node = walker.nextNode() as Text | null;
  }
  if (!startSet) {
    range.selectNodeContents(ed);
    range.collapse(false);
  } else if (range.collapsed && offsets.end > offsets.start) {
    range.setEnd(range.startContainer, range.startOffset);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

export function applyFontSize(pt: number, scale: number): void {
  const ed = activeEditor();
  if (!ed) return;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (!ed.contains(range.commonAncestorContainer)) return;

  if (range.collapsed) {
    const span = document.createElement('span');
    span.style.fontSize = `${pt * scale}px`;
    span.appendChild(document.createTextNode('\u200B'));
    range.insertNode(span);
    const next = document.createRange();
    next.setStart(span.firstChild as Node, 1);
    next.collapse(true);
    sel.removeAllRanges();
    sel.addRange(next);
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }

  // 先记下选区；强制用 <font size="7"> 作临时标记（styleWithCSS 打开时浏览器只会写 CSS，找不到标记）
  const offsets = readSelectionOffsets(ed);
  document.execCommand('styleWithCSS', false, 'false');
  document.execCommand('fontSize', false, '7');
  document.execCommand('styleWithCSS', false, 'true');
  const marks = Array.from(ed.querySelectorAll('font[size="7"]'));
  marks.forEach((fontEl) => {
    const span = document.createElement('span');
    span.style.fontSize = `${pt * scale}px`;
    while (fontEl.firstChild) span.appendChild(fontEl.firstChild);
    fontEl.replaceWith(span);
  });
  if (offsets) restoreSelectionOffsets(ed, offsets);
  ed.dispatchEvent(new Event('input', { bubbles: true }));
}

export interface IActiveFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  sizePt: number;
  color: Rgb255 | null;
}

/** 读取光标 / 选区当前位置的格式状态，用来高亮工具条按钮、决定 A− / A+ 往哪档调 */
export function queryActiveFormat(scale: number, fallbackSize: number): IActiveFormat | null {
  const ed = activeEditor();
  if (!ed) return null;
  let bold = false;
  let italic = false;
  let underline = false;
  try {
    bold = document.queryCommandState('bold');
    italic = document.queryCommandState('italic');
    underline = document.queryCommandState('underline');
  } catch {
    // 某些环境不支持 queryCommandState，按未激活处理
  }
  let sizePt = fallbackSize;
  let color: Rgb255 | null = null;
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    // 取选区焦点所在节点的样式：跨格式选区时，起点常停在上一段文字的末尾，不能代表选中的内容
    const anchorOfStyle: Node | null = sel.focusNode ?? sel.getRangeAt(0).startContainer;
    const node = anchorOfStyle ?? sel.getRangeAt(0).startContainer;
    const el = node.nodeType === Node.TEXT_NODE ? node.parentElement : (node as Element | null);
    if (el) {
      const cs = window.getComputedStyle(el);
      const px = parseFloat(cs.fontSize);
      if (px > 0) sizePt = Math.round((px / scale) * 10) / 10;
      color = parseCssColor(cs.color);
    }
  }
  return { bold, italic, underline, sizePt, color };
}
