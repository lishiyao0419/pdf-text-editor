import type { BaseFontKind, ISourceFont } from './pdf-types';

// EXPORTS: cleanFontName, fontFallbackFamilies, resolveSourceFont

type FontObjLike = {
  loadedName?: string;
  fallbackName?: string;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  data?: Uint8Array | ArrayBuffer | null;
  systemFontInfo?: { css?: string; baseFontName?: string } | null;
  cssFontInfo?: { fontFamily?: string; fontWeight?: string | number; italicAngle?: number | string } | null;
};

const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui']);

/** 去掉 PDF 子集前缀（ABCDEF+）并清理多余字符 */
export function cleanFontName(name: string | null | undefined): string {
  if (!name) return '';
  return name
    .replace(/^[A-Z]{6}\+/, '')
    .replace(/[,\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 读取 OpenType 字体 name 表：pdf.js 生成的字体数据里保留了原字体名 */
function readOpenTypeNames(data: Uint8Array | ArrayBuffer | null | undefined): string[] {
  if (!data) return [];
  let bytes: Uint8Array;
  if (data instanceof Uint8Array) bytes = data;
  else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
  else return [];
  if (bytes.length < 12) return [];
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const numTables = view.getUint16(4);
    let nameOffset = 0;
    let nameLength = 0;
    for (let i = 0; i < numTables; i += 1) {
      const rec = 12 + i * 16;
      if (rec + 16 > bytes.length) break;
      const tag = String.fromCharCode(bytes[rec], bytes[rec + 1], bytes[rec + 2], bytes[rec + 3]);
      if (tag === 'name') {
        nameOffset = view.getUint32(rec + 8);
        nameLength = view.getUint32(rec + 12);
        break;
      }
    }
    if (!nameOffset || nameOffset + 6 > bytes.length) return [];
    const end = Math.min(bytes.length, nameOffset + Math.max(nameLength, 6));
    const count = view.getUint16(nameOffset + 2);
    const stringsStart = nameOffset + view.getUint16(nameOffset + 4);
    const names: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const rec = nameOffset + 6 + i * 12;
      if (rec + 12 > end) break;
      const platform = view.getUint16(rec);
      const nameId = view.getUint16(rec + 6);
      if (nameId !== 1 && nameId !== 4 && nameId !== 6 && nameId !== 16) continue;
      const len = view.getUint16(rec + 8);
      const off = view.getUint16(rec + 10);
      const start = stringsStart + off;
      if (start + len > bytes.length) continue;
      let text = '';
      if (platform === 0 || platform === 3) {
        for (let j = 0; j + 1 < len; j += 2) {
          text += String.fromCharCode(view.getUint16(start + j));
        }
      } else if (platform === 1) {
        for (let j = 0; j < len; j += 1) text += String.fromCharCode(bytes[start + j]);
      } else {
        continue;
      }
      text = cleanFontName(text);
      if (text) names.push(text);
    }
    return [...new Set(names)];
  } catch {
    return [];
  }
}

function quoteFamily(name: string): string {
  if (GENERIC_FAMILIES.has(name.toLowerCase())) return name.toLowerCase();
  const escaped = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

/** 通用的系统 / 网页字体回退列表（不含通用族关键字，最后会补上） */
export function fontFallbackFamilies(fallbackName: string | undefined, baseKind: BaseFontKind): string[] {
  const hint = `${fallbackName ?? ''} ${baseKind}`.toLowerCase();
  if (hint.includes('mono')) {
    return ['Consolas', 'Courier New', 'Courier', 'Lucida Console'];
  }
  if (hint.includes('serif') && !hint.includes('sans')) {
    return ['SimSun', '宋体', 'Songti SC', 'STSong', 'Noto Serif SC', 'Times New Roman'];
  }
  return [
    'Microsoft YaHei',
    '微软雅黑',
    'PingFang SC',
    'Noto Sans SC',
    'SimHei',
    '黑体',
    'Arial',
  ];
}

function genericFor(fallbackName: string | undefined, baseKind: BaseFontKind): string {
  const hint = `${fallbackName ?? ''} ${baseKind}`.toLowerCase();
  if (hint.includes('mono')) return 'monospace';
  if (hint.includes('serif') && !hint.includes('sans')) return 'serif';
  return 'sans-serif';
}

/** 根据 PDF 内部字体名补充最贴近的系统字体族（用于内嵌子集缺字时的回退） */
function familiesFromFontName(name: string): string[] {
  const n = cleanFontName(name).toLowerCase();
  if (!n) return [];
  if (/kaiti|楷体|stkaiti|kaiu|fzkai/.test(n)) return ['KaiTi', '楷体', 'STKaiti'];
  if (/fangsong|仿宋|stfangsong|fzfangsong/.test(n)) return ['FangSong', '仿宋', 'STFangsong'];
  if (/yahei|雅黑/.test(n)) return ['Microsoft YaHei', '微软雅黑'];
  if (/dengxian|等线/.test(n)) return ['DengXian', '等线'];
  if (/simhei|heiti|黑体|stheiti|fzhei/.test(n)) return ['SimHei', '黑体', 'Heiti SC', 'STHeiti'];
  if (/simsun|songti|宋体|stsong|nsimsun|fzshusong|fzssk|mincho|mingliu/.test(n)) {
    return ['SimSun', '宋体', 'Songti SC', 'STSong', 'NSimSun'];
  }
  if (/noto\s*serif|source\s*han\s*serif|思源宋体/.test(n)) return ['Noto Serif SC', 'Source Han Serif SC'];
  if (/noto\s*sans|source\s*han\s*sans|思源黑体/.test(n)) return ['Noto Sans SC', 'Source Han Sans SC'];
  if (/times|tnr/.test(n)) return ['Times New Roman'];
  if (/arial\s*narrow/.test(n)) return ['Arial Narrow'];
  if (/arial|helvetica/.test(n)) return ['Arial', 'Helvetica'];
  if (/calibri/.test(n)) return ['Calibri'];
  if (/cambria/.test(n)) return ['Cambria'];
  if (/georgia/.test(n)) return ['Georgia'];
  if (/garamond/.test(n)) return ['Garamond'];
  if (/verdana/.test(n)) return ['Verdana'];
  if (/tahoma/.test(n)) return ['Tahoma'];
  if (/trebuchet/.test(n)) return ['Trebuchet MS'];
  if (/palatino|book\s*antiqua/.test(n)) return ['Palatino Linotype', 'Book Antiqua', 'Palatino'];
  if (/franklin\s*gothic/.test(n)) return ['Franklin Gothic Medium'];
  if (/segoe\s*ui/.test(n)) return ['Segoe UI'];
  if (/consolas/.test(n)) return ['Consolas'];
  if (/courier/.test(n)) return ['Courier New', 'Courier'];
  if (/lucida\s*console/.test(n)) return ['Lucida Console'];
  if (/lucida\s*grande/.test(n)) return ['Lucida Grande', 'Lucida Sans Unicode'];
  if (/candara/.test(n)) return ['Candara'];
  if (/constantia/.test(n)) return ['Constantia'];
  if (/corbel/.test(n)) return ['Corbel'];
  if (/gulim|malgun|batang|dotum/.test(n)) return ['Malgun Gothic', 'Gulim', 'Batang'];
  return [];
}

function toBytes(data: Uint8Array | ArrayBuffer | null | undefined): Uint8Array | null {
  if (!data) return null;
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return null;
}

/** 根据原字体名推断字重 / 斜体（部分 PDF 字体描述符没写 Flags，只能从字体名补） */
function styleFromNames(names: string[]): { bold: boolean; italic: boolean } {
  const n = names.join(' ').toLowerCase();
  if (!n) return { bold: false, italic: false };
  const bold = /bold|black|heavy|demi|semibold|extrabold|ultrabold|(^|[^a-z])(bd)([^a-z]|$)/.test(n);
  const italic =
    !/kaiti|楷|simkai/.test(n) &&
    /italic|oblique|(^|[^a-z])(bi|it)([^a-z]|$)/.test(n);
  return { bold, italic };
}

/** 根据原字体名推断更准确的回退类别（有些中文字体在 PDF 描述符里被标成 monospace） */
function kindFromNames(names: string[]): BaseFontKind | null {
  const n = names.join(' ').toLowerCase();
  if (!n) return null;
  if (/kaiti|楷|fangsong|仿宋|simsun|songti|宋|stsong|nsimsun|mincho|mingliu|serif|times|georgia|cambria|garamond|constantia|palatino/.test(n)) {
    return 'serif';
  }
  if (/simhei|heiti|黑|yahei|雅黑|dengxian|等线|noto\s*sans|source\s*han\s*sans|arial|helvetica|calibri|corbel|candara|segoe|verdana|tahoma/.test(n)) {
    return 'sans';
  }
  if (/courier|consolas|mono|lucida\s*console/.test(n)) return 'mono';
  return null;
}

const aliasFontCache = new Set<string>();

/** 给带粗体 / 斜体样式的内嵌原字体注册带正确 descriptor 的 FontFace 别名：沿用原字形，不回退时也能继承粗斜体 */
function registerAliasFont(
  data: Uint8Array | null,
  loadedName: string,
  bold: boolean,
  italic: boolean,
): string | null {
  if (!data || (!bold && !italic) || typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return null;
  }
  let hash = 2166136261;
  const step = Math.max(1, Math.floor(data.length / 1024));
  for (let i = 0; i < data.length; i += step) {
    hash ^= data[i];
    hash = Math.imul(hash, 16777619);
  }
  const safeName = loadedName.replace(/[^A-Za-z0-9_-]/g, '') || 'src';
  const family = `jgf-${safeName}-${(hash >>> 0).toString(36)}-${bold ? 'b' : 'n'}${italic ? 'i' : 'n'}`;
  if (aliasFontCache.has(family)) return family;
  aliasFontCache.add(family);
  try {
    const copy = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    const face = new FontFace(family, copy as ArrayBuffer, {
      weight: bold ? '700' : '400',
      style: italic ? 'italic' : 'normal',
    });
    document.fonts.add(face);
    void face.load().catch(() => undefined);
    return family;
  } catch {
    aliasFontCache.delete(family);
    return null;
  }
}

function splitCssFamilies(css: string): string[] {
  return css
    .split(',')
    .map((part) => part.trim().replace(/^['"]|['"]$/g, '').replace(/\\(.)/g, '$1'))
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * 把 pdf.js 的字体对象解析成可直接使用的 CSS 字体栈：
 * 1. 优先使用 PDF 内嵌字体（pdf.js 已注册为 document.fonts 里 loadedName 对应的 FontFace）；
 * 2. 再按原字体名匹配系统字体（宋体 / 黑体 / 楷体 / 仿宋 / Times / Arial 等），供子集缺字时回退；
 * 3. 最后用通用回退字体兜底。
 */
export function resolveSourceFont(
  fontObj: unknown,
  fontName: string,
  fallbackName: string | undefined,
  baseKind: BaseFontKind,
): ISourceFont {
  const fo = (fontObj && typeof fontObj === 'object' ? fontObj : {}) as FontObjLike;
  const names: string[] = [];
  const pushName = (raw: string | undefined | null) => {
    const n = cleanFontName(raw);
    if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
  };
  for (const n of readOpenTypeNames(fo.data)) pushName(n);
  pushName(fo.systemFontInfo?.baseFontName);

  const nameKind = kindFromNames(names);
  const baseKindFinal: BaseFontKind = nameKind ?? baseKind;
  const kindHint = nameKind ?? fo.fallbackName ?? fallbackName ?? baseKind;
  const generic = genericFor(kindHint, baseKindFinal);
  const dataBytes = toBytes(fo.data);
  const fb = { bold: false, italic: false };
  for (const name of names) {
    const s = styleFromNames([name]);
    if (s.bold) fb.bold = true;
    if (s.italic) fb.italic = true;
  }
  const weightProp = Number(fo.cssFontInfo?.fontWeight);
  const bold = Boolean(
    fo.black || fo.bold || fb.bold || (Number.isFinite(weightProp) && weightProp >= 600),
  );
  const italic = Boolean(
    fo.italic ||
      fb.italic ||
      (fo.cssFontInfo?.italicAngle !== undefined && Number(fo.cssFontInfo.italicAngle) !== 0),
  );

  const tokens: string[] = [];
  const seen = new Set<string>();
  let trailingGeneric: string | null = null;
  const pushToken = (token: string) => {
    const clean = token.trim().replace(/^['"]|['"]$/g, '');
    if (!clean) return;
    const low = clean.toLowerCase();
    if (GENERIC_FAMILIES.has(low)) {
      trailingGeneric = low;
      return;
    }
    if (seen.has(low)) return;
    seen.add(low);
    tokens.push(quoteFamily(clean));
  };

  // PDF.js 渲染画布时实际使用的字体栈（系统字体替换结果或内嵌字体）
  if (fo.systemFontInfo?.css) {
    for (const fam of splitCssFamilies(fo.systemFontInfo.css)) pushToken(fam);
  } else if (fo.cssFontInfo?.fontFamily) {
    for (const fam of splitCssFamilies(fo.cssFontInfo.fontFamily)) pushToken(fam);
    pushToken(fo.loadedName || fontName);
  } else {
    const alias = registerAliasFont(
      dataBytes,
      fo.loadedName || fontName,
      bold,
      italic,
    );
    pushToken(alias || fo.loadedName || fontName);
    // 别名万一加载失败，仍有 PDF.js 自己注册的内嵌字体兜底
    if (alias && fo.loadedName) pushToken(fo.loadedName);
  }

  for (const name of names) {
    for (const fam of familiesFromFontName(name)) pushToken(fam);
  }
  for (const fam of fontFallbackFamilies(kindHint, baseKindFinal)) pushToken(fam);

  const chosenGeneric = trailingGeneric || generic;
  const css = [...tokens, chosenGeneric].join(', ');
  const displayName = names[0] || null;

  return {
    css,
    fallbackKind: baseKindFinal,
    bold,
    italic,
    name: displayName,
  };
}
