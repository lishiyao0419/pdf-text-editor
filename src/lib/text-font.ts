import type { BaseFontKind, FontKey, Rgb255 } from './pdf-types';

// EXPORTS: hasCjkText, pickFontKey, sanitizeText, canvasFontFamily, canvasFontSpec, measureCanvasText, warmCanvasFonts

const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;
const WIN_ANSI_EXTRA_RE =
  /^[\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]$/;

/** 文本里是否含中日韩字符（含全角标点） */
export function hasCjkText(text: string): boolean {
  return CJK_RE.test(text);
}

/** 判断一段文字该用哪套字体：中文一律用 Noto Sans SC，拉丁文字沿用原文推断的字族 */
export function pickFontKey(text: string, baseKind: BaseFontKind): FontKey {
  if (CJK_RE.test(text)) return 'embed';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x20 && code <= 0x7e) continue;
    if (code >= 0xa0 && code <= 0xff) continue;
    if (code === 0x0a) continue;
    if (WIN_ANSI_EXTRA_RE.test(ch)) continue;
    return 'embed';
  }
  return baseKind;
}

/** 规整单行文本：换行 / 连续空白压成单个空格 */
export function sanitizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** 预览 / 画布排版 / 导出共用的 CSS 字体栈（优先用源 PDF 字体；这里是没有源字体时的回退） */
export function canvasFontFamily(kind: FontKey): string {
  if (kind === 'serif') {
    return "SimSun, 'Songti SC', 'Noto Serif SC', 'Times New Roman', serif";
  }
  if (kind === 'mono') {
    return "Consolas, 'Courier New', Courier, monospace";
  }
  return "'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', SimHei, Arial, sans-serif";
}

/** 生成 canvas.font 字符串；size 单位与画布坐标一致（逻辑 pt / px）；传入 fontFamily 时优先用源字体栈 */
export function canvasFontSpec(
  kind: FontKey,
  bold: boolean,
  italic: boolean,
  size: number,
  fontFamily?: string | null,
): string {
  const family = fontFamily?.trim() || canvasFontFamily(kind);
  return `${italic ? 'italic ' : ''}${bold ? '700' : '400'} ${size}px ${family}`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 8;
  measureCtx = canvas.getContext('2d');
  return measureCtx;
}

/** 用浏览器画布量文字宽度：和预览、导出用的是同一套 CSS 字体，不依赖大字体文件下载 */
export function measureCanvasText(
  text: string,
  kind: FontKey,
  bold: boolean,
  italic: boolean,
  size: number,
  fontFamily?: string | null,
): number {
  if (!text) return 0;
  const ctx = getMeasureCtx();
  if (!ctx) return text.length * size * 0.6;
  const familyKey = fontFamily?.trim() || '';
  const key = `${kind}|${familyKey}|${bold ? 1 : 0}|${italic ? 1 : 0}|${size}|${text}`;
  const cached = widthCache.get(key);
  if (cached !== undefined) return cached;
  ctx.font = canvasFontSpec(kind, bold, italic, size, fontFamily);
  const width = ctx.measureText(text).width;
  if (widthCache.size > 6000) widthCache.clear();
  widthCache.set(key, width);
  return width;
}

export interface IFontWarmItem {
  kind: FontKey;
  bold: boolean;
  italic: boolean;
  text: string;
  fontFamily?: string | null;
}

/** 预加载当前文字用到的网页字体分片；超时也放行，用系统回退字体兜底 */
export async function warmCanvasFonts(items: IFontWarmItem[], timeoutMs = 2500): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const bySpec = new Map<string, string>();
  for (const item of items) {
    if (!item.text) continue;
    const spec = canvasFontSpec(item.kind, item.bold, item.italic, 16, item.fontFamily);
    bySpec.set(spec, (bySpec.get(spec) ?? '') + item.text);
  }
  if (bySpec.size === 0) return;
  const jobs = [...bySpec.entries()].map(([spec, text]) =>
    document.fonts.load(spec, text.slice(0, 800)).catch(() => []),
  );
  await Promise.race([
    Promise.all(jobs),
    new Promise((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    }),
  ]);
}

/** 把 0-255 颜色转成 canvas / CSS 用的 rgba 字符串 */
export function rgbCss(c: Rgb255): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}
