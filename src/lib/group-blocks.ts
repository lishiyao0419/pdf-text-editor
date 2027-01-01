import type { ITextBlock, ITextLine } from './pdf-types';

// EXPORTS: groupLinesIntoBlocks

function buildParagraphText(lines: ITextLine[]): string {
  let out = '';
  for (const line of lines) {
    if (out && /[A-Za-z0-9]$/.test(out) && /^[A-Za-z0-9]/.test(line.text)) {
      out += ' ';
    }
    out += line.text;
  }
  return out;
}

function leadingBetween(lines: ITextLine[], index: number): number {
  return lines[index - 1].baseline - lines[index].baseline;
}

/**
 * 把提取出来的行按「同一段落」归并成文本块：
 * 字号字族一致、行距接近、上一行排到右边缘、下一行与上行水平重叠，才算同一段。
 * 标题、表格单元格、分栏、不同字号的行都会被切成独立的块。
 */
export function groupLinesIntoBlocks(
  pageIndex: number,
  lines: ITextLine[],
  pageWidth?: number,
): ITextBlock[] {
  const blocks: ITextBlock[] = [];
  let cur: ITextLine[] = [];

  const flush = () => {
    if (cur.length === 0) return;
    const first = cur[0];
    const x = Math.min(...cur.map((l) => l.x));
    const x2 = Math.max(...cur.map((l) => l.x2));
    const size = Math.max(...cur.map((l) => l.size));
    let leading = size * 1.35;
    if (cur.length >= 2) {
      let sum = 0;
      for (let i = 1; i < cur.length; i += 1) sum += leadingBetween(cur, i);
      leading = sum / (cur.length - 1);
    }
    const center = (x + x2) / 2;
    const centered =
      cur.length >= 2
        ? cur.every((l) => Math.abs((l.x + l.x2) / 2 - center) <= Math.max(2, size * 0.75)) &&
          cur.some((l) => l.x - x > size * 0.5)
        : // 单行块（标题、落款）：中心正落在页面中线上才算居中
          pageWidth !== undefined &&
          x > pageWidth * 0.12 &&
          Math.abs(center - pageWidth / 2) <= Math.max(2, size * 0.6);

    blocks.push({
      id: `${pageIndex}:bk${blocks.length}`,
      pageIndex,
      lines: cur,
      text: buildParagraphText(cur),
      x,
      x2,
      baseline: first.baseline,
      size,
      leading,
      lineCount: cur.length,
      baseKind: first.baseKind,
      align: centered ? 'center' : 'left',
    });
    cur = [];
  };

  for (const line of lines) {
    if (cur.length === 0) {
      cur = [line];
      continue;
    }
    const prev = cur[cur.length - 1];
    const blockX = Math.min(...cur.map((l) => l.x));
    const blockRight = Math.max(...cur.map((l) => l.x2));
    const size = prev.size;
    const dy = prev.baseline - line.baseline;
    const ratio = dy / size;

    const sameSize = Math.abs(line.size - prev.size) <= Math.max(0.6, prev.size * 0.08);
    const sameKind = line.baseKind === prev.baseKind;
    const verticalOk = ratio >= 0.9 && ratio <= 2.05;
    let leadingOk = true;
    if (cur.length >= 2) {
      const prevLeading = leadingBetween(cur, cur.length - 1);
      leadingOk = Math.abs(dy - prevLeading) <= Math.max(0.6, prevLeading * 0.15);
    }
    // 上一行要基本排满，才像是同一段落的中间行：
    // 段落内部看它是否顶到本段右边缘；段落第一行则要求本身够宽（超过页宽一半），
    // 免得把两行独立的短句、落款、表格式短行误并成一段
    const prevIsFull =
      cur.length >= 2
        ? blockRight - prev.x2 <= prev.size * 2.5
        : prev.x2 - prev.x >= (pageWidth ?? 595) * 0.55;
    const xOk = line.x >= blockX - size * 3 && line.x <= prev.x2 + size * 0.5;
    const overlaps = line.x2 > blockX + size * 0.5;

    if (sameSize && sameKind && verticalOk && leadingOk && prevIsFull && xOk && overlaps) {
      cur.push(line);
    } else {
      flush();
      cur = [line];
    }
  }
  flush();
  return blocks;
}
