import { PDFDocument, rgb, type PDFPage, type RGB } from 'pdf-lib';
import { canvasFontSpec, rgbCss, warmCanvasFonts } from './text-font';
import type { IBlockEdit, ILaidPiece, Rgb255 } from './pdf-types';

// EXPORTS: buildEditedPdf

function toPdfColor(c: Rgb255): RGB {
  return rgb(c[0] / 255, c[1] / 255, c[2] / 255);
}

/**
 * 把一页上所有改动过的文字画成一张透明底高清图（按页面坐标 1:1，2~4 倍分辨率）。
 * 和界面预览用同一套 CSS 字体渲染，粗体 / 斜体 / 下划线 / 颜色 / 字号都与预览一致；
 * 不需要额外下载 17MB 中文字体，导出快且不受网络影响。
 */
async function renderPageOverlay(
  pageWidth: number,
  pageHeight: number,
  edits: IBlockEdit[],
): Promise<Uint8Array> {
  const maxDim = Math.max(pageWidth, pageHeight, 1);
  const scale = Math.max(1, Math.min(4, 12000 / maxDim));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(pageWidth * scale));
  canvas.height = Math.max(1, Math.ceil(pageHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建导出画布');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  for (const edit of edits) {
    for (const line of edit.lines) {
      const baseline = edit.baseline - line.drop;
      const y = pageHeight - baseline;
      for (const piece of line.pieces) {
        if (!piece.text) continue;
        drawPieceOnCanvas(ctx, edit, piece, y);
      }
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('导出图片生成失败'));
    }, 'image/png');
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function drawPieceOnCanvas(
  ctx: CanvasRenderingContext2D,
  edit: IBlockEdit,
  piece: ILaidPiece,
  baselineY: number,
): void {
  const x = edit.x + piece.x;
  const color = rgbCss(piece.color ?? edit.fg);
  ctx.font = canvasFontSpec(piece.fontKey, piece.bold, piece.italic, piece.size);
  ctx.fillStyle = color;
  ctx.fillText(piece.text, x, baselineY);

  if (piece.underline) {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(piece.size * 0.06, 0.5);
    ctx.beginPath();
    ctx.moveTo(x, baselineY + piece.size * 0.13);
    ctx.lineTo(x + piece.width, baselineY + piece.size * 0.13);
    ctx.stroke();
  }
}

/**
 * 在原 PDF 上叠加改动：改写过的段落先用采样到的底色盖住原文行，再把重排后的富文本
 * 以透明底高清图叠回去；新增文字直接叠入。文档其余内容（图片、矢量、其他文字）原样保留。
 */
export async function buildEditedPdf(
  sourceBytes: Uint8Array,
  edits: IBlockEdit[],
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourceBytes, { updateMetadata: false });
  const pages = pdfDoc.getPages();

  // 等页面里正在渲染的网页字体就绪，再按同一套字体把改动画到画布上
  await warmCanvasFonts(
    edits.flatMap((edit) =>
      edit.lines.flatMap((line) =>
        line.pieces
          .filter((p) => p.text)
          .map((p) => ({
            kind: p.fontKey,
            bold: p.bold,
            italic: p.italic,
            text: p.text,
          })),
      ),
    ),
    3000,
  );

  const byPage = new Map<number, IBlockEdit[]>();
  for (const edit of edits) {
    const list = byPage.get(edit.pageIndex);
    if (list) list.push(edit);
    else byPage.set(edit.pageIndex, [edit]);
  }

  const pageIndexes = [...byPage.keys()].sort((a, b) => a - b);
  for (const pageIndex of pageIndexes) {
    const page: PDFPage | undefined = pages[pageIndex];
    const pageEdits = byPage.get(pageIndex);
    if (!page || !pageEdits) continue;

    // 原段落的每一行各盖一个色块，避免碰到上下相邻段落的字形；新增文字无需遮盖
    for (const edit of pageEdits) {
      if (edit.kind === 'insert') continue;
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

    const hasText = pageEdits.some((edit) => edit.lines.some((line) => line.pieces.some((p) => p.text)));
    if (!hasText) continue;

    const { width, height } = page.getSize();
    const pngBytes = await renderPageOverlay(width, height, pageEdits);
    const image = await pdfDoc.embedPng(pngBytes);
    page.drawImage(image, { x: 0, y: 0, width, height });
  }

  return pdfDoc.save();
}
