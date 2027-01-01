import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import { loadNotoFontBytes } from './asset-url';
import { pdfFontkit } from './pdf-fontkit';
import type { BaseFontKind, FontKey } from './pdf-types';

// EXPORTS: pickFontKey, hasCjkText, sanitizeText, getMeasureFont

const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/;
const WIN_ANSI_EXTRA_RE =
  /^[\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]$/;

/** 文本里是否含中日韩字符（含全角标点） */
export function hasCjkText(text: string): boolean {
  return CJK_RE.test(text);
}

/** 判断一段文字该用标准字体（WinAnsi）还是内嵌中文字体来画 */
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

interface IMeasureKit {
  fonts: Record<FontKey, PDFFont>;
}

let kitPromise: Promise<IMeasureKit> | null = null;

async function createKit(): Promise<IMeasureKit> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(pdfFontkit);
  const fontBytes = await loadNotoFontBytes();
  const fonts: Record<FontKey, PDFFont> = {
    embed: await doc.embedFont(fontBytes, { subset: true }),
    sans: await doc.embedFont(StandardFonts.Helvetica),
    serif: await doc.embedFont(StandardFonts.TimesRoman),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  return { fonts };
}

function getMeasureKit(): Promise<IMeasureKit> {
  if (!kitPromise) {
    kitPromise = createKit().catch((err: unknown) => {
      kitPromise = null;
      throw err;
    });
  }
  return kitPromise;
}

/** 量字宽用的字体对象——和导出时实际嵌入的是同一份字体，度量完全一致 */
export async function getMeasureFont(key: FontKey): Promise<PDFFont> {
  const kit = await getMeasureKit();
  return kit.fonts[key];
}
