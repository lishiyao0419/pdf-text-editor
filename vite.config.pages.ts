import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// GitHub Pages 静态站点构建：
//   站点地址形如 https://<用户名>.github.io/<仓库名>/ ，用环境变量 PAGES_BASE 指定子路径
//   （默认 /pdf-text-editor/，与仓库名一致）。产物直接输出到 docs/，Pages 选 main 分支 /docs 即可托管。
//   与默认 vite.config.ts（妙搭部署协议）互不影响。
const basePath = process.env.PAGES_BASE || '/pdf-text-editor/';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: basePath,
  define: {
    // 路由 basename 与资源前缀都跟随部署子路径
    'import.meta.env.MIAODA_CLIENT_BASE_PATH': JSON.stringify(basePath),
    // 桌面版 exe 由 npm run build:pages 末尾复制到 docs/downloads/JiaogaoTai.exe
    'import.meta.env.MIAODA_DOWNLOAD_URL': JSON.stringify(
      `${basePath.replace(/\/?$/, '/')}downloads/JiaogaoTai.exe`,
    ),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
