import type { ILineInk, ITextLine, ITextSpan, Rgb255 } from './pdf-types';

// EXPORTS: sampleLineInk, sampleSpanInk

const WHITE: Rgb255 = [255, 255, 255];
const DEFAULT_INK: Rgb255 = [24, 24, 28];

type InkBox = Pick<ITextSpan, 'x' | 'x2' | 'baseline' | 'size'>;

function readPixel(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): Rgb255 | null {
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  const i = (y * width + x) * 4;
  const alpha = data[i + 3] / 255;
  if (alpha >= 0.999) return [data[i], data[i + 1], data[i + 2]];
  const mix = (c: number) => Math.round(c * alpha + 255 * (1 - alpha));
  return [mix(data[i]), mix(data[i + 1]), mix(data[i + 2])];
}

function quantKey(c: Rgb255): string {
  return `${c[0] >> 4},${c[1] >> 4},${c[2] >> 4}`;
}

function colorDist(a: Rgb255, b: Rgb255): number {
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return dr * dr + dg * dg + db * db;
}

function sampleBackground(
  image: ImageData,
  pxPerPt: number,
  pageHeight: number,
  box: InkBox,
): Rgb255 {
  const { data, width, height } = image;
  const left = Math.floor(box.x * pxPerPt);
  const right = Math.ceil(box.x2 * pxPerPt);
  const top = Math.floor((pageHeight - box.baseline - box.size * 0.86) * pxPerPt);
  const bottom = Math.ceil((pageHeight - box.baseline + box.size * 0.24) * pxPerPt);
  const midX = Math.floor((left + right) / 2);
  const midY = Math.floor((top + bottom) / 2);

  const probes: Array<[number, number]> = [
    [left - 3, midY],
    [right + 3, midY],
    [midX, top - 3],
    [midX, bottom + 3],
    [left - 3, top - 2],
    [right + 3, bottom + 2],
    [left - 2, midY],
    [right + 2, midY],
  ];

  const tally = new Map<string, { count: number; color: Rgb255 }>();
  for (const [px, py] of probes) {
    const c = readPixel(data, width, height, px, py);
    if (!c) continue;
    const key = quantKey(c);
    const hit = tally.get(key);
    if (hit) hit.count += 1;
    else tally.set(key, { count: 1, color: c });
  }
  let bg: Rgb255 = WHITE;
  let bestCount = 0;
  for (const entry of tally.values()) {
    if (entry.count > bestCount) {
      bestCount = entry.count;
      bg = entry.color;
    }
  }
  return bg;
}

/** 在指定文字框里采样字色：取与底色差异最大的那批像素求平均，减轻抗锯齿锯齿边的偏色 */
function sampleForeground(
  image: ImageData,
  pxPerPt: number,
  pageHeight: number,
  box: InkBox,
  bg: Rgb255,
): Rgb255 {
  const { data, width, height } = image;
  const left = Math.floor(box.x * pxPerPt);
  // 右边界内收 1px，避免贴着下一段文字的边缘把邻居较深的颜色采进来
  const right = Math.max(left + 1, Math.ceil(box.x2 * pxPerPt) - 1);
  const top = Math.floor((pageHeight - box.baseline - box.size * 0.86) * pxPerPt);
  const bottom = Math.ceil((pageHeight - box.baseline + box.size * 0.24) * pxPerPt);

  const x0 = Math.max(left, 0);
  const x1 = Math.min(right, width - 1);
  const y0 = Math.max(top, 0);
  const y1 = Math.min(bottom, height - 1);
  if (x1 < x0 || y1 < y0) return DEFAULT_INK;
  const stepX = Math.max(1, Math.floor((x1 - x0) / 72));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 16));

  const samples: Array<{ color: Rgb255; dist: number }> = [];
  let bestDist = 0;
  for (let y = y0; y <= y1; y += stepY) {
    for (let x = x0; x <= x1; x += stepX) {
      const c = readPixel(data, width, height, x, y);
      if (!c) continue;
      const dist = colorDist(c, bg);
      if (dist > bestDist) bestDist = dist;
      samples.push({ color: c, dist });
    }
  }
  if (bestDist < 260) return DEFAULT_INK;
  const threshold = bestDist * 0.92;
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (const s of samples) {
    if (s.dist < threshold) continue;
    const w = s.dist;
    r += s.color[0] * w;
    g += s.color[1] * w;
    b += s.color[2] * w;
    total += w;
  }
  if (total === 0) return DEFAULT_INK;
  return [Math.round(r / total), Math.round(g / total), Math.round(b / total)];
}

/** 从已渲染的画布像素里为一行文字采样「底色」和「字色」 */
export function sampleLineInk(
  image: ImageData,
  pxPerPt: number,
  pageHeight: number,
  line: ITextLine | InkBox,
): ILineInk {
  const bg = sampleBackground(image, pxPerPt, pageHeight, line);
  const fg = sampleForeground(image, pxPerPt, pageHeight, line, bg);
  return { bg, fg };
}

/** 为一行里的某个字体切片采样字色，并沿用该行底色 */
export function sampleSpanInk(
  image: ImageData,
  pxPerPt: number,
  pageHeight: number,
  span: ITextSpan,
  bg: Rgb255,
): ILineInk {
  return {
    bg,
    fg: sampleForeground(image, pxPerPt, pageHeight, span, bg),
  };
}
