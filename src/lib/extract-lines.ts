import type { BaseFontKind, ITextLine } from './pdf-types';

// EXPORTS: ITextContentLike, extractPageLines

/** pdf.js TextContent 的最小结构（只取我们需要的字段） */
export interface ITextContentLike {
  items: Array<Record<string, unknown>>;
  styles?: Record<string, { fontFamily?: string }>;
}

interface IAccumulator {
  text: string;
  x: number;
  x2: number;
  baseline: number;
  size: number;
  baseKind: BaseFontKind;
}

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9]/.test(ch);
}

const CJK_TEXT_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;

function kindFromFamily(family: string | undefined): BaseFontKind {
  const f = (family || '').toLowerCase();
  if (f.includes('serif') && !f.includes('sans')) return 'serif';
  if (f.includes('mono') && !f.includes('sans')) return 'mono';
  return 'sans';
}

/**
 * 把 pdf.js 的文本碎片按基线合并成「视觉上一行」：同一基线的相邻碎片并成一行，
 * 换行符（hasEOL）、基线跳变或大间距（分栏）都会被切成新行。旋转文字跳过。
 */
export function extractPageLines(pageIndex: number, content: ITextContentLike): ITextLine[] {
  const styles = content.styles ?? {};
  const lines: ITextLine[] = [];
  let cur: IAccumulator | null = null;
  let seq = 0;

  const flush = () => {
    if (!cur) return;
    const text = cur.text.trim();
    if (text) {
      lines.push({
        id: `${pageIndex}:${seq}`,
        pageIndex,
        text,
        x: cur.x,
        x2: cur.x2,
        baseline: cur.baseline,
        size: cur.size,
        // pdf.js 对嵌入的中文字体常猜成 monospace，这里含中文就统一按 sans 处理
        baseKind: CJK_TEXT_RE.test(text) ? 'sans' : cur.baseKind,
      });
      seq += 1;
    }
    cur = null;
  };

  for (const raw of content.items) {
    const tr = raw.transform as number[] | undefined;
    if (!Array.isArray(tr) || tr.length < 6) continue;
    const str = typeof raw.str === 'string' ? raw.str : '';
    const hasEOL = raw.hasEOL === true;
    if (!str) {
      if (hasEOL) flush();
      continue;
    }

    const [a, b, c, d, e, f] = tr as [number, number, number, number, number, number];
    void a;
    const rawHeight = typeof raw.height === 'number' ? raw.height : 0;
    const size = Math.max(Math.hypot(c, d), rawHeight);
    const rotated = Math.abs(b) > size * 0.05 + 0.01 || Math.abs(c) > size * 0.05 + 0.01;
    if (size < 2.5 || rotated) {
      if (hasEOL) flush();
      continue;
    }

    const width = typeof raw.width === 'number' ? Math.max(raw.width, 0) : 0;
    const x = e;
    const x2 = e + width;

    if (cur) {
      const sameBaseline = Math.abs(f - cur.baseline) <= Math.max(1.2, cur.size * 0.22);
      const gap = x - cur.x2;
      const sameRun = sameBaseline && gap <= cur.size * 2.5 && gap >= -cur.size * 1.5;
      if (!sameRun) flush();
    }

    if (!cur) {
      const fontName = typeof raw.fontName === 'string' ? raw.fontName : '';
      cur = {
        text: '',
        x,
        x2,
        baseline: f,
        size,
        baseKind: kindFromFamily(styles[fontName]?.fontFamily),
      };
    }

    if (cur.text.length > 0) {
      const gap = x - cur.x2;
      const last = cur.text[cur.text.length - 1];
      const first = str[0];
      // 只在英文单词之间按间距补空格；中文之间不补
      if (
        gap > cur.size * 0.22 &&
        !/\s/.test(last) &&
        !/\s/.test(first) &&
        isWordChar(last) &&
        isWordChar(first)
      ) {
        cur.text += ' ';
      }
    }
    cur.text += str;
    cur.x = Math.min(cur.x, x);
    cur.x2 = Math.max(cur.x2, x2);
    cur.size = Math.max(cur.size, size);

    if (hasEOL) flush();
  }

  flush();
  return lines;
}
