import fs from 'node:fs';
import path from 'node:path';

// 把打包好的桌面版 exe 放进 Pages 产物目录，供网站上的「下载 Windows 桌面版」链接直接下载。
// 文件名用 ASCII 避免不同浏览器 / CDN 对中文路径转义不一致；链接上的 download 属性仍会保存为「校稿台.exe」。
const root = path.resolve(import.meta.dirname, '..');
const source = path.join(root, 'release', '校稿台.exe');
const outDir = path.join(root, 'docs', 'downloads');
const target = path.join(outDir, 'JiaogaoTai.exe');

if (!fs.existsSync(source)) {
  throw new Error('未找到 release/校稿台.exe，请先运行 npm run package:exe');
}
fs.mkdirSync(outDir, { recursive: true });
fs.copyFileSync(source, target);
const size = fs.statSync(target).size;
console.log(`已复制桌面版到 docs/downloads/JiaogaoTai.exe（${size} 字节）`);
