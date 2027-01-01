import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Windows 桌面版构建（供 WebView2 壳加载）：
//   与 Pages/妙搭构建互不影响；资源走站点根路径，所有文件输出到 dist-desktop/，
//   随后被打包进单文件 exe。加载时 URL 若是 /index.html，先改写回 /，保证前端路由命中首页。
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'desktop-root-path',
      transformIndexHtml(html) {
        const script =
          "<script>if (location.pathname.endsWith('/index.html')) history.replaceState(null, '', location.pathname.replace(/\\/index\\.html$/, '/'));</script>";
        return html.replace('<head>', `<head>\n    ${script}`);
      },
    },
  ],
  base: '/',
  define: {
    'import.meta.env.MIAODA_CLIENT_BASE_PATH': JSON.stringify('/'),
    // 桌面壳自身不显示「下载桌面版」入口
    'import.meta.env.MIAODA_DOWNLOAD_URL': JSON.stringify(''),
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  build: {
    outDir: 'dist-desktop',
    emptyOutDir: true,
  },
});
