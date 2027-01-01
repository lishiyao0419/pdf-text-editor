import * as fontkit from 'fontkit';
import type { PDFDocument } from 'pdf-lib';

// EXPORTS: pdfFontkit

type TCreateBuffer = Parameters<typeof fontkit.create>[0];
type TPdfFontkit = Parameters<PDFDocument['registerFontkit']>[0];

interface ISubsetLike {
  encode: () => Uint8Array;
  encodeStream?: unknown;
}

interface IPatchableFont {
  createSubset: () => ISubsetLike;
}

type TStreamHandler = (arg: never) => void;

/**
 * fontkit v2 的子集对象用 encode() 直接返回字节，而 pdf-lib 1.x 仍在按老接口调用 encodeStream()。
 * 这里补一个最小的流适配：异步吐出整份字节，再触发 end / error。
 */
function encodeStream(this: ISubsetLike) {
  let onData: ((chunk: Uint8Array) => void) | null = null;
  let onEnd: (() => void) | null = null;
  let onError: ((err: unknown) => void) | null = null;
  const stream = {
    on(event: 'data' | 'end' | 'error', handler: TStreamHandler) {
      if (event === 'data') onData = handler as unknown as (chunk: Uint8Array) => void;
      else if (event === 'end') onEnd = handler as unknown as () => void;
      else if (event === 'error') onError = handler as unknown as (err: unknown) => void;
      return stream;
    },
  };
  queueMicrotask(() => {
    try {
      const bytes = this.encode();
      onData?.(bytes);
      onEnd?.();
    } catch (err) {
      onError?.(err);
    }
  });
  return stream;
}

/**
 * 给 pdf-lib 用的 fontkit：新版 fontkit 对中文字体做子集嵌入后，字形与宽度都正确；
 * 旧版 @pdf-lib/fontkit 子集化 Noto Sans SC 会丢字形，导出的 PDF 文字残缺，所以换掉。
 */
const patchedFontkit = {
  create(buffer: Uint8Array, postscriptName?: string) {
    const font = fontkit.create(buffer as unknown as TCreateBuffer, postscriptName);
    const target = font as unknown as IPatchableFont;
    if (typeof target.createSubset !== 'function') return font;
    const original = target.createSubset.bind(font);
    target.createSubset = () => {
      const subset = original();
      if (typeof subset.encodeStream !== 'function') subset.encodeStream = encodeStream;
      return subset;
    };
    return font;
  },
};

export const pdfFontkit = patchedFontkit as unknown as TPdfFontkit;
