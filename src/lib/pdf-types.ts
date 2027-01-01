import type { PDFDocumentProxy } from 'pdfjs-dist';

// EXPORTS: BaseFontKind, FontKey, Rgb255, ITextLine, IPageSize, ILineInk, ITextBlock, IBlockEdit, IPendingInsert, IPdfSource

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
  /** 重排时实际使用的字号（放不下会小于原字号） */
  fontSize: number;
  fontKey: FontKey;
  /** 实际排出来的每一行文字 */
  lineTexts: string[];
  /** 每行相对块左边缘的横向偏移（居中排版用到） */
  lineOffsets: number[];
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
}

export interface IPdfSource {
  name: string;
  bytes: Uint8Array;
  doc: PDFDocumentProxy;
  pageSizes: IPageSize[];
}
