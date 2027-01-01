# 校稿台 · PDF 文字校改

在线体验：**https://lishiyao0419.github.io/pdf-text-editor/**

把 PDF 导入浏览器，像在 Word 里一样点哪儿改哪儿：原位改写段落、在页面上任意位置**加文字**、自动换行排版、撤销重做，最后导出保留原版式的 PDF。所有处理都在本机浏览器里完成，文件不会上传到任何服务器。

## 能做什么

- **原位改字 / 添字**：点页面上任意一段文字，光标落在点击处，直接改字、添字；`Shift+Enter` 手动换行，`Enter` 或点别处完成，`Esc` 取消。
- **新增文字**：点顶栏「加文字」，在页面任意位置点一下落笔，输入新段落（`Enter` 换行，可调五号～二号字号），点空白处完成。
- **自动排版**：改写后按原段落的行宽重新折行；放不下原行数时逐档缩小字号，保证不压到别的段落。
- **撤销 / 重做**：`Ctrl+Z` / `Ctrl+Y`，或顶栏按钮；合并「还原全部」，每一处改动也能单独还原。
- **导出 PDF**：只覆盖改动过的段落并重绘新文字，其余页面内容（图片、矢量、其他文字）原样保留；中文字体按子集内嵌。

## 本地开发

```bash
npm install
npm run dev          # 本地开发，默认端口见 spark.json
```

## 构建与部署（GitHub Pages）

```bash
npm run build:pages  # 等价于 vite build --config vite.config.pages.ts，产物输出到 docs/
```

- 站点按子路径部署（默认 `/pdf-text-editor/`，可用环境变量 `PAGES_BASE=/<仓库名>/` 覆盖），`docs/index.html` 里的资源前缀与之对应。
- GitHub Pages 设置为 **Deploy from a branch → `main` 分支 → `/docs` 目录**，`docs/.nojekyll` 保证 `_` 开头的资源文件不被忽略。
- 默认的 `vite.config.ts` 用于妙搭平台部署，与 Pages 构建互不影响。

## 技术栈

React 19 · TypeScript · Vite · Tailwind CSS v4 · pdf.js（预览与文本层提取）· pdf-lib + fontkit（重绘与导出）· Noto Sans SC（内嵌中文字体）

## 目录速览

```
src/
  pages/HomePage/               工作台主页面（状态、撤销重做、导出）
  components/PdfWorkspace/      TopBar / PdfPageView / BlockEditor（原位改段）/ InsertEditor（新增文字）/ EditList
  lib/                          文本层提取、段落切块、折行排版、颜色采样、PDF 导出、字体适配
public/
  fonts/NotoSansSC.ttf          导出内嵌的中文字体
  pdfjs/                        预览所需的 cmaps / standard_fonts / wasm
docs/                           GitHub Pages 构建产物
```
