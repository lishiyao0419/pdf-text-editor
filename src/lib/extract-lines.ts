import type { BaseFontKind, ITextLine, ITextSpan } from './pdf-types';

// EXPORTS: ITextContentLike, extractPageLines

/** pdf.js TextContent 的最小结构（只取我们需要的字段） */
export interface ITextContentLike {
  items: Array<Record<string, unknown>>;
  styles?: Record<string, { fontFamily?: string }>;
}

interface IAccumulator {
  x: number;
  x2: number;
  baseline: number;
  size: number;
  baseKind: BaseFontKind;
  spans: ITextSpan[];
}

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9]/.test(ch);
}

function kindFromFamily(family: string | undefined): BaseFontKind {
  const f = (family || '').toLowerCase();
  if (f.includes('mono')) return 'mono';
  if (f.includes('serif') && !f.includes('sans')) return 'serif';
  return 'sans';
}

/** 按字符偏移裁剪 span 列表的首尾空白，保持每截文字的字体不变 */
function trimSpans(spans: ITextSpan[]): ITextSpan[] {
  const out = spans
    .filter((span) => span.text.length > 0)
    .map((span) => ({ ...span }));
  while (out.length > 0) {
    const first = out[0];
    const trimmed = first.text.replace(/^\s+/, '');
    if (trimmed) {
      first.text = trimmed;
      break;
    }
    out.shift();
  }
  while (out.length > 0) {
    const last = out[out.length - 1];
    const trimmed = last.text.replace(/\s+$/, '');
    if (trimmed) {
      last.text = trimmed;
      break;
    }
    out.pop();
  }
  return out;
}

function dominantKind(spans: ITextSpan[]): BaseFontKind {
  let best: BaseFontKind = 'sans';
  let bestLen = -1;
  for (const span of spans) {
    if (span.text.length > bestLen) {
      bestLen = span.text.length;
      best = span.baseKind;
    }
  }
  return best;
}

/**
 * 把 pdf.js 的文本碎片按基线合并成「视觉上一行」：同一基线的相邻碎片并成一行，
 * 换行符（hasEOL）、基线跳变或大间距（分栏）都会被切成新行。旋转文字跳过。
 * 同一行内保留每个文本碎片原本的字体标识与字号，供后续还原源文件的混排样式。
 */
export function extractPageLines(pageIndex: number, content: ITextContentLike): ITextLine[] {
  const styles = content.styles ?? {};
  const lines: ITextLine[] = [];
  let cur: IAccumulator | null = null;
  let seq = 0;

  const flush = () => {
    if (!cur) return;
    const spans = trimSpans(cur.spans);
    if (spans.length > 0) {
      const left = Math.min(...spans.map((s) => s.x));
      const right = Math.max(...spans.map((s) => s.x2));
      lines.push({
        id: `${pageIndex}:${seq}`,
        pageIndex,
        text: spans.map((s) => s.text).join(''),
        x: left,
        x2: right,
        baseline: spans[0].baseline,
        size: Math.max(...spans.map((s) => s.size)),
        baseKind: dominantKind(spans),
        spans,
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
    // pdf.js 会为大间隔额外吐出纯空白碎片（宽度等于整段空隙）：直接跳过，让真实文字之间的 gap 来判断分栏与补空格，
    // 否则宽空白会先把 cur.x2 推过去，导致大间距被误判成同一段
    if (!str || !str.trim()) {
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
      // 同一行里字号一致但横向间隔超过约 1.6 个字宽，多半是分栏 / 独立文本块，不并成一段，避免改一处把另一处挪位
      const sameRun = sameBaseline && gap <= cur.size * 1.6 && gap >= -cur.size * 1.5;
      if (!sameRun) flush();
    }

    const fontName = typeof raw.fontName === 'string' ? raw.fontName : '';
    const fallbackName = styles[fontName]?.fontFamily ?? 'sans-serif';
    const baseKind = kindFromFamily(fallbackName);

    if (!cur) {
      cur = {
        x,
        x2,
        baseline: f,
        size,
        baseKind,
        spans: [],
      };
    }

    const lastSpan = cur.spans[cur.spans.length - 1];
    if (lastSpan) {
      const gap = x - cur.x2;
      const lastText = lastSpan.text;
      const lastChar = lastText[lastText.length - 1];
      const firstChar = str[0];
      // 只在英文单词之间按间距补空格；中文之间不补
      if (
        gap > cur.size * 0.16 &&
        lastChar &&
        !/\s/.test(lastChar) &&
        !/\s/.test(firstChar) &&
        isWordChar(lastChar) &&
        isWordChar(firstChar)
      ) {
        lastSpan.text += ' ';
      }
    }

    const sameSpan =
      lastSpan &&
      lastSpan.fontName === fontName &&
      Math.abs(lastSpan.size - size) <= 0.05;
    if (sameSpan && lastSpan) {
      lastSpan.text += str;
      lastSpan.x = Math.min(lastSpan.x, x);
      lastSpan.x2 = Math.max(lastSpan.x2, x2);
    } else {
      cur.spans.push({
        text: str,
        x,
        x2,
        baseline: f,
        size,
        fontName,
        baseKind,
        fallbackName,
      });
    }

    cur.x = Math.min(cur.x, x);
    cur.x2 = Math.max(cur.x2, x2);
    cur.size = Math.max(cur.size, size);

    if (hasEOL) flush();
  }

  flush();
  return lines;
}
