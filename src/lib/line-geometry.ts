import type { FontKey, IBlockEdit, ITextBlock, Rgb255 } from './pdf-types';
import { canvasFontFamily } from './text-font';

// EXPORTS: IBoxPx, IPreviewPiece, blockBoxPx, editCoverRects, editPreviewPieces, fontFamilyFor, fontVerticalMetrics, baselineFromLineTop, baselineAboveLineBottom

/** 定位盒，单位为 CSS px，bottom 自页面底部起算 */
export interface IBoxPx {
  left: number;
  bottom: number;
  width: number;
  height: number;
}

let metricsCtx: CanvasRenderingContext2D | null | undefined;
const metricsCache = new Map<string, { ascent: number; descent: number }>();

/** 取字体在画布里的 ascent / descent（px），用来把编辑文字和预览文字的基线精确对齐到原文 */
export function fontVerticalMetrics(
  fontFamily: string,
  sizePx: number,
): { ascent: number; descent: number } {
  const family = fontFamily || canvasFontFamily('sans');
  const key = `${sizePx.toFixed(3)}|${family}`;
  const cached = metricsCache.get(key);
  if (cached) return cached;
  if (metricsCtx === undefined) {
    metricsCtx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  }
  let ascent = sizePx * 0.88;
  let descent = sizePx * 0.24;
  if (metricsCtx) {
    metricsCtx.font = `400 ${sizePx}px ${family}`;
    const m = metricsCtx.measureText('国Ag');
    if (Number.isFinite(m.fontBoundingBoxAscent) && m.fontBoundingBoxAscent > 0) {
      ascent = m.fontBoundingBoxAscent;
    }
    if (Number.isFinite(m.fontBoundingBoxDescent) && m.fontBoundingBoxDescent >= 0) {
      descent = m.fontBoundingBoxDescent;
    }
  }
  const result = { ascent, descent };
  if (metricsCache.size > 800) metricsCache.clear();
  metricsCache.set(key, result);
  return result;
}

/** CSS 行盒高度为 lineHeightPx 时，基线距行盒顶部多少 px */
export function baselineFromLineTop(
  fontFamily: string,
  sizePx: number,
  lineHeightPx: number,
): number {
  const { ascent, descent } = fontVerticalMetrics(fontFamily, sizePx);
  return (lineHeightPx - (ascent + descent)) / 2 + ascent;
}

/** CSS 行盒高度为 lineHeightPx 时，基线距行盒底部多少 px */
export function baselineAboveLineBottom(
  fontFamily: string,
  sizePx: number,
  lineHeightPx: number,
): number {
  return lineHeightPx - baselineFromLineTop(fontFamily, sizePx, lineHeightPx);
}

/** 文本块的热区 / 编辑框：从首行顶包到末行底 */
export function blockBoxPx(block: ITextBlock, scale: number): IBoxPx {
  const topPt = block.baseline + block.size * 0.93;
  const bottomPt =
    block.baseline - (block.lineCount - 1) * block.leading - block.size * 0.26;
  return {
    left: block.x * scale,
    bottom: bottomPt * scale,
    width: Math.max(block.x2 - block.x, 2) * scale,
    height: Math.max(topPt - bottomPt, 2) * scale,
  };
}

export interface ICoverRectPx extends IBoxPx {
  color?: Rgb255;
}

/** 预览里盖住原文字用的色块：原段落每一行对应一块（新增文字没有要遮盖的原文） */
export function editCoverRects(edit: IBlockEdit, scale: number): ICoverRectPx[] {
  if (edit.kind === 'insert') return [];
  if (edit.covers && edit.covers.length > 0) {
    return edit.covers.map((cover) => ({
      left: cover.x * scale,
      bottom: cover.y * scale,
      width: cover.width * scale,
      height: cover.height * scale,
      color: cover.color,
    }));
  }
  const rects: ICoverRectPx[] = [];
  for (let i = 0; i < edit.lineCount; i += 1) {
    const baseline = edit.baseline - i * edit.leading;
    rects.push({
      left: (edit.x - 1) * scale,
      bottom: (baseline - edit.size * 0.27) * scale,
      width: (edit.x2 - edit.x + 2) * scale,
      height: edit.size * 1.18 * scale,
      color: edit.bg,
    });
  }
  return rects;
}

/** 预览里重排后的一截文字（带样式） */
export interface IPreviewPiece {
  key: string;
  left: number;
  bottom: number;
  fontSize: number;
  text: string;
  color: Rgb255;
  fontKey: FontKey;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/** 把排好版的富文本行拆成绝对定位的预览片段，并按真实字体度量对齐基线 */
export function editPreviewPieces(edit: IBlockEdit, scale: number): IPreviewPiece[] {
  const out: IPreviewPiece[] = [];
  edit.lines.forEach((line, lineIndex) => {
    const baselinePx = (edit.baseline - line.drop) * scale;
    line.pieces.forEach((piece, pieceIndex) => {
      if (!piece.text) return;
      const fontFamily = piece.fontFamily || canvasFontFamily(piece.fontKey);
      const fontSizePx = piece.size * scale;
      const aboveBottom = baselineAboveLineBottom(fontFamily, fontSizePx, fontSizePx);
      out.push({
        key: `${lineIndex}-${pieceIndex}`,
        left: (edit.x + piece.x) * scale,
        bottom: baselinePx - aboveBottom,
        fontSize: fontSizePx,
        text: piece.text,
        color: piece.color ?? edit.fg,
        fontKey: piece.fontKey,
        fontFamily,
        bold: piece.bold,
        italic: piece.italic,
        underline: piece.underline,
      });
    });
  });
  return out;
}

/** 预览叠层里用哪套 CSS 字体（和量宽、导出保持同一套字体） */
export function fontFamilyFor(kind: FontKey): string {
  return canvasFontFamily(kind);
}
