import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib';
import { loadNotoFontBytes } from './asset-url';
import { pdfFontkit } from './pdf-fontkit';
import type { FontKey, IBlockEdit } from './pdf-types';

// EXPORTS: buildEditedPdf

/**
 * 在原 PDF 上叠加改动：逐条原始行用采样到的底色盖住，再在原来的行位置绘入重排后的新文字。
 * 文档其余内容（图片、矢量、其他文字）原样保留。
 */
export async function buildEditedPdf(
  sourceBytes: Uint8Array,
  edits: IBlockEdit[],
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  pdfDoc.registerFontkit(pdfFontkit);
  const pages = pdfDoc.getPages();
  const fontCache = new Map<FontKey, PDFFont>();
  let notoBytes: ArrayBuffer | null = null;

  const getFont = async (key: FontKey): Promise<PDFFont> => {
    const cached = fontCache.get(key);
    if (cached) return cached;
    let font: PDFFont;
    if (key === 'embed') {
      if (!notoBytes) notoBytes = await loadNotoFontBytes();
      font = await pdfDoc.embedFont(notoBytes, { subset: true });
    } else if (key === 'serif') {
      font = await pdfDoc.embedFont(StandardFonts.TimesRoman);
    } else if (key === 'mono') {
      font = await pdfDoc.embedFont(StandardFonts.Courier);
    } else {
      font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    }
    fontCache.set(key, font);
    return font;
  };

  const ordered = [...edits].sort(
    (a, b) => a.pageIndex - b.pageIndex || b.baseline - a.baseline,
  );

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
          color: rgb(edit.bg[0] / 255, edit.bg[1] / 255, edit.bg[2] / 255),
        });
      }
    }

    if (!edit.text) continue;
    const font = await getFont(edit.fontKey);
    const leadingScaled = edit.leading * (edit.fontSize / edit.size);
    edit.lineTexts.forEach((lineText, i) => {
      if (!lineText) return;
      page.drawText(lineText, {
        x: edit.x + (edit.lineOffsets[i] ?? 0),
        y: edit.baseline - i * leadingScaled,
        size: edit.fontSize,
        font,
        color: rgb(edit.fg[0] / 255, edit.fg[1] / 255, edit.fg[2] / 255),
      });
    });
  }

  return pdfDoc.save();
}
