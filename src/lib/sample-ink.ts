import type { ILineInk, ITextLine, Rgb255 } from './pdf-types';

// EXPORTS: sampleLineInk

const WHITE: Rgb255 = [255, 255, 255];
const DEFAULT_INK: Rgb255 = [24, 24, 28];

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

/**
 * 从已渲染的画布像素里为一行文字采样「底色」和「字色」：
 * 底色取行外沿若干点的众数，字色取行内与底色差异最大的像素。
 */
export function sampleLineInk(
  image: ImageData,
  pxPerPt: number,
  pageHeight: number,
  line: ITextLine,
): ILineInk {
  const { data, width, height } = image;
  const left = Math.floor(line.x * pxPerPt);
  const right = Math.ceil(line.x2 * pxPerPt);
  const top = Math.floor((pageHeight - line.baseline - line.size * 0.86) * pxPerPt);
  const bottom = Math.ceil((pageHeight - line.baseline + line.size * 0.24) * pxPerPt);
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

  const x0 = Math.max(left, 0);
  const x1 = Math.min(right, width - 1);
  const y0 = Math.max(top, 0);
  const y1 = Math.min(bottom, height - 1);
  const stepX = Math.max(1, Math.floor((x1 - x0) / 64));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 14));

  let fg: Rgb255 = DEFAULT_INK;
  let bestDist = -1;
  for (let y = y0; y <= y1; y += stepY) {
    for (let x = x0; x <= x1; x += stepX) {
      const c = readPixel(data, width, height, x, y);
      if (!c) continue;
      const dist =
        (c[0] - bg[0]) * (c[0] - bg[0]) +
        (c[1] - bg[1]) * (c[1] - bg[1]) +
        (c[2] - bg[2]) * (c[2] - bg[2]);
      if (dist > bestDist) {
        bestDist = dist;
        fg = c;
      }
    }
  }
  if (bestDist < 900) fg = DEFAULT_INK;

  return { bg, fg };
}
