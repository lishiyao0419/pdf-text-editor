import type { FontKey, IBlockEdit, ITextBlock, Rgb255 } from './pdf-types';

// EXPORTS: IBoxPx, IPreviewPiece, blockBoxPx, editCoverRects, editPreviewPieces, fontFamilyFor

/** 定位盒，单位为 CSS px，bottom 自页面底部起算 */
export interface IBoxPx {
  left: number;
  bottom: number;
  width: number;
  height: number;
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

/** 预览里盖住原文字用的色块：原段落每一行对应一块（新增文字没有要遮盖的原文） */
export function editCoverRects(edit: IBlockEdit, scale: number): IBoxPx[] {
  if (edit.kind === 'insert') return [];
  const rects: IBoxPx[] = [];
  for (let i = 0; i < edit.lineCount; i += 1) {
    const baseline = edit.baseline - i * edit.leading;
    rects.push({
      left: (edit.x - 1) * scale,
      bottom: (baseline - edit.size * 0.27) * scale,
      width: (edit.x2 - edit.x + 2) * scale,
      height: edit.size * 1.18 * scale,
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
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

/** 把排好版的富文本行拆成绝对定位的预览片段 */
export function editPreviewPieces(edit: IBlockEdit, scale: number): IPreviewPiece[] {
  const out: IPreviewPiece[] = [];
  edit.lines.forEach((line, lineIndex) => {
    const baseline = edit.baseline - line.drop;
    line.pieces.forEach((piece, pieceIndex) => {
      if (!piece.text) return;
      out.push({
        key: `${lineIndex}-${pieceIndex}`,
        left: (edit.x + piece.x) * scale,
        bottom: (baseline + 0.12 * piece.size) * scale,
        fontSize: piece.size * scale,
        text: piece.text,
        color: piece.color ?? edit.fg,
        fontKey: piece.fontKey,
        bold: piece.bold,
        italic: piece.italic,
        underline: piece.underline,
      });
    });
  });
  return out;
}

/** 预览叠层里用哪套 CSS 字体（尽量贴近导出时嵌入的字体） */
export function fontFamilyFor(kind: FontKey): string {
  if (kind === 'serif') {
    return "'Noto Serif SC', 'Songti SC', SimSun, 'Times New Roman', serif";
  }
  if (kind === 'mono') {
    return "Consolas, 'Courier New', Courier, monospace";
  }
  return "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";
}
