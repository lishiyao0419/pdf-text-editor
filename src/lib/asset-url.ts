/** 应用根路径（线上是 /app/app_xxx，本地是空串） */
export function assetUrl(path: string): string {
  const base = (import.meta.env.MIAODA_CLIENT_BASE_PATH || '/').replace(/\/$/, '');
  return `${base}/${path.replace(/^\//, '')}`;
}

let fontBytesPromise: Promise<ArrayBuffer> | null = null;

/** 取得导出用的中文字体（Noto Sans SC）字节，全局缓存一份 */
export function loadNotoFontBytes(): Promise<ArrayBuffer> {
  if (!fontBytesPromise) {
    fontBytesPromise = fetch(assetUrl('fonts/NotoSansSC.ttf'))
      .then((res) => {
        if (!res.ok) throw new Error(`字体加载失败（${res.status}）`);
        return res.arrayBuffer();
      })
      .catch((err: unknown) => {
        fontBytesPromise = null;
        throw err;
      });
  }
  return fontBytesPromise;
}
