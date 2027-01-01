import { canvasFontFamily, measureCanvasText, pickFontKey, warmCanvasFonts } from './text-font';
import type { BaseFontKind, FontKey, ILaidLine, ILaidPiece, IRun, Rgb255 } from './pdf-types';

// EXPORTS: normalizeRuns, runsToPlain, runsHaveStyles, runsEqual, layoutRichRuns, normalizeFamilyCss

const NO_LINE_START = new Set('，。、；：？！）】》」』”’…—·,.;:?!)]}%');
const NO_LINE_END = new Set('（【《「『“‘([{');
const CJK_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;

/** 规整后的 run：样式字段全部落成明确值 */
export interface INormalizedRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: Rgb255 | null;
  size: number;
  fontFamily: string | null;
}

/** 统一比较 CSS font-family 栈：忽略引号、大小写与多余空白 */
export function normalizeFamilyCss(family: string | null | undefined): string {
  if (!family) return '';
  return family
    .toLowerCase()
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .trim();
}

function sameStyle(a: INormalizedRun, b: INormalizedRun): boolean {
  return (
    a.bold === b.bold &&
    a.italic === b.italic &&
    a.underline === b.underline &&
    Math.abs(a.size - b.size) < 0.01 &&
    normalizeFamilyCss(a.fontFamily) === normalizeFamilyCss(b.fontFamily) &&
    (a.color?.[0] ?? -1) === (b.color?.[0] ?? -1) &&
    (a.color?.[1] ?? -1) === (b.color?.[1] ?? -1) &&
    (a.color?.[2] ?? -1) === (b.color?.[2] ?? -1)
  );
}

/** 两份富文本内容是否完全一致（含文字、字体、字号、字色与所有格式） */
export function runsEqual(a: IRun[][], b: IRun[][], baseSize: number): boolean {
  const left = normalizeRuns(a, baseSize);
  const right = normalizeRuns(b, baseSize);
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i].length !== right[i].length) return false;
    for (let j = 0; j < left[i].length; j += 1) {
      if (!sameStyle(left[i][j], right[i][j])) return false;
      if (left[i][j].text !== right[i][j].text) return false;
    }
  }
  return true;
}

/** 把编辑器读出来的 run 整理成规范形式：去零宽字符、压空白、合并同样式相邻 run、去掉空段 */
export function normalizeRuns(paragraphs: IRun[][], baseSize: number): INormalizedRun[][] {
  const out: INormalizedRun[][] = [];
  for (const para of paragraphs) {
    const runs: INormalizedRun[] = [];
    for (const raw of para) {
      let text = (raw.text ?? '')
        .replace(/[\u200B\uFEFF]/g, '')
        .replace(/\u00A0/g, ' ')
        .replace(/[\r\t]/g, ' ');
      if (!text) continue;
      const size = raw.size && raw.size > 1 ? raw.size : baseSize;
      const run: INormalizedRun = {
        text,
        bold: Boolean(raw.bold),
        italic: Boolean(raw.italic),
        underline: Boolean(raw.underline),
        color: raw.color ? ([raw.color[0], raw.color[1], raw.color[2]] as Rgb255) : null,
        size,
        fontFamily: raw.fontFamily?.trim() || null,
      };
      // 段首空白、以及和前一个 run 交界处的重复空格都压掉
      if (runs.length === 0) text = text.replace(/^ +/, '');
      else if (runs[runs.length - 1].text.endsWith(' ')) text = text.replace(/^ +/, '');
      text = text.replace(/ {2,}/g, ' ');
      if (!text) continue;
      run.text = text;

      const prev = runs[runs.length - 1];
      if (prev && sameStyle(prev, run)) prev.text += run.text;
      else runs.push(run);
    }
    // 段尾空格去掉，空 run 清掉
    while (runs.length > 0) {
      const last = runs[runs.length - 1];
      last.text = last.text.replace(/ +$/, '');
      if (last.text) break;
      runs.pop();
    }
    if (runs.length > 0) out.push(runs);
  }
  return out;
}

/** 富文本转纯文本：手动换行的各段用 \n 连接 */
export function runsToPlain(runs: IRun[][]): string {
  return runs
    .map((para) => para.map((run) => run.text).join(''))
    .join('\n')
    .trim();
}

/** 这段内容里是否有相对原文的格式调整（粗体 / 斜体 / 下划线 / 颜色 / 字号） */
export function runsHaveStyles(runs: IRun[][], baseSize: number): boolean {
  for (const para of runs) {
    for (const run of para) {
      if (run.bold || run.italic || run.underline) return true;
      if (run.color) return true;
      if (run.size && Math.abs(run.size - baseSize) > 0.3) return true;
    }
  }
  return false;
}

interface ITokenStyle {
  size: number;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: Rgb255 | null;
  fontKey: FontKey;
  fontFamily: string | null;
}

interface IToken {
  text: string;
  kind: 'word' | 'cjk' | 'space';
  style: ITokenStyle;
  /** 所属段落与 run 的下标，以及在本 run 文字里的起止位置（用来做前缀量宽，保留字距调整） */
  paraIndex: number;
  runIndex: number;
  start: number;
  end: number;
}

type TParaTokens = IToken[];

function tokenizeParagraph(runs: INormalizedRun[], baseKind: BaseFontKind, paraIndex: number): TParaTokens {
  const tokens: IToken[] = [];
  runs.forEach((run, runIndex) => {
    let i = 0;
    const text = run.text;
    const push = (tokText: string, kind: IToken['kind'], start: number, end: number) => {
      tokens.push({
        text: tokText,
        kind,
        paraIndex,
        runIndex,
        start,
        end,
        style: {
          size: run.size,
          bold: run.bold,
          italic: run.italic,
          underline: run.underline,
          color: run.color,
          fontKey: pickFontKey(tokText, baseKind),
          fontFamily: run.fontFamily,
        },
      });
    };
    while (i < text.length) {
      const ch = text[i];
      const start = i;
      if (ch === ' ') {
        i += 1;
        push(' ', 'space', start, i);
      } else if (CJK_CHAR_RE.test(ch)) {
        i += 1;
        push(ch, 'cjk', start, i);
      } else {
        let j = i + 1;
        while (j < text.length) {
          const c = text[j];
          if (c === ' ' || CJK_CHAR_RE.test(c)) break;
          j += 1;
        }
        push(text.slice(i, j), 'word', start, j);
        i = j;
      }
    }
  });
  return tokens;
}

export interface ILayoutOptions {
  /** 行距倍数：行距 / 原字号 */
  leadingRatio: number;
  /** 最多允许排几行；超了整体逐档缩小字号（新增文字不传，表示不限行数） */
  allowedLines?: number;
}

export interface IRichLayout {
  lines: ILaidLine[];
  /** 排版后默认段落的字号（可能因缩排而小于原字号） */
  fontSize: number;
}

/**
 * 富文本排版：按给定行宽折行（中文避开行首标点、英文整词换行），
 * 粗体 / 斜体用对应的字体来量宽，不同字号按各自字号量。
 * 改写原有段落时若超出原段落行数，会把所有字号整体逐档缩小直到装回原行数。
 */
export async function layoutRichRuns(
  paragraphs: IRun[][],
  baseKind: BaseFontKind,
  baseSize: number,
  maxWidth: number,
  options: ILayoutOptions,
): Promise<IRichLayout> {
  const runs = normalizeRuns(paragraphs, baseSize) as INormalizedRun[][];
  if (runs.length === 0) return { lines: [], fontSize: baseSize };

  const paraTokens: TParaTokens[] = runs.map((para, paraIndex) =>
    tokenizeParagraph(para, baseKind, paraIndex),
  );

  // 先把用到的网页字体分片加载好（来自快速 CDN 的分片，不用下载整份 17MB 字体）
  await warmCanvasFonts(
    paraTokens.flatMap((tokens) =>
      tokens.map((tok) => ({
        kind: tok.style.fontKey,
        bold: tok.style.bold,
        italic: tok.style.italic,
        text: tok.text,
        fontFamily: tok.style.fontFamily,
      })),
    ),
  );

  const measureText = (
    text: string,
    style: Pick<ITokenStyle, 'fontKey' | 'bold' | 'italic' | 'fontFamily'>,
    size: number,
  ): number => {
    if (!text) return 0;
    return measureCanvasText(text, style.fontKey, style.bold, style.italic, size, style.fontFamily);
  };

  /**
   * 量一个 token 的宽度：用「整行前缀宽度之差」，而不是把汉字一个个拆开单独量。
   * 这样保留了相邻汉字 / 标点之间的字距调整，原文刚好一行时重排不会莫名多出一行。
   */
  const measureToken = (tok: IToken, size: number): number => {
    const runText = runs[tok.paraIndex][tok.runIndex].text;
    const endW = measureText(runText.slice(0, tok.end), tok.style, size);
    const startW = tok.start > 0 ? measureText(runText.slice(0, tok.start), tok.style, size) : 0;
    return endW - startW;
  };

  const layoutAt = (factor: number) => {
    const lines: { pieces: ILaidPiece[]; width: number; size: number }[] = [];
    let cur: ILaidPiece[] = [];
    let curW = 0;

    const pushLine = () => {
      if (cur.length > 0) {
        const size = cur.reduce((m, p) => Math.max(m, p.size), 0);
        lines.push({ pieces: cur, width: curW, size });
      }
      cur = [];
      curW = 0;
    };

    const appendPiece = (text: string, style: ITokenStyle, size: number, w: number) => {
      const last = cur[cur.length - 1];
      const family = style.fontFamily ?? canvasFontFamily(style.fontKey);
      if (
        last &&
        last.fontKey === style.fontKey &&
        normalizeFamilyCss(last.fontFamily) === normalizeFamilyCss(family) &&
        last.bold === style.bold &&
        last.italic === style.italic &&
        last.underline === style.underline &&
        Math.abs(last.size - size) < 0.001 &&
        (last.color?.[0] ?? -1) === (style.color?.[0] ?? -1) &&
        (last.color?.[1] ?? -1) === (style.color?.[1] ?? -1) &&
        (last.color?.[2] ?? -1) === (style.color?.[2] ?? -1)
      ) {
        last.text += text;
        last.width += w;
      } else {
        cur.push({
          text,
          x: curW,
          width: w,
          size,
          fontKey: style.fontKey,
          fontFamily: family,
          bold: style.bold,
          italic: style.italic,
          underline: style.underline,
          color: style.color,
        });
      }
      curW += w;
    };

    /** 单个词比整行还宽：按字符硬切 */
    const hardSplit = (text: string, style: ITokenStyle, size: number) => {
      let chunk = '';
      let chunkW = 0;
      for (const ch of text) {
        const cw = measureText(ch, style, size);
        if (chunk && chunkW + cw > maxWidth + 0.01) {
          appendPiece(chunk, style, size, chunkW);
          pushLine();
          chunk = '';
          chunkW = 0;
        }
        chunk += ch;
        chunkW += cw;
      }
      if (chunk) appendPiece(chunk, style, size, chunkW);
    };

    for (const tokens of paraTokens) {
      for (const tok of tokens) {
        const size = tok.style.size * factor;
        const w = measureToken(tok, size);

        if (tok.kind === 'space') {
          if (cur.length === 0) continue;
          if (curW + w <= maxWidth + 0.01) appendPiece(tok.text, tok.style, size, w);
          else pushLine();
          continue;
        }

        if (curW + w <= maxWidth + 0.01) {
          appendPiece(tok.text, tok.style, size, w);
          continue;
        }

        if (cur.length === 0) {
          if (w <= maxWidth + 0.01) appendPiece(tok.text, tok.style, size, w);
          else hardSplit(tok.text, tok.style, size);
          continue;
        }

        // 标点不放行首：宁可略微探出也跟上一行
        if (tok.kind === 'cjk' && NO_LINE_START.has(tok.text)) {
          appendPiece(tok.text, tok.style, size, w);
          continue;
        }

        // 开引号 / 开括号不留在行尾，带到下一行
        const carried: ILaidPiece[] = [];
        while (cur.length > 0) {
          const last = cur[cur.length - 1];
          const lastChar = last.text[last.text.length - 1];
          if (lastChar && NO_LINE_END.has(lastChar) && (last.text.length > 1 || cur.length > 1)) {
            const cw = measureText(lastChar, last, last.size);
            last.text = last.text.slice(0, -1);
            last.width -= cw;
            curW -= cw;
            if (!last.text) cur.pop();
            carried.unshift({ ...last, text: lastChar, x: 0, width: cw });
          } else {
            break;
          }
        }
        pushLine();
        for (const piece of carried) {
          appendPiece(piece.text, piece, piece.size, piece.width);
        }
        if (curW + w <= maxWidth + 0.01) {
          appendPiece(tok.text, tok.style, size, w);
        } else if (cur.length === 0) {
          hardSplit(tok.text, tok.style, size);
        } else {
          pushLine();
          if (w <= maxWidth + 0.01) appendPiece(tok.text, tok.style, size, w);
          else hardSplit(tok.text, tok.style, size);
        }
      }
      pushLine();
    }

    return lines;
  };

  let factor = 1;
  let rawLines = layoutAt(factor);
  const maxLines = options.allowedLines;
  if (maxLines && maxLines > 0) {
    let guard = 0;
    while (rawLines.length > maxLines && factor > 0.4501 && guard < 80) {
      factor = Math.max(factor * 0.94, 0.45);
      rawLines = layoutAt(factor);
      guard += 1;
    }
  }

  // 逐行算基线相对首行的下沉量（行高 = 上一行最大字号 × 行距倍数）
  let drop = 0;
  const lines: ILaidLine[] = rawLines.map((line) => {
    const out: ILaidLine = {
      pieces: line.pieces.map((p) => ({ ...p, size: Math.round(p.size * 100) / 100 })),
      width: line.width,
      size: Math.round(line.size * 100) / 100,
      drop: Math.round(drop * 100) / 100,
    };
    drop += (line.size * options.leadingRatio);
    return out;
  });

  return { lines, fontSize: Math.round(baseSize * factor * 100) / 100 };
}
