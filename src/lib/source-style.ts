import { canvasFontFamily } from './text-font';
import type {
  IBlockEdit,
  IEditCover,
  ILineInk,
  IRun,
  ISourceFont,
  ITextBlock,
  ITextLine,
  ITextSpan,
  Rgb255,
} from './pdf-types';

// EXPORTS: spanInkKey, lineInkOf, spanInkOf, spanFontCss, buildSourceRuns, primaryBlockStyle, buildEditMeta, pickInsertStyle

const FALLBACK_INK: ILineInk = { bg: [255, 255, 255], fg: [24, 24, 28] };
const FALLBACK_FONT = canvasFontFamily('sans');

export function spanInkKey(lineId: string, spanIndex: number): string {
  return `${lineId}#${spanIndex}`;
}

export function lineInkOf(line: ITextLine, inkByLine: Record<string, ILineInk>): ILineInk {
  return inkByLine[line.id] ?? FALLBACK_INK;
}

export function spanInkOf(
  line: ITextLine,
  spanIndex: number,
  inkByLine: Record<string, ILineInk>,
): ILineInk {
  return inkByLine[spanInkKey(line.id, spanIndex)] ?? inkByLine[line.id] ?? FALLBACK_INK;
}

export function spanFontCss(span: ITextSpan, fonts: Record<string, ISourceFont>): string {
  const resolved = fonts[span.fontName];
  if (resolved?.css) return resolved.css;
  const safeName = span.fontName.replace(/["\\]/g, '');
  if (!safeName) return canvasFontFamily(span.baseKind);
  return `"${safeName}", ${canvasFontFamily(span.baseKind)}`;
}

function trimRuns(runs: IRun[]): IRun[] {
  const out = runs.filter((r) => r.text.length > 0).map((r) => ({ ...r }));
  while (out.length > 0) {
    const first = out[0];
    const trimmed = first.text.replace(/^\s+/, '');
    if (trimmed) {
      first.text = trimmed;
      break;
    }
    out.shift();
  }
  while (out.length > 0) {
    const last = out[out.length - 1];
    const trimmed = last.text.replace(/\s+$/, '');
    if (trimmed) {
      last.text = trimmed;
      break;
    }
    out.pop();
  }
  return out;
}

function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z0-9]/.test(ch);
}

/**
 * 由原 PDF 的字体切片重建富文本 run：
 * 每一截都保留原字体栈、字号、粗斜体、采样出的原始字色，进入编辑器后改动处自然继承所在位置的样式。
 */
export function buildSourceRuns(
  block: ITextBlock,
  fonts: Record<string, ISourceFont>,
  inkByLine: Record<string, ILineInk>,
): IRun[][] {
  const runs: IRun[] = [];
  let prevLastChar: string | undefined;
  for (const line of block.lines) {
    const lineSpans = line.spans ?? [];
    if (lineSpans.length === 0) continue;
    const firstChar = lineSpans[0].text[0];
    if (runs.length > 0 && isWordChar(prevLastChar) && isWordChar(firstChar)) {
      runs[runs.length - 1].text += ' ';
    }
    lineSpans.forEach((span, spanIndex) => {
      if (!span.text) return;
      const font = fonts[span.fontName];
      const ink = spanInkOf(line, spanIndex, inkByLine);
      runs.push({
        text: span.text,
        bold: Boolean(font?.bold),
        italic: Boolean(font?.italic),
        underline: false,
        color: [ink.fg[0], ink.fg[1], ink.fg[2]],
        size: Math.round(span.size * 100) / 100,
        fontFamily: spanFontCss(span, fonts),
      });
      prevLastChar = span.text[span.text.length - 1];
    });
  }
  const cleaned = trimRuns(runs);
  return cleaned.length > 0 ? [cleaned] : [];
}

export interface IPrimaryTextStyle {
  fontFamily: string;
  color: Rgb255;
  bold: boolean;
  italic: boolean;
  size: number;
}

/** 段落主样式（取第一个非空字体切片），用于编辑器默认样式与新增文字就近取样式 */
export function primaryBlockStyle(
  block: ITextBlock,
  fonts: Record<string, ISourceFont>,
  inkByLine: Record<string, ILineInk>,
): IPrimaryTextStyle {
  for (const line of block.lines) {
    const spans = line.spans ?? [];
    for (let i = 0; i < spans.length; i += 1) {
      const span = spans[i];
      if (!span.text.trim()) continue;
      const font = fonts[span.fontName];
      const ink = spanInkOf(line, i, inkByLine);
      return {
        fontFamily: spanFontCss(span, fonts),
        color: [ink.fg[0], ink.fg[1], ink.fg[2]],
        bold: Boolean(font?.bold),
        italic: Boolean(font?.italic),
        size: span.size,
      };
    }
  }
  return {
    fontFamily: FALLBACK_FONT,
    color: [FALLBACK_INK.fg[0], FALLBACK_INK.fg[1], FALLBACK_INK.fg[2]],
    bold: false,
    italic: false,
    size: block.size,
  };
}

/** 根据原段落每一行生成精确遮盖框（含采样到的该行底色）与默认字色 */
export function buildEditMeta(
  block: ITextBlock,
  inkByLine: Record<string, ILineInk>,
): Pick<IBlockEdit, 'bg' | 'fg' | 'covers'> {
  const covers: IEditCover[] = [];
  let bg: Rgb255 = [255, 255, 255];
  let fg: Rgb255 = [24, 24, 28];
  let hasStyle = false;
  block.lines.forEach((line, lineIndex) => {
    const lineInk = lineInkOf(line, inkByLine);
    if (lineIndex === 0) bg = lineInk.bg;
    const spans = line.spans && line.spans.length > 0 ? line.spans : null;
    let top = line.baseline + line.size * 0.92;
    let bottom = line.baseline - line.size * 0.3;
    let left = line.x;
    let right = line.x2;
    if (spans) {
      top = Math.max(...spans.map((s) => s.baseline + s.size * 0.92));
      bottom = Math.min(...spans.map((s) => s.baseline - s.size * 0.3));
      left = Math.min(...spans.map((s) => s.x));
      right = Math.max(...spans.map((s) => s.x2));
    }
    covers.push({
      x: left - 1,
      y: bottom,
      width: right - left + 2,
      height: Math.max(top - bottom, 2),
      color: [lineInk.bg[0], lineInk.bg[1], lineInk.bg[2]],
    });
    if (!hasStyle) {
      const primarySpan = spans?.find((s) => s.text.trim()) ?? null;
      if (primarySpan && spans) {
        const spanIdx = spans.indexOf(primarySpan);
        const spanInk = spanInkOf(line, spanIdx, inkByLine);
        fg = spanInk.fg;
      } else {
        fg = lineInk.fg;
      }
      hasStyle = true;
    }
  });
  return { bg, fg, covers };
}

/** 新增文字时，就近沿用页面里最近一段的字体与字色，使添字也和原文档浑然一体 */
export function pickInsertStyle(
  blocksByPage: Record<number, ITextBlock[]>,
  pageIndex: number,
  x: number,
  baseline: number,
  fonts: Record<string, ISourceFont>,
  inkByLine: Record<string, ILineInk>,
): { fontFamily: string; color: Rgb255; bg: Rgb255 } {
  const samePage = blocksByPage[pageIndex] ?? [];
  const all = Object.values(blocksByPage).flat();
  const pool = samePage.length > 0 ? samePage : all;
  if (pool.length === 0) {
    return { fontFamily: FALLBACK_FONT, color: [24, 24, 28], bg: [255, 255, 255] };
  }
  let best: ITextBlock | null = null;
  let bestScore = Infinity;
  for (const block of pool) {
    const same = block.pageIndex === pageIndex ? 0 : 1000;
    const dx = Math.max(0, block.x - x, x - block.x2);
    const dy = Math.abs(block.baseline - baseline);
    const score = same + dy * 2 + dx * 0.25;
    if (score < bestScore) {
      bestScore = score;
      best = block;
    }
  }
  if (!best) {
    return { fontFamily: FALLBACK_FONT, color: [24, 24, 28], bg: [255, 255, 255] };
  }
  const style = primaryBlockStyle(best, fonts, inkByLine);
  const bg: Rgb255 =
    best.lines.length > 0 ? lineInkOf(best.lines[0], inkByLine).bg : [255, 255, 255];
  return { fontFamily: style.fontFamily, color: style.color, bg };
}
