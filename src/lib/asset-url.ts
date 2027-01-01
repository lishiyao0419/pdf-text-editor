/** 应用根路径（线上是 /pdf-text-editor/ 或 /app/app_xxx，本地是空串） */
export function assetUrl(path: string): string {
  const base = (import.meta.env.MIAODA_CLIENT_BASE_PATH || '/').replace(/\/$/, '');
  return `${base}/${path.replace(/^\//, '')}`;
}
