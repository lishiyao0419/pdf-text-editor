import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import { loadNotoFontBytes } from './asset-url';
import { pdfFontkit } from './pdf-fontkit';
import { standardFontName } from './pdf-fonts';
import type { FontKey, IBlockEdit, ILaidLine, ILaidPiece, Rgb255 } from './pdf-types';

// EXPORTS: buildEditedPdf

const FAUX_SKEW = 12;

function toPdfColor(c: Rgb255): RGB {
  return rgb(c[0] / 255, c[1] / 255, c[2] / 255);
}

/**
 * 在原 PDF 上叠加改动：改写过的段落先用采样到的底色盖住原文行，再绘入重排后的富文本；
 * 新增文字直接绘入。文档其余内容（图片、矢量、其他文字）原样保留。
 * 粗体 / 斜体：拉丁文字用 PDF 内置的粗体 / 斜体字形；中文字体没有粗斜体，用偏移重绘做仿粗、用倾斜矩阵做仿斜。
 */
export async function buildEditedPdf(
  sourceBytes: Uint8Array,
  edits: IBlockEdit[],
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  pdfDoc.registerFontkit(pdfFontkit);
  const pages = pdfDoc.getPages();
  const fontCache = new Map<string, PDFFont>();
  let notoBytes: ArrayBuffer | null = null;

  const getFont = async (key: FontKey, bold: boolean, italic: boolean): Promise<PDFFont> => {
    const cacheKey = key === 'embed' ? 'embed' : `${key}|${bold ? 1 : 0}|${italic ? 1 : 0}`;
    const cached = fontCache.get(cacheKey);
    if (cached) return cached;
    let font: PDFFont;
    if (key === 'embed') {
      if (!notoBytes) notoBytes = await loadNotoFontBytes();
      font = await pdfDoc.embedFont(notoBytes, { subset: true });
    } else {
      font = await pdfDoc.embedFont(standardFontName(key, bold, italic) as StandardFonts);
    }
    fontCache.set(cacheKey, font);
    return font;
  };

  const ordered = [...edits].sort(
    (a, b) => a.pageIndex - b.pageIndex || b.baseline - a.baseline,
  );

  const drawLine = async (page: PDFPage, edit: IBlockEdit, line: ILaidLine) => {
    const baseline = edit.baseline - line.drop;
    for (const piece of line.pieces) {
      if (!piece.text) continue;
      await drawPiece(page, edit, piece, baseline, getFont);
    }
  };

  for (const edit of ordered) {
    const page = pages[edit.pageIndex];
    if (!page) continue;

    // 原段落的每一行各盖一个色块，避免碰到上下相邻段落的字形；新增文字无需遮盖
    if (edit.kind !== 'insert') {
      for (let i = 0; i < edit.lineCount; i += 1) {
        const baseline = edit.baseline - i * edit.leading;
        page.drawRectangle({
          x: edit.x - 1,
          y: baseline - edit.size * 0.27,
          width: edit.x2 - edit.x + 2,
          height: edit.size * 1.18,
          color: toPdfColor(edit.bg),
        });
      }
    }

    if (!edit.text) continue;
    for (const line of edit.lines) {
      await drawLine(page, edit, line);
    }
  }

  return pdfDoc.save();
}

async function drawPiece(
  page: PDFPage,
  edit: IBlockEdit,
  piece: ILaidPiece,
  baseline: number,
  getFont: (key: FontKey, bold: boolean, italic: boolean) => Promise<PDFFont>,
): Promise<void> {
  const font = await getFont(piece.fontKey, piece.bold, piece.italic);
  const color = toPdfColor(piece.color ?? edit.fg);
  const x = edit.x + piece.x;
  const isEmbed = piece.fontKey === 'embed';
  const skew = isEmbed && piece.italic ? degrees(FAUX_SKEW) : undefined;

  const drawAt = (dx: number) => {
    page.drawText(piece.text, {
      x: x + dx,
      y: baseline,
      size: piece.size,
      font,
      color,
      ...(skew !== undefined ? { ySkew: skew } : {}),
    });
  };

  drawAt(0);
  // 中文字体没有真正的粗体字重：同一行再错开一点点重绘一次，视觉上就是加粗
  if (isEmbed && piece.bold) drawAt(Math.max(piece.size * 0.04, 0.25));

  if (piece.underline) {
    const y = baseline - piece.size * 0.13;
    page.drawLine({
      start: { x, y },
      end: { x: x + piece.width, y },
      thickness: Math.max(piece.size * 0.06, 0.5),
      color,
    });
  }
}
