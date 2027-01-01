// EXPORTS: normalizeParagraphText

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
