import type { PDFDocumentProxy } from 'pdfjs-dist';

// EXPORTS: BaseFontKind, FontKey, Rgb255, ITextLine, IPageSize, ILineInk, ITextBlock, IRun, ILaidPiece, ILaidLine, IBlockEdit, IPendingInsert, IPdfSource

/** 原始行推断出的字族（只对拉丁字符生效，中文一律走内嵌字体） */
export type BaseFontKind = 'sans' | 'serif' | 'mono';

/** 导出时选用的字体：三种标准字体 + 内嵌中文字体 */
export type FontKey = 'sans' | 'serif' | 'mono' | 'embed';

/** 0-255 的 RGB 三元组 */
export type Rgb255 = [number, number, number];

/** 从 PDF 文本层提取出的一行文字，坐标单位为 PDF pt（原点在左下角） */
export interface ITextLine {
  id: string;
  pageIndex: number;
  text: string;
  /** 行左边缘 */
  x: number;
  /** 行右边缘 */
  x2: number;
  /** 基线 y（自页面底部起） */
  baseline: number;
  /** 字号（pt） */
  size: number;
  baseKind: BaseFontKind;
}

export interface IPageSize {
  width: number;
  height: number;
}

/** 一行文字处采样到的底色与字色，用于遮盖原文字、重绘新文字 */
export interface ILineInk {
  bg: Rgb255;
  fg: Rgb255;
}

/** 同一段落的多行合并成的文本块：编辑与重排的最小单位 */
export interface ITextBlock {
  id: string;
  pageIndex: number;
  lines: ITextLine[];
  /** 段落纯文本（行与行直接拼起来） */
  text: string;
  x: number;
  x2: number;
  /** 首行基线 */
  baseline: number;
  /** 字号（pt） */
  size: number;
  /** 行距：相邻两行基线之差（pt） */
  leading: number;
  lineCount: number;
  baseKind: BaseFontKind;
  align: 'left' | 'center';
}

/** 一段带格式的连续文字（编辑器里选中若干字调格式后，段落会被拆成若干 run） */
export interface IRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** 文字颜色，null / 不填表示沿用原文颜色 */
  color?: Rgb255 | null;
  /** 字号（pt），不填表示沿用段落默认字号 */
  size?: number | null;
}

/** 排版后落在页面上的一截文字（带相对块左边缘的 x 偏移与量好的宽度） */
export interface ILaidPiece {
  text: string;
  /** 相对块左边缘的横向偏移（pt） */
  x: number;
  /** 量好的文字宽度（pt） */
  width: number;
  /** 实际字号（pt） */
  size: number;
  fontKey: FontKey;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  color: Rgb255 | null;
}

/** 排版后的一行 */
export interface ILaidLine {
  pieces: ILaidPiece[];
  /** 行宽（pt） */
  width: number;
  /** 行内最大字号（pt），决定行高 */
  size: number;
  /** 本行基线相对首行基线的下沉量（pt） */
  drop: number;
}

/** 一处已应用的改动（自带重排后的分行与导出所需的全部几何信息） */
export interface IBlockEdit {
  blockId: string;
  /** replace = 改写原有段落；insert = 在页面上新增的一段文字（不遮盖原文） */
  kind?: 'replace' | 'insert';
  pageIndex: number;
  /** 改后的段落纯文本，可能有 \n 表示手动换行 */
  text: string;
  /** 原段落文本 */
  original: string;
  x: number;
  x2: number;
  baseline: number;
  size: number;
  lineCount: number;
  leading: number;
  /** 默认字号（放不下会整体缩小） */
  fontSize: number;
  /** 规整后的富文本内容：按手动换行分成若干段，每段由若干带格式的 run 组成 */
  runs: IRun[][];
  /** 排好的每一行（含每截文字的偏移、字号、样式） */
  lines: ILaidLine[];
  bg: Rgb255;
  fg: Rgb255;
}

/** 正在编辑的一段新增文字（尚未提交） */
export interface IPendingInsert {
  pageIndex: number;
  /** 左边缘（pt，自页面左侧起） */
  x: number;
  /** 首行基线（pt，自页面底部起） */
  baseline: number;
  /** 字号（pt） */
  size: number;
  /** 折行宽度（pt） */
  width: number;
  /** 已有新增段落再次编辑时带上 */
  blockId?: string;
  initialText?: string;
  initialRuns?: IRun[][];
}

export interface IPdfSource {
  name: string;
  bytes: Uint8Array;
  doc: PDFDocumentProxy;
  pageSizes: IPageSize[];
}
