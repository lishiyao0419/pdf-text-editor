import type { PDFFont } from 'pdf-lib';
import { getMeasureFont, hasCjkText, pickFontKey } from './pdf-fonts';
import type { BaseFontKind, FontKey } from './pdf-types';

// EXPORTS: IParaLayout, normalizeParagraphText, layoutParagraph, layoutBlockToBox

export interface IParaLayout {
  fontSize: number;
  fontKey: FontKey;
  lines: string[];
  widths: number[];
}

const NO_LINE_START = new Set('，。、；：？！）】》」』”’…—·,.;:?!)]}%');
const NO_LINE_END = new Set('（【《「『“‘([{');

const CJK_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;

/** 规整用户输入：保留手动换行，行内连续空白压成单个空格 */
export function normalizeParagraphText(raw: string): string {
  return raw
    .replace(/\r/g, '')
    .split('\n')
    .map((line) =>
      line
        .replace(/\u00A0/g, ' ')
        .replace(/[ \t]+/g, ' ')
        .replace(/^ +| +$/g, ''),
    )
    .join('\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

interface IToken {
  text: string;
  kind: 'word' | 'cjk' | 'space' | 'break';
}

function tokenize(text: string): IToken[] {
  const tokens: IToken[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n') {
      tokens.push({ text: '', kind: 'break' });
      i += 1;
      continue;
    }
    if (ch === ' ') {
      tokens.push({ text: ' ', kind: 'space' });
      i += 1;
      continue;
    }
    if (CJK_CHAR_RE.test(ch)) {
      tokens.push({ text: ch, kind: 'cjk' });
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < text.length) {
      const c = text[j];
      if (c === ' ' || c === '\n' || CJK_CHAR_RE.test(c)) break;
      j += 1;
    }
    tokens.push({ text: text.slice(i, j), kind: 'word' });
    i = j;
  }
  return tokens;
}

/** 按给定字号把一段文字折成若干行（贪心 + 中文避头点 / 英文按词断行） */
export function layoutParagraph(
  font: PDFFont,
  text: string,
  fontSize: number,
  maxWidth: number,
): { lines: string[]; widths: number[] } {
  const measure = (s: string): number => {
    if (!s) return 0;
    try {
      return font.widthOfTextAtSize(s, fontSize);
    } catch {
      return s.length * fontSize * 0.6;
    }
  };

  const lines: string[] = [];
  let line = '';
  const pushLine = () => {
    lines.push(line);
    line = '';
  };

  for (const tok of tokenize(text)) {
    if (tok.kind === 'break') {
      pushLine();
      continue;
    }
    if (!line && tok.kind === 'space') continue;

    if (measure(line + tok.text) <= maxWidth + 0.01) {
      line += tok.text;
      continue;
    }

    if (tok.kind === 'space') {
      pushLine();
      continue;
    }

    if (line) {
      // 标点不能出现在行首：宁可稍微探出一点也跟着上一行
      if (tok.kind === 'cjk' && NO_LINE_START.has(tok.text)) {
        line += tok.text;
        continue;
      }
      // 开引号 / 开括号不留在行尾，带到下一行
      let carried = '';
      while (line.length > 1 && NO_LINE_END.has(line[line.length - 1])) {
        carried = line[line.length - 1] + carried;
        line = line.slice(0, -1);
      }
      pushLine();
      line = carried + tok.text;
    } else if (tok.kind === 'word' && tok.text.length > 0) {
      // 单个超长英文词：按字符硬切
      let chunk = '';
      for (const ch of tok.text) {
        if (chunk && measure(chunk + ch) > maxWidth + 0.01) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      line = chunk;
    } else {
      line = tok.text;
    }
  }
  pushLine();

  const cleaned = lines.map((l) => l.replace(/ +$/g, '').replace(/^ +/g, ''));
  while (cleaned.length > 1 && cleaned[cleaned.length - 1] === '') cleaned.pop();
  const widths = cleaned.map((l) => measure(l));
  return { lines: cleaned, widths };
}

/**
 * 在原段落「行数 × 行宽」的盒子里排版：
 * 先按原字号折行，行数超出就把字号逐档调小，直到装回原来的行数。
 */
export async function layoutBlockToBox(
  text: string,
  baseKind: BaseFontKind,
  baseSize: number,
  lineCount: number,
  maxWidth: number,
): Promise<IParaLayout> {
  const fontKey = pickFontKey(text, baseKind);
  const font = await getMeasureFont(fontKey);
  const boxLines = Math.max(lineCount, 1);
  const minSize = Math.max(baseSize * 0.45, 4);

  let size = baseSize;
  let result = layoutParagraph(font, text, size, maxWidth);
  let guard = 0;
  while (result.lines.length > boxLines && size > minSize && guard < 60) {
    size = Math.max(size * 0.94, minSize);
    result = layoutParagraph(font, text, size, maxWidth);
    guard += 1;
  }

  return {
    fontSize: Math.round(size * 100) / 100,
    fontKey,
    lines: result.lines,
    widths: result.widths,
  };
}

/** 段落文本里是否含中文（决定编辑态用哪套预览字体） */
export function paragraphHasCjk(text: string): boolean {
  return hasCjkText(text);
}
