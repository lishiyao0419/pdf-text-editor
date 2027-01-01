import { PDFDocument, rgb, type PDFPage, type RGB } from 'pdf-lib';
import { canvasFontFamily, canvasFontSpec, rgbCss, warmCanvasFonts } from './text-font';
import type { IBlockEdit, ILaidPiece, Rgb255 } from './pdf-types';

// EXPORTS: buildEditedPdf

function toPdfColor(c: Rgb255): RGB {
  return rgb(c[0] / 255, c[1] / 255, c[2] / 255);
}

interface IRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

function piecesBBox(edits: IBlockEdit[], pageWidth: number, pageHeight: number): IRegion | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let found = false;
  for (const edit of edits) {
    for (const line of edit.lines) {
      const baseline = edit.baseline - line.drop;
      for (const piece of line.pieces) {
        if (!piece.text) continue;
        found = true;
        const left = edit.x + piece.x;
        const right = left + piece.width + piece.size * 0.12 + 1;
        const top = baseline + piece.size * 0.95;
        const bottom = baseline - piece.size * 0.34;
        minX = Math.min(minX, left);
        maxX = Math.max(maxX, right);
        minY = Math.min(minY, bottom);
        maxY = Math.max(maxY, top);
      }
    }
  }
  if (!found) return null;
  const pad = 3;
  const x0 = Math.max(0, Math.floor(minX - pad));
  const y0 = Math.max(0, Math.floor(minY - pad));
  const x1 = Math.min(pageWidth, Math.ceil(maxX + pad));
  const y1 = Math.min(pageHeight, Math.ceil(maxY + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/**
 * 只把改动区域画成透明底高清图（最高约 600 DPI，按区域大小自适应，限制总像素避免占内存）。
 * 使用和界面预览完全相同的源字体栈（含 PDF 内嵌字体），所以导出后与预览、原文三处一致。
 */
async function renderRegionOverlay(
  pageHeight: number,
  edits: IBlockEdit[],
  region: IRegion,
): Promise<Uint8Array> {
  const maxPixels = 36_000_000;
  const byArea = Math.sqrt(maxPixels / Math.max(region.width * region.height, 1));
  const byDim = 12000 / Math.max(region.width, region.height, 1);
  const scale = Math.max(3, Math.min(8.5, byArea, byDim));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(region.width * scale));
  canvas.height = Math.max(1, Math.ceil(region.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建导出画布');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  const top = region.y + region.height;
  for (const edit of edits) {
    for (const line of edit.lines) {
      const baseline = edit.baseline - line.drop;
      const y = top - baseline;
      for (const piece of line.pieces) {
        if (!piece.text) continue;
        drawPieceOnCanvas(ctx, edit, piece, y, region.x);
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
  originX: number,
): void {
  const x = edit.x + piece.x - originX;
  const color = rgbCss(piece.color ?? edit.fg);
  const family = piece.fontFamily || canvasFontFamily(piece.fontKey);
  ctx.font = canvasFontSpec(piece.fontKey, piece.bold, piece.italic, piece.size, family);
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

  // 等页面里正在渲染的字体（含 PDF 内嵌原字体与网页回退字体）就绪，再按同一套字体画到画布上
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
            fontFamily: p.fontFamily || null,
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

    // 原段落的每一行各盖一个色块（带该行采样到的底色），避免碰到上下相邻段落的字形；新增文字无需遮盖
    for (const edit of pageEdits) {
      if (edit.kind === 'insert') continue;
      if (edit.covers && edit.covers.length > 0) {
        for (const cover of edit.covers) {
          page.drawRectangle({
            x: cover.x,
            y: cover.y,
            width: cover.width,
            height: cover.height,
            color: toPdfColor(cover.color),
          });
        }
        continue;
      }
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

    const { width, height } = page.getSize();
    const region = piecesBBox(pageEdits, width, height);
    if (!region) continue;
    const pngBytes = await renderRegionOverlay(height, pageEdits, region);
    const image = await pdfDoc.embedPng(pngBytes);
    page.drawImage(image, {
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
    });
  }

  return pdfDoc.save();
}
