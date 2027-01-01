import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { assetUrl } from './asset-url';

// EXPORTS: openPdfTask

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * 用 pdf.js 打开一份 PDF，返回加载任务（task.promise 是文档，task.destroy() 负责释放）。
 * CMap / 标准字体 / wasm 都走本地静态资源。
 */
export function openPdfTask(bytes: Uint8Array) {
  return pdfjs.getDocument({
    data: bytes,
    cMapUrl: assetUrl('pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('pdfjs/standard_fonts/'),
    wasmUrl: assetUrl('pdfjs/wasm/'),
    iccUrl: assetUrl('pdfjs/iccs/'),
    // 保留内嵌字体数据：用来读取原字体名，并让编辑后的文字继续使用源 PDF 字体
    fontExtraProperties: true,
  });
}
